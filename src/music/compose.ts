// Сочинитель: план → аккорды → мелодии → кто где играет. Чистый код: одно зерно и одни соседи — одна песня.
import type { Note, Song, TapeId } from './schema';
import { phrase, type Mel } from './melody';
import { bars as barsIn } from './patterns';
import { barsOf, pastOf, plan, title, type Past, type Plan } from './plan';
import { chance, pick, rng, type Rnd } from './rand';
import { chord, mod, pcs, snap, stack, step, voice, type Chord, type Part } from './theory';
export type { Past } from './plan';
/** Инструмент: бас, подклад, струнные, арпеджио, голос робота, соло, ударные. */
export type Inst = 'bass' | 'pad' | 'str' | 'arp' | 'voice' | 'lead' | 'drum';
export interface Play extends Note {
  inst: Inst;
  /** Въехать с прежней высоты. */
  slide?: boolean;
  /** Голос: ноты под мелодией. */
  under?: number[];
}
/** Номера ударных. */
export const DR = { kick: 36, snare: 38, clap: 39, hat: 42, open: 46, crash: 49, low: 45, mid: 47, high: 50, rise: 90 } as const;
/** Точки медленных движений: [такт, раскрытие 0..1]. lid — глухая крышка над всей смесью, 1 — снята. */
export type Moves = Record<'arp' | 'pad' | 'bass' | 'lid', [number, number][]>;
export interface Tune extends Song {
  sections: Part[];
  notes: Play[];
  plan: Plan;
  moves: Moves;
  /** Фразы: счёт отбора. */
  scores: Record<'say' | 'sing' | 'solo', { notes: Mel[]; score: number }>;
  /** Уход громкости в конце, секунды песни. */
  fade: [number, number] | null;
}
const TRACK: Record<Inst, Note['track']> = { bass: 'bass', pad: 'pad', str: 'pad', arp: 'keys', voice: 'lead', lead: 'lead', drum: 'drums' };
/** Бас живёт от E1 до D#2. */
const lowOf = (pc: number) => 28 + mod(pc - 4);
class Score {
  notes: Play[] = [];
  private pads: Record<string, number[] | null> = {};
  constructor(
    private p: Plan,
    private r: Rnd,
  ) {}
  add(inst: Inst, at: number, len: number, key: number, vel: number, o: Partial<Play> = {}) {
    this.notes.push({ track: TRACK[inst], inst, at, len, key, vel: Math.max(0.05, Math.min(1, vel)), late: (this.r() - 0.5) * 0.004, ...o });
  }
  private at = (s: Part, q: number): Chord => s.chords[Math.max(0, Math.min(s.chords.length - 1, (q / 8) | 0))];
  /** Рисунок баса с такта a по b части s. next — аккорд после части. */
  bass(s: Part, next: Chord, line: string, vel: number, a = 0, b = s.bars) {
    const { r } = this,
      o = s.bar * 16;
    let open: Play | null = null;
    for (let q = a * 16; q < b * 16; q++) {
      const ch = line[(q - a * 16) % 32],
        c = this.at(s, q),
        low = lowOf(c.low);
      if (ch === '-') {
        // под долгой нотой сменился аккорд: бас переползает
        if (open && q % 8 === 0 && low !== mod(open.key - 28) + 28) {
          const n: Play = Object.assign({}, open as Play, { at: o + q, len: 1, key: low, slide: true });
          this.notes.push((open = n));
        } else if (open) open.len++;
        continue;
      }
      open = null;
      if (ch === '.') continue;
      const held = line[(q - a * 16 + 1) % 32] === '-',
        thin = line[(q - a * 16 + 1) % 32] !== '.',
        after = q + 2 < s.bars * 16 ? this.at(s, q + 2) : next;
      let key = ch === 'o' ? low + 12 : low,
        slide = false;
      // последняя восьмая перед сменой иногда подводит к новой ноте по ладу
      if (!held && q % 16 === 14 && after.low !== c.low && chance(r, 0.45)) {
        const to = lowOf(after.low);
        key = step(c, to, to > low ? -1 : 1);
        slide = true;
      }
      const v = vel * (ch === 'R' ? 1 : 0.84 - (q % 4 === 2 ? 0.06 : 0)) + (r() - 0.5) * 0.07;
      this.add('bass', o + q, held ? 1 : thin ? 0.85 : 1.35 + r() * 0.35, key, v, { slide });
      if (held) open = this.notes[this.notes.length - 1];
    }
  }
  arp(s: Part, vel: number, a = 0, b = s.bars) {
    const { r } = this,
      { steps, every } = this.p.arp;
    for (let q = a * 16; q < b * 16; q += every) {
      const n = (q % 32) / every,
        i = steps[n % steps.length];
      if (i < 0 || chance(r, 0.03)) continue;
      const c = this.at(s, q),
        key = stack(c, this.p.arpLow, 5)[i];
      this.add('arp', s.bar * 16 + q, every * 0.92, key, vel * (q % 16 === 0 ? 1 : q % 4 === 0 ? 0.86 : 0.7) + (r() - 0.5) * 0.12);
    }
  }
  /** Подклад: каждый аккорд — одна долгая нота на голос, но не дольше четырёх тактов: фильтр вздыхает заново. */
  pad(s: Part, vel: number, a = 0, b = s.bars, inst: 'pad' | 'str' = 'pad') {
    for (let q = a * 16; q < b * 16; ) {
      const c = this.at(s, q);
      let e = q + 8;
      while (e < b * 16 && e - q < 64 && this.at(s, e).name === c.name) e += 8;
      const set = pcs(c),
        str = inst === 'str',
        v = (this.pads[inst] = voice(str ? set.slice(-3) : set, this.pads[inst] ?? null, str ? 58 : 50, str ? 75 : 69));
      v.forEach((k, i) => this.add(inst, s.bar * 16 + q, e - q, k, vel - i * 0.03, { late: i * 0.012 + this.r() * 0.02 }));
      if (!str) this.add('pad', s.bar * 16 + q, e - q, lowOf(c.low) + 12, vel * 0.8);
      q = e;
    }
  }
  sing(s: Part, ns: readonly Mel[], inst: 'voice' | 'lead', vel: number, from = 0, up = 0) {
    for (const n of ns) {
      const q = from * 16 + n.at,
        c = this.at(s, q),
        key = n.key + up,
        below = stack(c, key - 9, 2).filter(k => k < key - 2);
      this.add(inst, s.bar * 16 + q, n.len, key, vel + (this.r() - 0.5) * 0.08, {
        late: 0.006 + this.r() * 0.01,
        slide: n.at > 0,
        under: inst === 'voice' ? [key - 12, ...(this.p.sound.voice.chord && below.length ? [below[0]] : [])] : undefined,
      });
    }
  }
  /** kit: 0 — рисунок куплета, 1 — припева. */
  drums(s: Part, kit: 0 | 1, o: { a?: number; b?: number; snare?: boolean; hat?: number; crash?: boolean; vel?: number } = {}) {
    const { a = 0, b = s.bars, snare = true, hat = 0, crash = false, vel = 1 } = o,
      { r, p } = this,
      g = p.groove,
      base = s.bar * 16,
      d = p.drums * vel;
    for (let q = a * 16; q < b * 16; q++) {
      const i = q % 32,
        k = g.kick[kit][i],
        h = g.hat[i];
      if (k !== '.') this.add('drum', base + q, 1, DR.kick, d * (k === 'K' ? 0.96 : 0.7) + (r() - 0.5) * 0.05, { late: r() * 0.002 });
      if (snare && g.snare[kit][i] === 'S') {
        const v = d * 0.94 + (r() - 0.5) * 0.07;
        // малый чуть лежит за долей: тяжелее
        this.add('drum', base + q, 1, DR.snare, v, { late: 0.004 + r() * 0.004 });
        if (kit && p.sound.drum.clap) this.add('drum', base + q, 1, DR.clap, v * 0.7, { late: 0.006 + r() * 0.006 });
      }
      if (hat && h === 'h') this.add('drum', base + q, 1, DR.hat, d * hat * (q % 4 === 2 ? 1 : 0.7) + (r() - 0.5) * 0.1, { late: (r() - 0.5) * 0.006 });
    }
    if (crash) this.add('drum', base + a * 16, 8, DR.crash, 0.62 * d);
  }
  /** Конец части: иногда томы, иногда провал, чаще ничего. */
  turn(s: Part) {
    const { r, p } = this,
      e = (s.bar + s.bars) * 16,
      x = r();
    if (x < 0.3) {
      const w = pick(r, ['....h.hhm.m.l.l.', '........h.h.m.l.', '..........h.m.ll', '........m...l...']);
      for (let i = 0; i < 16; i++) {
        const k = { h: DR.high, m: DR.mid, l: DR.low }[w[i]];
        if (k) this.add('drum', e - 16 + i, 1, k, p.drums * (0.6 + i * 0.02) + (r() - 0.5) * 0.06, { late: r() * 0.006 });
      }
    } else if (x < 0.6) this.drop(e - 8, e);
  }
  /** Вынуть бочку, малый и бас: полтакта воздуха. */
  drop(a: number, b: number) {
    this.notes = this.notes.filter(n => !(n.at >= a && n.at < b && (n.inst === 'bass' || (n.inst === 'drum' && n.key !== DR.crash && n.key !== DR.rise))));
    for (const n of this.notes) if (n.inst === 'bass' && n.at < a && n.at + n.len > a) n.len = a - n.at;
  }
}
export function compose(seed: number, tape: TapeId = 'evening', past: readonly Past[] = []): Tune {
  const r = rng(seed),
    p = plan(r, tape, past),
    { key } = p,
    name = title(r, past),
    ring = p.end === 'ring',
    total = barsOf(p.form) + (ring ? 2 : 0),
    seen: Record<string, number> = {},
    line = (text: string, n: number): Chord[] => {
      const b = barsIn(text, p.tint);
      return Array.from({ length: n * 2 }, (_, i) => chord(b[(i >> 1) % b.length], key));
    },
    sections: Part[] = [];
  let bar = 0;
  for (const [id, n] of p.form) {
    const src = id === 'chorus' || id === 'solo' || (id === 'break' && n > 4) ? p.chorus : id === 'pre' ? p.pre : p.verse;
    sections.push({ id, bar, bars: n, lift: 0, chords: line(src, n), turn: (seen[id] = (seen[id] ?? -1) + 1) });
    bar += n;
  }
  const last = sections[sections.length - 1];
  if (ring) {
    last.bars += 2;
    last.chords.push(...line(p.tint.Am ?? 'Am', 2));
  }
  const over = (text: string) => {
      const c = line(text, 8);
      return (s: number) => c[Math.min(15, (s / 8) | 0)];
    },
    say = phrase(r, 'say', over(p.verse)),
    sing = phrase(r, 'sing', over(p.chorus)),
    solo = phrase(r, 'solo', over(p.chorus)),
    reply = answer(sing.notes, over(p.chorus), 128),
    sc = new Score(p, r),
    { verse: low, full } = p.bass,
    calm = tape === 'rain',
    late = tape === 'late',
    m: Moves = { arp: [], pad: [], bass: [], lid: [] },
    top = p.form.map(f => f[0]).lastIndexOf('chorus'),
    /** Движение: в начале части a, в конце b. */
    go = (k: keyof Moves, s: Part, a: number, b: number) => void m[k].push([s.bar, a], [s.bar + s.bars - 0.01, b]);
  sections.forEach((s, i) => {
    const { id, bars: n, turn } = s,
      nx = sections[i + 1],
      next = nx?.chords[0] ?? s.chords[s.chords.length - 1],
      from = s.bar * 16;
    if (id === 'intro' && !turn) {
      const h = n / 2;
      go('lid', s, p.intro === 'pad' ? 0.05 : 0.45, 1);
      go('bass', s, 0.1, 0.3);
      go('arp', s, 0, 0.25);
      go('pad', s, 0, 0.3);
      if (p.intro === 'arp') {
        sc.arp(s, 0.62);
        sc.pad(s, 0.3, calm ? 0 : h);
      } else if (p.intro === 'pad') {
        sc.pad(s, 0.6);
        sc.arp(s, 0.4, h);
      } else {
        sc.bass(s, next, low, 0.66);
        sc.arp(s, 0.42, h);
        if (!calm) for (let q = 0; q < n * 16; q += 16) sc.add('drum', from + q, 1, DR.kick, 0.42 * p.drums);
      }
    } else if (id === 'intro') {
      go('lid', s, 1, 1);
      go('bass', s, 0.5, 0.4);
      go('arp', s, 0.6, 0.35);
      go('pad', s, 0.3, 0.15);
      sc.bass(s, next, low, 0.8);
      sc.arp(s, 0.7);
      sc.drums(s, 0, { crash: !calm });
      sc.pad(s, 0.34);
    } else if (id === 'verse') {
      const first = !turn;
      go('lid', s, 1, 1);
      go('bass', s, first ? 0.2 : 0.35, first ? 0.45 : 0.5);
      go('arp', s, first ? 0.15 : 0.35, first ? 0.45 : 0.5);
      go('pad', s, 0.05, first ? 0.25 : 0.35);
      sc.bass(s, next, low, 0.8);
      // первый куплет: сперва бас, через восемь тактов ритм
      const h = first ? (n > 8 ? 8 : 4) : 0;
      if (first || p.rest !== 'verse') sc.arp(s, first ? 0.6 : 0.66);
      sc.drums(s, 0, { a: h, crash: false });
      if (late) sc.drums(s, 0, { a: h, snare: false, hat: 0.4 });
      sc.pad(s, first ? 0.26 : 0.36, calm ? 0 : h);
      if (!first) sc.sing(s, say.notes, 'voice', 0.66);
      sc.turn(s);
    } else if (id === 'pre') {
      go('lid', s, 1, 1);
      go('bass', s, 0.45, 0.65);
      go('arp', s, 0.45, 0.75);
      go('pad', s, 0.2, 0.7);
      sc.bass(s, next, low, 0.8);
      sc.arp(s, 0.66);
      sc.drums(s, 0, {});
      sc.pad(s, 0.52);
      if (!calm) sc.add('drum', from + (n - 2) * 16, 32, DR.rise, 0.5);
      sc.drop(from + n * 16 - (chance(r, 0.5) ? 8 : 4), from + n * 16);
    } else if (id === 'chorus') {
      const end = i === top,
        big = end ? 1 : turn ? 0.94 : 0.88;
      go('lid', s, 1, 1);
      go('bass', s, 0.6, end ? 0.9 : 0.75);
      go('arp', s, 0.6, end ? 1 : 0.8);
      go('pad', s, 0.55, end ? 1 : 0.85);
      sc.bass(s, next, full, 0.9 * big);
      if (p.rest !== 'chorus' || end) sc.arp(s, 0.62 * big);
      sc.drums(s, 1, { crash: true, hat: end || late ? 0.5 : turn ? 0.42 : 0 });
      sc.pad(s, 0.72 * big);
      // струнные: со второй половины первого припева, дальше сразу
      if (turn || n > 8) sc.pad(s, 0.5 * big, turn ? 0 : 8, n, 'str');
      for (let q = 0; q < n; q += 8) {
        sc.sing(s, sing.notes, p.lead, 0.8 * big, q);
        // в последнем припеве второй голос отвечает голосу, где тот молчит
        if (end && (q || n === 8)) sc.sing(s, reply, p.lead === 'voice' ? 'lead' : 'voice', 0.52, q, p.lead === 'voice' ? 0 : -12);
      }
      if (!end) sc.turn(s);
    } else if (id === 'solo') {
      go('lid', s, 1, 1);
      go('bass', s, 0.6, 0.7);
      go('arp', s, 0.55, 0.75);
      go('pad', s, 0.5, 0.75);
      sc.bass(s, next, full, 0.86);
      sc.arp(s, 0.62);
      sc.drums(s, 1, { crash: true, hat: calm ? 0 : 0.4 });
      sc.pad(s, 0.6);
      sc.sing(s, solo.notes, 'lead', 0.78);
      sc.turn(s);
    } else if (id === 'break') {
      go('lid', s, 0.75, 1);
      go('bass', s, 0.3, 0.4);
      go('arp', s, 0.1, 0.55);
      go('pad', s, 0.6, n > 4 ? 0.3 : 0.6);
      sc.pad(s, 0.6);
      sc.add('drum', from, 8, DR.crash, 0.4 * p.drums);
      if (n > 4) {
        // голос почти один, потом возвращается глухое арпеджио
        sc.sing(s, sing.notes.filter(x => x.at < 64), 'voice', 0.6);
        sc.arp(s, 0.5, n / 2);
        sc.bass(s, next, 'R-------------------------------', 0.6, n / 2);
      } else sc.arp(s, 0.5);
      if (!calm) sc.add('drum', from + (n - 2) * 16, 32, DR.rise, 0.45);
    } else {
      const play = ring ? n - 2 : n,
        h = Math.ceil(play / 2);
      go('lid', s, 1, 0.35);
      go('bass', s, 0.5, 0.1);
      go('arp', s, 0.6, 0);
      go('pad', s, 0.6, 0);
      sc.drums(s, 0, { b: h, crash: true, vel: 0.9 });
      sc.bass(s, next, low, 0.76, 0, ring ? play : h);
      sc.arp(s, 0.6, 0, ring ? play - 2 : play);
      sc.pad(s, 0.5, 0, n);
      if (ring) sc.bass(s, next, 'R-------------------------------', 0.7, play);
    }
  });
  const sec16 = 15 / p.bpm,
    sum = total * 16 * sec16;
  return {
    seed,
    tape,
    title: name,
    key,
    bpm: p.bpm,
    bars: total,
    sections,
    notes: sc.notes.filter(n => n.at >= 0 && n.at < total * 16).sort((a, b) => a.at - b.at),
    sec: sum + (ring ? 2.5 : 0.2),
    plan: p,
    moves: m,
    scores: { say, sing, solo },
    fade: ring ? [(total - 1) * 16 * sec16, sum + 2.2] : [(last.bar + last.bars / 2) * 16 * sec16, sum - 0.2],
  };
}
/** Ответ: в паузах мелодии длиннее полутора четвертей — одна долгая нота аккорда. */
function answer(ns: readonly Mel[], at: (s: number) => Chord, end: number): Mel[] {
  const out: Mel[] = [];
  let k = 67,
    from = 0;
  for (const n of [...ns, { at: end, len: 0, key: 0 }]) {
    const a = Math.ceil(from / 4) * 4,
      len = Math.min(24, n.at - a - 2);
    if (len >= 6) {
      const c = at(a + 1);
      k = snap(pcs(c, c.tones.slice(1)), k + (out.length % 2 ? 3 : -2));
      if (k > 74 || k < 60) k = snap(pcs(c), 67);
      out.push({ at: a, len, key: k });
    }
    from = n.at + n.len;
  }
  return out;
}
export const remember = (past: Past[], t: Tune): Past[] => [...past, pastOf(t.plan, t.title)].slice(-6);
