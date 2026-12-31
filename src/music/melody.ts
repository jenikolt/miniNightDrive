// Редкая мелодия из длинных нот: фраза на восемь тактов из двухтактных ячеек, между ними тишина. Из многих вариантов берётся лучший.
import { chance, pick, weigh, type Rnd } from './rand';
import { snap, step, toneOf, pcs, type Chord } from './theory';
export interface Mel {
  at: number;
  len: number;
  key: number;
}
/** say — «говорит» в куплете, sing — тянет в припеве, solo — синтезатор. */
export type Kind = 'say' | 'sing' | 'solo';
type Cell = [number, number][];
/** Ячейки: начало и длина в шестнадцатых, два такта. */
const CELLS: Record<Kind, Cell[]> = {
  say: [
    [[4, 2], [6, 2], [8, 6], [16, 8]],
    [[8, 2], [10, 2], [12, 4], [16, 10]],
    [[0, 6], [6, 2], [8, 10]],
    [[2, 2], [4, 2], [6, 4], [12, 10]],
    [[12, 4], [16, 3], [19, 3], [22, 8]],
    [[4, 4], [8, 8], [20, 8]],
  ],
  sing: [
    [[0, 12], [12, 4], [16, 14]],
    [[0, 6], [6, 6], [12, 16]],
    [[4, 8], [12, 4], [16, 14]],
    [[0, 16], [16, 6], [22, 8]],
    [[8, 4], [12, 4], [16, 14]],
    [[0, 4], [4, 12], [20, 10]],
  ],
  solo: [
    [[0, 24]],
    [[0, 12], [12, 4], [16, 14]],
    [[4, 12], [16, 6], [22, 10]],
    [[8, 8], [16, 14]],
    [[0, 10], [10, 6], [16, 14]],
  ],
};
/** Куда целиться: нижняя и верхняя нота, середина. Выше A5 (81) не поём никогда. */
export const RANGE: Record<Kind, [number, number, number]> = { say: [48, 62, 55], sing: [50, 66, 58], solo: [58, 76, 67] };
/** Порядок ячеек: 0 и 1 — две мысли, −1 — молчание, 2 — конец. */
const SHAPE: Record<Kind, number[][]> = {
  say: [[0, -1, 0, 2], [0, 1, 0, -1], [0, -1, 1, -1], [-1, 0, -1, 2]],
  sing: [[0, 1, 0, 2], [0, -1, 0, 2], [0, 1, 0, 2], [0, 1, 2, -1]],
  solo: [[0, 1, 0, 2], [0, 1, 2, -1], [0, 0, 1, 2]],
};
/** Веса отбора: что крутить, если мелодия не нравится. */
export const WEIGHT = { clash: 6, wide: 1.2, leap: 1.5, still: 5, home: 3, fall: 1.5, mid: 0.25, tritone: 6 };
export function judge(ns: readonly Mel[], at: (s: number) => Chord, kind: Kind): number {
  const W = WEIGHT,
    [, , mid] = RANGE[kind];
  let s = 0,
    lo = 200,
    hi = 0,
    same = 0;
  ns.forEach((n, i) => {
    lo = Math.min(lo, n.key);
    hi = Math.max(hi, n.key);
    s -= Math.abs(n.key - mid) * W.mid;
    if (n.len >= 6)
      for (let q = n.at; q < n.at + n.len; q += 8) if (!toneOf(at(q), n.key)) s -= W.clash * (q === n.at ? 1 : 0.6);
    if (!i) return;
    const d = Math.abs(n.key - ns[i - 1].key);
    if (!d) same++;
    if (d > 5) s -= (d - 5) * W.leap;
    if (d === 6) s -= W.tritone;
  });
  // говорящий голос стоит на одной ноте, поющий ходит шагами
  s -= Math.abs(same / Math.max(1, ns.length - 1) - (kind === 'say' ? 0.5 : 0.15)) * W.still;
  if (hi - lo > 9) s -= (hi - lo - 9) * W.wide;
  if (hi - lo < 3) s -= 4;
  const z = ns[ns.length - 1];
  if ([at(z.at).home, at(z.at).home + 7].some(k => (z.key - k) % 12 === 0)) s += W.home;
  if (z.key < ns[0].key) s += W.fall;
  return s;
}
const TRIES = 60;
export function phrase(r: Rnd, kind: Kind, at: (s: number) => Chord): { notes: Mel[]; score: number } {
  const cells = CELLS[kind],
    [lo, hi, mid] = RANGE[kind];
  let best: Mel[] = [],
    score = -1e9;
  for (let t = 0; t < TRIES; t++) {
    const a = pick(r, cells),
      three = [a, pick(r, cells.filter(c => c !== a)), pick(r, cells)],
      walk = three.map(c => c.map(() => weigh(r, [-2, -1, 0, 1, 2], (_, i) => (kind === 'say' ? [0.5, 2, 4, 1.4, 0.4] : [1, 3, 0.8, 2.2, 1])[i]))),
      shape = pick(r, SHAPE[kind]),
      from = snap(pcs(at(0)), mid + ((r() * 7) | 0) - 2),
      out: Mel[] = [];
    let k = from;
    shape.forEach((c, i) => {
      if (c < 0) return;
      // мысль начинается с одного места, а дальше ложится на свои аккорды
      k = snap(pcs(at(i * 32 + three[c][0][0])), c === 0 ? from : k);
      three[c].forEach(([s, len], j) => {
        const q = i * 32 + s;
        if (j) k = step(at(q), k, walk[c][j]);
        if (len >= 6 && !toneOf(at(q), k)) k = snap(pcs(at(q)), k + (chance(r, 0.5) ? 1 : -1));
        while (k > hi) k = snap(pcs(at(q)), k - 5);
        while (k < lo) k = snap(pcs(at(q)), k + 5);
        out.push({ at: q, len, key: k });
      });
    });
    // небольшой случай в счёте: иначе у одинаковых аккордов побеждает одна и та же фраза
    const s = judge(out, at, kind) + r() * 4;
    if (s > score) ((score = s), (best = out));
  }
  return { notes: best, score };
}
