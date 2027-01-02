// Integration with the real ion touch/button cycle, the range controls, and rendered materials.
async page => {
 const passed=[],assert=(ok,label,detail='')=>{if(!ok)throw Error(label+': '+detail);passed.push(label);};
 await page.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
  document.addEventListener('pointerdown',e=>{window.opacityPointer=e.pointerType;},true);
  const make=window.createFCCView;
  window.createFCCView=opts=>{
   window.opacityView=opts;
   const render=opts.renderer.render.bind(opts.renderer);
   opts.renderer.render=(s,c)=>{if(s.children.some(g=>g.children.some(m=>m.userData.ionSiteId)))window.opacityIonScene=s;return render(s,c);};
   return make(opts);
  };
 }));
 await page.goto(page.__fccUrl||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>window.opacityView&&window.opacityIonScene);
 const button=selector=>page.locator(selector).evaluate(el=>el.click());
 const cycle=()=>button('#ion-guide-cycle'), guide=page.locator('#ion-guide-cycle');
 const type=t=>button('[data-type="'+t+'"]'), input=(s,v)=>page.locator('#opacity-'+s+'-slider').evaluate((el,value)=>{
  el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));
 },String(v));
 const state=async(label,stage,p,m)=>{
  const got=await page.evaluate(()=>({
   stage:STATE.auxLinesState,
   pair:[STATE.opacityP,STATE.opacityM],
   sliders:['p','m'].map(k=>{const e=document.getElementById('opacity-'+k+'-slider');return [+e.value,document.getElementById('opacity-'+k+'-display').textContent,e.disabled];}),
   guide:document.getElementById('ion-guide-cycle').textContent
  }));
  const exp={stage,pair:[p,m],sliders:[p,m].map(v=>[v,Math.round(v*100)+'%',false]),guide:'補助線：'+['なし','枠','枠＋対角線'][stage]};
  assert(JSON.stringify(got)===JSON.stringify(exp),label,JSON.stringify(got));
 };
 const material=()=>page.evaluate(()=>[CONFIG.colors.cation,CONFIG.colors.anion].map(color=>{
  const meshes=[];opacityIonScene.traverse(m=>{if(m.geometry?.type==='SphereGeometry'&&m.material?.color.getHex()===color)meshes.push(m.material.opacity);});
  return [...new Set(meshes)];
 }));
 const touch=await page.evaluate(()=>matchMedia('(pointer:coarse)').matches);
 const assertPointer=async label=>assert(await page.evaluate(()=>window.opacityPointer)===(touch?'touch':'mouse'),label);
 const panel=async open=>{
  const closed=await page.locator('#ui-panel').evaluate(e=>e.classList.contains('hidden'));
  if(closed===open){await page.locator('#toggle-panel-btn').click();await page.waitForTimeout(430);}
 };
 await state('initial values',0,.7,.6);
 await button('#toggle-diagonal');await state('section alone is unrelated',0,.7,.6);await button('#toggle-diagonal');
 await panel(true);await guide.press('Enter');await state('frame only does not override',1,.7,.6);
 await panel(false);
 const point=await page.evaluate(()=>{
  const cam=opacityView.views.camera(opacityView.getCamera(),innerWidth,innerHeight),spots=[];
  opacityIonScene.traverse(m=>{
   if(m.geometry?.type!=='SphereGeometry'||!m.visible)return;
   const p=m.getWorldPosition(new THREE.Vector3()).project(cam),x=(p.x+1)*innerWidth/2,y=(1-p.y)*innerHeight/2;
   if(document.elementFromPoint(x,y)===opacityView.renderer.domElement)spots.push({x,y,d:p.x*p.x+p.y*p.y});
  });return spots.sort((a,b)=>a.d-b.d)[0];
 });
 assert(!!point,'unobstructed ion available');
 if(touch)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
 await page.waitForFunction(()=>STATE.auxLinesState===2);
 await assertPointer('genuine native pointer on visible ion');
 await state('visible ion tap starts both channels at 100%',2,1,1);
 assert(JSON.stringify(await material())==='[[1],[1]]','both rendered ion materials are opaque');
 await input('p',1);await cycle();await state('unchanged input restores each exact starting value',0,.7,.6);
 await cycle();await cycle();await input('p',.4);
 await button('#grid-mode-group [data-mode="1"]');await button('#toggle-diagonal');await button('#btn-reset-pos');await type('CsCl');
 await state('same diagonal session through rebuild, section, camera reset and ionic model switch',2,.4,1);
 assert(JSON.stringify(await material())==='[[0.4],[1]]','under guides the rendered opacities follow separate sliders');
 await cycle();await state('only the edited channel survives',0,.4,.6);
 await cycle();await cycle();await panel(true);
 await page.locator('#opacity-m-slider').press('ArrowLeft');await state('keyboard range adjustment',2,1,.99);
 await page.locator('#opacity-m-slider').press('ArrowRight');await cycle();await state('edited back to 100 is still intentional',0,.4,1);
 await cycle();await cycle();await input('p',.51);await input('m',.29);await cycle();
 await state('both intentionally changed values survive together',0,.51,.29);
 await input('p',0);await input('m',0);await cycle();await cycle();await state('fallback button from an all-invisible model',2,1,1);
 await cycle();await state('two zero baselines restored',0,0,0);await input('p',.55);await input('m',.24);
 await cycle();await cycle();
 const range=page.locator('#opacity-p-slider');await range.scrollIntoViewIfNeeded();const r=await range.boundingBox(),x=r.x+r.width*.45,y=r.y+r.height/2;
 if(touch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
 await assertPointer('genuine native pointer on range');
 const manual=await range.evaluate(e=>+e.value);
 assert(manual>0&&manual<1,'native slider input while diagonals visible');
 await type('FCC');await state('leaving ionic model settles both channels',2,manual,.24);
 const fcc=page.locator('#fcc-atom-opacity');assert(await fcc.inputValue()==='0.85','FCC opacity unaffected');
 await fcc.evaluate(el=>{el.value='.36';el.dispatchEvent(new Event('input',{bubbles:true}));});
 await type('ZnS');await state('returning to a visible diagonal starts a fresh session',2,1,1);
 await cycle();await state('fresh session cannot resurrect stale values',0,manual,.24);
 await type('FCC');assert(await fcc.inputValue()==='0.36','FCC manual change persisted independently');
 return {checks:passed.length,touch,passed};
}
