// Минор, аккорды с педальным басом, лад места, расположение голосов.
import type { Section } from './schema';
export const mod = (n: number, m = 12) => ((n % m) + m) % m;
export interface Chord {
  /** 0..11, уже в тональности песни. */
  root: number;
  /** Полутоны от основы. */
  tones: number[];
  name: string;
  /** Нота в басу, 0..11: у педали она не равна основе. */
  low: number;
  /** Семь ступеней лада этого места, 0..11. */
  scale: number[];
  /** Тоника, 0..11. */
  home: number;
}
/** Section из schema.ts, но аккорды знают свой лад и бас. */
export interface Part extends Omit<Section, 'chords'> {
  chords: Chord[];
  /** Который раз звучит эта часть, с нуля. */
  turn: number;
}
const KIND: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  m7: [0, 3, 7, 10],
  m9: [0, 3, 7, 14],
  maj7: [0, 4, 7, 11],
  add9: [0, 4, 7, 14],
  sus: [0, 5, 7],
  '7sus': [0, 5, 7, 10],
};
const LETTER: Record<string, number> = { C: 0, 'C#': 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const NAME = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'],
  MINOR = [0, 2, 3, 5, 7, 8, 10];
/** «Dm9/A» в ля миноре → аккорд в миноре от key. */
export function chord(text: string, key: number): Chord {
  const m = /^([A-G][b#]?)([^/]*)(?:\/([A-G][b#]?))?$/.exec(text),
    tones = m && KIND[m[2]];
  if (!m || !tones) throw new Error(`аккорд ${text}`);
  const up = key - 9,
    root = mod(LETTER[m[1]] + up),
    low = m[3] ? mod(LETTER[m[3]] + up) : root,
    scale = MINOR.map(x => mod(x + key));
  for (const t of tones) {
    const pc = mod(root + t);
    if (scale.includes(pc)) continue;
    // пониженная вторая вытесняет вторую, остальные чужие ступени повышены
    const out = scale.indexOf(mod(pc === mod(key + 1) ? pc + 1 : pc - 1));
    if (out >= 0) scale[out] = pc;
  }
  return { root, tones, low, name: NAME[root] + m[2] + (low === root ? '' : '/' + NAME[low]), scale, home: key };
}
export const pcs = (c: Chord, tones: readonly number[] = c.tones) => tones.map(t => mod(c.root + t));
export const toneOf = (c: Chord, n: number) => c.tones.some(t => mod(c.root + t) === mod(n));
/** Ближайшая нота из набора классов; при равенстве — ниже. */
export function snap(set: readonly number[], n: number): number {
  for (let d = 0; d < 12; d++) {
    if (set.includes(mod(n - d))) return n - d;
    if (set.includes(mod(n + d))) return n + d;
  }
  return n;
}
/** Шаг по ладу: k ступеней от ноты n. */
export function step(c: Chord, n: number, k: number): number {
  let q = snap(c.scale, n);
  const d = Math.sign(k);
  for (let i = Math.abs(k); i > 0; ) {
    q += d;
    if (c.scale.includes(mod(q))) i--;
  }
  return q;
}
/** Звуки аккорда снизу вверх, начиная не ниже lo. */
export function stack(c: Chord, lo: number, count: number): number[] {
  const set = pcs(c),
    out: number[] = [];
  for (let k = lo; out.length < count; k++) if (set.includes(mod(k))) out.push(k);
  return out;
}
/** Расположение подклада: обращение, ближайшее к прошлому; густой низ и полутон наверху штрафуются. */
export function voice(set: readonly number[], prev: readonly number[] | null, lo: number, hi: number): number[] {
  let best: number[] = [],
    cost = 1e9;
  const n = set.length,
    mid = (lo + hi) / 2;
  for (let base = lo; base <= hi; base++) {
    if (!set.includes(mod(base))) continue;
    const v = [base];
    for (let q = base + 1; v.length < n; q++) if (set.includes(mod(q)) && !v.some(x => mod(x) === mod(q))) v.push(q);
    const forms = [v, [v[n - 2] - 12, ...v.filter((_, i) => i !== n - 2)]];
    for (const f of forms) {
      if (f[0] < lo || f[n - 1] > hi) continue;
      let c = Math.abs((f[0] + f[n - 1]) / 2 - mid) * 0.5;
      if (prev?.length) for (let i = 0; i < n; i++) c += Math.abs(f[i] - prev[Math.min(prev.length - 1, i)]);
      if (f[n - 1] - f[n - 2] === 1) c += 6;
      if (f[1] - f[0] < 3 && f[0] < 55) c += 4;
      if (c < cost) ((cost = c), (best = f));
    }
  }
  return best.length ? best : set.map(pc => snap([pc], mid)).sort((a, b) => a - b);
}
