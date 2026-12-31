// План песни: форма, тональность, темп, состав. Каждая следующая не похожа на предыдущую.
import type { SectionId, TapeId } from './schema';
import { GROOVES, type Groove } from './grooves';
import type { Mode } from './turns';
import { chance, pick, span, weigh, type Rnd } from './rand';
export type LeadInst = 'synth' | 'gtrLead' | 'vibes' | 'epLead';
export interface Plan {
  tape: TapeId;
  key: number;
  mode: Mode;
  bpm: number;
  groove: Groove;
  form: [SectionId, number][];
  /** Подъём последнего припева, полутонов. */
  lift: number;
  lead: LeadInst;
  solo: LeadInst;
  /** Кто играет отыгрыш вступления. */
  riff: 'ep' | 'bell' | 'brass' | 'gtrLead' | 'vibes';
  /** Акценты в припеве. */
  stab: 'brass' | 'poly' | null;
  /** Гитара в куплете: перебор или удары. */
  verseGtr: 'arp' | 'chank';
  intro: 0 | 1 | 2;
  end: 'fade' | 'ring';
  /** Насколько плотно играют ударные, 0..1. */
  drums: number;
}
const FORMS: [SectionId, number][][] = [
  [['intro', 8], ['verse', 16], ['pre', 8], ['chorus', 16], ['intro', 4], ['verse', 8], ['pre', 8], ['chorus', 16], ['solo', 8], ['break', 4], ['chorus', 16], ['outro', 8]],
  [['intro', 8], ['verse', 16], ['pre', 4], ['chorus', 16], ['intro', 4], ['verse', 8], ['pre', 4], ['chorus', 16], ['solo', 8], ['break', 4], ['chorus', 16], ['outro', 8]],
  [['intro', 4], ['verse', 16], ['pre', 8], ['chorus', 8], ['verse', 8], ['pre', 8], ['chorus', 16], ['solo', 8], ['break', 4], ['chorus', 16], ['outro', 8]],
  [['intro', 4], ['chorus', 8], ['intro', 4], ['verse', 16], ['pre', 4], ['chorus', 16], ['verse', 8], ['pre', 4], ['chorus', 16], ['break', 8], ['chorus', 16], ['outro', 8]],
  [['intro', 4], ['verse', 16], ['pre', 4], ['chorus', 8], ['intro', 4], ['verse', 8], ['pre', 4], ['chorus', 8], ['solo', 8], ['break', 4], ['chorus', 16], ['outro', 8]],
  [['intro', 8], ['verse', 8], ['pre', 4], ['chorus', 8], ['intro', 4], ['verse', 8], ['pre', 4], ['chorus', 16], ['break', 4], ['chorus', 16], ['outro', 6]],
  [['intro', 4], ['verse', 8], ['pre', 4], ['chorus', 16], ['intro', 4], ['verse', 8], ['pre', 4], ['chorus', 16], ['solo', 8], ['break', 4], ['chorus', 16], ['outro', 6]],
  [['intro', 8], ['verse', 8], ['pre', 8], ['chorus', 16], ['intro', 4], ['verse', 8], ['pre', 8], ['chorus', 16], ['break', 4], ['chorus', 16], ['outro', 8]],
  [['intro', 8], ['verse', 16], ['pre', 4], ['chorus', 16], ['verse', 8], ['pre', 4], ['chorus', 8], ['solo', 16], ['break', 4], ['chorus', 16], ['outro', 8]],
];
export const barsOf = (f: [SectionId, number][]) => f.reduce((s, x) => s + x[1], 0);
/** Что запомнить о песне, чтобы следующая отличалась. */
export interface Past {
  key: number;
  title: string;
  bpm: number;
  groove: string;
  lead: LeadInst;
  mode: Mode;
}
export const pastOf = (p: Plan, name: string): Past => ({ title: name, key: p.key, bpm: p.bpm, groove: p.groove.id, lead: p.lead, mode: p.mode });
export function plan(r: Rnd, tape: TapeId, past: readonly Past[]): Plan {
  const prev = past[past.length - 1],
    recent = past.slice(-3).map(p => p.groove),
    slow = tape !== 'evening',
    groove = weigh(r, GROOVES, g => (recent.includes(g.id) ? 0 : slow && g.bpm[0] > 95 ? 0.15 : 1));
  let bpm = Math.round(span(r, groove.bpm[0], groove.bpm[1]));
  // соседние песни — не ближе четырёх ударов в минуту
  if (prev && Math.abs(bpm - prev.bpm) < 4) {
    const up = prev.bpm + 4 + ((r() * 3) | 0),
      dn = prev.bpm - 4 - ((r() * 3) | 0);
    bpm = dn < 85 || (up <= 105 && Math.abs(up - (groove.bpm[0] + groove.bpm[1]) / 2) < Math.abs(dn - (groove.bpm[0] + groove.bpm[1]) / 2)) ? up : dn;
  }
  bpm = Math.max(85, Math.min(105, bpm));
  // новая тональность: терция или кварта от прежней, реже тон; та же и соседний полутон не годятся
  const key = weigh(r, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], k => {
    if (!prev) return 1;
    const d = Math.abs(((k - prev.key + 18) % 12) - 6);
    return [0, 0, 1, 2, 2, 1.6, 0.5][d] * (past.slice(-4).some(p => p.key === k) ? 0.25 : 1);
  });
  const mode: Mode = chance(r, prev?.mode === 'minor' ? 0.2 : 0.45) ? 'minor' : 'major',
    form = weigh(r, FORMS, f => {
      const s = (barsOf(f) * 240) / bpm;
      // три с четвертью — четыре с половиной минуты, чаще около четырёх; прошлая длина не повторяется
      return s > 190 && s < 278 ? 1 / (1 + ((s - 235) / 30) ** 2) + 0.15 : 0;
    }),
    lead = weigh(r, ['synth', 'gtrLead', 'vibes', 'epLead'] as const, l => (prev?.lead === l ? 0 : tape === 'evening' ? { synth: 4, gtrLead: 3, vibes: 2, epLead: 2 }[l] : { synth: 2, gtrLead: 2, vibes: 3, epLead: 4 }[l])),
    solo = weigh(r, ['synth', 'gtrLead', 'vibes', 'epLead'] as const, l => (l === lead ? 0 : { synth: 3, gtrLead: 4, vibes: 2, epLead: 3 }[l]));
  return {
    tape,
    key,
    mode,
    bpm,
    groove,
    form,
    lift: chance(r, 0.6) ? 1 : 2,
    lead,
    solo,
    riff: weigh(r, ['ep', 'bell', 'brass', 'gtrLead', 'vibes'] as const, l => (l === lead || (l === 'ep' && lead === 'epLead') ? 0 : { ep: 2, bell: 3, brass: 2.5, gtrLead: 2, vibes: 1.5 }[l])),
    stab: tape === 'evening' ? pick(r, ['brass', 'brass', 'poly', 'poly', null]) : null,
    verseGtr: tape === 'evening' && chance(r, 0.45) ? 'chank' : 'arp',
    intro: pick(r, [0, 0, 1, 2]),
    end: chance(r, 0.55) ? 'fade' : 'ring',
    drums: tape === 'late' ? 0.25 : tape === 'rain' ? 0.7 : 1,
  };
}
const A = ['Paper', 'Velvet', 'Neon', 'Silver', 'Amber', 'Quiet', 'Last', 'Second', 'Borrowed', 'Slow', 'Midnight', 'Coastal', 'Blue', 'Eleventh', 'Distant', 'Glass', 'Seaside', 'Rainy', 'Empty', 'Lemon', 'Violet', 'Faded', 'Tender', 'Weekday'],
  B = ['Avenue', 'Umbrella', 'Signal', 'Harbour', 'Elevator', 'Postcard', 'Taxi', 'Balcony', 'Crosswalk', 'Telephone', 'Ferry', 'Terminal', 'Window', 'Boulevard', 'Perfume', 'Skyline', 'Overpass', 'Motel', 'Reflections', 'Radio', 'Staircase', 'Cassette', 'Raincoat'],
  // места, о которых говорят «у», «за», «до закрытия»
  C = ['Avenue', 'Harbour', 'Balcony', 'Crosswalk', 'Terminal', 'Boulevard', 'Overpass', 'Motel', 'Arcade', 'Station', 'Rooftop', 'Pier', 'Laundromat', 'Record Shop'],
  P = ['Until the {b} Closes', 'Call Me from the {b}', '{n} A.M. at the {b}', 'Goodnight, {b}', 'Behind the {b}', 'Lights on the {b}', 'Meet Me by the {b}'];
/** Имя, где ни одного слова из последних песен. */
export function title(r: Rnd, past: readonly Past[]): string {
  const used = past.flatMap(p => p.title.split(' ')).filter(w => /^[A-Z][a-z]{3,}/.test(w) && w !== 'Until');
  let t = name(r);
  for (let i = 0; i < 12 && used.some(w => t.includes(w)); i++) t = name(r);
  return t;
}
function name(r: Rnd): string {
  if (r() < 0.62) return `${pick(r, A)} ${pick(r, B)}`;
  return pick(r, P)
    .replace('{b}', pick(r, C))
    .replace('{n}', String(1 + ((r() * 4) | 0)));
}
