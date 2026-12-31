// Ищет NaN и бесконечность в картинке города до обработки: районы × зёрна × места пути; называет материал-виновник.
// node qa/nan.mjs [--seeds=7,21,40] [--quality=3] [--size=960x540] [--stops=6] [--only=river]
import { chromium } from 'playwright-core';
import { attach, slot } from '../tools/page.mjs';
import { bundle } from '../tools/bundle.mjs';
const a = Object.fromEntries(process.argv.slice(2).map(s => (m => [m[1], m[2] || '1'])(s.match(/^--([^=]+)=?(.*)$/)))),
  [w, h] = (a.size ?? '960x540').split('x').map(Number),
  built = await bundle({}),
  free = await slot(),
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let bad = 0,
  frames = 0;
try {
  for (const d of (a.only ?? 'neon,lanes,downtown,plain,river,park').split(','))
    for (const seed of (a.seeds ?? '7,21').split(',')) {
      const p = await b.newPage({ viewport: { width: w, height: h } });
      p.on('pageerror', e => console.log('ОШИБКА', e.message));
      p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 600)));
      await attach(p, built);
      await p.goto(`http://qa.local/?qa&${new URLSearchParams({ quality: a.quality ?? 3, seed, district: d, weather: 'wet', film: 'clean' })}`);
      await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 });
      const r = await p.evaluate(
        async stops => {
          const P = __drive,
            R = P.ctx.renderer,
            seen = new Set(),
            set = R.setRenderTarget.bind(R);
          R.setRenderTarget = (t, ...x) => (t && seen.add(t), set(t, ...x));
          const scan = () => {
              const out = [];
              for (const t of seen) {
                if (t.texture.type === P.THREE.UnsignedByteType) continue;
                const px = new Float32Array(t.width * t.height * 4);
                t.texture.type === P.THREE.HalfFloatType || t.texture.type === P.THREE.FloatType;
                set(t);
                const gl = R.getContext(),
                  fb = R.properties.get(t).__webglFramebuffer;
                gl.bindFramebuffer(gl.FRAMEBUFFER, Array.isArray(fb) ? fb[0] : fb);
                gl.readPixels(0, 0, t.width, t.height, gl.RGBA, gl.FLOAT, px);
                R.state.reset();
                let n = 0,
                  at = null,
                  top = 0;
                for (let i = 0; i < px.length; i++) {
                  if (!Number.isFinite(px[i])) (n++, (at ??= [((i >> 2) % t.width) / t.width, Math.floor((i >> 2) / t.width) / t.height]));
                  else top = Math.max(top, px[i]);
                }
                out.push({ size: `${t.width}x${t.height}`, n, at, top });
              }
              set(null);
              return out;
            },
            sum = () => scan().reduce((s, e) => s + e.n, 0),
            res = { frames: 0, top: 0, bad: [] };
          for (let i = 0; i < stops; i++) {
            P.skip(17);
            for (const v of [null, 'left', 'right']) {
              P.rig.view(v);
              for (let k = 0; k < 12; k++) P.tick(1 / 12);
              seen.clear();
              for (let k = 0; k < 4; k++) P.step(1 / 60, 1);
              res.frames++;
              const s = scan(),
                n = s.reduce((q, e) => q + e.n, 0);
              res.top = Math.max(res.top, ...s.map(e => e.top));
              if (!n) continue;
              // прячем материалы по одному: без виновника пропадает и NaN
              const guilty = [],
                byMat = new Map();
              P.ctx.scene.traverse(o => o.isMesh && o.visible && byMat.set(o.material.name, [...(byMat.get(o.material.name) ?? []), o]));
              // перерисовываем тот же миг: если точка пропала и так, скрывать материалы бесполезно
              for (let k = 0; k < 4; k++) P.step(0, 1);
              if (!sum()) {
                res.bad.push({ stop: i, view: v ?? 'road', n, guilty: ['вспышка на один кадр'], at: s.find(e => e.n).at });
                continue;
              }
              for (const [name, l] of byMat) {
                const keep = l.map(o => o.material.visible);
                l.forEach(o => (o.material.visible = false));
                for (let k = 0; k < 4; k++) P.step(0, 1);
                if (sum() < n * 0.5) guilty.push(name + ': ' + [...new Set(l.map(o => o.name))].slice(0, 6).join(', '));
                l.forEach((o, j) => (o.material.visible = keep[j]));
              }
              res.bad.push({ stop: i, view: v ?? 'road', n, guilty, s: s.filter(e => e.n) });
            }
          }
          return res;
        },
        +(a.stops ?? 5),
      );
      frames += r.frames;
      bad += r.bad.length;
      console.log(`${d} зерно ${seed}: кадров ${r.frames}, с NaN ${r.bad.length}, самая яркая точка ${r.top.toFixed(1)}`);
      for (const e of r.bad.slice(0, 4)) console.log('  ', JSON.stringify(e).slice(0, 600));
      await p.close();
    }
  console.log(`итого кадров ${frames}, плохих ${bad}`);
  if (bad) process.exitCode = 1;
} finally {
  await b.close();
  free();
}
