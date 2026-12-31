// Мелодия: мотив, его сдвиг, развитие, ответ. Несколько вариантов каждой фразы, лучший по правилам.
import { chance, pick, weigh, type Rnd } from './rand';
import { AIM, MOVE, TRIES, WEIGHT } from './rules';
import { from, inScale, mod, snap, step, toneOf, pcs, type Chord } from './theory';
export type Voice = keyof typeof AIM;
export interface Mel {
  /** Шестнадцатые от начала фразы. */
  at: number;
  len: number;
  key: number;
}
/** Аккорд в шаге s от начала фразы. */
export type At = (s: number) => Chord;
export const CELL = 32;
// Ритм двух тактов: x начало ноты, «-» тянется, «.» молчит.
const V = [
    '....x-x-x--x----x---............',
    '..x-x-x-x--x--x-----............',
    'x--x--x-x---x---x-----..........',
    '......x-x-x-x-x---x-----........',
    '..x-x---x-x-x---..x-x-----......',
    'x-----x-x--x------..x-x-x---....',
    '....x--x--x-x---x-------........',
    'x-x-x---..x-x-x-x------.........',
    '..x--x--x--x--x-------..........',
    '....x-x---x-x---..x-x-x-----....',
  ],
  C = [
    'x-----x--x--------x-x-x-x------.',
    'x---x--x--------x---x--x--------',
    'x--x--x-----x-x-x--x--x-------..',
    '..x-x---x-----x---------..x-x-x-',
    'x-------x--x--x---------..x-x-x-',
    'x-x-x-----x-x---x-----x---------',
    '....x-x-x--x--x---x-----........',
    'x--x----x--x--x-------x-x-x-----',
    'x---x---x--x--x-------..x-x-----',
    '..x--x--x-x---x-------..........',
    'x-----x-x-----x---x-----x-------',
  ],
  P = [
    'x---x---x--x--x-x-------........',
    '..x-x-x-x---x---x-----..........',
    'x--x--x-x-------x--x--x-x-------',
    '....x-x-x-x-x---x-x-----........',
    'x-----x-x-----x-x-------........',
  ],
  S = [
    'x-xxx-x-x--x--x-x-x-x---......xx',
    '..x-xxx-x-x-x---xxx-x-x---x-----',
    'x--x--xxx-x-x-x-x-----..x-xxx-x-',
    '....xxxxx-x-x---x-xxx-----..x-x-',
    'x-x-xxx-x---x-x-xxx-x-x-x-------',
    'x-----xxx-x-x--x--x-----........',
    '..xxx-x-x-xxx-x-x---x-----......',
  ],
  R = [
    'x--x--x-....x-x-x--x--x-........',
    'x-x---x-x-------x-x---x---x-----',
    '..x-x-x---x-----..x-x-x-----....',
    'x-----x-x-x-----................',
    'x--x--x---x-x---x--x--x---------',
    '....x-x-x---x-------x-x-x-------',
    'x-xx--x---......x-xx--x-x---....',
  ],
  // последние два такта фразы: приход и долгая нота
  END = [
    'x--x--x-x-----------------......',
    '..x-x-x-x--x--------------......',
    'x---x---x---------------........',
    'x-x-x--x--x---------------......',
    '..x--x--x-------------..........',
    'x-----x-x-----------------......',
  ],
  ENDV = ['x-x-x---x-----------............', '..x-x-x-x-------................', 'x--x--x---------................', '....x-x-x-x---------............'],
  // развитие: дробнее, просится вверх
  B = [
    'x-x-x-x-x--x----x-x-x-x-x--x----',
    'x--x--x--x--x---x--x--x--x--x---',
    '..x-x-x-x-x-x-----x-x-x-x-------',
    'x---x-x-x---x-x-x---x-x-x-------',
    'x-----x-x-x-x---..x-x-x-x-x-----',
  ];
for (const [n, l] of Object.entries({ V, C, P, S, R, END, ENDV, B })) for (const s of l) if (s.length !== CELL) throw new Error(`ритм ${n} ${s.length}: ${s}`);
const parse = (s: string): { at: number; len: number }[] => {
  const o: { at: number; len: number }[] = [];
  for (let i = 0; i < s.length; i++)
    if (s[i] === 'x') {
      let n = 1;
      while (s[i + n] === '-') n++;
      o.push({ at: i, len: n });
    }
  return o;
};
/** Долгая или стоит на половине такта: её слышно как опору. */
const strong = (m: { at: number; len: number }) => m.len >= 4 || (m.at % 8 === 0 && m.len >= 2);
/** Чем спета нота: аккорд у нот перед сменой гармонии — следующий, если нота туда тянется. */
export const under = (c: At, m: { at: number; len: number }) => c(m.at % 8 >= 6 && (m.at % 8) + m.len > 8 ? m.at + 8 - (m.at % 8) : m.at);
/** 0 — звук аккорда, 1 — на полтона выше звука аккорда. */
function harsh(c: Chord, n: number): number {
  const i = from(c, n);
  // густые краски (♭9, ♯9, ♯5) хороши проходом, но долго на них не стоят
  if (c.tones.some(t => mod(t) === i)) return (i === 0 && c.tones.includes(11)) || c.tones.some(t => (t === 13 || t === 15 || t === 8) && mod(t) === i) ? 0.4 : 0;
  return c.tones.some(t => mod(t + 1) === i) ? 1 : 0.3;
}
/** Поправить ноту под аккорд, если она долгая и мешает или вышла из лада. */
export function settle(c: Chord, n: number, long: boolean, prev?: number): number {
  let q = inScale(c, n) ? n : snap(c.scale, n);
  if (long && harsh(c, q) > 0.6) {
    const set = pcs(c),
      a = snap(set, q),
      b = a < q ? snap(set, q + 1) : snap(set, q - 1);
    q = prev === undefined || Math.abs(a - prev) <= Math.abs(b - prev) || Math.abs(b - q) > 2 ? a : b;
  }
  return q;
}
function walk(r: Rnd, rh: string, base: number, c: At, first: number, v: Voice, bias: number, target?: number[]): Mel[] {
  const aim = AIM[v],
    ns = parse(rh),
    out: Mel[] = [];
  // сдвинутый мотив мог уйти из регистра: продолжение начинаем внутри него
  let n = Math.max(aim.lo + 2, Math.min(aim.hi - 2, first)),
    leap = 0,
    same = 0;
  ns.forEach((m, i) => {
    const w = { at: base + m.at, len: m.len },
      ch = under(c, w),
      s = strong(w);
    if (i === 0) n = settle(ch, s ? snap(pcs(ch), n) : snap(ch.scale, n), s);
    else {
      const lean = bias * Math.cos((i / ns.length) * Math.PI),
        last = i === ns.length - 1,
        opts: { q: number; w: number }[] = [];
      for (let k = -7; k <= 7; k++) {
        const q = k ? step(ch, n, k) : inScale(ch, n) ? n : snap(ch.scale, n);
        if (q < aim.lo || q > aim.hi) continue;
        let x = MOVE[Math.abs(k)] * Math.exp(Math.sign(k) * lean * 0.7);
        if (s) x *= harsh(ch, q) === 0 ? 2.6 : harsh(ch, q) > 0.6 ? 0.05 : 0.6;
        if (Math.abs(q - n) === 6 || Math.abs(q - n) > 12) x *= 0.05;
        // после скачка — шагом назад
        if (leap && (Math.sign(k) === leap || Math.abs(k) > 2)) x *= 0.25;
        if (!k && same > 1) x *= 0.1;
        x *= Math.exp(-(((q - aim.mid) / 9) ** 2));
        if (last && target) x *= target.includes(mod(q)) ? 6 : 0.08;
        opts.push({ q, w: x });
      }
      const q = opts.length ? weigh(r, opts, o => o.w).q : snap(ch.scale, aim.mid);
      leap = Math.abs(q - n) > 5 ? Math.sign(q - n) : 0;
      same = q === n ? same + 1 : 0;
      n = q;
    }
    out.push({ ...w, key: n });
  });
  return out;
}
/** Тот же мотив в новом месте: те же шаги по ладу, начало сдвинуто на k ступеней. */
export function shift(cell: Mel[], by: number, k: number, c: At): Mel[] {
  const out: Mel[] = [];
  let prev = 0;
  cell.forEach((m, i) => {
    const w = { at: m.at + by, len: m.len },
      ch = under(c, w);
    let q: number;
    if (i === 0) q = step(ch, snap(ch.scale, m.key), k);
    else {
      // разница в ступенях по высоте: терция остаётся терцией
      const d = m.key - cell[i - 1].key,
        deg = Math.sign(d) * Math.round(Math.abs(d) * (7 / 12) + (Math.abs(d) === 1 ? 0.45 : 0));
      q = deg ? step(ch, prev, deg) : inScale(ch, prev) ? prev : snap(ch.scale, prev);
    }
    q = settle(ch, q, strong(w), prev || undefined);
    out.push({ ...w, key: q });
    prev = q;
  });
  return out;
}
/** Перенести готовые ноты на другие аккорды, меняя как можно меньше. */
export const refit = (ns: Mel[], by: number, c: At): Mel[] =>
  ns.map(m => {
    const w = { at: m.at + by, len: m.len };
    return { ...w, key: settle(under(c, w), m.key, strong(w)) };
  });
const curve = (x: number, best: number, w: number) => Math.exp(-(((x - best) / w) ** 2));
const signs = (c: Mel[]) => c.slice(1).map((m, i) => m.key - c[i].key);
/** Похожесть двух ячеек по ходам, 0..1. */
export function alike(a: Mel[], b: Mel[]): number {
  const x = signs(a),
    y = signs(b),
    n = Math.max(x.length, y.length);
  if (!n) return 1;
  let s = 0;
  for (let i = 0; i < Math.min(x.length, y.length); i++) s += x[i] === y[i] ? 1 : Math.sign(x[i]) === Math.sign(y[i]) ? 0.7 : Math.abs(x[i] - y[i]) < 3 ? 0.3 : 0;
  return s / n;
}
/** Есть за что зацепиться: один-два хода от большой терции и долгая нота, взятая раньше доли. */
function hook(c: Mel[]): number {
  const big = signs(c).filter(x => Math.abs(x) >= 4 && Math.abs(x) <= 9).length,
    sync = c.some(m => m.at % 4 !== 0 && m.len >= 3);
  return (big === 1 || big === 2 ? 0.6 : 0) + (sync ? 0.4 : 0);
}
export interface Judged {
  score: number;
  by: Record<string, number>;
}
/** Оценка фразы. ends — классы нот, где фраза должна кончиться. */
export function judge(ns: Mel[], cells: Mel[][], c: At, v: Voice, ends: number[]): Judged {
  const aim = AIM[v],
    keys = ns.map(n => n.key),
    d = signs(ns),
    bars = cells.length * 2,
    lo = Math.min(...keys),
    hi = Math.max(...keys),
    str = ns.filter(strong),
    share = (a: unknown[], b: unknown[]) => (b.length ? a.length / b.length : 1),
    home = c(0).home,
    penta = [0, 2, 4, 7, 9].map(x => mod(x + home)),
    leaps = d.map((x, i) => [x, d[i + 1]] as const).filter(([x]) => Math.abs(x) > 5);
  let turns = 0,
    runs = 0,
    run = 0;
  for (let i = 1; i < d.length; i++) if (d[i] * d[i - 1] < 0) turns++;
  for (const x of d) {
    run = x ? 0 : run + 1;
    if (run > 2) runs++;
  }
  const top = keys.indexOf(hi),
    place = ns[top].at / (bars * 16),
    steps = share(
      d.filter(x => x && Math.abs(x) <= 2),
      d.filter(x => x),
    ),
    by: Record<string, number> = {
      tones: str.reduce((s, n) => s + (harsh(under(c, n), n.key) === 0 ? 1 : 0), 0) / Math.max(1, str.length),
      clash: Math.min(1, str.filter(n => harsh(under(c, n), n.key) > 0.6).length / 2),
      steps: curve(steps, v === 'solo' ? 0.6 : 0.64, 0.22),
      recover: leaps.length ? share(leaps.filter(([x, y]) => y === undefined || (x * y <= 0 && Math.abs(y) <= 4)), leaps) : 0.8,
      rough: Math.min(1, d.filter(x => [6, 10, 11].includes(Math.abs(x)) || Math.abs(x) > 12).length / 2),
      wide: Math.min(1, Math.max(0, d.filter(x => Math.abs(x) >= 8).length - 1) / 2),
      hook: hook(cells[0]),
      out: Math.min(1, keys.filter(k => k < aim.lo || k > aim.hi).length / 3),
      range: curve(hi - lo, v === 'verse' ? 10 : 12.5, 4),
      place: curve(keys.reduce((a, b) => a + b, 0) / keys.length, aim.mid, 3.5),
      peak: (keys.filter(k => k === hi).length <= 2 ? 0.6 : 0.1) + 0.4 * curve(place, 0.62, 0.25),
      dull: Math.min(1, runs / 2 + (new Set(keys).size < 5 ? 0.7 : 0)),
      zigzag: Math.max(0, turns / Math.max(1, d.length) - 0.55) * 2,
      penta: share(ns.filter(n => penta.includes(mod(n.key))), ns),
      end: ends.includes(mod(keys[keys.length - 1])) ? 1 : 0,
      arrive: Math.abs(d[d.length - 1] ?? 0) <= 4 ? 1 : 0,
      dense: curve(ns.length / bars, aim.notes, 1.4),
      echo: cells.length > 1 ? Math.max(alike(cells[0], cells[1]), cells[2] ? alike(cells[0], cells[2]) : 0) : 1,
      answer: cells.length > 3 ? 1 - alike(cells[0], cells[3]) : 0.5,
    };
  let score = 0;
  for (const k of Object.keys(WEIGHT) as (keyof typeof WEIGHT)[]) score += WEIGHT[k] * by[k];
  return { score, by };
}
export interface Phrase extends Judged {
  notes: Mel[];
  cells: Mel[][];
  /** Лучшая ячейка — мотив. */
  motif: Mel[];
}
/**
 * Фраза из cells ячеек по два такта. Форма четырёх: мотив, сдвиг, развитие, приход.
 * Форма двух: мотив и приход (подводка в четыре такта). ends — классы нот конца.
 */
export function phrase(r: Rnd, v: Voice, count: number, c: At, ends: number[]): Phrase {
  const lib = { verse: V, pre: P, chorus: C, solo: S, riff: R }[v],
    end = v === 'verse' ? ENDV : END,
    aim = AIM[v];
  let best: Phrase | null = null;
  for (let t = 0; t < TRIES[v]; t++) {
    const ra = pick(r, lib),
      first = aim.mid + ((r() * 9) | 0) - 5,
      bias = r() * 2.4 - 1.2,
      a = walk(r, ra, 0, c, first, v, bias),
      cells = [a];
    if (count === 4) {
      const form = r();
      cells.push(shift(a, CELL, pick(r, [0, 0, 1, -1, 2, -2, 3]), c));
      if (form < 0.55 || v === 'solo') {
        const rb = v === 'solo' ? pick(r, S) : v === 'verse' ? pick(r, V) : pick(r, B),
          prev = cells[1][cells[1].length - 1].key;
        cells.push(walk(r, rb, CELL * 2, c, prev + pick(r, [2, 3, 5, -2]), v, -0.6));
      } else cells.push(shift(a, CELL * 2, pick(r, [2, 3, 1, -1, 4]), c));
    } else if (count === 8) throw new Error('фраза длиннее восьми тактов');
    const last = cells[cells.length - 1],
      re = v === 'riff' ? pick(r, R) : pick(r, end);
    if (count > 1) cells.push(walk(r, re, CELL * (count - 1), c, last[last.length - 1].key + pick(r, [-2, 0, 2, 3, -4]), v, 0.4, ends));
    // стык ячеек без провала
    const notes = cells.flat(),
      j = judge(notes, cells, c, v, ends);
    if (chance(r, 0.02)) j.score += 0.05;
    if (!best || j.score > best.score) best = { ...j, notes, cells, motif: a };
  }
  return best!;
}
export { toneOf };
/** Та же фраза с другим концом: первые ячейки те же, приход сочиняется заново под новые аккорды. */
export function reend(r: Rnd, v: Voice, src: Phrase, c: At, ends: number[]): Phrase {
  const end = v === 'verse' ? ENDV : END,
    n = src.cells.length,
    keep = src.cells.slice(0, n - 1).map(x => refit(x, 0, c)),
    last = keep[n - 2],
    from = last[last.length - 1].key;
  let best: Phrase | null = null;
  for (let t = 0; t < 40; t++) {
    const cells = [...keep, walk(r, pick(r, end), CELL * (n - 1), c, from + pick(r, [-2, 0, 2, 3, -4]), v, r() * 1.4 - 0.2, ends)],
      notes = cells.flat(),
      j = judge(notes, cells, c, v, ends);
    if (!best || j.score > best.score) best = { ...j, notes, cells, motif: src.motif };
  }
  return best!;
}
