// Гармония: четырёхтактные обороты и переходы между ними. Записано в до мажоре (ля миноре), по полтакта; «.» — аккорд держится.
import type { SectionId } from './schema';
import { pick, weigh, type Rnd } from './rand';
export type Mode = 'major' | 'minor';
/** call — зовёт дальше (доминанта, sus), home — пришли, loop — замыкается сам на себя. */
export type End = 'call' | 'home' | 'loop';
export interface Turn {
  id: string;
  at: string[];
  end: End;
  /** Где уместен и насколько. */
  use: Partial<Record<'verse' | 'pre' | 'chorus' | 'solo', number>>;
  mode: Mode | 'both';
}
const T = (id: string, mode: Turn['mode'], end: End, use: Turn['use'], text: string): Turn => {
  const at: string[] = [];
  for (const bar of text.split('|')) {
    const q = bar.trim().split(/\s+/);
    for (let i = 0; i < 2; i++) at.push(!q[i] || q[i] === '.' ? at[at.length - 1] : q[i]);
  }
  if (at.length !== 8) throw new Error(`оборот ${id}`);
  return { id, mode, end, use, at };
};
export const TURNS: Turn[] = [
  // припевы: «королевская дорога» IV–V–iii–vi и её родня
  T('royal', 'both', 'loop', { chorus: 5, solo: 3 }, 'FM9 . | G13 . | Em7 . | Am9 .'),
  T('royalSus', 'both', 'loop', { chorus: 4, solo: 2 }, 'FM9 . | G9sus G13 | Em7 . | Am9 Gm9'),
  T('royalAlt', 'both', 'loop', { chorus: 4, solo: 2 }, 'FM9 . | G13 . | Em7 . | A7#5 .'),
  T('dusk', 'both', 'loop', { chorus: 5, solo: 4, verse: 1 }, 'FM9 . | E7#9 . | Am9 . | Gm9 C13'),
  T('duskD', 'both', 'loop', { chorus: 3, solo: 3 }, 'FM9 . | E7b9 . | Am9 . | D13 .'),
  T('twoFive', 'both', 'loop', { chorus: 3, solo: 3 }, 'Dm9 . | G13 . | Em7 . | A7b9 .'),
  T('shade', 'major', 'loop', { chorus: 3 }, 'FM9 . | Fm6 . | Em7 . | A7b9 .'),
  T('stairs', 'major', 'call', { chorus: 2, pre: 2 }, 'FM9 Em7 | Dm9 CM9 | FM9 Em7 | Dm9 G9sus'),
  T('circle', 'minor', 'loop', { chorus: 4, solo: 3 }, 'Dm9 . | G13 . | CM9 FM9 | Bm7b5 E7b9'),
  // припев пришёл домой
  T('homeA', 'major', 'home', { chorus: 4 }, 'Dm9 . | G9sus G13 | CM9 . | C69 .'),
  T('homeB', 'major', 'home', { chorus: 4 }, 'FM9 G13 | Em7 A7b9 | Dm9 G13 | C69 .'),
  T('homeC', 'major', 'home', { chorus: 3 }, 'FM9 . | Em7 A7b9 | Dm9 G9sus | CM9 .'),
  T('homeD', 'major', 'home', { chorus: 2 }, 'AbM7 . | Bb9 . | CM9 . | C69 .'),
  T('homeE', 'minor', 'home', { chorus: 4 }, 'FM9 G13 | Em7 Am9 | Bm7b5 E7b9 | Am9 .'),
  T('homeF', 'minor', 'home', { chorus: 4 }, 'Dm9 . | E7#9 . | Am9 . | Am9 .'),
  T('homeG', 'minor', 'home', { chorus: 2 }, 'FM9 . | G13 . | Am9 . | D13 Am9'),
  // куплеты
  T('walk', 'major', 'call', { verse: 4 }, 'CM9 . | Am9 . | Dm9 . | G9sus .'),
  T('slide', 'major', 'call', { verse: 4 }, 'CM9 . | Gm9 C13 | FM9 . | Fm6 Bb9'),
  T('climb', 'major', 'call', { verse: 3 }, 'CM9 . | Em7 . | FM9 . | G9sus .'),
  T('pass', 'major', 'call', { verse: 3 }, 'CM9 . | C#dim7 . | Dm9 . | G13 .'),
  T('rise', 'both', 'call', { verse: 2, pre: 3 }, 'Dm9 . | Em7 . | FM9 . | G9sus .'),
  T('vamp', 'major', 'loop', { verse: 3 }, 'CM9 . | FM9 . | CM9 . | FM9 G9sus'),
  T('swing', 'major', 'call', { verse: 2 }, 'CM9 . | F#m7b5 B7b9 | Em7 A7b9 | Dm9 G13'),
  T('six', 'both', 'call', { verse: 2 }, 'Am9 . | D13 . | Dm9 . | G9sus G13'),
  T('dorian', 'minor', 'loop', { verse: 4 }, 'Am9 . | D13 . | Am9 . | D13 .'),
  T('night', 'minor', 'call', { verse: 4 }, 'Am9 . | FM9 . | Dm9 . | E7b9 .'),
  T('down', 'minor', 'call', { verse: 3 }, 'Am9 . | G13 . | FM9 . | E7#9 .'),
  T('still', 'minor', 'call', { verse: 3 }, 'Am9 . | Em7 . | FM9 . | E7b9 .'),
  // подводки
  T('lean', 'major', 'call', { pre: 3 }, 'FM9 . | Em7 Am9 | Dm9 . | G9sus .'),
  T('lament', 'major', 'call', { pre: 3 }, 'F#m7b5 . | Fm6 . | Em7 A7b9 | Dm9 G9sus'),
  T('lift', 'major', 'call', { pre: 2 }, 'Am9 . | AbM7 . | Bb9 . | G9sus G13'),
  T('gate', 'minor', 'call', { pre: 4 }, 'Dm9 . | Em7 . | FM9 . | E7b9 .'),
  T('gateB', 'minor', 'call', { pre: 3 }, 'Bm7b5 . | E7b9 . | Am9 D13 | FM9 G9sus'),
];
const by = (id: string) => TURNS.find(t => t.id === id)!;
/** Насколько хорошо оборот b продолжает a: последний аккорд тянет к первому. */
export function joins(a: Turn, b: Turn): number {
  const x = a.at[7],
    y = b.at[0],
    A = /^[A-G][b#]?/.exec(x)![0],
    B = /^[A-G][b#]?/.exec(y)![0];
  if (x === y) return 0.25;
  const deg: Record<string, number> = { C: 0, 'C#': 1, D: 2, E: 4, F: 5, 'F#': 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 },
    d = (deg[B] - deg[A] + 12) % 12;
  // кварта вверх — главное тяготение; секунды — плавный ход; остальное слабее
  return d === 5 ? 1.6 : d === 2 || d === 11 || d === 10 || d === 1 ? 1.2 : d === 9 || d === 8 ? 0.9 : 0.6;
}
const next = (r: Rnd, use: keyof Turn['use'], mode: Mode, prev: Turn | null, end?: End[]) =>
  weigh(
    r,
    TURNS.filter(t => (t.use[use] ?? 0) > 0 && (t.mode === 'both' || t.mode === mode) && (!end || end.includes(t.end))),
    t => t.use[use]! * (prev ? joins(prev, t) : 1),
  );
export interface Harmony {
  verse: Turn[];
  pre: Turn;
  /** Припев 16 тактов: оборот, зовущий, оборот, домой. 8 тактов — первый и последний. */
  chorus: Turn[];
  solo: Turn[];
  mode: Mode;
}
/** Вся гармония песни: один куплет, одна подводка, один припев — они возвращаются. */
export function harmony(r: Rnd, mode: Mode): Harmony {
  const va = next(r, 'verse', mode, null),
    same = r() < 0.6,
    vb = same ? va : next(r, 'verse', mode, va, ['call']),
    last = vb.end === 'call' ? vb : next(r, 'verse', mode, va, ['call']),
    ca = next(r, 'chorus', mode, null, ['loop']);
  // подводка обязана тянуть к первому аккорду припева
  const pre = weigh(
    r,
    TURNS.filter(t => t.use.pre && (t.mode === 'both' || t.mode === mode)),
    t => (t === va || t === last ? 0 : t.use.pre! * joins(t, ca) * joins(last, t)),
  );
  const cb = r() < 0.72 ? ca : next(r, 'chorus', mode, ca, ['loop', 'call']),
    home = next(r, 'chorus', mode, ca, ['home']),
    solo = r() < 0.5 ? ca : next(r, 'solo', mode, home, ['loop']);
  return { verse: [va, last], pre, chorus: [ca, cb, ca, home], solo: [solo, solo], mode };
}
/** Доминанта новой тональности: ею кончается перерыв перед подъёмом. */
export const INTO = ['G9sus', 'G13'];
export const FINAL: Record<Mode, string> = { major: 'C69', minor: 'Am9' };
export const VAMP: Record<Mode, string[]> = { major: ['homeC', 'vamp'], minor: ['homeG', 'dorian'] };
export const turn = by;
export const useOf = (id: SectionId, h: Harmony, r: Rnd): Turn[] =>
  id === 'verse' ? h.verse : id === 'pre' ? [h.pre] : id === 'chorus' ? h.chorus : id === 'solo' ? h.solo : [pick(r, h.verse)];
