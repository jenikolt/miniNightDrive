// Поездка целиком: настоящие правила, руки и звук считаются офлайн. Что и когда звучало, громкость по полминуты, паузы, повторы.
// node qa/audio-ride.mjs [секунд] [--wav] [--skip=секунд]
import { loud } from '../tools/audio/dsp.mjs';
import { open, SR, wav } from './audio-kit.mjs';
const sec = +(process.argv[2] ?? 120) || 120,
  skip = +(process.argv.find(a => a.startsWith('--skip='))?.slice(7) ?? 0);
await open(
  async p => {
    const r = await p.evaluate(
        async ([sec, skip]) => {
          const D = __drive,
            a = D.ctx.audio,
            ac = new OfflineAudioContext(2, sec * 44100, 44100),
            dt = 1 / 30,
            log = [],
            state = [];
          if (skip) D.skip(skip);
          a.attach(ac);
          const e = a.engine,
            shot = e.shot.bind(e);
          e.shot = (n, out, o = {}) => {
            const ok = shot(n, out, o);
            log.push([+ac.currentTime.toFixed(2), n, ok, +(o.gain ?? 1).toFixed(2), +(o.pan ?? 0).toFixed(2)]);
            return ok;
          };
          let voices = 0,
            js = 0;
          const tick = t => {
            const t0 = performance.now();
            D.tick(dt);
            js += performance.now() - t0;
            voices = Math.max(voices, e.voices.size);
            if (Math.round(t / dt) % 300 === 0) {
              const { car, env } = D.ctx,
                m = Object.entries(env.mood).sort((x, y) => y[1] - x[1])[0][0];
              state.push([Math.round(t), car.speed.toFixed(1), car.rpm.toFixed(2), car.mode, env.rain.toFixed(2), env.wet.toFixed(2), m, ['river', 'park', 'bridge'].filter(k => env[k] > 0.5).join('+')]);
            }
          };
          tick(0);
          for (let t = dt; t < sec - 0.01; t += dt) ac.suspend(t).then(() => (tick(t), ac.resume()));
          const out = await ac.startRendering(),
            L = out.getChannelData(0),
            R = out.getChannelData(1),
            pcm = new Int16Array(L.length * 2);
          let top = 0;
          for (let i = 0; i < L.length; i++) {
            top = Math.max(top, Math.abs(L[i]), Math.abs(R[i]));
            pcm[i * 2] = L[i] * 32767;
            pcm[i * 2 + 1] = R[i] * 32767;
          }
          const u8 = new Uint8Array(pcm.buffer);
          let bin = '';
          for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode(...u8.subarray(i, i + 32768));
          return { b64: btoa(bin), top, log, state, voices, js: js / (sec * 30) };
        },
        [sec, skip],
      ),
      b = Buffer.from(r.b64, 'base64'),
      n = b.length / 4,
      l = new Float32Array(n),
      q = new Float32Array(n);
    for (let i = 0; i < n; i++) ((l[i] = b.readInt16LE(i * 4) / 32768), (q[i] = b.readInt16LE(i * 4 + 2) / 32768));
    if (process.argv.includes('--wav')) wav('ride', { l, r: q });
    for (const s of r.state) {
      const m = l.subarray(s[0] * SR, (s[0] + 10) * SR);
      console.log(String(s[0]).padStart(4) + ' с', `${loud(m, true).toFixed(1)} дБ`, s.slice(1).join(' '));
    }
    const by = {};
    for (const [t, n, ok, g] of r.log) {
      const c = (by[n] ??= { n: 0, no: 0, g: [], last: -9, gap: 1e9 });
      c.n++;
      if (!ok) c.no++;
      c.g.push(g);
      c.gap = Math.min(c.gap, t - c.last);
      c.last = t;
    }
    console.log('\nзвук            раз  отказ  сила        мин. пауза, с');
    for (const [k, c] of Object.entries(by).sort((a, b) => b[1].n - a[1].n))
      console.log(k.padEnd(15), String(c.n).padStart(3), String(c.no).padStart(5), `  ${Math.min(...c.g).toFixed(2)}–${Math.max(...c.g).toFixed(2)}`, `  ${c.gap.toFixed(2)}`);
    console.log(`\nпик ${(20 * Math.log10(r.top)).toFixed(1)} дБ, голосов до ${r.voices}`);
  },
  { only: ['audio', 'entities', 'hands', 'car'] },
);
