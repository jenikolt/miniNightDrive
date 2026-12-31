// Запуск по шагам на готовой сборке: node tools/build.mjs && node qa/start.mjs [--n=3] [--phone]. Каждый раз новый профиль: шейдеры не из кэша.
import { chromium } from 'playwright-core';
import { serve } from '../tools/serve.mjs';
const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d,
  phone = process.argv.includes('--phone'),
  s = await serve();
for (let i = 0; i < +arg('n', 2); i++) {
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] }),
    p = await (await b.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 720 } })).newPage(),
    warm = await p.evaluate(() => { const t = performance.now(); document.createElement('canvas').getContext('webgl2')?.getExtension('WEBGL_debug_renderer_info'); return Math.round(performance.now() - t); }), // пустой холст: сам Chrome поднимает видеокарту
    t = Date.now();
  await p.goto(`http://127.0.0.1:${s.address().port}/`);
  await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
  const all = Date.now() - t,
    m = await p.evaluate(() => window.__drive.marks);
  console.log(`(видеокарта Chrome ${warm} мс) ${(all / 1000).toFixed(1)} с:`, m.map(([n, v], j) => `${n} ${v - (j ? m[j - 1][1] : 0)}`).join(', '));
  await b.close();
}
s.close();
