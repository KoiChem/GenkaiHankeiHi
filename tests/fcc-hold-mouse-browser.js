async page => {
    const failures = [], results = [];
    const check = (ok, name) => { results.push(name); if (!ok) failures.push(name); };
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
        const make = window.createFCCView;
        window.createFCCView = options => {
            window.__hold = options;
            return make(options);
        };
    }));
    await page.setViewportSize({width:1280, height:800});
    await page.goto('http://127.0.0.1:8765/');
    await page.waitForFunction(() => window.__hold);
    const pose = () => page.evaluate(() => __hold.getCamera().quaternion.toArray());
    const same = (a,b) => Math.abs(a.reduce((s,x,i) => s+x*b[i],0)) > 1-1e-9;
    const mouse = page.mouse;
    for (const type of ['NaCl','FCC']) {
        await page.evaluate(type => {
            document.querySelector('#crystal-type-group button[data-type="'+type+'"]').click();
            document.querySelector('#btn-reset-pos').click();
            if (!document.querySelector('#ui-panel').classList.contains('hidden')) document.querySelector('#toggle-panel-btn').click();
        },type);
        await page.waitForTimeout(450);
        const {x,y} = await page.evaluate(() => {
            const a = STATE.type === 'FCC' ? 3 : STATE.savedFixedA;
            const cam = __hold.views.camera(__hold.getCamera(),innerWidth,innerHeight);
            const v = new THREE.Vector3(a,a/2,a/2).project(cam);
            return {x:Math.round((v.x+1)*innerWidth/2),y:Math.round((1-v.y)*innerHeight/2)};
        });
        const hidden = () => page.locator(type==='FCC'?'#fcc-restore':'#ion-restore').isEnabled();
        for (const distance of [65, 0]) {
            await mouse.move(x,y);
            const start = await pose();
            await mouse.down();
            await mouse.move(x+3,y);
            await page.waitForTimeout(600);
            check(await page.evaluate(() => !__hold.controls.enabled),type+' hold is active');
            check(same(start,await pose()),type+' 3px jitter does not start rotation');
            await mouse.move(x+65,y);
            await page.waitForTimeout(90);
            check(same(start,await pose()) && !(await hidden()),type+' swipe holds pose and keeps atom until release');
            if (!distance) await mouse.move(x,y);
            await mouse.up();
            check((await hidden()) === !!distance,type+' commit only on distant release');
            const end = await pose();
            await mouse.move(x+150,y);
            await page.waitForTimeout(100);
            check(same(end,await pose()),type+' released mouse cannot rotate after '+(distance?'hide':'return'));
            if (distance) {
                await mouse.dblclick(x,y);
                await page.waitForTimeout(350);
                check(!(await hidden()), type+' double click restores same atom');
            }
        }
        await mouse.move(x,y);
        const start = await pose();
        await mouse.down();
        await mouse.move(x+14,y);
        await page.waitForTimeout(90);
        check(!same(start,await pose()),type+' fresh drag rotates without waiting for the hold');
        await mouse.up();
    }
    if (failures.length) throw Error(failures.join('; '));
    return {checks:results.length,results};
}
