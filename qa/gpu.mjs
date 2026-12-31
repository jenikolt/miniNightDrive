// Цена кадра на ходу: видеокарта (рисуем и ждём, пока закончит), процессор, вызовы, треугольники.
// node qa/gpu.mjs [--quality=3] [--size=1920x1080] [--n=40] [--district=neon] [--weather=rain] [--film=vhs] [--skip=30]
import { chromium } from 'playwright-core';
import { attach, slot } from '../tools/page.mjs';
import { bundle } from '../tools/bundle.mjs';
const a = Object.fromEntries(process.argv.slice(2).map(s => (m => [m[1], m[2] || '1'])(s.match(/^--([^=]+)=?(.*)$/)))),
  [w, h] = (a.size ?? '1920x1080').split('x').map(Number),
  built = await bundle({ minify: true }),
  free = await slot(),
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
try {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('pageerror', e => console.log('ОШИБКА', e.message));
  await attach(p, built);
  const q = new URLSearchParams({ quality: a.quality ?? 3, seed: a.seed ?? 7, district: a.district ?? 'neon', weather: a.weather ?? 'rain', film: a.film ?? 'vhs' });
  await p.goto(`http://qa.local/?qa&${q}`);
  await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 });
  console.log(
    `качество ${a.quality ?? 3}, ${w}×${h}: ` +
      (await p.evaluate(
        async ([n, skip]) => {
          const P = __drive,
            gl = P.ctx.renderer.getContext(),
            px = new Uint8Array(4),
            sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          if (skip) P.skip(skip);
          let info;
          for (let i = 0; i < 30; i++) P.step(1 / 60, 1);
          sync();
          const all = [],
            cpu = [];
          let calls = 0,
            tris = 0;
          for (let i = 0; i < n; i++) {
            const t = performance.now();
            info = P.step(1 / 60, 1);
            cpu.push(performance.now() - t);
            sync();
            all.push(performance.now() - t);
            calls = Math.max(calls, info.calls);
            tris = Math.max(tris, info.tris);
          }
          const at = (l, k) => [...l].sort((x, y) => x - y)[Math.min(l.length - 1, Math.floor(l.length * k))].toFixed(1);
          return `кадр целиком ${at(all, 0.5)} мс (худшие ${at(all, 0.95)}), процессор ${at(cpu, 0.5)} (${at(cpu, 0.95)}), вызовов до ${calls}, треугольников до ${(tris / 1000) | 0}к, программ ${info.programs}`;
        },
        [+(a.n ?? 40), +(a.skip ?? 0)],
      )),
  );
} finally {
  await b.close();
  free();
}
