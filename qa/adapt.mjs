// Полная графика сама снижается на медленной видеокарте и не трогается на быстрой; ручной выбор запоминается. node qa/adapt.mjs
// Время кадра подставляем сами: ответ не зависит от загрузки этой машины.
import { chromium } from 'playwright-core';
import { attach, slot } from '../tools/page.mjs';
import { bundle } from '../tools/bundle.mjs';
const built = await bundle({}),
  free = await slot(),
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let bad = 0;
const check = (ok, t) => {
    if (!ok) bad++;
    console.log(ok ? '✓' : '✗', t);
  },
  open = async opts => {
    const c = await b.newContext(opts),
      p = await c.newPage();
    p.on('pageerror', e => check(false, 'ошибка ' + e.message));
    await attach(p, built);
    await p.goto('http://qa.local/?qa');
    await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 });
    return { p };
  };
async function kind(name, level, opts) {
  const { p } = await open(opts);
  const r = await p.evaluate(() => {
    const { stage, ctx, step } = __drive,
      q = ctx.quality,
      feed = (ms, sec, stop) => {
        let t = 0;
        for (; t < sec && !stop?.(); t += ms / 1000) stage.adapt(ms, ms / 1000, 16.7);
        return t;
      },
      out = { level: q.level, full: step(1 / 60, 3), w: stage.size.w, fx: q.fx };
    feed(12, 40);
    out.fast = q.fx === out.fx && stage.scale === 1;
    out.sec = feed(40, 60, () => q.fx === 0 && stage.scale < 1);
    feed(40, 60);
    out.low = stage.scale;
    out.off = step(1 / 60, 3);
    out.w2 = stage.size.w;
    feed(12, 300);
    out.back = stage.scale;
    return out;
  });
  check(r.level === level, `${name}: сразу уровень ${r.level}`);
  check(r.fast, `${name}: при 12 мс на кадр ничего не снижается`);
  check(r.sec <= 10, `${name}: при 40 мс тяжёлое убрано и точек меньше через ${r.sec.toFixed(1)} с`);
  check(r.low >= 0.59 && r.w2 < r.w, `${name}: точек по ширине ${r.w} → ${r.w2}, не меньше 60 %`);
  check(r.off.programs <= r.full.programs, `${name}: шейдеры не пересобираются: ${r.full.programs} → ${r.off.programs}`);
  check(r.back === 1, `${name}: когда стало легко, точки вернулись`);
  // выбор в меню переживает перезагрузку
  await p.evaluate(() => {
    document.getElementById('go').click();
    document.querySelector('.panel .play')?.click();
    document.getElementById('bMenu').click();
    const s = [...document.querySelectorAll('.menu select')].find(q => [...q.options].some(o => /телефон/.test(o.text)));
    s.value = '2';
    s.dispatchEvent(new Event('change'));
  });
  await p.reload();
  await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 });
  check((await p.evaluate(() => __drive.ctx.quality.level)) === 2, `${name}: выбор графики в меню запомнился`);
}
try {
  await Promise.all([
    kind('компьютер', 3, { viewport: { width: 1920, height: 1080 } }),
    kind('телефон', 1, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }),
  ]);
} finally {
  await b.close();
  free();
}
console.log(bad ? `плохо: ${bad}` : 'всё хорошо');
process.exit(bad ? 1 : 0);
