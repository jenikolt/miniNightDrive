// Сочинитель: план → гармония → мелодии → аранжировка. Чистый код: одно зерно и одни соседи — одна песня.
import type { Song, TapeId } from './schema';
import { Band, type Inst, type Mix, type Play } from './arrange';
import { CELL, phrase, reend, refit, type At, type Mel, type Phrase } from './melody';
import { barsOf, pastOf, plan, title, type Past, type Plan } from './plan';
import { chance, pick, rng, type Rnd } from './rand';
import { chord, mod, pcs, snap, step, type Chord, type Part } from './theory';
import { FINAL, harmony, INTO, turn, VAMP, type Harmony, type Turn } from './turns';
export type { Past } from './plan';
export interface Tune extends Song {
  sections: Part[];
  notes: Play[];
  plan: Plan;
  harmony: Harmony;
  /** Для отбора и настройки правил: счёт каждой фразы. */
  scores: Record<string, Phrase>;
  /** Уход громкости в конце, секунды песни. */
  fade: [number, number] | null;
}
const STABS = ['..............c...........c..C---', '......c...c...........c.........', 'c..c................c..c..c.....', '..........c..c............C-----', '........c.c...........c...c.....'];
const at =
  (part: Pick<Part, 'chords'>, shift = 0): At =>
  s =>
    part.chords[Math.max(0, Math.min(part.chords.length - 1, ((s + shift) / 8) | 0))];
/** Фраза стоит на месте, а аккорды под ней подменить нечем: собрать «временную» часть из оборотов. */
const over = (ts: Turn[], key: number): Pick<Part, 'chords'> => ({ chords: ts.flatMap(t => t.at.map(x => chord(x, key))) });
const moved = (ns: readonly Mel[], by: number, lift = 0): Mel[] => ns.map(n => ({ at: n.at + by, len: n.len, key: n.key + lift }));
/** Маленькие ответы в паузах мелодии: три-четыре звука аккорда. where — какие паузы брать, решено на всю песню. */
function answers(r: Rnd, ns: Mel[], c: At, end: number, where: boolean[]): Mel[] {
  const out: Mel[] = [],
    all = [...ns, { at: end, len: 0, key: 0 }];
  let q = 0;
  for (let i = 0; i < ns.length; i++) {
    const a = ns[i].at + Math.min(ns[i].len, 6),
      gap = all[i + 1].at - a;
    if (gap < 8 || !where[q++ % where.length]) continue;
    const s0 = a + (a % 2) + 2,
      n = Math.min(4, ((all[i + 1].at - s0 - 1) / 2) | 0),
      dir = r() < 0.6 ? 1 : -1;
    if (n < 2) continue;
    let k = snap(pcs(c(s0)), dir > 0 ? 74 : 84);
    for (let j = 0; j < n; j++) {
      const s = s0 + j * 2,
        set = pcs(c(s));
      out.push({ at: s, len: j === n - 1 ? 4 : 2, key: k });
      const s2 = pcs(c(s + 2));
      let k2 = k + dir * 2;
      while (!s2.includes(mod(k2)) && Math.abs(k2 - k) < 8) k2 += dir;
      k = set.length ? Math.max(70, Math.min(90, k2)) : k;
      if (!s2.includes(mod(k))) k = snap(s2, k);
    }
  }
  return out;
}
/** Последний припев поётся чуть свободнее: одна-две долгие ноты получают хвостик через соседнюю ступень. */
function adorn(r: Rnd, ns: Mel[], c: At): Mel[] {
  let left = 2;
  return ns.flatMap(n => {
    if (n.len < 8 || !left || !chance(r, 0.5)) return [n];
    left--;
    const s = n.at + n.len - 4,
      up = step(c(s), n.key, 1);
    return [
      { ...n, len: n.len - 4 },
      { at: s, len: 2, key: up },
      { at: s + 2, len: 2, key: snap(c(s + 2).scale, n.key) },
    ];
  });
}
export function compose(seed: number, tape: TapeId = 'evening', past: readonly Past[] = []): Tune {
  const r = rng(seed),
    p = plan(r, tape, past),
    h = harmony(r, p.mode),
    { key } = p,
    // куда приходят фразы: тоника или параллельный минор
    home = (p.mode === 'major' ? [0, 4, 7] : [9, 0, 4]).map(x => mod(x + key)),
    call = (c: Chord) => pcs(c, c.tones.filter(t => t !== 0 && t !== 10)),
    lastOf = (x: Pick<Part, 'chords'>) => x.chords[x.chords.length - 1];
  // мелодии сочиняются один раз, части песни их только возвращают
  const oV = over(h.verse, key),
    oP = over([h.pre, h.pre], key),
    oC = over([h.chorus[0], h.chorus[1]], key),
    oH = over([h.chorus[2], h.chorus[3]], key),
    oS = over(h.solo, key),
    preBars = p.form.find(f => f[0] === 'pre')?.[1] ?? 4,
    verse = phrase(r, 'verse', 4, at(oV), call(lastOf(oV))),
    verse2 = reend(r, 'verse', verse, at(oV), call(lastOf(oV))),
    pre = phrase(r, 'pre', preBars / 2, at(oP), call(lastOf(oP))),
    chorus = phrase(r, 'chorus', 4, at(oC), call(lastOf(oC))),
    chorus2 = reend(r, 'chorus', chorus, at(oH), home),
    soloA = phrase(r, 'solo', 4, at(oS), call(lastOf(oS))),
    soloB = phrase(r, 'solo', 4, at(oS), home),
    riff = phrase(r, 'riff', 2, at(oC), call(oC.chords[7])),
    stab = pick(r, STABS),
    whereV = [chance(r, 0.7), chance(r, 0.5), chance(r, 0.6)],
    whereC = [chance(r, 0.35), true, chance(r, 0.3)],
    name = title(r, past),
    sections: Part[] = [],
    bars = barsOf(p.form) + (p.end === 'ring' ? 2 : 0),
    seen: Record<string, number> = {},
    lastChorus = p.form.map(f => f[0]).lastIndexOf('chorus');
  let bar = 0;
  p.form.forEach(([id, n], i) => {
    const lift = i >= lastChorus ? p.lift : 0,
      occ = (seen[id] = (seen[id] ?? -1) + 1),
      k = key + lift,
      grow = (ts: Turn[]) => {
        const o: Chord[] = [];
        for (let q = 0; o.length < n * 2; q++) o.push(...ts[q % ts.length].at.map(x => chord(x, k)));
        return o.slice(0, n * 2);
      };
    let ch: Chord[];
    if (id === 'verse') ch = grow(h.verse);
    else if (id === 'pre') ch = grow([h.pre]);
    else if (id === 'chorus') ch = n === 8 ? grow([h.chorus[2], h.chorus[3]]) : grow(h.chorus);
    else if (id === 'solo') ch = grow(h.solo);
    else if (id === 'break') {
      ch = grow([h.chorus[0]]);
      // последний такт — доминанта поднятой тональности
      ch.splice(n * 2 - 2, 2, ...INTO.map(x => chord(x, key + p.lift)));
    } else if (id === 'outro') ch = grow([h.chorus[0], turn(VAMP[p.mode][0])]);
    else ch = grow([h.chorus[0]]);
    sections.push({ id, bar, bars: n, lift, chords: ch, turn: occ });
    bar += n;
  });
  if (p.end === 'ring') {
    const last = sections[sections.length - 1],
      f = chord(FINAL[p.mode], key + last.lift);
    last.bars += 2;
    last.chords.push(f, f, f, f);
  }
  const band = new Band(p, r),
    sec16 = 15 / p.bpm,
    riffInst = p.riff as Inst,
    d = p.drums;
  sections.forEach((s, i) => {
    const nxt = sections[i + 1],
      next = nxt?.chords[0] ?? lastOf(s),
      { id, turn: occ, lift, bars: n } = s,
      last = i === lastChorus,
      final = id === 'chorus' && last,
      fill = (loud = true) => (d < 0.5 ? null : loud ? band.fill() : '....g..s'.replace('g', '.')),
      mix = (o: Partial<Mix>): Mix => ({ drums: d, hat: 0, bass: 0.8, keys: 0.6, gtr: null, pad: 0, strings: 0, stab: 0, extra: 0, clap: false, ...o }),
      riffAt = (from: number, to: number, vel: number) => {
        for (let b = from; b + 4 <= to; b += 4) band.lead(s, refit(moved(riff.notes, 0, lift), b * 16, x => at(s)(x)).map(x => x), riffInst, vel, { track: 'bell' });
      };
    if (id === 'intro' && occ === 0) {
      const half = n / 2,
        full = n === 4 ? 0 : p.intro === 2 ? 0 : half;
      band.keys(s, next, 0.56, { low: p.intro === 0 && n > 4 ? true : undefined, to: full || n, still: p.intro === 0 && n > 4 });
      if (full) band.keys(s, next, 0.6, { from: full });
      if (p.intro === 1 && n > 4) {
        band.drums(s, mix({ drums: d }), { crash: false, fill: null, to: full });
        band.bass(s, next, 0.76, false, 0, full);
      } else if (n > 4 && p.intro === 0) for (let q = 0; q < full * 16; q += 4) band.add('drum', q, 0.5, 42, q % 8 ? 0.42 : 0.26);
      band.drums(s, mix({ extra: 0.4 }), { crash: true, fill: fill(), from: full });
      band.bass(s, next, 0.8, false, full);
      band.guitar(s, next, 'chank', 0.5, full);
      band.pad(s, 0.42, full);
      riffAt(p.intro === 1 && n > 4 ? 4 : 0, n, 0.66);
    } else if (id === 'intro') {
      band.drums(s, mix({ hat: 1, extra: 0.45 }), { crash: true, fill: fill(), });
      band.bass(s, next, 0.82, true);
      band.keys(s, next, 0.55);
      band.guitar(s, next, 'chank', 0.52);
      riffAt(0, n, 0.7);
    } else if (id === 'verse') {
      const full = occ > 0;
      band.drums(s, mix({ drums: d * 0.92, extra: full ? 0.4 : 0 }), { crash: !full, fill: fill(false) });
      band.bass(s, next, 0.76, false);
      band.keys(s, next, 0.52, { most: full ? 6 : 5 });
      // перебор держится под мелодией: в её регистре он бы её запутал
      band.guitar(s, next, p.verseGtr, p.verseGtr === 'arp' ? 0.42 : 0.44, full ? 0 : 4, n, 72);
      // вторые восемь тактов: под мелодию ложится мягкий аккорд
      if (n > 8) band.pad(s, 0.36, 8);
      else band.pad(s, 0.36);
      const ns = n > 8 ? [...verse.notes, ...moved(verse2.notes, 128)] : verse2.notes;
      band.lead(s, ns, p.lead, 0.68);
      band.lead(s, answers(r, ns, at(s), n * 16, whereV), riffInst, 0.36, { track: 'bell' });
    } else if (id === 'pre') {
      const stop = chance(r, 0.35);
      band.drums(s, mix({ hat: 1, extra: 0.4 }), { crash: false, fill: fill(), stop });
      band.bass(s, next, 0.8, false);
      band.keys(s, next, 0.56);
      band.guitar(s, next, 'arp', 0.44);
      band.pad(s, 0.5);
      if (n > 4) band.strings(s, 0.4, n - 4);
      band.lead(s, pre.notes, p.lead, 0.72);
    } else if (id === 'chorus') {
      const strong = final ? 1.06 : 1,
        sung = moved(n === 8 ? chorus2.notes : [...chorus.notes, ...moved(chorus2.notes, 128)], 0, lift),
        ns = final ? adorn(r, sung, at(s)) : sung;
      band.drums(s, mix({ hat: 1, extra: 0.5, clap: p.groove.clap || final }), { crash: true, fill: fill(nxt?.id !== 'verse') });
      if (n > 8) band.add('drum', (s.bar + 8) * 16, 4, 49, 0.55 * d);
      band.bass(s, next, 0.86 * strong, true);
      band.keys(s, next, 0.6 * strong);
      band.guitar(s, next, 'chank', 0.6 * strong);
      band.pad(s, 0.46);
      band.strings(s, 0.52 * strong, occ === 0 && n > 8 ? 8 : 0);
      if (p.stab) band.stabs(s, next, p.stab, 0.6 * strong, ns, stab);
      band.lead(s, ns, p.lead, 0.8 * strong, { double: occ > 0 && p.lead !== 'vibes' ? 'bell' : undefined, second: final ? 0.5 : undefined });
      band.lead(s, answers(r, ns, at(s), n * 16, whereC), riffInst, 0.42, { track: 'bell' });
    } else if (id === 'solo') {
      band.drums(s, mix({ hat: 1, extra: 0.45 }), { crash: true, fill: nxt?.id === 'break' ? null : fill() });
      band.bass(s, next, 0.84, true);
      band.keys(s, next, 0.54);
      band.guitar(s, next, 'chank', 0.5);
      band.pad(s, 0.4);
      band.lead(s, n > 8 ? [...soloA.notes, ...moved(soloB.notes, 128)] : soloB.notes, p.solo, 0.78);
    } else if (id === 'break') {
      band.add('drum', s.bar * 16, 4, 49, 0.5 * d);
      band.keys(s, next, 0.5, { low: true, still: true });
      band.pad(s, 0.46);
      for (let q = 0; q < (n - 1) * 16; q += 4) band.add('drum', s.bar * 16 + q, 0.5, q % 8 ? 42 : 70, 0.34);
      // мотив припева один раз, негромко, дальше тишина мелодии
      band.lead(s, refit(chorus.cells[0], n > 4 ? CELL * 2 : 0, at(s)), p.solo, 0.5);
      if (n > 4) band.bass(s, next, 0.72, false, n - 4, n - 1);
      if (d > 0.5) {
        const b = (s.bar + n - 1) * 16;
        '..k.k.kkssshhmml'.split('').forEach((c, q) => c !== '.' && band.add('drum', b + q, 1, { k: 36, s: 38, h: 50, m: 47, l: 45 }[c]!, 0.45 + q * 0.03));
      }
      band.bass(s, next, 0.8, false, n - 1);
    } else {
      const play = p.end === 'ring' ? n - 2 : n;
      band.drums(s, mix({ hat: 1, extra: 0.45, clap: p.groove.clap }), { crash: true, fill: p.end === 'ring' ? fill() : null, to: play });
      band.bass(s, next, 0.84, true, 0, play);
      band.keys(s, next, 0.58, { to: play });
      band.guitar(s, next, 'chank', 0.55, 0, play);
      band.pad(s, 0.46, 0, play);
      band.strings(s, 0.42, 0, play);
      riffAt(0, play, 0.68);
      if (p.end === 'ring') {
        const b = (s.bar + play) * 16,
          c = lastOf(s);
        band.add('drum', b, 4, 49, 0.7 * d);
        band.add('drum', b, 1, 36, 0.95 * Math.max(0.5, d));
        band.add('bass', b, 24, 28 + mod(c.root - 4), 0.85);
        const low = 48 + mod(c.root);
        [low, ...c.tones.slice(1).map(t => snap([mod(c.root + t)], 65))].sort((x, y) => x - y).forEach((k, q) => band.add('ep', b, 28, k, 0.6, { late: q * 0.03 }));
        band.pad({ ...s }, 0.42, play, n);
        band.add(p.lead, b + 2, 16, snap(home.map(x => mod(x + lift)), 74), 0.55);
      }
    }
  });
  // ноты за концом песни и до начала не нужны
  const notes = band.notes.filter(n => n.at >= 0 && n.at < bars * 16).sort((a, b) => a.at - b.at),
    total = bars * 16 * sec16,
    out = sections[sections.length - 1];
  return {
    seed,
    tape,
    title: name,
    key,
    bpm: p.bpm,
    bars,
    sections,
    notes,
    sec: total + (p.end === 'ring' ? 1.5 : 0.2),
    plan: p,
    harmony: h,
    scores: { verse, verse2, pre, chorus, chorus2, soloA, soloB, riff },
    fade: p.end === 'fade' ? [(out.bar + 1) * 16 * sec16, total - 0.4] : null,
  };
}
export const remember = (past: Past[], t: Tune): Past[] => [...past, pastOf(t.plan, t.title)].slice(-6);
