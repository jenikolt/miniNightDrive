// Замер одной песни звуком: node qa/music-probe.mjs --i=0 [--seed=2026] [--tape=evening]  → строка JSON. Тест зовёт несколько таких разом.
import { album, centre, core, loud, mono, peakOf, perform, through } from '../tools/music/play.mjs';
const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d,
  i = +arg('i', 0),
  m = await core(),
  t = album(m, i + 1, +arg('seed', 2026), arg('tape', 'evening'))[i],
  c0 = process.cpuUsage(),
  raw = perform(m, t, { stems: true }),
  u = process.cpuUsage(c0),
  sr = m.RATE,
  d = mono(raw),
  tape = through(m, raw, true),
  bar = (240 / t.bpm) * sr,
  part = (x, a, b) => x.subarray(Math.round(a * bar), Math.round(b * bar)),
  of = s => loud(part(d, s.bar, s.bar + s.bars), true),
  /** Наибольшая доля скачка между соседними отсчётами к пику: щелчок виден сразу. */
  jump = x => {
    let p = 0,
      j = 0;
    for (let k = 1; k < x.length; k++) ((p = Math.max(p, Math.abs(x[k]))), (j = Math.max(j, Math.abs(x[k] - x[k - 1]))));
    return p > 0.003 ? j / p : 0;
  },
  tone = (b, s) => centre(part(raw.stems[b], s.bar, s.bar + s.bars), sr).hz,
  intro = t.sections[0],
  top = t.sections.filter(s => s.id === 'chorus').at(-1),
  outro = t.sections.at(-1),
  // тишина: самые тихие полсекунды до ухода
  w = sr / 2,
  end = (t.fade ? t.fade[0] : t.sec - 5) * sr;
let hush = 0;
for (let s = w; s + w < end; s += w) {
  let e = 0;
  for (let k = 0; k < w; k++) e += d[s + k] ** 2;
  hush = Math.min(hush, 10 * Math.log10(e / w + 1e-12));
}
// бочка против сетки: где удар начинается на самом деле
const off = [],
  dr = raw.stems.drums;
for (const n of t.notes.filter(n => n.key === 36 && n.inst === 'drum' && n.vel > 0.6)) {
  const g = Math.round((n.at * 15 * sr) / t.bpm);
  if (t.notes.some(x => x !== n && x.inst === 'drum' && Math.abs(x.at - n.at) < 1)) continue;
  let k = g - 160;
  while (k < g + 1600 && Math.abs(dr[k] ?? 0) < 0.03) k++;
  off.push(((k - g) / sr) * 1000);
}
// соседние удары малого и соседние ноты баса: похожи, но не одинаковы
const twin = (b, ns, len) => {
  let best = 0;
  for (let q = 1; q < Math.min(ns.length, 40); q++) {
    const [a, z] = [ns[q - 1], ns[q]].map(n => Math.round(((n.at * 15) / t.bpm + n.late) * sr));
    let xy = 0,
      xx = 0,
      yy = 0;
    for (let k = 0; k < len; k++) ((xy += b[a + k] * b[z + k]), (xx += b[a + k] ** 2), (yy += b[z + k] ** 2));
    if (xx > 1e-6 && yy > 1e-6) best = Math.max(best, xy / Math.sqrt(xx * yy));
  }
  return best;
};
const arpBar = t.sections.filter(s => s.id === 'verse' || s.id === 'pre'),
  c = centre(mono(tape)),
  drum = k => t.notes.filter(n => n.inst === 'drum' && n.key === k);
console.log(
  JSON.stringify({
    title: t.title,
    loud: loud(mono(tape), true),
    peak: Math.max(peakOf(raw), peakOf(tape)),
    bad: d.some(x => !Number.isFinite(x)),
    centre: c.hz,
    low: c.low,
    high: c.high,
    cost: (u.user + u.system) / 1e6 / t.sec,
    voices: raw.voices,
    hush,
    edge: [Math.abs(raw.L[0]), Math.abs(raw.L.at(-1))],
    grow: of(top) - of(intro),
    fall: of(top) - loud(part(d, outro.bar + outro.bars / 2, outro.bar + outro.bars), true),
    // раскрытие фильтров: от первого куплета к последнему припеву
    open: { bass: tone('bass', top) / tone('bass', t.sections.find(s => s.id === 'verse')), pad: tone('pad', top) / tone('pad', arpBar.at(-1)), all: centre(part(d, top.bar, top.bar + top.bars), sr).hz / centre(part(d, 0, intro.bars / 2), sr).hz },
    jump: Object.fromEntries(['bass', 'arp', 'pad', 'str', 'voice', 'lead'].map(b => [b, jump(raw.stems[b])])),
    kick: off.sort((a, b) => a - b)[off.length >> 1] ?? 0,
    kickMax: Math.max(...off.map(Math.abs)),
    twin: { snare: twin(raw.stems.gate, drum(38), 6000), bass: twin(raw.stems.bass, t.notes.filter(n => n.inst === 'bass'), 4000) },
  }),
);
