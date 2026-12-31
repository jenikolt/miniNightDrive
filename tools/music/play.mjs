// Для node: исполнение песни в массивы, выход, громкость.
export { album, core, ROOT } from './core.mjs';
export { bands, centre, loud } from './dsp.mjs';
/** Песня без плёнки на внутренней частоте. stems — отдать ещё и каждую шину моно. */
export function perform(m, tune, { stems = false, sec = 1e9 } = {}) {
  const x = new m.Mixer(tune),
    n = Math.min(x.length, Math.round(sec * m.RATE)),
    L = new Float32Array(n + m.BLOCK),
    R = new Float32Array(n + m.BLOCK),
    l = new Float32Array(m.BLOCK),
    r = new Float32Array(m.BLOCK);
  const one = {},
    all = {};
  if (stems) for (const b of Object.keys(m.BUS)) ((one[b] = new Float32Array(m.BLOCK)), (all[b] = new Float32Array(n + m.BLOCK)));
  if (stems) x.stems = one;
  for (let i = 0; i < n && x.block(l, r); i += m.BLOCK) {
    L.set(l, i);
    R.set(r, i);
    for (const b in all) all[b].set(one[b], i);
  }
  return { L: L.subarray(0, n), R: R.subarray(0, n), voices: x.peak, stems: all };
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
