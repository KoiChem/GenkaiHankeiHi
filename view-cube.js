'use strict';
function createViewCube({THREE,getCamera,controls,state,stopMotion,onChange}) {
 const canvas=document.createElement('canvas');canvas.id='view-cube';canvas.setAttribute('aria-label','視点調整：ドラッグで回転、面・辺・角を選択。矢印キーで上下左右、Enterで正面。対角断面中はDキーで断面正面');canvas.tabIndex=0;
 Object.assign(canvas.style,{position:'fixed',left:'max(8px, env(safe-area-inset-left))',top:'max(8px, env(safe-area-inset-top))',width:'86.4px',height:'86.4px',zIndex:20,touchAction:'none',userSelect:'none',webkitUserSelect:'none',webkitTouchCallout:'none',webkitTapHighlightColor:'transparent',cursor:'grab'});document.body.append(canvas);
 if(matchMedia('(pointer:coarse)').matches && Math.min(screen.width,screen.height)<600) canvas.style.top='calc(env(safe-area-inset-top, 0px) - 10px)';
 const ctx=canvas.getContext('2d'),V=(x,y,z)=>new THREE.Vector3(x,y,z);let polygons=[],down=null,moved=false,transition=null,hover=null;
 const faces=()=> state.type!=='FCC'&&state.isClipping&&state.isDiagonalMode ? [
 ['TOP',V(0,1,0),[V(-1,1,-1),V(-1,1,1),V(1,1,1)]],['BOTTOM',V(0,-1,0),[V(-1,-1,-1),V(1,-1,1),V(-1,-1,1)]],['LEFT',V(-1,0,0),[V(-1,-1,-1),V(-1,-1,1),V(-1,1,1),V(-1,1,-1)]],['FRONT',V(0,0,1),[V(-1,-1,1),V(1,-1,1),V(1,1,1),V(-1,1,1)]],['SECTION',V(1,0,-1).normalize(),[V(-1,-1,-1),V(-1,1,-1),V(1,1,1),V(1,-1,1)]]
 ] : [['FRONT',V(0,0,1)],['BACK',V(0,0,-1)],['RIGHT',V(1,0,0)],['LEFT',V(-1,0,0)],['TOP',V(0,1,0)],['BOTTOM',V(0,-1,0)]].map(([name,n])=>{const u=Math.abs(n.y)===1?V(1,0,0):V(0,1,0),v=new THREE.Vector3().crossVectors(n,u);return[name,n,[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>n.clone().addScaledVector(u,a).addScaledVector(v,b))];});
 function aim(n){stopMotion();onChange();const c=getCamera(),end=c.clone();end.position.copy(controls.target).add(n.clone().normalize());end.up.copy(Math.abs(n.y)>.99?V(0,0,n.y>0?-1:1):V(0,1,0));end.lookAt(controls.target);transition={start:c.quaternion.clone(),end:end.quaternion.clone(),t:performance.now(),distance:c.position.distanceTo(controls.target)};}
 function canvasPoint(event) {
  const r=canvas.getBoundingClientRect();
  return {x:(event.clientX-r.left)*canvas.width/r.width,y:(event.clientY-r.top)*canvas.height/r.height};
 }
 function traceFace(face) {
  ctx.beginPath();
  face.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
  ctx.closePath();
 }
 // Hover and click use the same visible geometry and the original snap thresholds.
 function pick(p) {
  for(let j=polygons.length-1;j>=0;j--) {
   const face=polygons[j],points=face.points;
   traceFace(face);
   if(!ctx.isPointInPath(p.x,p.y))continue;
   if(face.name!=='SECTION') {
    const corner=points.find(v=>Math.hypot(v.x-p.x,v.y-p.y)<15);
    if(corner)return {corner,n:corner.world};
    for(let i=0;i<points.length;i++) {
     const a=points[i],b=points[(i+1)%points.length],dx=b.x-a.x,dy=b.y-a.y;
     const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));
     if(Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy)<10)return {edge:[a,b],n:a.world.clone().add(b.world)};
    }
   }
   return {face,n:face.n};
  }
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
 canvas.onpointerdown=e=>{if(e.button!==0)return;hover=null;e.preventDefault();window.getSelection()?.removeAllRanges();stopMotion();onChange();transition=null;down={x:e.clientX,y:e.clientY};moved=false;canvas.setPointerCapture(e.pointerId);};
 canvas.onpointermove=e=>{if(!down){trackMouse(e);return;}const dx=e.clientX-down.x,dy=e.clientY-down.y;if(Math.hypot(dx,dy)>2)moved=true;if(moved){const c=getCamera(),q=new THREE.Quaternion().setFromEuler(new THREE.Euler(-dy*.0072,-dx*.0072,0,'YXZ'));c.quaternion.multiply(q);const d=c.position.distanceTo(controls.target);c.position.copy(V(0,0,d).applyQuaternion(c.quaternion).add(controls.target));c.up.copy(V(0,1,0).applyQuaternion(c.quaternion));down={x:e.clientX,y:e.clientY};}};
 canvas.onpointerup=e=>{
  if(down&&!moved) {
   const hit=pick(canvasPoint(e));
   if(hit)aim(hit.n);
  }
  down=null;
  trackMouse(e);
 };
 document.addEventListener('pointerdown',e=>{if(e.target!==canvas)transition=null;},true);
 canvas.oncontextmenu=e=>e.preventDefault();canvas.ondragstart=e=>e.preventDefault();canvas.onselectstart=e=>e.preventDefault();
 const cancel=()=>{down=null;hover=null;};
 canvas.onpointercancel=cancel;
 canvas.onlostpointercapture=()=>{if(down)cancel();};
 window.addEventListener('blur',cancel);
 canvas.onkeydown=e=>{if((e.key==='d'||e.key==='D')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&state.type!=='FCC'&&state.isClipping&&state.isDiagonalMode){e.preventDefault();aim(V(1,0,-1));return;}const dirs={Home:V(1,1,1),ArrowUp:V(0,1,0),ArrowDown:V(0,-1,0),ArrowLeft:V(-1,0,0),ArrowRight:V(1,0,0),Enter:V(0,0,1)};if(dirs[e.key]){e.preventDefault();aim(dirs[e.key]);}};
 return function update(){canvas.hidden=state.stereoMode!=='off';if(canvas.hidden){transition=null;cancel();return;}const size=matchMedia('(pointer:coarse)').matches?105.6:86.4;canvas.style.width=canvas.style.height=size+'px';if(canvas.width!==192){canvas.width=canvas.height=192;}const c=getCamera();if(transition){const t=Math.min(1,(performance.now()-transition.t)/220);c.quaternion.slerpQuaternions(transition.start,transition.end,1-(1-t)**3);c.position.copy(V(0,0,transition.distance).applyQuaternion(c.quaternion).add(controls.target));c.up.copy(V(0,1,0).applyQuaternion(c.quaternion));if(t===1)transition=null;}const inv=c.quaternion.clone().invert();polygons=faces().map(([name,n,vs])=>({name,n,normal:n.clone().applyQuaternion(inv),points:vs.map(world=>{const p=world.clone().applyQuaternion(inv);return{x:96+p.x*44,y:96-p.y*44,z:p.z,world};})})).filter(f=>f.normal.z>0.001).sort((a,b)=>a.normal.z-b.normal.z);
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
