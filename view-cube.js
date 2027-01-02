'use strict';
function createViewCube({THREE,getCamera,controls,state,stopMotion,onChange}) {
 const canvas=document.createElement('canvas');canvas.id='view-cube';canvas.setAttribute('aria-label','視点調整：ドラッグで回転、面・辺・角を選択。矢印キーで上下左右、Enterで正面。対角断面中はDキーで断面正面');canvas.tabIndex=0;
 Object.assign(canvas.style,{position:'fixed',left:'max(8px, env(safe-area-inset-left))',top:'max(8px, env(safe-area-inset-top))',width:'86.4px',height:'86.4px',zIndex:20,touchAction:'none',userSelect:'none',webkitUserSelect:'none',webkitTouchCallout:'none',webkitTapHighlightColor:'transparent',cursor:'grab'});document.body.append(canvas);
 if(matchMedia('(pointer:coarse)').matches && Math.min(screen.width,screen.height)<600) canvas.style.top='calc(env(safe-area-inset-top, 0px) - 10px)';
 const ctx=canvas.getContext('2d'),V=(x,y,z)=>new THREE.Vector3(x,y,z);let polygons=[],down=null,moved=false,transition=null,hover=null;
 const faces=()=> state.type!=='FCC'&&state.isClipping&&state.isDiagonalMode ? [
 ['TOP',V(0,1,0),[V(-1,1,-1),V(-1,1,1),V(1,1,1)]],['BOTTOM',V(0,-1,0),[V(-1,-1,-1),V(1,-1,1),V(-1,-1,1)]],['LEFT',V(-1,0,0),[V(-1,-1,-1),V(-1,-1,1),V(-1,1,1),V(-1,1,-1)]],['FRONT',V(0,0,1),[V(-1,-1,1),V(1,-1,1),V(1,1,1),V(-1,1,1)]],['SECTION',V(1,0,-1).normalize(),[V(-1,-1,-1),V(-1,1,-1),V(1,1,1),V(1,-1,1)]]
 ] : [['FRONT',V(0,0,1)],['BACK',V(0,0,-1)],['RIGHT',V(1,0,0)],['LEFT',V(-1,0,0)],['TOP',V(0,1,0)],['BOTTOM',V(0,-1,0)]].map(([name,n])=>{const u=Math.abs(n.y)===1?V(1,0,0):V(0,1,0),v=new THREE.Vector3().crossVectors(n,u);return[name,n,[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>n.clone().addScaledVector(u,a).addScaledVector(v,b))];});
 // B: fitting the viewing direction leaves one free rotation about that direction.
 // Admit each visibly aligned roll for this feature, then minimize rotation from NOW.
 const X=V(1,0,0),Y=V(0,1,0),Z=V(0,0,1),origin=V(0,0,0);
 function tidyUps(hit) {
  if(hit.corner) { // Any incident ridge on a vertical line, upward OR downward (six tidy rolls).
   return [Y,X,Z,Y.clone().negate(),X.clone().negate(),Z.clone().negate()];
  }
  if(hit.edge) { // Any horizontal or vertical selected ridge is already tidy, including cut edges.
   const along=hit.edge[1].world.clone().sub(hit.edge[0].world);
   if((along.x||along.y||along.z)<0)along.negate(); // deterministic tie, independent of polygon winding
   const across=V(0,0,0).crossVectors(hit.n,along);
   return [along,across,along.clone().negate(),across.clone().negate()];
  }
  if(hit.face.name==='SECTION')return [Y]; // separate, intentionally upright section command
  const defaultUp=hit.n.y?V(0,0,-hit.n.y):Y;
  const right=V(0,0,0).crossVectors(defaultUp,hit.n);
  return [defaultUp,right,defaultUp.clone().negate(),right.clone().negate()];
 }
 function aim(n,ups,durationScale=1) {
  stopMotion();onChange();const c=getCamera(),start=c.quaternion.clone().normalize(),dir=n.clone().normalize();
  let end=null,best=-1;
  for(const up of ups) {
   const candidate=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(dir,origin,up));
   const score=Math.abs(start.dot(candidate)); // q and -q are the same camera orientation
   if(score>best+1e-12){best=score;end=candidate;}
  }
  const angle=2*Math.acos(Math.min(1,best));
  if(angle<1e-7){transition=null;return;}
  // Angle-scaled smoothstep starts and ends at rest. Respect reduced-motion display settings.
  transition={camera:c,start,end,t:performance.now(),distance:c.position.distanceTo(controls.target),
   duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:durationScale*Math.min(330,100+angle*85)};
 }
 function canvasPoint(event) {
  const r=canvas.getBoundingClientRect();
  return {x:(event.clientX-r.left)*canvas.width/r.width,y:(event.clientY-r.top)*canvas.height/r.height};
 }
 function traceFace(face) {
  ctx.beginPath();
  face.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
  ctx.closePath();
 }
 // Hit-test actual visible geometry in canvas pixels, never a back-side feature.
 // An outside click remains a miss. A hit inside the special SECTION stays a face hit.
 const pointKey=p=>[p.world.x,p.world.y,p.world.z].join(',');
 function pick(p) {
  let inside=null;
  for(let j=polygons.length-1;j>=0;j--) {
   traceFace(polygons[j]);
   if(ctx.isPointInPath(p.x,p.y)){inside=polygons[j];break;}
  }
  // A tap on the painted outer outline can be just outside the filled path.
  // Keep only the normal 2-pixel stroke selectable; do not expand the clear margin.
  if(!inside){
   ctx.save();ctx.lineWidth=2;
   for(let j=polygons.length-1;j>=0;j--){
    traceFace(polygons[j]);
    if(ctx.isPointInStroke(p.x,p.y)){inside=polygons[j];break;}
   }
   ctx.restore();
  }
  if(!inside)return null;
  const faceHit={face:inside,n:inside.n};
  if(inside.name==='SECTION')return faceHit;
  let corner=null,edge=null;
  const seenCorners=new Set(),seenEdges=new Set();
  function closer(old,d2,z,key) {
   if(!old)return true;
   if(Math.abs(d2-old.d2)>1e-9)return d2<old.d2;
   if(Math.abs(z-old.z)>1e-9)return z>old.z;
   return key<old.key;
  }
  for(const face of polygons) {
   if(face.name==='SECTION')continue;
   for(let i=0;i<face.points.length;i++) {
    const a=face.points[i],b=face.points[(i+1)%face.points.length];
    const ka=pointKey(a),kb=pointKey(b);
    if(!seenCorners.has(ka)){
     seenCorners.add(ka);
     const d2=(a.x-p.x)**2+(a.y-p.y)**2;
     if(d2<15**2&&closer(corner,d2,a.z,ka))corner={corner:a,n:a.world,d2,z:a.z,key:ka};
    }
    const key=ka<kb?ka+';'+kb:kb+';'+ka;
    if(seenEdges.has(key))continue;
    seenEdges.add(key);
    const dx=b.x-a.x,dy=b.y-a.y,length2=dx*dx+dy*dy;
    if(length2<1e-12)continue;
    const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/length2));
    const d2=(p.x-a.x-t*dx)**2+(p.y-a.y-t*dy)**2,z=a.z+t*(b.z-a.z);
    if(d2<10**2&&closer(edge,d2,z,key))edge={edge:[a,b],n:a.world.clone().add(b.world),d2,z,key};
   }
  }
  return corner||edge||faceHit;
 }
 function highlight(hit) {
  ctx.save();
  ctx.strokeStyle='#1e639e';
  ctx.fillStyle='#2878ba';
  if(hit.corner) {
   ctx.beginPath();
   ctx.arc(hit.corner.x,hit.corner.y,9,0,Math.PI*2);
   ctx.fill();
   ctx.lineWidth=3;
   ctx.strokeStyle='#fff';
   ctx.stroke();
  } else if(hit.edge) {
   const [a,b]=hit.edge;
   ctx.beginPath();
   ctx.moveTo(a.x,a.y);
   ctx.lineTo(b.x,b.y);
   ctx.lineCap='round';
   ctx.lineWidth=7;
   ctx.stroke();
  } else {
   traceFace(hit.face);
   ctx.fillStyle=hit.face.name==='SECTION'?'#83badd':'#a7d3f5';
   ctx.fill();
   ctx.lineWidth=4;
   ctx.stroke();
  }
  ctx.restore();
 }
 function trackMouse(e) {
  hover=e.pointerType==='mouse'&&!e.buttons?canvasPoint(e):null;
 }
 canvas.onpointerenter=trackMouse;
 canvas.onpointerleave=()=>hover=null;
 canvas.onpointerdown=e=>{if(e.button!==0||down||e.pointerType==='touch'&&!e.isPrimary)return;hover=null;e.preventDefault();window.getSelection()?.removeAllRanges();stopMotion();onChange();transition=null;down={id:e.pointerId,x:e.clientX,y:e.clientY};moved=false;canvas.setPointerCapture(e.pointerId);};
 canvas.onpointermove=e=>{if(!down){trackMouse(e);return;}if(e.pointerId!==down.id)return;const dx=e.clientX-down.x,dy=e.clientY-down.y;if(Math.hypot(dx,dy)>(e.pointerType==='touch'?5:2))moved=true;if(moved){const c=getCamera(),q=new THREE.Quaternion().setFromEuler(new THREE.Euler(-dy*.0072,-dx*.0072,0,'YXZ'));c.quaternion.multiply(q);const d=c.position.distanceTo(controls.target);c.position.copy(V(0,0,d).applyQuaternion(c.quaternion).add(controls.target));c.up.copy(V(0,1,0).applyQuaternion(c.quaternion));down={id:e.pointerId,x:e.clientX,y:e.clientY};}};
 canvas.onpointerup=e=>{
  if(!down||e.pointerId!==down.id)return;
  if(!moved) {
   const hit=pick(canvasPoint(e));
   if(hit)aim(hit.n,tidyUps(hit),4); // Four times the original tap duration; keyboard keeps its original pace.
  }
  down=null;
  trackMouse(e);
 };
 const interrupt=e=>{if(e.target!==canvas)transition=null;};
 document.addEventListener('pointerdown',interrupt,true);
 document.addEventListener('click',interrupt,true); // keyboard-activated reset/projection controls
 document.addEventListener('wheel',interrupt,{capture:true,passive:true});
 canvas.oncontextmenu=e=>e.preventDefault();canvas.ondragstart=e=>e.preventDefault();canvas.onselectstart=e=>e.preventDefault();
 const cancel=()=>{down=null;hover=null;transition=null;};
 canvas.onpointercancel=e=>{if(down?.id===e.pointerId)cancel();};
 canvas.onlostpointercapture=e=>{if(down?.id===e.pointerId)cancel();};
 window.addEventListener('blur',cancel);
 // Explicit keyboard commands retain their published upright/reference views (including Home).
 canvas.onkeydown=e=>{
  if((e.key==='d'||e.key==='D')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&state.type!=='FCC'&&state.isClipping&&state.isDiagonalMode){
   e.preventDefault();aim(V(1,0,-1),[Y]);return;
  }
  const dirs={Home:V(1,1,1),ArrowUp:Y,ArrowDown:V(0,-1,0),ArrowLeft:V(-1,0,0),ArrowRight:X,Enter:Z};
  if(dirs[e.key]){
   e.preventDefault();
   const up=e.key==='Home'||e.key==='ArrowUp'?V(0,0,-1):e.key==='ArrowDown'?Z:Y;
   aim(dirs[e.key],[up]);
  }
 };
 return function update(){
  canvas.hidden=state.stereoMode!=='off';if(canvas.hidden){cancel();return;}
  const size=matchMedia('(pointer:coarse)').matches?105.6:86.4;canvas.style.width=canvas.style.height=size+'px';
  if(canvas.width!==192){canvas.width=canvas.height=192;}
  const c=getCamera();
  if(transition&&transition.camera!==c)transition=null;
  if(transition){
   const {start,end,t:started,duration,distance}=transition;
   const t=duration?Math.min(1,Math.max(0,(performance.now()-started)/duration)):1;
   c.quaternion.slerpQuaternions(start,end,t*t*(3-2*t));
   c.position.copy(V(0,0,distance).applyQuaternion(c.quaternion).add(controls.target));
   c.up.copy(Y).applyQuaternion(c.quaternion);
   if(t===1)transition=null;
  }
  const inv=c.quaternion.clone().invert();polygons=faces().map(([name,n,vs])=>({name,n,normal:n.clone().applyQuaternion(inv),points:vs.map(world=>{const p=world.clone().applyQuaternion(inv);return{x:96+p.x*44,y:96-p.y*44,z:p.z,world};})})).filter(f=>f.normal.z>0.001).sort((a,b)=>a.normal.z-b.normal.z);
  ctx.clearRect(0,0,192,192);
  for(const f of polygons) {
   traceFace(f);
   ctx.fillStyle=f.name==='SECTION'?'#b4d6ee':'#e2eff9';
   ctx.fill();
   ctx.strokeStyle='#406b96';
   ctx.lineWidth=hover?3:2;
   ctx.stroke();
  }
  const hit=hover&&!down&&!transition&&pick(hover);
  if(hit)highlight(hit);
  const cursor=down?'grabbing':hit?'pointer':'grab';
  if(canvas.style.cursor!==cursor)canvas.style.cursor=cursor;
 };
}
