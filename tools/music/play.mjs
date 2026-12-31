// Для node: запас звуков из mp3-наборов, исполнение песни в массивы, громкость.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { core, ROOT } from './core.mjs';
export { album, core, ROOT } from './core.mjs';
export { loud } from './dsp.mjs';
export function loadBank(m) {
  const bank = { ...m.synthBank() };
  for (const name of Object.keys(m.NOTES)) {
    const b = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(ROOT, `assets/audio/notes/${name}.mp3`), '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
    bank[name] = m.unpack(name, new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), 48000);
  }
  return bank;
}
/** Песня без плёнки на внутренней частоте. only — одна шина. */
export function perform(m, bank, tune, { only = null, from = 0, sec = 1e9 } = {}) {
  const x = new m.Mixer(tune, bank),
    n = Math.min(x.length, Math.round((from + sec) * m.RATE)),
    L = new Float32Array(n + m.BLOCK),
    R = new Float32Array(n + m.BLOCK),
    l = new Float32Array(m.BLOCK),
    r = new Float32Array(m.BLOCK);
  x.only = only;
  for (let i = 0; i < n && x.block(l, r); i += m.BLOCK) {
    L.set(l, i);
    R.set(r, i);
  }
  return { L: L.subarray(Math.round(from * m.RATE), n), R: R.subarray(Math.round(from * m.RATE), n), voices: x.peak };
}
/** Прогнать через выход: плёнка или чисто, частота файла. */
export function through(m, { L, R }, tape, rate = 44100) {
  const o = new m.Output(rate, tape, true),
    n = Math.floor((L.length / m.RATE) * rate),
    A = new Float32Array(n),
    B = new Float32Array(n);
  let at = 0;
  for (let i = 0; at < n; i += m.BLOCK) {
    const l = new Float32Array(m.BLOCK),
      r = new Float32Array(m.BLOCK);
    if (i < L.length) {
      l.set(L.subarray(i, Math.min(L.length, i + m.BLOCK)));
      r.set(R.subarray(i, Math.min(R.length, i + m.BLOCK)));
    }
    o.push(l, r, m.BLOCK);
    const k = Math.min(n - at, o.ready());
    o.pull(A, B, at, k);
    at += k;
  }
  return { L: A, R: B };
}
export const mono = ({ L, R }) => L.map((x, i) => (x + R[i]) / 2);
export const peakOf = ({ L, R }) => {
  let p = 0;
  for (let i = 0; i < L.length; i++) p = Math.max(p, Math.abs(L[i]), Math.abs(R[i]));
  return p;
};
