// Запас звуков: записанные ноты из mp3 и синтез (барабаны, пэды, медь, колокольчик). Всё на внутренней частоте RATE.
import { MARK, NOTES, type SetName } from './notes';
import { drums, waves } from './synth';
export const RATE = 32000;
export interface Smp {
  /** Высота MIDI, при которой звучит без сдвига. */
  key: number;
  layer: number;
  l: Float32Array;
  /** Правый канал, если звук широкий. */
  r?: Float32Array;
  /** Длина петли с начала; 0 — играть один раз. */
  loop: number;
}
export type Bank = Record<string, Smp[]>;
/** Окно синуса, TAPS отсчётов на 128 долей. */
const TAPS = 24;
function table(cut: number) {
  const t = new Float32Array(129 * TAPS);
  for (let p = 0; p <= 128; p++) {
    let sum = 0;
    for (let i = 0; i < TAPS; i++) {
      const x = i - TAPS / 2 + 1 - p / 128,
        w = 0.42 + 0.5 * Math.cos((2 * Math.PI * x) / TAPS) + 0.08 * Math.cos((4 * Math.PI * x) / TAPS),
        y = Math.abs(x) < 1e-9 ? cut : Math.sin(Math.PI * cut * x) / (Math.PI * x);
      sum += t[p * TAPS + i] = y * Math.max(0, w);
    }
    for (let i = 0; i < TAPS; i++) t[p * TAPS + i] /= sum;
  }
  return t;
}
function slice(d: Float32Array, from: number, ratio: number, n: number, t: Float32Array) {
  const o = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = from + i * ratio,
      q = Math.floor(p),
      row = (((p - q) * 128 + 0.5) | 0) * TAPS,
      at = q - TAPS / 2 + 1;
    if (at < 0 || at + TAPS > d.length) continue;
    let y = 0;
    for (let j = 0; j < TAPS; j++) y += d[at + j] * t[row + j];
    o[i] = y;
  }
  return o;
}
/** Разобрать файл набора. sr — частота, с которой его раскодировали. */
export function unpack(name: SetName, d: Float32Array, sr: number): Smp[] {
  // отметка — самый громкий отсчёт первых 0.13 с
  let m = 0;
  const lim = Math.min(d.length, Math.round((MARK + 0.045 + 0.04) * sr));
  for (let i = 0; i < lim; i++) if (Math.abs(d[i]) > Math.abs(d[m])) m = i;
  if (Math.abs(d[m]) < 0.3) m = Math.round(MARK * sr);
  const ratio = sr / RATE,
    t = table(Math.min(1, (RATE / sr) * 0.94));
  return NOTES[name].map(([key, layer, at, len]) => {
    const l = slice(d, m + (at - MARK) * sr, ratio, Math.round(len * RATE), t);
    return { key, layer, l, loop: 0 };
  });
}
/** Синтез: не нужен ни один файл. Тянется ~0.2 с, зовётся один раз в потоке. */
export const synthBank = (): Bank => ({ ...drums(RATE), ...waves(RATE) });
