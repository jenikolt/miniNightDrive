// Проигрыватель в настоящем браузере: поток, очередь кусков, точность доли, смена кассеты, фон. node qa/music-page.mjs [--slow=4]
import esbuild from 'esbuild';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { core, ROOT } from '../tools/music/core.mjs';
import { slot } from '../tools/page.mjs';
/** Подставной случай: по нему node сочинит ту же песню. */
const DICE = 0.37,
  slow = +(process.argv.find(a => a.startsWith('--slow='))?.slice(7) ?? 4),
  base = { absWorkingDir: ROOT, bundle: true, write: false, format: 'iife', target: ['es2022', 'safari16.4'], minify: true },
  worker = (await esbuild.build({ ...base, entryPoints: ['src/music/worker.ts'] })).outputFiles[0].text,
  page = (await esbuild.build({ ...base, stdin: { contents: `import { createPlayer } from './src/music'; window.createPlayer = createPlayer;`, resolveDir: ROOT, loader: 'ts' }, define: { __WORKER__: JSON.stringify(worker) } })).outputFiles[0].text,
  free = await slot(),
  br = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] }),
  fails = [],
  ok = (name, v, note = '') => {
    console.log(v ? 'да ' : 'НЕТ', name, note);
    if (!v) fails.push(name);
  };
try {
  const p = await br.newPage();
  p.on('pageerror', e => ok('без ошибок', false, e.message));
  await p.route('http://localhost/**', r => {
    const u = new URL(r.request().url()).pathname;
    if (u === '/') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>музыка</title>' });
    if (u === '/app.js') return r.fulfill({ contentType: 'text/javascript', body: page });
    const f = path.join(ROOT, 'assets', u);
    return existsSync(f) ? r.fulfill({ body: readFileSync(f) }) : r.fulfill({ status: 404 });
  });
  await p.goto('http://localhost/');
  await p.addScriptTag({ url: '/app.js' });
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
  const run = f => p.evaluate(f);
  await p.evaluate(d => void (Math.random = () => d), DICE);
  await run(async () => {
    const ac = (window.ac = new AudioContext()),
      out = ac.createGain();
    // запись того, что слышно
    await ac.audioWorklet.addModule(URL.createObjectURL(new Blob([`registerProcessor('rec', class extends AudioWorkletProcessor { process(i) { const x = i[0]; if (x.length) this.port.postMessage([currentFrame, x[0].slice(), (x[1] ?? x[0]).slice()]); return true; } })`], { type: 'text/javascript' })));
    const rec = new AudioWorkletNode(ac, 'rec');
    window.got = [];
    rec.port.onmessage = e => window.got.push(e.data);
    out.connect(rec);
    window.songs = [];
    window.pl = createPlayer(ac, out, x => '/' + x);
    pl.onSong((t, k) => songs.push([t, k, ac.currentTime]));
    window.wait = s => new Promise(r => setTimeout(r, s * 1000));
    window.log = [];
    setInterval(() => {
      const b = pl.beat();
      log.push([ac.currentTime, b.playing, b.beat, b.bpm, b.section, pl.state().ahead]);
    }, 16);
    window.t0 = performance.now();
    pl.tape('evening');
  });
  const first = await run(async () => {
    while (!pl.beat().playing && performance.now() - t0 < 30000) await wait(0.02);
    return performance.now() - t0;
  });
  ok('песня зазвучала', first < 2000, `через ${(first / 1000).toFixed(1)} с`);
  await run(() => wait(16));
  const a = await run(() => {
    const L = [];
    for (const [f, l] of got) L.push([f, Array.from(l)]);
    return { log: log.filter(x => x[1]), sr: ac.sampleRate, state: pl.state(), first: got[0][0], out: ac.outputLatency, base: ac.baseLatency, L };
  });
  // щелчки на стыках и точность доли: удары бочки против beat()
  const sr = a.sr,
    f0 = a.L[0][0],
    x = new Float32Array(a.L.length * 128);
  for (const [f, l] of a.L) x.set(l, f - f0);
  let jump = 0;
  for (let i = 1; i < x.length; i++) jump = Math.max(jump, Math.abs(x[i] - x[i - 1]));
  ok('без разрывов', jump < 0.45, `наибольший скачок ${jump.toFixed(3)}`);
  let gap = 0,
    run0 = 0;
  const s0 = Math.round((a.log[0][0] + 1) * sr) - f0;
  for (let i = s0; i < x.length; i++) {
    run0 = Math.abs(x[i]) < 1e-5 ? run0 + 1 : 0;
    gap = Math.max(gap, run0);
  }
  ok('очередь не рвётся', gap < sr * 0.02, `тишина ${((gap / sr) * 1000).toFixed(1)} мс`);
  let e = 0;
  for (const [t, , b, bpm] of a.log) e = Math.max(e, Math.abs(b - a.log[0][2] - ((t - a.log[0][0]) * bpm) / 60));
  ok('доля идёт ровно по часам', e < 0.02, `расхождение ${e.toFixed(4)} доли`);
  // тот же поток считаем в node и ищем его в записи: сдвиг записи против beat() и есть ошибка доли
  const [t1, , b1, bpm] = a.log[Math.floor(a.log.length / 2)],
    lat = a.out || a.base || 0,
    m = await core(),
    len = Math.round(24 * sr),
    ref = new Float32Array(len);
  let at0 = 0;
  new m.Deck(sr, (DICE * 2 ** 31) | 0, 'evening').read(ref, new Float32Array(len), len, (_, at) => (at0 = Math.round(at)));
  const from = Math.round((t1 - lat) * sr) - f0,
    want = at0 + Math.round(((b1 * 60) / bpm) * sr),
    corr = d => {
      let xy = 0,
        xx = 0,
        yy = 0;
      for (let k = 0; k < sr; k++) {
        const p = x[from + k],
          q = ref[want + d + k] ?? 0;
        xy += p * q;
        xx += p * p;
        yy += q * q;
      }
      return xy / Math.sqrt(xx * yy + 1e-12);
    };
  let best = -1,
    lag = 0;
  for (let d = -1500; d <= 1500; d++) {
    const c = corr(d);
    if (c > best) ((best = c), (lag = d));
  }
  ok('доля точна', best > 0.9 && Math.abs(lag / sr) < 0.01, `сдвиг ${((lag / sr) * 1000).toFixed(2)} мс, сходство с node ${best.toFixed(4)}`);
  ok('расчёт с запасом', a.state.worst < 500, `худшая секунда звука — ${a.state.worst.toFixed(0)} мс (замедление ×${slow} действует только на страницу), запас ${a.state.ahead.toFixed(1)} с`);
  // фон: контекст остановлен — очередь не растёт
  const bg = await run(async () => {
    await ac.suspend();
    const n = pl.state();
    await wait(3);
    const m = pl.state();
    await ac.resume();
    await wait(1);
    return [n, m, pl.beat().playing];
  });
  ok('в фоне очередь не копится', bg[1].nodes <= 8 && bg[2], `${bg[0].nodes} → ${bg[1].nodes} кусков`);
  const n = await run(async () => {
    got.length = 0;
    const was = songs.length;
    pl.next();
    await wait(4);
    const s1 = songs.length;
    pl.tape('rain');
    pl.tape('late');
    await wait(5);
    const s2 = songs.at(-1);
    let jump = 0,
      prev = 0;
    for (const [, l] of got) for (const v of l) ((jump = Math.max(jump, Math.abs(v - prev))), (prev = v));
    pl.tape(null);
    await wait(4);
    const end = got.slice(-2).reduce((m, [, l]) => Math.max(m, ...l.map(Math.abs)), 0);
    return { was, s1, last: s2[1], jump, end, quiet: !pl.beat().playing, nodes: pl.state().nodes, songs };
  });
  ok('следующая песня', n.s1 === n.was + 1);
  ok('кассета сменилась на последнюю просьбу', n.last === 'late');
  ok('смены без щелчка', n.jump < 0.45, n.jump.toFixed(3));
  ok('тишина после выключения', n.quiet && n.end < 0.003 && n.nodes === 0, `${n.quiet} ${n.end} ${n.nodes}`);
} finally {
  await br.close();
  free();
}
process.exit(fails.length ? 1 : 0);
