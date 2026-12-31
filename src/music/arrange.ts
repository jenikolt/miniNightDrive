// Аранжировка: кто, что и насколько громко играет в каждой части. Каждый инструмент — своя функция над тактами.
import type { Note, Track } from './schema';
import { FILLS, TICKS } from './grooves';
import type { Mel } from './melody';
import type { Plan } from './plan';
import { chance, pick, type Rnd } from './rand';
import { colours, inScale, mod, pcs, snap, step, toneOf, voice, type Chord, type Part } from './theory';
export type Inst = 'ep' | 'pad' | 'strings' | 'brass' | 'poly' | 'bass' | 'ghost' | 'gtr' | 'gtrLong' | 'scratch' | 'synth' | 'gtrLead' | 'vibes' | 'epLead' | 'bell' | 'drum';
/** Нота для звука: чем играть; pass — нарочный проходящий полутон вне лада. */
export interface Play extends Note {
  inst: Inst;
  pass?: true;
  /** Скользить от этой высоты: соло на синтезаторе. */
  slide?: number;
}
/** Номера барабанов. */
export const DR = { kick: 36, rim: 37, snare: 38, clap: 39, hat: 42, open: 46, crash: 49, ride: 51, tomL: 45, tomM: 47, tomH: 50, shaker: 70, tumba: 61, muted: 62, quinto: 63, conga: 64 };
/** Кто где стоит в доле: бас позади, гитара впереди, с. */
const FEEL: Record<Track, [number, number]> = { keys: [0.003, 0.005], pad: [-0.02, 0.006], bass: [0.008, 0.003], guitar: [-0.006, 0.003], lead: [0.01, 0.007], drums: [0, 0.0015], bell: [0.004, 0.005] };
const MUSICAL: Partial<Record<Inst, Track>> = { ep: 'keys', pad: 'pad', strings: 'pad', brass: 'bell', poly: 'bell', bell: 'bell', bass: 'bass', ghost: 'bass', gtr: 'guitar', gtrLong: 'guitar', scratch: 'guitar', drum: 'drums' };
export interface Mix {
  drums: number;
  hat: 0 | 1;
  bass: number;
  keys: number;
  gtr: 'arp' | 'chank' | null;
  pad: number;
  strings: number;
  stab: number;
  extra: number;
  clap: boolean;
}
export class Band {
  readonly notes: Play[] = [];
  private sec16: number;
  private vKeys: number[] | null = null;
  private vGtr: number[] | null = null;
  private vArp: number[] | null = null;
  private vPad: number[] | null = null;
  private line = 79;
  constructor(
    readonly p: Plan,
    private r: Rnd,
  ) {
    this.sec16 = 15 / p.bpm;
  }
  add(inst: Inst, at: number, len: number, key: number, vel: number, more?: { track?: Track; late?: number; pass?: boolean; slide?: number }) {
    const track = more?.track ?? MUSICAL[inst] ?? 'lead',
      [m, s] = FEEL[track],
      g = this.r() + this.r() - 1,
      n: Play = {
        inst,
        track,
        at,
        len: Math.max(0.25, len),
        key,
        vel: Math.max(0.03, Math.min(1, vel * (1 + 0.09 * (this.r() - 0.5)))),
        late: m + s * g + (more?.late ?? 0) + (at % 2 === 1 ? this.p.groove.swing * this.sec16 : 0),
      };
    if (at === 0) n.late = Math.max(0, n.late);
    if (more?.pass) n.pass = true;
    if (more?.slide !== undefined) n.slide = more.slide;
    this.notes.push(n);
  }
  /** Аккорд в шаге s песни. */
  static chordAt = (part: Part, s: number): Chord => part.chords[Math.max(0, Math.min(part.chords.length - 1, ((s - part.bar * 16) / 8) | 0))];
  /** Бас. */
  bass(part: Part, next: Chord, vel: number, busy: boolean, from = 0, to = part.bars) {
    const { groove } = this.p,
      base = part.bar * 16,
      end = part.bars * 16,
      at = (s: number) => (s >= end ? next : part.chords[(s / 8) | 0]),
      low = (c: Chord) => 28 + mod(c.root - 4);
    let taken = -1;
    for (let s = from * 16; s < to * 16; s++) {
      let k = groove.bass[s % 32];
      const c = at(s),
        change = s % 16 === 8 && at(s - 1) !== c && at(s - 1).name !== c.name;
      if ((change && (k === '-' || k === '.' || k === 'g')) || (s === from * 16 && k === '-')) k = 'R';
      else if (k === '-' || k === '.') continue;
      if (s <= taken && k === 'R') continue;
      let len = 1;
      while (s + len < end + 8 && groove.bass[(s + len) % 32] === '-' && (k === 'N' ? len < 8 : at(s + len).name === c.name)) len++;
      if (change) taken = s + 2;
      const r = low(c),
        nx = at(s + 8 - (s % 8)),
        beat = s % 4 === 0 ? 1 : 0.9;
      if (k === 'g') {
        this.add('ghost', base + s, 0.5, (this.r() * 4) | 0, vel * 0.5);
        continue;
      }
      if (k === 'R' || k === 'r') this.add('bass', base + s, k === 'r' ? 0.55 : len === 1 ? 0.85 : len - 0.15, r, vel * beat);
      else if (k === 'O') this.add('bass', base + s, len === 1 ? 0.55 : len - 0.3, r + 12, vel * (busy ? 1.05 : 0.9));
      else if (k === '5') {
        const f = c.tones.includes(7) ? 7 : c.tones.includes(8) ? 8 : 6;
        this.add('bass', base + s, len - 0.2, r + f > 44 ? r + f - 12 : r + f, vel * 0.86);
      } else if (k === '7') this.add('bass', base + s, len - 0.2, r + (c.tones.includes(10) ? 10 : inScale(c, c.root + 9) ? 9 : 11), vel * 0.86);
      else if (k === '3') this.add('bass', base + s, len - 0.2, r + (c.tones.includes(3) ? 3 : 4), vel * 0.86);
      else if (k === 'N') this.add('bass', base + s, len - 0.15, low(s % 16 >= 8 ? at(s + 16 - (s % 16)) : nx), vel);
      else if (k === 'a') {
        const goal = low(nx),
          left = Math.ceil((8 - (s % 8)) / 2),
          hop = nx.name === c.name;
        if (hop) this.add('bass', base + s, 0.8, left > 1 ? r + (c.tones.includes(7) ? 7 : 6) : r + 12, vel * 0.85);
        else {
          const under = goal > 30,
            q = goal + (under ? -1 : 1) * (left > 1 ? 2 : 1),
            n = left > 1 ? snap(c.scale, q) : q;
          this.add('bass', base + s, 0.9, n, vel * 0.88, { pass: !inScale(c, n) && !inScale(nx, n) });
        }
      }
    }
  }
  /** Общая раскладка ритма аккордов: удары рисунка плюс удар на смене гармонии, если рисунок её проспал. */
  private hits(part: Part, next: Chord, pat: string, from: number, to: number, f: (s: number, len: number, c: Chord, k: string) => void) {
    const end = part.bars * 16,
      at = (s: number) => (s >= end ? next : part.chords[(s / 8) | 0]);
    let hit = -9;
    for (let s = from * 16; s < to * 16; s++) {
      let k = pat[s % 32];
      const change = s % 8 === 0 && (s === 0 || at(s - 1).name !== at(s).name);
      if (change && (k === '-' || k === '.') && s - hit > 2) k = 'C';
      if (k === '-' || k === '.') continue;
      if (k === 'x') {
        f(s, 1, at(s), k);
        continue;
      }
      let len = 1;
      while (pat[(s + len) % 32] === '-' && len < 16) len++;
      const push = s % 8 >= 6 && len > 8 - (s % 8),
        c = at(push ? s + 8 - (s % 8) : s);
      // держать до смены аккорда
      for (let q = push ? 8 - (s % 8) + 1 : 1; q < len; q++) if (at(s + q).name !== c.name) len = q;
      hit = s;
      f(s, len, c, k);
    }
  }
  keys(part: Part, next: Chord, vel: number, o: { from?: number; to?: number; low?: boolean; still?: boolean; most?: number } = {}) {
    const base = part.bar * 16,
      pat = o.still ? 'C---------------C---------------' : this.p.groove.keys;
    this.hits(part, next, pat, o.from ?? 0, o.to ?? part.bars, (s, long, c, k) => {
      const len = Math.min(long, o.most ?? 16),
        v = (this.vKeys = voice(colours(c, 4), this.vKeys, 51, this.p.lead === 'epLead' ? 68 : 71));
      v.forEach((n, i) => this.add('ep', base + s, k === 'c' ? 0.7 : len * 0.97, n, vel * (k === 'c' ? 0.92 : 1) * (i === v.length - 1 ? 1.12 : 0.92) * (s % 8 === 0 ? 1.04 : 0.95), { late: i * (o.still ? 0.011 : 0.003) }));
      if (o.low && k !== 'c') this.add('ep', base + s, len, 40 + mod(c.root - 4), vel * 0.85);
    });
  }
  guitar(part: Part, next: Chord, mode: 'arp' | 'chank', vel: number, from = 0, to = part.bars, hi = 77) {
    const base = part.bar * 16;
    if (mode === 'chank')
      this.hits(part, next, this.p.groove.chank, from, to, (s, len, c, k) => {
        const up = s % 2 === 1 || s % 4 === 2;
        if (k === 'x') {
          this.add('scratch', base + s, 0.4, (this.r() * 4) | 0, vel * (0.42 + 0.2 * this.r()));
          return;
        }
        const v = (this.vGtr = voice(colours(c, 3), this.vGtr, 62, 79));
        v.forEach((n, i) => this.add(k === 'C' ? 'gtrLong' : 'gtr', base + s, k === 'C' ? len * 0.95 : 0.62, n, vel * (up ? 0.85 : 1), { late: (up ? v.length - 1 - i : i) * 0.006 }));
      });
    else
      this.hits(part, next, this.p.groove.arp, from, to, (s, _len, c, k) => {
        if (k === 'x' || k === 'C') return;
        const v = (this.vArp = voice(colours(c, 4), this.vArp, hi - 21, hi, true)),
          n = v[Math.min(v.length - 1, +k - 1)];
        this.add('gtrLong', base + s, 2.6, n, vel * (s % 4 ? 0.8 : 0.95));
      });
  }
  /** Участки одинаковых аккордов: для тянущихся голосов. */
  private spans(part: Part, from: number, to: number) {
    const o: { s: number; len: number; c: Chord }[] = [];
    for (let i = from * 2; i < to * 2; i++) {
      const c = part.chords[i],
        l = o[o.length - 1];
      if (l && l.c.name === c.name && l.len < 32) l.len += 8;
      else o.push({ s: i * 8, len: 8, c });
    }
    return o;
  }
  pad(part: Part, vel: number, from = 0, to = part.bars) {
    for (const { s, len, c } of this.spans(part, from, to)) {
      const v = (this.vPad = voice(colours(c, 3), this.vPad, 57, 76));
      v.forEach(n => this.add('pad', part.bar * 16 + s, len, n, vel));
    }
  }
  /** Струнная линия над всеми: по звукам аккордов ближайшими шагами, к концу четырёх тактов поднимается. */
  strings(part: Part, vel: number, from = 0, to = part.bars) {
    for (const { s, len, c } of this.spans(part, from, to)) {
      const set = pcs(c, c.tones.filter(t => t !== 0)),
        want = (s / 16) % 8 < 4 ? this.line - 1 : this.line + 2;
      let n = snap(set, Math.max(74, Math.min(86, want)));
      if (n > 88) n -= 12;
      this.line = n;
      this.add('strings', part.bar * 16 + s, len, n, vel);
      this.add('strings', part.bar * 16 + s, len, n - 12, vel * 0.8);
    }
  }
  /** Медные или синтезаторные акценты в паузах мелодии. */
  stabs(part: Part, next: Chord, inst: 'brass' | 'poly', vel: number, lead: Mel[], pat: string) {
    const base = part.bar * 16,
      busy = (s: number) => lead.some(m => s >= m.at - 1 && s < m.at + Math.min(m.len, 6));
    this.hits(part, next, pat, 0, part.bars, (s, len, c, k) => {
      if (pat[s % 32] === '-' || pat[s % 32] === '.' || busy(s)) return;
      voice(colours(c, 4), null, 60, 78).forEach((n, i) => this.add(inst, base + s, k === 'C' ? len * 0.9 : 0.75, n, vel * (i ? 0.9 : 1)));
    });
  }
  /** Мелодия. top — громкость, second — второй голос терцией ниже. */
  lead(part: Part, ns: Mel[], inst: Inst, vel: number, o: { second?: number; double?: Inst; track?: Track; up?: number } = {}) {
    const base = part.bar * 16,
      n = ns.length;
    ns.forEach((m, i) => {
      const c = Band.chordAt(part, base + (m.at % 8 >= 6 && (m.at % 8) + m.len > 8 ? m.at + 8 - (m.at % 8) : m.at)),
        prev = ns[i - 1],
        // дыхание фразы: к вершине громче, короткие слабые ноты тише
        arc = 0.9 + 0.14 * Math.sin((Math.PI * (m.at % 64)) / 64),
        v = vel * arc * (m.at % 4 === 0 ? 1 : m.len < 2 ? 0.86 : 0.95) * (i === n - 1 ? 0.95 : 1),
        key = m.key + (o.up ?? 0),
        len = m.len === 1 ? 0.9 : m.len - 0.12,
        tied = prev && prev.at + prev.len >= m.at && Math.abs(prev.key - m.key) < 5 && prev.key !== m.key;
      this.add(inst, base + m.at, len, key, v, { track: o.track ?? 'lead', slide: this.touch(inst, m, tied ? prev.key + (o.up ?? 0) : null, key) });
      if (o.double) this.add(o.double, base + m.at, Math.min(len, 6), key + 12 > 91 ? key : key + 12, v * 0.5, { track: 'bell' });
      if (o.second) {
        let q = step(c, key, -2);
        if (!toneOf(c, q) && m.len >= 3) q = snap(pcs(c), q - 1) < key - 2 ? snap(pcs(c), q - 1) : q;
        this.add(inst, base + m.at, len, q, v * o.second, { track: 'bell' });
      }
    });
  }
  /** Как взята нота: синтезатор скользит от соседней, гитарист изредка подтягивает долгую снизу. */
  private touch(inst: Inst, m: Mel, tied: number | null, key: number): number | undefined {
    if (inst === 'synth') return tied ?? undefined;
    return inst === 'gtrLead' && m.len >= 4 && chance(this.r, 0.3) ? key - (chance(this.r, 0.6) ? 2 : 1) : undefined;
  }
  /** Ударные. Возвращать нечего: сбивка в конце части ставится здесь же. */
  drums(part: Part, m: Mix, o: { crash: boolean; fill: string | null; from?: number; to?: number; stop?: boolean }) {
    const { groove, tape } = this.p,
      base = part.bar * 16,
      from = (o.from ?? 0) * 16,
      to = (o.to ?? part.bars) * 16,
      v = m.drums,
      fillAt = o.fill ? to - 8 : 1e9,
      late = tape === 'late';
    if (o.crash) this.add('drum', base + from, 4, DR.crash, 0.75 * v);
    let tick = '';
    for (let s = from; s < to; s++) {
      const q = s % 32,
        bar = (s / 16) | 0;
      if (s % 64 === 56) tick = s < fillAt && chance(this.r, 0.55) ? pick(this.r, TICKS) : '';
      if (s >= fillAt) {
        const k = o.fill![s - fillAt],
          g = v * (0.62 + 0.045 * (s - fillAt));
        if (k === 's') this.add('drum', base + s, 1, DR.snare, g);
        else if (k === 'h' || k === 'm' || k === 'l') this.add('drum', base + s, 1, k === 'h' ? DR.tomH : k === 'm' ? DR.tomM : DR.tomL, g * 1.05);
        if (s === fillAt) this.add('drum', base + s, 1, DR.kick, 0.9 * v);
        if (s % 4 === 0 && !o.stop) this.add('drum', base + s, 1, DR.hat, 0.5 * v);
        continue;
      }
      if (tick && s % 64 >= 56) {
        const k = tick[s % 8];
        if (k === 's' || k === 'g') this.add('drum', base + s, 1, DR.snare, v * (k === 's' ? 0.5 : 0.2));
      }
      const k = groove.kick[q],
        sn = groove.snare[q],
        h = groove.hat[m.hat][q];
      if (k !== '.') this.add('drum', base + s, 1, DR.kick, v * (k === 'x' ? (s % 16 === 0 ? 1 : 0.9) : 0.6));
      if (sn === 'x') {
        const soft = late || v < 0.7;
        this.add('drum', base + s, 1, soft ? DR.rim : DR.snare, soft ? 0.75 : v * 0.95, { late: 0.004 });
        if (m.clap) this.add('drum', base + s, 1, DR.clap, 0.6 * v, { late: 0.006 });
      } else if (sn === 'g' && !late && v >= 0.7) this.add('drum', base + s, 1, DR.snare, 0.16 * v);
      if (h !== '.') {
        const open = h === 'o' && !late;
        this.add('drum', base + s, open ? 2 : 0.6, open ? DR.open : DR.hat, v * (h === 'x' ? 0.72 : open ? 0.6 : 0.4) * (0.88 + 0.24 * this.r()));
      }
      if (m.extra) {
        const e = groove.extra;
        if (e !== 'conga' && e !== 'none') this.add('drum', base + s, 0.5, DR.shaker, m.extra * [0.6, 0.3, 0.8, 0.35][s % 4] * (0.85 + 0.3 * this.r()));
        if (e === 'conga' || e === 'both') {
          const t = bar % 2 ? '..m.q...m.o.q.oo' : '..m.q.tt..m.q.oo',
            x = t[s % 16],
            d = { m: DR.muted, q: DR.quinto, t: DR.tumba, o: DR.conga }[x];
          if (d) this.add('drum', base + s, 1, d, m.extra * (x === 'm' ? 0.4 : x === 'q' ? 0.55 : 0.75) * (0.85 + 0.3 * this.r()));
        }
      }
    }
  }
  fill = () => pick(this.r, FILLS);
}
