// Полчаса езды ускоренно: рывки стройки, рост памяти и числа объектов, появления в видимой зоне. node qa/long.mjs [--min=30] [--seeds=7,21] [--quality=3]
// Каждое зерно — своя страница, идут одновременно. Время такта — процессор без видеокарты; кадр рисуем раз в 10 с, чтобы отдать геометрию видеокарте.
import { chromium } from 'playwright-core';
import { attach, slot } from '../tools/page.mjs';
import { bundle } from '../tools/bundle.mjs';
const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d,
  min = +arg('min', 30),
  built = await bundle({}),
  free = await slot(),
  b = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--js-flags=--expose-gc', '--enable-precise-memory-info'],
  });
let bad = 0;
const check = (ok, t) => {
  if (!ok) bad++;
  console.log(ok ? '✓' : '✗', t);
};
async function ride(seed) {
  const p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage(),
    errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 200)));
  await attach(p, built);
  await p.goto(`http://qa.local/?qa&seed=${seed}&quality=${arg('quality', 3)}`);
  await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 });
  const r = await p.evaluate(async min => {
    const P = __drive,
      { ctx } = P,
      DT = 1 / 20,
      ms = [],
      marks = [],
      turns = ['left', 'right', 'straight', 'back', 'left', 'right', 'straight'],
      objects = () => {
        let n = 0;
        ctx.scene.traverse(() => n++);
        ctx.cabin.traverse(() => n++);
        return n;
      },
      mark = i => {
        const s = P.step(1 / 60);
        globalThis.gc?.();
        marks.push({ min: +((i * DT) / 60).toFixed(0), mb: Math.round(performance.memory.usedJSHeapSize / 1e6), geo: s.geo, tex: s.tex, prog: s.programs, obj: objects(), blocks: ctx.sim.city.blocks.size });
      },
      N = (min * 60) / DT,
      slow = [];
    for (let i = 0; i < 400; i++) P.tick(DT); // разогрев
    for (let i = 0; i < N; i++) {
      if (i % 900 === 0) P.turn(turns[(i / 900) % turns.length]);
      const t = performance.now();
      P.tick(DT);
      const d = performance.now() - t;
      ms.push(d);
      if (d > 20) slow.push([Math.round(i * DT), Math.round(d)]);
      if (i % 200 === 0) {
        P.step(1 / 60);
        await new Promise(r => setTimeout(r));
      }
      if (i % (N / 6) === 0) mark(i);
    }
    mark(N);
    ms.sort((a, b) => a - b);
    return { km: +(ctx.car.odo / 1000).toFixed(1), p50: ms[N >> 1], p99: ms[Math.floor(N * 0.99)], max: ms.at(-1), slow, marks, pops: ctx.world.pops };
  }, min);
  await p.close();
  return { seed, errs, r };
}
try {
  for (const { seed, errs, r } of await Promise.all(arg('seeds', '7,21').split(',').map(ride))) {
    const [a, z] = [r.marks[2], r.marks.at(-1)];
    console.log(`зерно ${seed}: ${r.km} км; такт ${r.p50.toFixed(2)} мс, 99 % до ${r.p99.toFixed(1)}`);
    for (const m of r.marks) console.log('   ', JSON.stringify(m));
    check(r.max <= 33, `самый долгий такт ${r.max.toFixed(1)} мс, дольше 20 мс: ${r.slow.length} ${JSON.stringify(r.slow.slice(0, 8))}`);
    check(z.mb <= a.mb * 1.15 + 8, `память после десяти минут ${a.mb} → ${z.mb} МБ`);
    check(z.obj <= a.obj * 1.05 && z.geo <= a.geo * 1.08 && z.tex <= a.tex + 2 && z.prog <= a.prog, `объекты ${a.obj} → ${z.obj}, геометрии ${a.geo} → ${z.geo}, текстуры ${a.tex} → ${z.tex}, шейдеры ${a.prog} → ${z.prog}`);
    check(!r.pops, `появлений в видимой зоне: ${r.pops}`);
    check(!errs.length, 'без ошибок ' + [...new Set(errs)].slice(0, 3).join(' | '));
  }
} finally {
  await b.close();
  free();
}
console.log(bad ? `плохо: ${bad}` : 'всё хорошо');
process.exit(bad ? 1 : 0);
