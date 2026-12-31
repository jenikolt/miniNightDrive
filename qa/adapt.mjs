// Полная графика сама снижается на медленной видеокарте и не трогается на быстрой; в меню два вида графики; выбор запоминается.
// node qa/adapt.mjs. Время кадра подставляем сами: ответ не зависит от загрузки этой машины.
import { chromium } from 'playwright-core';
import { attach, slot } from '../tools/page.mjs';
import { bundle } from '../tools/bundle.mjs';
const built = await bundle({}),
  free = await slot(),
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let bad = 0;
const check = (ok, t) => {
  if (!ok) bad++;
  console.log(ok ? '  да ' : '  НЕТ', t);
};
try {
  for (const dpr of [1, 2]) {
    const c = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: dpr }),
      p = await c.newPage();
    p.on('pageerror', e => check(false, 'ошибка ' + e.message));
    p.on('console', m => m.type() === 'error' && check(false, 'консоль: ' + m.text().slice(0, 200)));
    await attach(p, built);
    await p.goto('http://qa.local/?qa');
    await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 });
    const r = await p.evaluate(async () => {
      const H = __drive,
        q = H.ctx.quality,
        pr = () => H.stage.renderer.getPixelRatio(),
        feed = (ms, sec, stop) => {
          let t = 0;
          for (; t < sec && !stop?.(); t += ms / 1000) H.stage.adapt(ms, ms / 1000);
          return t;
        },
        out = { level: q.level, fx: q.fx };
      await H.ctx.rig.go('street', { instant: true });
      H.night(1);
      out.full = H.step(1 / 60, 3);
      const p0 = pr();
      feed(12, 40);
      out.fast = q.fx === 1 && pr() === p0;
      out.sec = feed(40, 60, () => q.fx === 0);
      out.off = H.step(1 / 60, 3);
      return out;
    });
    const at = `плотность ${dpr}: `;
    check(r.level === 3 && r.fx === 1, at + 'на компьютере сразу полная графика');
    check(r.fast, at + 'при 12 мс на кадр ничего не снижается');
    check(r.sec <= 10, at + `при 40 мс тяжёлые приёмы выключены через ${r.sec.toFixed(1)} с`);
    check(r.off.programs <= r.full.programs, at + `шейдеры не пересобираются: ${r.full.programs} → ${r.off.programs}; вызовов ${r.full.calls} → ${r.off.calls}`);
    if (dpr === 1) {
      await p.evaluate(() => document.getElementById('bMenu').click());
      console.log('   меню:', await p.evaluate(() => [...document.querySelectorAll('optgroup')].map(o => `${o.label}: ${[...o.children].map(e => e.textContent)}`).join(' | ')));
      check(await p.evaluate(() => document.querySelectorAll('optgroup').length === 2), 'в меню два вида графики');
    }
    await c.close();
  }
} finally {
  await b.close();
  free();
}
process.exitCode = bad ? 1 : 0;
