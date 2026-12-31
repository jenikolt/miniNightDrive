// Игра глазами игрока на готовой сборке: старт, музыка, поворот кнопкой, перемотка, остановка, меню; компьютер и телефон.
// node tools/build.mjs && node qa/play.mjs [--live=https://…/]. Снимки qa/shots/play-*.png.
import { chromium } from 'playwright-core';
import { serve } from '../tools/serve.mjs';
const live = process.argv.find(a => a.startsWith('--live='))?.slice(7),
  s = live ? null : await serve(),
  url = live ?? `http://127.0.0.1:${s.address().port}/`;
let bad = 0;
const only = process.argv.find(a => a.startsWith('--only='))?.slice(7);
const SIZES = [
  ['pc', { viewport: { width: 1280, height: 720 } }],
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }],
];
async function run([name, opts]) {
  if (only && only !== name) return [];
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=user-gesture-required'] }),
    c = await b.newContext(opts),
    p = await c.newPage(),
    errs = [],
    out = [],
    check = (n, ok, x = '') => (out.push(`${ok ? '✓' : '✗'} ${name}: ${n} ${x}`), ok || bad++),
    press = sel => (opts.hasTouch ? p.tap(sel) : p.click(sel)),
    get = f => p.evaluate(f),
    until = async (f, sec) => {
      const t = Date.now();
      while (Date.now() - t < sec * 1000) {
        if (await get(f)) return (Date.now() - t) / 1000;
        await p.waitForTimeout(150);
      }
      return null;
    };
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  p.on('response', r => r.status() >= 400 && errs.push(r.status() + ' ' + r.url()));
  const t0 = Date.now();
  await p.goto(url);
  await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
  check('загрузка', true, ((Date.now() - t0) / 1000).toFixed(1) + ' с');
  await p.screenshot({ path: `qa/shots/play-${name}-title.png` });
  await get(() => {
    const { ctx } = window.__drive;
    window.__songs = [];
    ctx.events.on('song', v => window.__songs.push(v.title));
  });
  await press('#go');
  if (await p.locator('.panel').count()) {
    // первый запуск: сначала показывают управление
    await p.screenshot({ path: `qa/shots/play-${name}-help.png` });
    await press('.panel .play');
  }
  const song = await until(() => window.__songs.length > 0, 25);
  check('первая песня', song !== null, song === null ? '' : `через ${song.toFixed(1)} с: ` + (await get(() => window.__songs[0])));
  check('машина поехала', (await until(() => window.__drive.ctx.car.speed > 3, 20)) !== null);
  await p.screenshot({ path: `qa/shots/play-${name}-go.png` });
  const wake = () => (opts.hasTouch ? p.touchscreen.tap(195, 330) : p.mouse.move(300 + Math.random() * 90, 320)).then(() => p.waitForTimeout(500)); // кнопки спрятались: касание или мышь их возвращает
  await wake();
  await get(() => window.__drive.ctx.events.on('turn', v => (window.__turn = v)));
  if (opts.hasTouch) {
    const cdp = await c.newCDPSession(p),
      at = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 330 }] });
    await at('touchStart', 260);
    for (let x = 240; x >= 140; x -= 20) await at('touchMove', x);
    await at('touchEnd');
  } else await press('[data-turn=left]');
  check('ответ на поворот', !!(await until(() => document.getElementById('answer').classList.contains('on'), 2)), await p.textContent('#answer'));
  const turned = await until(() => Math.abs(window.__drive.ctx.car.steer) > 1.5, 60);
  check('повернули', turned !== null, turned === null ? '' : `через ${turned.toFixed(0)} с, руль ${(await get(() => window.__drive.ctx.car.steer)).toFixed(1)}`);
  await p.screenshot({ path: `qa/shots/play-${name}-turn.png` });
  await wake();
  await press('#bStop');
  const stop = await until(() => window.__drive.ctx.car.mode === 'parked', 20);
  check('встали', stop !== null && stop <= 15.5, stop === null ? '' : stop.toFixed(1) + ' с');
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `qa/shots/play-${name}-parked.png` });
  await wake();
  await press('#bStop');
  check('поехали снова', (await until(() => window.__drive.ctx.car.speed > 3, 15)) !== null);
  const f = await get(
    () =>
      new Promise(ok => {
        const t = [];
        let last = performance.now();
        const step = n => (t.push(n - last), (last = n), t.length < 240 ? requestAnimationFrame(step) : ok(t.slice(5).sort((a, b) => a - b)));
        requestAnimationFrame(step);
      }),
  );
  check('кадры', true, `медиана ${f[f.length >> 1].toFixed(1)} мс, худший ${f.at(-1).toFixed(0)} мс, качество ${await get(() => window.__drive.ctx.quality.level)}`);
  check('без ошибок', !errs.length, [...new Set(errs)].slice(0, 5).join(' | '));
  await b.close();
  return out;
}
for (const o of await Promise.all(SIZES.map(run))) console.log(o.join('\n'));
s?.close();
console.log(bad ? `плохо: ${bad}` : 'всё хорошо');
process.exit(bad ? 1 : 0);
