// Выход из машины на трёх местах: гостиница, магазинчик, улица. node qa/stop.mjs [--quality=3] [--size=1280x720] [--scene=hotel] [--n=2]
// Останавливаемся по-настоящему, пока не попадём на нужное место; снимок снаружи и после возвращения. Снимки qa/shots/stop-*.png.
import { chromium } from 'playwright-core';
import { bundle } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d,
  [w, h] = arg('size', '1280x720').split('x').map(Number),
  q = arg('quality', '3'),
  built = await bundle(),
  free = await slot(),
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let bad = 0;
try {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('pageerror', e => (bad++, console.log('ОШИБКА', e.message)));
  await attach(p, built);
  await p.goto(`http://qa.local/?qa&seed=${arg('seed', 7)}&quality=${q}&weather=${arg('weather', 'rain')}`);
  await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 });
  await p.evaluate(() => ['intro', 'hud'].forEach(id => (document.getElementById(id).style.display = 'none')));
  for (const scene of arg('scene', 'street,hotel,konbini').split(','))
    for (let i = 0; i < +arg('n', 1); i++) {
      const r = await p.evaluate(async scene => {
        const P = __drive,
          { ctx } = P,
          sim = ctx.sim,
          run = (f, max) => {
            let n = 0;
            while (!f() && n++ < max * 60) sim.step();
            return n / 60;
          };
        let tries = 0,
          sec = 0;
        do {
          sim.command({ do: 'go' });
          run(() => sim.car.mode === 'drive', 20);
          run(() => false, 7);
          sim.command({ do: 'stop' });
          sec = run(() => sim.car.speed < 0.01, 30); // стоит; ручник ещё через секунду
          run(() => sim.car.mode === 'parked', 5);
        } while (sim.car.stop?.scene !== scene && ++tries < 250);
        P.skip(0.05);
        P.step(1 / 30, 20);
        P.ui.started = true;
        P.ui.hooks.out();
        await new Promise(r => setTimeout(r, 60));
        P.step(1 / 30, 45);
        return { ok: ctx.env.outside > 0.5, got: sim.car.stop?.scene, tries, sec: +sec.toFixed(1), district: sim.car.district, tris: P.step(1 / 30).tris };
      }, scene);
      if (!r.ok || r.got !== scene || r.sec > 15) bad++;
      await p.screenshot({ path: `qa/shots/stop-${scene}${i || ''}${arg('tag', '')}.png` });
      const back = await p.evaluate(async () => {
        const P = __drive;
        P.ui.hooks.out();
        await new Promise(r => setTimeout(r, 60));
        P.step(1 / 30, 10);
        P.ui.hooks.toggle();
        await new Promise(r => setTimeout(r, 30));
        for (let i = 0; i < 12 * 30; i++) P.tick(1 / 30);
        P.step();
        return P.ctx.env.outside < 0.5 && P.ctx.car.speed > 2;
      });
      if (!back) bad++;
      console.log(scene, JSON.stringify(r), back ? 'вернулись и поехали' : 'НЕ ПОЕХАЛИ');
    }
} finally {
  await b.close();
  free();
}
console.log(bad ? `плохо: ${bad}` : 'всё хорошо');
process.exit(bad ? 1 : 0);
