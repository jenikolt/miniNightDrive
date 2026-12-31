// Запас материала: обороты в ля миноре, рисунки баса, арпеджио и ударных. Песня берёт по одному из каждого ряда.
import type { Rnd } from './rand';
import type { TapeId } from './schema';
/** Восемь тактов, точка — прежний аккорд. Куплет стоит на месте или топчется вокруг тоники. */
export const VERSE = [
  'Am . . . F/A . Em/A .',
  'Am . F . Dm . Em .',
  'Am . . . Dm . F .',
  'Am . Em . F . . .',
  'Am . Dm/A . F/A . Am .',
  'Am . C/G . F . Em .',
  'Am . . . F . . .',
  'Am . Am/G . F . Em .',
  'Am . Bb/A . Am . Em .',
  'Am . Dm . Am . F .',
  'Am . F . C/G . Em .',
  'Am . . . Em/G . . .',
];
/** Припев движется, но не радуется: мажорные аккорды только проходом, в конец просится минор. */
export const CHORUS = [
  'F . Em . Am . . .',
  'Dm . Am . F . Em .',
  'F . C/E . Dm . Am .',
  'Am . F . Dm . Em .',
  'Dm . F . Am . Em .',
  'F . Am . Dm . Em .',
  'Am . Em . Dm . F .',
  'Am . Dm . F . Em .',
  'F . Dm . Am . Em .',
  'Dm . Am/C . F . E7sus E',
  'F . G . Am . Em .',
  'Am . C/G . Dm . F .',
];
/** Четыре такта подводки: напряжение, которое не разрешается до припева. */
export const PRE = ['Dm . F .', 'F . Em .', 'Dm . . Em', 'F . . Em', 'Dm . E7sus E', 'Bb . Dm .', 'Dm . Em .'];
/** Чужие ходы, которые брать нельзя: корни подряд от тоники. Проверяет тест. */
export const TAKEN = ['0 10 8 5', '8 10 7 8', '0 11 8 5'];
/** Краски: один и тот же аккорд всю песню окрашен одинаково. */
export const COLOUR: Record<string, string[]> = { Am: ['Am', 'Am', 'Am9', 'Am7'], F: ['F', 'Fmaj7', 'Fmaj7', 'Fadd9'], Dm: ['Dm', 'Dm7', 'Dm9'], Em: ['Em', 'Em7'], G: ['G', 'Gsus'] };
export interface BassLine {
  id: string;
  /** Два такта шестнадцатых: r основа, R с ударением, o октава, 5 квинта, - держать, точка — тишина. */
  verse: string;
  full: string;
  /** long — звук с медленным закрытием фильтра, pulse — короткий. */
  mode: 'long' | 'pulse';
  tapes: string;
}
export const BASS: BassLine[] = [
  { id: 'eights', verse: 'R.r.r.r.r.r.r.r.R.r.r.r.r.r.r.r.', full: 'R.r.r.r.R.r.r.r.R.r.r.r.R.r.r.r.', mode: 'pulse', tapes: 'evening late' },
  { id: 'sweep', verse: 'R-------------------------------', full: 'R.r.r.r.R.r.r.r.R.r.r.r.R.r.r.r.', mode: 'long', tapes: 'evening rain' },
  { id: 'halves', verse: 'R---------------R-----------r---', full: 'R-----r-R-----r-R-----r-R---r-r-', mode: 'long', tapes: 'evening rain' },
  { id: 'dotted', verse: 'R--r--r-----r---R--r--r-----r---', full: 'R--r--r-R--r--r-R--r--r-R--r--r-', mode: 'pulse', tapes: 'evening late' },
  { id: 'heart', verse: 'R.r.........r.r.R.r.........r.r.', full: 'R.r.....R.r...r.R.r.....R.r.r.r.', mode: 'pulse', tapes: 'evening rain' },
  { id: 'push', verse: 'R-----------..r-R-------r-----..', full: 'R.r.r.r---r.r.r.R.r.r.r---r.r.r.', mode: 'long', tapes: 'evening' },
  { id: 'hole', verse: 'R.r.....r.r.r...R.r.....r.r.r...', full: 'R.r.r...r.r.r.r.R.r.r...r.r.r.r.', mode: 'pulse', tapes: 'evening late' },
  { id: 'motor', verse: 'R.rrr.rrr.rrr.rrR.rrr.rrr.rrr.rr', full: 'RrrrRrrrRrrrRrrrRrrrRrrrRrrrRrrr', mode: 'pulse', tapes: 'late' },
  { id: 'jump', verse: 'R.r.r.r.R.r.r.o.R.r.r.r.R.r.o.r.', full: 'R.o.r.o.R.o.r.o.R.o.r.o.R.o.r.o.', mode: 'pulse', tapes: 'late' },
  { id: 'drone', verse: 'R-------------------------------', full: 'R---------------r---------------', mode: 'long', tapes: 'rain' },
];
export interface ArpLine {
  id: string;
  /** Ступени стопки аккорда, −1 — пауза. Длина не обязана делить такт: рисунок возвращается в начало каждые два такта. */
  steps: number[];
  /** Шестнадцатых на шаг. */
  every: 1 | 2;
  tapes: string;
}
export const ARP: ArpLine[] = [
  { id: 'wave', steps: [0, 1, 2, 3, 4, 3, 2, 1], every: 1, tapes: 'evening late' },
  { id: 'turn3', steps: [0, 2, 3], every: 1, tapes: 'evening late' },
  { id: 'pairs', steps: [0, 0, 2, 2, 1, 1, 3, 3], every: 1, tapes: 'late' },
  { id: 'slow', steps: [0, 2, 1, 3], every: 2, tapes: 'evening rain' },
  { id: 'gap', steps: [0, -1, 2, 3, -1, 1, 2, -1], every: 1, tapes: 'evening' },
  { id: 'five', steps: [0, 2, 4, 1, 3], every: 1, tapes: 'evening late' },
  { id: 'drop', steps: [4, 2, 0, 3, 1, 0], every: 1, tapes: 'evening' },
  { id: 'drip', steps: [0, -1, 3, -1, -1, 2, -1, -1], every: 2, tapes: 'rain' },
  { id: 'stair', steps: [0, 1, 3, 0, 2, 4, 0, 1], every: 1, tapes: 'evening' },
  { id: 'eight', steps: [0, 3, 1, 3, 2, 3, 1, 3], every: 2, tapes: 'evening rain' },
  { id: 'lean', steps: [0, 0, 3, 0, 0, 2, 0, 1], every: 1, tapes: 'evening late' },
];
export interface Groove {
  id: string;
  /** По два такта: бочка и малый. Половинный счёт в куплете, полный в припеве. */
  kick: [string, string];
  snare: [string, string];
  hat: string;
  tapes: string;
}
const HALF = '........S...............S.......',
  FULL = '....S.......S.......S.......S...';
export const GROOVES: Groove[] = [
  { id: 'highway', kick: ['K...............K.........k.....', 'K.......K.k.....K.......K.......'], snare: [HALF, FULL], hat: '..h...h...h...h...h...h...h...h.', tapes: 'evening late' },
  { id: 'tunnel', kick: ['K.............k.K...............', 'K.....k.K.......K.....k.K.....k.'], snare: [HALF, FULL], hat: '................................', tapes: 'evening' },
  { id: 'steady', kick: ['K.......K.......K.......K.......', 'K...K...K...K...K...K...K...K...'], snare: ['............S...............S...', FULL], hat: '..h...h...h...h...h...h...h...h.', tapes: 'evening late' },
  { id: 'heavy', kick: ['K.........k.....K...............', 'K.........k.....K.....k...k.....'], snare: [HALF, HALF], hat: 'h...h...h...h...h...h...h...h...', tapes: 'evening' },
  { id: 'limp', kick: ['K..k............K..k............', 'K..k....K.......K..k....K.k.....'], snare: [HALF, FULL], hat: '....h.......h.......h.......h.h.', tapes: 'evening' },
  { id: 'chase', kick: ['K...K...K...K...K...K...K...K...', 'K...K...K...K...K...K...K...K.k.'], snare: [HALF, FULL], hat: 'h.hhh.hhh.hhh.hhh.hhh.hhh.hhh.hh', tapes: 'late' },
  { id: 'far', kick: ['K...............................', 'K...............K...............'], snare: ['................................', '........................S.......'], hat: '................................', tapes: 'rain' },
];
export const fits = <T extends { tapes: string }>(a: readonly T[], tape: TapeId) => a.filter(x => x.tapes.includes(tape));
/** Строка оборота → аккорд на каждый такт, краски из словаря песни. */
export const bars = (line: string, tint: Record<string, string>): string[] => {
  const out: string[] = [];
  for (const w of line.split(' ')) out.push(w === '.' ? out[out.length - 1] : (tint[w] ?? w));
  return out;
};
export const tints = (r: Rnd): Record<string, string> => Object.fromEntries(Object.entries(COLOUR).map(([k, a]) => [k, a[(r() * a.length) | 0]]));
