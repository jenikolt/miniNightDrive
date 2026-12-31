// Общее для проверок звука: игра в Chrome без видимого окна, звук считается офлайн, быстрее настоящего времени.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { bundle, ROOT } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
export const SR = 44100;
/** Открыть игру со звуком и дождаться всех наборов. fn(page) — сама проверка. */
export async function open(fn, { quality = 1, query = '', only = ['audio'] } = {}) {
  const built = await bundle({ only }),
    free = await slot();
  let b;
  try {
    b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
    const p = await b.newPage({ viewport: { width: 640, height: 360 } }),
      errors = [];
    p.on('pageerror', e => errors.push(e.stack?.slice(0, 500)));
    p.on('console', m => m.type() === 'error' && !/glb|Набор|404/.test(m.text()) && errors.push(m.text().slice(0, 300)));
    await attach(p, built);
    await p.goto(`http://qa.local/?qa&sound&seed=7&quality=${quality}${query}`);
    await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 });
    await p.evaluate(async () => {
      const a = __drive.ctx.audio;
      for (let i = 0; i < 4000 && !a.bank.ready; i++) {
        a.bank.update(1 / 60);
        if (i % 4 === 0) await new Promise(r => setTimeout(r, 2));
      }
      if (!a.bank.ready) throw new Error('записи не загрузились');
      /** Сцена: состояние машины и погоды, шаг step(t, car, env, audio) раз в 1/30 с. Возвращает два канала 16 бит. */
      window.scene = async ({ sec, car, env, vol = [1, 1, 1], step, only, tape }) => {
        const full = __drive.ctx,
          fake = {
            speed: 0, accel: 0, rpm: 0.12, shifting: 0, wiper: 0, wipers: false, odo: 0, mode: 'drive', stop: null, brake: 0, ...car,
          },
          e = { rain: 0, wet: 0, haze: 0, cover: 0, outside: 0, river: 0, park: 0, bridge: 0, ...env, mood: { neon: 0, lanes: 0, downtown: 0, plain: 0, ...env?.mood } },
          ac = new OfflineAudioContext(2, Math.round(sec * 44100), 44100),
          s = Object.create(Object.getPrototypeOf(a));
        Object.assign(s, a, { ctx: { ...full, car: fake, env: e }, vol: { all: vol[0], music: vol[1], city: vol[2] }, ac: null, engine: null, player: null, radio: 1 });
        s.attach(ac);
        if (only) for (const k in s.engine.out) if (!only.includes(k)) s.engine.out[k].disconnect();
        if (tape) {
          const src = ac.createBufferSource(),
            [L, R] = window.TAPE;
          src.buffer = new AudioBuffer({ numberOfChannels: 2, length: L.length, sampleRate: 44100 });
          src.buffer.copyToChannel(L, 0);
          src.buffer.copyToChannel(R, 1);
          src.connect(s.engine.tape);
          src.start(0, tape.at ?? 0);
        }
        let voices = 0,
          cpu = 0;
        const dt = 1 / 30,
          tick = t => {
            step?.(t, fake, e, s);
            fake.odo += fake.speed * dt;
            const t0 = performance.now();
            s.update(dt);
            cpu += performance.now() - t0;
            voices = Math.max(voices, s.engine.voices.size);
          };
        tick(0);
        for (let t = dt; t < sec - 0.01; t += dt) ac.suspend(t).then(() => (tick(t), ac.resume()));
        const t0 = performance.now(),
          out = await ac.startRendering(),
          ms = performance.now() - t0 - cpu,
          pcm = new Int16Array(out.length * 2),
          [L, R] = [out.getChannelData(0), out.getChannelData(1)];
        let top = 0;
        for (let i = 0; i < out.length; i++) {
          top = Math.max(top, Math.abs(L[i]), Math.abs(R[i]));
          pcm[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767;
          pcm[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767;
        }
        let bin = '';
        const u8 = new Uint8Array(pcm.buffer);
        for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode(...u8.subarray(i, i + 32768));
        return { b64: btoa(bin), top, voices, load: ms / 1000 / sec, js: cpu / (sec * 30) };
      };
    });
    const r = await fn(p);
    if (errors.length) console.log('ОШИБКИ СТРАНИЦЫ\n' + errors.join('\n'));
    return r;
  } finally {
    await b?.close();
    free();
  }
}
/** Сцена → { l, r, m, top, … }. o.step — текст функции (t, car, env, audio). */
export async function render(p, o) {
  const r = await p.evaluate(async o => {
      const step = o.step ? eval(`(${o.step})`) : null;
      return window.scene({ ...o, step });
    }, { ...o, step: o.step?.toString() }),
    b = Buffer.from(r.b64, 'base64'),
    n = b.length / 4,
    l = new Float32Array(n),
    q = new Float32Array(n),
    m = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    l[i] = b.readInt16LE(i * 4) / 32768;
    q[i] = b.readInt16LE(i * 4 + 2) / 32768;
    m[i] = (l[i] + q[i]) / 2;
  }
  return { ...r, b64: null, l, r: q, m };
}
export function wav(name, { l, r }) {
  const n = l.length,
    b = Buffer.alloc(44 + n * 4),
    dir = path.join(ROOT, 'qa/tmp');
  b.write('RIFF', 0), b.writeUInt32LE(36 + n * 4, 4), b.write('WAVEfmt ', 8), b.writeUInt32LE(16, 16), b.writeUInt16LE(1, 20), b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24), b.writeUInt32LE(SR * 4, 28), b.writeUInt16LE(4, 32), b.writeUInt16LE(16, 34), b.write('data', 36), b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(l[i] * 32767), 44 + i * 4), b.writeInt16LE(Math.round(r[i] * 32767), 46 + i * 4);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `audio-${name}.wav`), b);
}
