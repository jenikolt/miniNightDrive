// Аккорды, лад каждого аккорда, расположение голосов.
import type { Section } from './schema';
export const mod = (n: number, m = 12) => ((n % m) + m) % m;
export interface Chord {
  /** 0..11, уже с тональностью и подъёмом. */
  root: number;
  /** Полутоны от основы: 0..21. */
  tones: number[];
  name: string;
  /** Семь ступеней лада этого места, классы 0..11, по возрастанию от основы аккорда. */
  scale: number[];
  /** Тоника места, 0..11. */
  home: number;
}
/** Section из schema.ts, но аккорды знают свой лад. */
export interface Part extends Omit<Section, 'chords'> {
  chords: Chord[];
  /** Который раз звучит эта часть, с нуля. */
  turn: number;
}
const KIND: Record<string, number[]> = {
  M9: [0, 4, 7, 11, 14],
  M7: [0, 4, 7, 11],
  '69': [0, 4, 7, 9, 14],
  m7: [0, 3, 7, 10],
  m9: [0, 3, 7, 10, 14],
  m11: [0, 3, 7, 10, 14, 17],
  m6: [0, 3, 7, 9, 14],
  '9': [0, 4, 7, 10, 14],
  '13': [0, 4, 7, 10, 14, 21],
  '9sus': [0, 5, 7, 10, 14],
  '7b9': [0, 4, 7, 10, 13],
  '7#9': [0, 4, 7, 10, 15],
  '7#5': [0, 4, 8, 10, 14],
  m7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9],
};
const LETTER: Record<string, number> = { C: 0, Db: 1, 'C#': 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const NAME = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/**
 * Лад места: тональность, в которой чужие звуки аккорда вытеснили соседнюю ступень.
 * Бемольные основы и низкие краски (м3, м7, ♭9) вытесняют ступень сверху, большие терции и чистые квинты — снизу.
 */
function scaleOf(root: number, tones: number[], flat: boolean): number[] {
  const set = new Set(MAJOR),
    pcs = new Set(tones.map(t => mod(root + t)));
  for (const t of tones) {
    const pc = mod(root + t);
    if (set.has(pc)) continue;
    const up = flat || [3, 10, 13, 15, 8, 6, 9].includes(t);
    let out = mod(pc + (up ? 1 : -1));
    if (!set.has(out) || pcs.has(out)) out = mod(pc + (up ? -1 : 1));
    if (set.has(out) && !pcs.has(out)) set.delete(out);
    set.add(pc);
  }
  return [...set].sort((a, b) => mod(a - root) - mod(b - root));
}
/** «Fm6» в до мажоре → аккорд в тональности key. */
export function chord(text: string, key: number): Chord {
  const m = /^([A-G][b#]?)(.+)$/.exec(text),
    tones = m && KIND[m[2]];
  if (!m || !tones) throw new Error(`аккорд ${text}`);
  const r = LETTER[m[1]];
  return {
    root: mod(r + key),
    tones,
    name: NAME[mod(r + key)] + m[2],
    scale: scaleOf(r, tones, m[1].endsWith('b')).map(x => mod(x + key)),
    home: key,
  };
}
export const toneOf = (c: Chord, n: number) => c.tones.some(t => mod(c.root + t) === mod(n));
export const inScale = (c: Chord, n: number) => c.scale.includes(mod(n));
/** Шаг по ладу аккорда: k ступеней от ноты n (если n вне лада — от ближайшей). */
export function step(c: Chord, n: number, k: number): number {
  let q = snap(c.scale, n);
  const d = Math.sign(k);
  for (let i = Math.abs(k); i > 0; ) {
    q += d;
    if (c.scale.includes(mod(q))) i--;
  }
  return q;
}
/** Ближайшая нота из набора классов; при равенстве — ниже. */
export function snap(set: readonly number[], n: number): number {
  for (let d = 0; d < 12; d++) {
    if (set.includes(mod(n - d))) return n - d;
    if (set.includes(mod(n + d))) return n + d;
  }
  return n;
}
export const pcs = (c: Chord, tones: readonly number[] = c.tones) => tones.map(t => mod(c.root + t));
/** Место ноты в аккорде: полутоны от основы, 0..11. */
export const from = (c: Chord, n: number) => mod(n - c.root);
/** Какие звуки берёт пианист: без основы, краски важнее квинты. */
export function colours(c: Chord, count: number): number[] {
  const t = c.tones,
    order = t.length > 4 ? t.filter(x => x !== 0 && x !== 7).concat(7, 0) : t.filter(x => x !== 0).concat(0);
  return [...new Set(order.slice(0, count).map(x => mod(c.root + x)))];
}
/**
 * Расположение: все обращения в пределах lo..hi, берём ближайшее к прошлому.
 * Полутон в самом верху и густой низ штрафуются.
 */
export function voice(set: readonly number[], prev: readonly number[] | null, lo: number, hi: number, wide = false): number[] {
  let best: number[] = [],
    cost = 1e9;
  const n = set.length,
    mid = (lo + hi) / 2;
  for (let base = lo; base <= hi; base++) {
    if (!set.includes(mod(base))) continue;
    const v = [base];
    let q = base;
    while (v.length < n) {
      q++;
      if (set.includes(mod(q)) && !v.some(x => mod(x) === mod(q))) v.push(q);
    }
    const forms = [v];
    // второй голос сверху — на октаву вниз: шире и прозрачнее
    if (n >= 4) forms.push([v[n - 2] - 12, ...v.filter((_, i) => i !== n - 2)].sort((a, b) => a - b));
    for (const f of forms) {
      if (f[0] < lo || f[n - 1] > hi) continue;
      let c = 0;
      if (prev?.length) for (let i = 0; i < n; i++) c += Math.abs(f[i] - prev[Math.min(prev.length - 1, i)]);
      c += Math.abs((f[0] + f[n - 1]) / 2 - mid) * 0.55;
      if (f[n - 1] - f[n - 2] === 1) c += 6;
      if (f[1] - f[0] < 3 && f[0] < 55) c += 4;
      if (wide && f === v) c += 3;
      if (c < cost) ((cost = c), (best = f));
    }
  }
  return best.length ? best : set.map(pc => snap([pc], mid)).sort((a, b) => a - b);
}
