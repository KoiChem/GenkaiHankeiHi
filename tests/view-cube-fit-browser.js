// Run like tests/view-cube-hover-browser.js. Exercise the real widget, camera and controls;
// the deterministic sweep advances its clock explicitly, then a genuine pointer tap checks integration.
async page => {
 const errors=[]; page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
  const make=window.createViewCube;
  window.createViewCube=opts=>{const update=make(opts);window.cubeFitTest={opts,update};return update;};
 }));
 await page.goto(page.__fccUrl||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>window.cubeFitTest);
 const result=await page.evaluate(()=>{
  const {opts,update}=window.cubeFitTest,{controls,state,stopMotion}=opts,c=opts.getCamera(),el=document.querySelector('#view-cube');
  const V=(x,y,z)=>new THREE.Vector3(x,y,z),Q=()=>new THREE.Quaternion(),look=(d,up)=>Q().setFromRotationMatrix(new THREE.Matrix4().lookAt(d,V(0,0,0),up));
  let time=10000, checks=0, worst=0, features=0, randomPoses=0, seed=901;
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);const failures=[];
  const check=(ok,label)=>{checks++;if(!ok&&failures.length<12)failures.push(label);};
  const now=Object.getOwnPropertyDescriptor(performance,'now'),capture=Object.getOwnPropertyDescriptor(el,'setPointerCapture');
  Object.defineProperty(performance,'now',{configurable:true,value:()=>time});
  Object.defineProperty(el,'setPointerCapture',{configurable:true,value:()=>{}});
  const set=q=>{stopMotion();c.quaternion.copy(q);c.position.copy(controls.target).add(V(0,0,8.4).applyQuaternion(q));c.up.copy(V(0,1,0).applyQuaternion(q));controls.update();update();};
  const point=v=>{const p=v.clone().applyQuaternion(c.quaternion.clone().invert()),r=el.getBoundingClientRect();return {x:r.left+(96+44*p.x)*r.width/192,y:r.top+(96-44*p.y)*r.height/192};};
  const evt=(type,p)=>new PointerEvent(type,{pointerId:11,pointerType:'mouse',button:0,clientX:p.x,clientY:p.y,bubbles:true});
  const tap=p=>{el.dispatchEvent(evt('pointerdown',p));el.dispatchEvent(evt('pointerup',p));};
  const finite=(x)=>Math.abs(x)<1e-8;
  try{
   // Known regression: the far vertex on a sliver face is within the threshold, but NOT nearest.
   const close=V(1,1,1);set(look(V(Math.sin(8*Math.PI/180),0,Math.cos(8*Math.PI/180)),V(0,1,0)));
   const a=point(close),r=el.getBoundingClientRect(),p={x:a.x+.25*r.width/192,y:a.y+.25*r.height/192};
   tap(p);time+=1700;update();const after=V(0,0,1).applyQuaternion(c.quaternion);
   check(after.dot(close.clone().normalize())>1-1e-9,'slender RIGHT face: physically nearest FRONT vertex was not selected');
   set(look(V(Math.sin(8*Math.PI/180),0,Math.cos(8*Math.PI/180)),V(0,1,0)));
   const nearEdge=V(1,0,1),b=point(nearEdge);
   tap({x:b.x+.25*r.width/192,y:b.y});time+=1700;update();check(V(0,0,1).applyQuaternion(c.quaternion).dot(nearEdge.clone().normalize())>1-1e-9,'sliver face: physically nearest ridge not selected');
   // An outward top-right-front corner tap from the default view; report actual full rotation (not direction only).
   set(look(V(1.3,1,1.6).normalize(),V(0,1,0)));const startDefault=c.quaternion.clone();tap(point(close));time+=1700;update();
   window.cubeDefaultFitDegrees=c.quaternion.angleTo(startDefault)*180/Math.PI;
   // A FRONT view already has tidy horizontal/vertical ridges. Selecting the upper or right
   // one needs only a 45-degree orbit, not an additional quarter-turn about the sightline.
   const frontQ=look(V(0,0,1),V(0,1,0));
   for(const edge of [V(0,1,1),V(1,0,1)]){
    set(frontQ);tap(point(edge));time+=1700;update();
    check(Math.abs(c.quaternion.angleTo(frontQ)-Math.PI/4)<1e-7,'upright FRONT edge spun unnecessarily '+edge.toArray());
   }
   // When a corner is already centered and one of its three spokes is straight down,
   // it is just as tidy as a spoke straight up. A tap must not rotate it by 60 degrees.
   const downCorner=look(close,V(0,-1,0));set(downCorner);tap(point(close));time+=1700;update();
   check(c.quaternion.angleTo(downCorner)<1e-7,'already tidy downward corner spun');
   // Verify exact 1/4 speed at equal normalized times across tap angles (including
   // the 330ms cap for the deliberately inverted SECTION), not merely endpoint.
   // Keyboard intentionally keeps the original pace. Reduced motion stays immediate.
   const samples=[];
   function timing(label,start,end,trigger,scale){
    set(start);trigger();
    const angle=start.angleTo(end),old=Math.min(330,100+angle*85),duration=scale*old;
    let elapsed=0,worstErr=0;
    for(const fraction of [0,.1,.2,.25,.5,.75,.9,1,1.2]){
     const t=duration*fraction;time+=t-elapsed;elapsed=t;update();
     const f=Math.min(1,fraction),expected=start.clone().slerp(end,f*f*(3-2*f));
     worstErr=Math.max(worstErr,c.quaternion.angleTo(expected));
    }
    check(worstErr<1e-6,label+' expected exact duration '+duration+'ms, scaled easing error '+worstErr);
    samples.push({label,angle:angle*180/Math.PI,oldMs:old,expectedMs:duration,worstErr});
   }
   const edge45=V(0,1,1),up=V(0,1,0),frontDir=V(0,0,1);
   timing('face tap',look(frontDir,up).multiply(Q().setFromAxisAngle(frontDir,Math.PI/5)),frontQ,()=>tap(point(frontDir)),4);
   timing('edge tap',frontQ,look(edge45,up),()=>tap(point(edge45)),4);
   timing('corner tap',look(V(1.3,1,1.6),up),look(close,up),()=>tap(point(close)),4);
   timing('keyboard ArrowRight',frontQ,look(V(1,0,0),up),()=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true})),1);
   // Existing cut-face mode exposes a special face even when the camera is upside down.
   const {isClipping,isDiagonalMode,type}=state;
   state.type='NaCl';state.isClipping=state.isDiagonalMode=true;
   const section=V(1,0,-1);
   timing('SECTION inverted tap',look(section,V(0,-1,0)),look(section,up),()=>tap(point(section)),4);
   state.type=type;state.isClipping=isClipping;state.isDiagonalMode=isDiagonalMode;
   window.cubeDurationSamples=samples;
   // Each expected frame is calculated directly from exact model-space geometry; no application helper calls.
   for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
    const n=V(x,y,z),k=Math.abs(x)+Math.abs(y)+Math.abs(z);if(!k)continue;features++;
    const d=n.clone().normalize();let ups=[];
    if(k===1){for(const axis of [V(1,0,0),V(0,1,0),V(0,0,1)])if(!axis.dot(d))ups.push(axis,axis.clone().negate());}
    if(k===2){
     const along=V(+(x===0),+(y===0),+(z===0)),across=d.clone().cross(along);
     ups=[along,across,along.clone().negate(),across.clone().negate()];
    }
    if(k===3)ups=[V(x,0,0),V(0,y,0),V(0,0,z),V(-x,0,0),V(0,-y,0),V(0,0,-z)];
    const canonical=ups.map(up=>look(d,up));
    for(let j=0;j<32;j++){
     const rolled=canonical[0].clone().multiply(Q().setFromAxisAngle(V(0,0,1),(2*rand()-1)*Math.PI));
     const from=rolled.multiply(Q().setFromEuler(new THREE.Euler(.45*(rand()-.5),.45*(rand()-.5),0)));set(from);
     const costs=canonical.map(to=>from.angleTo(to));const best=canonical[costs.indexOf(Math.min(...costs))];
     tap(point(n));time+=1700;update();controls.update();const err=c.quaternion.angleTo(best);worst=Math.max(worst,err);
     check(err<1e-6,'globally nearest allowed pose '+[x,y,z]+' random '+j+' err '+err);randomPoses++;
    }
    for(const base of canonical)for(const roll of [-24,24]){
     // A small off-axis orbit exposes the selected feature near the cube centre.
     const turn=Q().setFromEuler(new THREE.Euler(.085,-.11,0));
     const from=base.clone().multiply(Q().setFromAxisAngle(V(0,0,1),roll*Math.PI/180)).multiply(turn);set(from);
     const t0=controls.target.clone(),zoom=c.zoom,dist=c.position.distanceTo(t0),off=[state.viewOffsetX,state.viewOffsetY];
     tap(point(n));time+=1700;update();controls.update();
     const err=c.quaternion.angleTo(base);worst=Math.max(worst,err);
     check(err<1e-6,'nearest neat pose '+[x,y,z]+' roll '+roll+' err '+err);
     check(finite(controls.target.distanceTo(t0))&&finite(c.position.distanceTo(t0)-dist)&&c.zoom===zoom&&state.viewOffsetX===off[0]&&state.viewOffsetY===off[1],'view framing changed');
     const end=c.quaternion.clone();tap(point(n));time+=1700;update();check(end.angleTo(c.quaternion)<1e-6,'retap drift');
    }
   }
   // Measure easing and diversion from the pose actually displayed midway through a turn.
   const front=V(0,0,1),rolled=look(front,V(0,1,0)).multiply(Q().setFromAxisAngle(front,Math.PI*0.20));set(rolled);tap(point(front));
   time+=80;update();const early=c.quaternion.angleTo(rolled);time+=320;update();const later=c.quaternion.angleTo(rolled);check(early>0&&later>early*5,'abrupt start or missing snap');
   const visible=c.quaternion.clone();el.dispatchEvent(evt('pointerdown',point(front)));time+=1700;update();check(c.quaternion.angleTo(visible)<1e-6,'touch-down during turn did not freeze displayed pose');
   el.dispatchEvent(evt('pointercancel',point(front)));
   set(rolled);tap(point(front));time+=320;update();const midway=c.quaternion.clone(),turnTarget=V(1,0,1);
   tap(point(turnTarget));update();check(c.quaternion.angleTo(midway)<1e-6,'retarget jumped at t=0');
   time+=1700;update();check(V(0,0,1).applyQuaternion(c.quaternion).dot(turnTarget.normalize())>1-1e-9,'old transition overwrote retarget '+JSON.stringify({post:V(0,0,1).applyQuaternion(c.quaternion).toArray(),request:turnTarget.toArray(),m:midway.toArray()}));
  }finally{
   if(now)Object.defineProperty(performance,'now',now);else delete performance.now;
   if(capture)Object.defineProperty(el,'setPointerCapture',capture);else delete el.setPointerCapture;
  }
  return {checks,features,randomPoses,worst,durationSamples:window.cubeDurationSamples,defaultCornerDegrees:window.cubeDefaultFitDegrees,failures};
 });
 if(result.failures.length)throw Error(JSON.stringify(result));
 // Reset only in this test fixture; send a genuine browser click/touch to the actual app.
 const loc=page.locator('#view-cube');await loc.focus();await loc.press('Enter');
 await page.waitForFunction(()=>cubeFitTest.opts.getCamera().quaternion.angleTo(new THREE.Quaternion())<1e-6);
 const box=await loc.boundingBox(),px=box.x+box.width*137/192,py=box.y+box.height*.5;
 if(await page.evaluate(()=>matchMedia('(pointer:coarse)').matches))await page.touchscreen.tap(px,py);else await page.mouse.click(px,py);
 await page.waitForFunction(()=>new THREE.Vector3(0,0,1).applyQuaternion(cubeFitTest.opts.getCamera().quaternion).dot(new THREE.Vector3(1,0,1).normalize())>.99999,undefined,{timeout:6000});
 const dot=await page.evaluate(()=>{const c=cubeFitTest.opts.getCamera();return new THREE.Vector3(0,0,1).applyQuaternion(c.quaternion).dot(new THREE.Vector3(1,0,1).normalize());});
 if(dot<.99999||errors.length)throw Error('native pointer / JS error: '+JSON.stringify({dot,errors}));
 await page.emulateMedia({reducedMotion:'reduce'});
 const reduced=await page.evaluate(()=>{
  const {opts,update}=cubeFitTest,c=opts.getCamera(),el=document.querySelector('#view-cube'),r=el.getBoundingClientRect();
  const v=new THREE.Vector3(0,0,1),q=new THREE.Quaternion(),now=Object.getOwnPropertyDescriptor(performance,'now'),capture=Object.getOwnPropertyDescriptor(el,'setPointerCapture');
  Object.defineProperty(performance,'now',{configurable:true,value:()=>12345});
  Object.defineProperty(el,'setPointerCapture',{configurable:true,value:()=>{}});
  try{
   document.dispatchEvent(new Event('click',{bubbles:true}));opts.stopMotion();const dist=c.position.distanceTo(opts.controls.target);
   c.position.copy(opts.controls.target).addScaledVector(v,dist);c.quaternion.copy(q);c.up.set(0,1,0);opts.controls.update();update();
   for(const type of ['pointerdown','pointerup'])el.dispatchEvent(new PointerEvent(type,{pointerId:11,pointerType:'mouse',button:0,clientX:r.left+r.width*137/192,clientY:r.top+r.height*.5,bubbles:true}));
   update(); // no elapsed time
   return {dot:v.applyQuaternion(c.quaternion).dot(new THREE.Vector3(1,0,1).normalize()),media:matchMedia('(prefers-reduced-motion: reduce)').matches};
  }finally{
   if(now)Object.defineProperty(performance,'now',now);else delete performance.now;
   if(capture)Object.defineProperty(el,'setPointerCapture',capture);else delete el.setPointerCapture;
  }
 });
 if(reduced.dot<=.999999||!reduced.media||errors.length)throw Error('reduced motion must snap immediately or JS errors '+JSON.stringify({reduced,errors}));
 return {...result,nativePointer:true,reducedMotion:true};
}
