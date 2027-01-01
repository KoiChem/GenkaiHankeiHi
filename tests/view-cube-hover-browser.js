async page => {
 const passed = [];
 const check = (ok, name) => { if (!ok) throw Error(name); passed.push(name); };
 await page.addInitScript(() => {
  document.addEventListener('DOMContentLoaded', () => {
   const create = window.createViewCube;
   window.createViewCube = options => {
    window.cubePose = () => options.getCamera().position.clone().sub(options.controls.target).normalize().toArray();
    return create(options);
   };
  });
 });
 await page.goto(page.__fccUrl || 'http://127.0.0.1:8765/');
 const cube = page.locator('#view-cube');
 await cube.focus();
 const rect = await cube.boundingBox(), cx = rect.x + rect.width / 2, cy = rect.y + rect.height / 2;
 const settle = () => page.waitForTimeout(1750);
 const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
 const move = async (x, y) => { await page.mouse.move(cx + x, cy + y); await frame(); };
 const pose = () => page.evaluate(() => window.cubePose());
 const aligned = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0) / Math.hypot(...b) > .99999;
 // Sample the canvas itself, not the cursor or an implementation-only hover flag.
 const samples = () => cube.evaluate(el => {
  const ctx = el.getContext('2d');
  return [[96,96],[140,96],[140,140],[52,96]].map(([x,y]) =>
   Array.from(ctx.getImageData(x,y,1,1).data).join(','));
 });
 const front = async () => { await move(110,110); await cube.press('Enter'); await settle(); };
 await front();
 const idle = await samples();
 await move(24,0);
 const nearby = await samples();
 for (const [name,x,y,index,n] of [['face',0,0,0,[0,0,1]],['edge',17,0,1,[1,0,1]],['corner',17,17,2,[1,-1,1]]]) {
  await move(x,y);
  const hover = await samples();
  check(hover[index] !== nearby[index] && (index === 0 || hover[0] === idle[0]), name + ' gets a distinct highlight');
  check(aligned(await pose(), [0,0,1]), name + ' hover does not move camera');
  await page.mouse.click(cx+x, cy+y); await settle();
  check(aligned(await pose(), n), name + ' click snaps to the highlighted direction');
  await front();
 }
 await move(17,17); await move(110,110);
 check(JSON.stringify(await samples()) === JSON.stringify(idle), 'leave clears cue');
 await move(24,0); await page.mouse.click(cx+24,cy); await settle();
 check(aligned(await pose(), [0,0,1]) && (await samples())[0] === idle[0], 'transparent margin is not a snap target');
 await page.locator('#toggle-diagonal').click();
 await cube.press('d'); await settle();
 await move(110,110); const section = await samples();
 await move(25,16);
 check((await samples())[0] !== section[0], 'diagonal SECTION highlights as one face near its corner');
 await page.mouse.click(cx+25,cy+16); await settle();
 check(aligned(await pose(), [1,0,-1]), 'SECTION still selects the exact section normal');
 await page.locator('#btn-stereo').click();
 await frame();
 check(await cube.isHidden(), 'stereo hides cube');
 return {checks:passed.length,passed};
}
