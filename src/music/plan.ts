// План песни: форма, тональность, темп, рисунки и звук инструментов. Следующая песня отличается от прошлой.
import type { SectionId, TapeId } from './schema';
import { ARP, BASS, CHORUS, fits, GROOVES, PRE, tints, VERSE, type ArpLine, type BassLine, type Groove } from './patterns';
import { chance, pick, span, weigh, type Rnd } from './rand';
/** Звук инструментов этой песни. Частоты в Гц, времена в секундах, расстройка в центах. */
export interface Sound {
  bass: { cut: number; env: number; dec: number; res: number; drive: number; up: number; det: number };
  arp: { lo: number; hi: number; env: number; dec: number; res: number; pulse: number; sub: number; echo: number };
  pad: { lo: number; hi: number; det: number; pulse: number; att: number };
  lead: { cut: number; det: number; glide: number; pulse: number };
  /** size — рост певца: множитель формант; chord — под мелодией звучит аккорд, а не только октава. */
  voice: { size: number; chord: boolean };
  drum: { kick: number; snare: number; noise: number; gate: number; clap: boolean };
  hall: number;
  chorus: number;
  /** Глубина бокового сжатия, 0..1. */
  duck: number;
}
export interface Plan {
  tape: TapeId;
  key: number;
  bpm: number;
  form: [SectionId, number][];
  verse: string;
  chorus: string;
  pre: string;
  tint: Record<string, string>;
  bass: BassLine;
  arp: ArpLine;
  groove: Groove;
  /** Нижняя нота арпеджио, MIDI. */
  arpLow: number;
  /** С чего начинается пустота: глухое арпеджио, подклад издалека, один бас. */
  intro: 'arp' | 'pad' | 'bass';
  /** Чем кончается: уходом или последним аккордом. */
  end: 'fade' | 'ring';
  /** Кто ведёт припев. */
  lead: 'voice' | 'lead';
  /** Где арпеджио молчит: иначе за час оно надоест. */
  rest: 'chorus' | 'verse' | 'none';
  /** Насколько плотны ударные, 0..1. */
  drums: number;
  sound: Sound;
}
type Form = [SectionId, number][];
const FORMS: Form[] = [
  [['intro', 8], ['verse', 16], ['pre', 4], ['chorus', 8], ['verse', 8], ['pre', 4], ['chorus', 16], ['break', 4], ['solo', 8], ['chorus', 16], ['outro', 8]],
  [['intro', 8], ['verse', 16], ['chorus', 8], ['intro', 4], ['verse', 8], ['pre', 4], ['chorus', 16], ['break', 8], ['solo', 8], ['chorus', 8], ['outro', 8]],
  [['intro', 8], ['verse', 8], ['pre', 4], ['chorus', 8], ['intro', 4], ['verse', 8], ['pre', 4], ['chorus', 16], ['break', 8], ['chorus', 16], ['outro', 8]],
  [['intro', 8], ['verse', 16], ['pre', 4], ['chorus', 16], ['break', 8], ['solo', 8], ['chorus', 16], ['outro', 8]],
  [['intro', 8], ['verse', 16], ['pre', 4], ['chorus', 16], ['intro', 4], ['verse', 8], ['pre', 4], ['chorus', 16], ['break', 4], ['chorus', 16], ['outro', 8]],
  [['intro', 8], ['verse', 16], ['pre', 8], ['chorus', 16], ['break', 4], ['verse', 8], ['pre', 4], ['chorus', 16], ['outro', 8]],
];
const CALM: Form[] = [
  [['intro', 8], ['verse', 16], ['chorus', 8], ['break', 8], ['verse', 8], ['chorus', 16], ['outro', 8]],
  [['intro', 8], ['verse', 16], ['pre', 4], ['chorus', 16], ['break', 8], ['chorus', 8], ['outro', 8]],
];
export const barsOf = (f: readonly [SectionId, number][]) => f.reduce((s, x) => s + x[1], 0);
/** Темп кассеты: от и до. */
export const TEMPO: Record<TapeId, [number, number]> = { evening: [80, 96], rain: [64, 74], late: [92, 104] };
/** Что запомнить о песне, чтобы следующая отличалась. */
export interface Past {
  key: number;
  title: string;
  bpm: number;
  bass: string;
  arp: string;
  groove: string;
  verse: string;
  chorus: string;
  intro: string;
  lead: string;
}
export const pastOf = (p: Plan, title: string): Past => ({ title, key: p.key, bpm: p.bpm, bass: p.bass.id, arp: p.arp.id, groove: p.groove.id, verse: p.verse, chorus: p.chorus, intro: p.intro, lead: p.lead });
/** Выбор из ряда: последние две песни повторять нельзя, если есть из чего выбрать. */
function fresh<T>(r: Rnd, a: readonly T[], past: readonly Past[], of: (p: Past) => string, id: (x: T) => string): T {
  const used = past.slice(-Math.min(2, a.length - 1)).map(of);
  return weigh(r, a, x => (used.includes(id(x)) ? 0 : 1));
}
export function plan(r: Rnd, tape: TapeId, past: readonly Past[]): Plan {
  const prev = past[past.length - 1],
    [lo, hi] = TEMPO[tape],
    gap = tape === 'evening' ? 4 : 3,
    tempos = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i),
    // середина чаще краёв; соседние песни — не ближе gap ударов
    bpm = weigh(r, tempos, b => (prev && Math.abs(b - prev.bpm) < gap ? 0 : 1.4 - Math.abs(b - (lo + hi) / 2) / (hi - lo))),
    key = weigh(r, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], k => {
      if (!prev) return 1;
      const d = Math.abs(((k - prev.key + 18) % 12) - 6);
      return [0, 0.3, 1, 2, 2, 2, 0.7][d] * (past.slice(-4).some(p => p.key === k) ? 0.01 : 1);
    }),
    form = weigh(r, tape === 'rain' ? CALM : FORMS, f => {
      const s = (barsOf(f) * 240) / bpm;
      return s > 200 && s < 292 ? 1 : 0.001;
    }),
    calm = tape === 'rain',
    late = tape === 'late',
    bass = fresh(r, fits(BASS, tape), past, p => p.bass, x => x.id),
    arp = fresh(r, fits(ARP, tape), past, p => p.arp, x => x.id),
    pulse = bass.mode === 'pulse';
  return {
    tape,
    key,
    bpm,
    form,
    verse: fresh(r, VERSE, past, p => p.verse, x => x),
    chorus: fresh(r, CHORUS, past, p => p.chorus, x => x),
    pre: pick(r, PRE),
    tint: tints(r),
    bass,
    arp,
    groove: fresh(r, fits(GROOVES, tape), past, p => p.groove, x => x.id),
    arpLow: 45 + ((r() * 6) | 0),
    intro: fresh(r, ['arp', 'pad', 'bass'] as const, past, p => p.intro, x => x),
    end: chance(r, 0.5) ? 'fade' : 'ring',
    // робот чаще, но не три песни подряд
    lead: past.length > 1 && past.slice(-2).every(p => p.lead === 'voice') ? 'lead' : prev?.lead === 'lead' || chance(r, 0.65) ? 'voice' : 'lead',
    rest: weigh(r, ['chorus', 'verse', 'none'] as const, x => ({ chorus: 0.4, verse: 0.3, none: 0.3 })[x]),
    drums: calm ? 0.55 : late ? 1 : 0.92,
    sound: {
      bass: {
        cut: span(r, 95, 150),
        env: pulse ? span(r, 2.2, 3.1) : span(r, 3, 3.9),
        dec: pulse ? span(r, 0.13, 0.24) : span(r, 0.9, 1.7),
        res: pulse ? span(r, 0.6, 1.6) : span(r, 1.4, 2.5),
        drive: span(r, 1.3, 2.2),
        up: span(r, 0.3, 0.6),
        det: span(r, 4, 9),
      },
      arp: {
        lo: span(r, 170, 260),
        hi: span(r, 1000, 1700) * (late ? 1.2 : 1),
        env: span(r, 1.1, 2),
        dec: span(r, 0.09, 0.2) * (arp.every === 2 ? 1.8 : 1),
        res: span(r, 0.8, 2.1),
        pulse: r(),
        sub: span(r, 0.2, 0.5),
        echo: span(r, 0.16, 0.34),
      },
      pad: { lo: span(r, 170, 260), hi: span(r, 1500, 2500), det: span(r, 9, 17), pulse: span(r, 0, 0.6), att: span(r, 0.35, 0.9) },
      lead: { cut: span(r, 900, 1500), det: span(r, 6, 12), glide: span(r, 0.05, 0.12), pulse: span(r, 0, 0.7) },
      voice: { size: span(r, 0.88, 1.06), chord: chance(r, 0.5) },
      drum: { kick: span(r, 45, 54), snare: span(r, 168, 205), noise: span(r, 0.72, 1), gate: span(r, 0.17, 0.29), clap: chance(r, 0.4) },
      hall: calm ? span(r, 3.6, 4.6) : span(r, 2.6, 3.6),
      chorus: span(r, 0.35, 0.75),
      duck: calm ? 0.25 : span(r, 0.42, 0.62),
    },
  };
}
const A = ['Velvet', 'Silver', 'Amber', 'Quiet', 'Last', 'Second', 'Borrowed', 'Slow', 'Midnight', 'Blue', 'Eleventh', 'Distant', 'Glass', 'Empty', 'Violet', 'Faded', 'Cold', 'Sodium', 'Hollow', 'Lunar', 'Static', 'Unlit', 'Sleepless', 'Western'],
  B = ['Avenue', 'Signal', 'Harbour', 'Elevator', 'Taxi', 'Crosswalk', 'Telephone', 'Terminal', 'Window', 'Boulevard', 'Skyline', 'Overpass', 'Motel', 'Reflections', 'Radio', 'Staircase', 'Raincoat', 'Tunnel', 'Headlights', 'Mileage', 'Exit', 'Engine', 'Underpass'],
  // места, о которых говорят «у», «за», «до закрытия»
  C = ['Avenue', 'Harbour', 'Crosswalk', 'Terminal', 'Boulevard', 'Overpass', 'Motel', 'Station', 'Rooftop', 'Pier', 'Laundromat', 'Tollgate', 'Car Park', 'Gas Station'],
  P = ['Until the {b} Closes', 'No One at the {b}', '{n} A.M. at the {b}', 'Goodnight, {b}', 'Behind the {b}', 'Lights on the {b}', 'Past the {b}'];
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
