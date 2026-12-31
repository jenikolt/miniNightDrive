// Цена проходов и материалов по таймеру самой видеокарты: от занятого процессора не зависит. node qa/passes.mjs [--d=park,neon] [--quality=1 --size=390x844]
import { chromium } from 'playwright-core';
import { attach, slot } from '../tools/page.mjs';
import { bundle } from '../tools/bundle.mjs';
const built = await bundle({ minify: true }), free = await slot(),
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--enable-webgl-draft-extensions'] });
const a = Object.fromEntries(process.argv.slice(2).map(s => (m => [m[1], m[2] || '1'])(s.match(/^--([^=]+)=?(.*)$/))));
try {
  const p = await b.newPage({ viewport: (([width, height]) => ({ width, height }))((a.size ?? '1920x1080').split('x').map(Number)) });
  await attach(p, built);
  for (const d of (a.d ?? 'park,neon').split(',')) {
    await p.goto(`http://qa.local/?qa&quality=${a.quality ?? 3}&seed=7&district=${d}&weather=rain&film=vhs`);
    await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 });
    console.log(d, await p.evaluate(async () => {
      const P = __drive, R = P.ctx.renderer, gl = R.getContext(), x = gl.getExtension('EXT_disjoint_timer_query_webgl2'), px = new Uint8Array(4); P.skip(20); for (let i = 0; i < 30; i++) P.step(1 / 60, 1);
      const orig = R.render.bind(R), pass = new Map(); let qs = null;
      R.render = (sc, cam) => { if (!qs) return orig(sc, cam); const rt = R.getRenderTarget(), k = (sc === P.ctx.scene ? 'ГОРОД' : sc === P.ctx.cabin ? 'САЛОН' : sc.children?.[0]?.material?.name) + ' ' + (rt ? rt.width + 'x' + rt.height : 'холст'), g = gl.createQuery(); gl.beginQuery(x.TIME_ELAPSED_EXT, g); orig(sc, cam); gl.endQuery(x.TIME_ELAPSED_EXT); qs.push([k, g]); };
      const wait = async g => { while (!gl.getQueryParameter(g, gl.QUERY_RESULT_AVAILABLE)) await new Promise(r => setTimeout(r, 1)); const v = gl.getQueryParameter(g, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(g); return v; };
      const N = 30; for (let i = 0; i < N; i++) { qs = []; P.step(1 / 60, 1); const l = qs; qs = null; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); for (const [k, g] of l) { const v = await wait(g); (pass.get(k) ?? pass.set(k, []).get(k)).push(v); } }
      const med = l => [...l].sort((a, b) => a - b)[l.length >> 1], out = [...pass].map(([k, l]) => [k, med(l) * l.length / N]).sort((a, b) => b[1] - a[1]).slice(0, 10).map(e => e[0] + ' ' + e[1].toFixed(2));
      const frame = async () => { const g = gl.createQuery(); gl.beginQuery(x.TIME_ELAPSED_EXT, g); P.step(1 / 6000, 1); gl.endQuery(x.TIME_ELAPSED_EXT); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return wait(g); }, by = new Map();
      for (const s of [P.ctx.scene, P.ctx.cabin]) s.traverse(o => { if (o.isMesh && o.visible) by.set(o.material.name, (by.get(o.material.name) ?? new Set()).add(o.material)); });
      const r = []; let base = []; for (const [n, l] of by) { const d = []; for (let q = 0; q < 5; q++) { const A = await frame(); for (const m of l) m.visible = false; const B = await frame(); for (const m of l) m.visible = true; d.push(A - B); base.push(A); } r.push([n, med(d)]); }
      return 'весь ' + med(base).toFixed(1) + '\n' + out.join('\n') + '\n--- материалы\n' + r.sort((a, b) => b[1] - a[1]).slice(0, 16).map(e => e[0] + ' ' + e[1].toFixed(2)).join('\n');
    }));
  }
} catch (e) { console.log('СБОЙ', e.message.slice(0, 900)); } finally { await b.close(); free(); }
