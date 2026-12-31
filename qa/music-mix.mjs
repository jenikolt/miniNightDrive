// Сведение числами: громкость шин и частей, спектр по полосам. node qa/music-mix.mjs --song=1,2 [--buses]
import { album, core, loadBank, loud, mono, peakOf, perform, through } from '../tools/music/play.mjs';
const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d,
  ids = arg('song', '1,2,3').split(',').map(Number),
  m = await core(),
  bank = loadBank(m),
  S = album(m, Math.max(...ids), +arg('seed', 1)),
  f1 = x => x.toFixed(1).padStart(6);
/** Доля энергии по полосам, дБ от всей. */
function bands(d, sr) {
  const edges = [30, 60, 120, 250, 500, 1000, 2000, 4000, 8000, 15000],
    n = 4096,
    e = new Float64Array(edges.length - 1),
    cos = Math.cos,
    w = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * cos((2 * Math.PI * i) / n));
  for (let s = 0; s + n < d.length; s += Math.max(n, (d.length / 120) | 0)) {
    const re = new Float64Array(n),
      im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = d[s + i] * w[i];
    fft(re, im);
    for (let k = 1; k < n / 2; k++) {
      const f = (k * sr) / n,
        b = edges.findIndex((x, i) => f >= x && f < edges[i + 1]);
      if (b >= 0) e[b] += re[k] ** 2 + im[k] ** 2;
    }
  }
  const all = e.reduce((a, b) => a + b, 0);
  return [...e].map(x => 10 * Math.log10(x / all + 1e-9));
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) (([re[i], re[j]] = [re[j], re[i]]), ([im[i], im[j]] = [im[j], im[i]]));
  }
  for (let len = 2; len <= n; len <<= 1)
    for (let i = 0; i < n; i += len)
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos((2 * Math.PI * k) / len),
          s = -Math.sin((2 * Math.PI * k) / len),
          a = i + k,
          b = a + len / 2,
          x = re[b] * c - im[b] * s,
          y = re[b] * s + im[b] * c;
        ((re[b] = re[a] - x), (im[b] = im[a] - y), (re[a] += x), (im[a] += y));
      }
}
for (const id of ids) {
  const t = S[id - 1],
    bar = 240 / t.bpm,
    raw = perform(m, bank, t),
    tape = through(m, raw, true),
    clean = through(m, raw, false);
  console.log(`\n${id} ${t.title} ${t.bpm} ${t.plan.groove.id} lead ${t.plan.lead} riff ${t.plan.riff} stab ${t.plan.stab}: плёнка ${loud(mono(tape), true).toFixed(1)} пик ${peakOf(tape).toFixed(2)}, чисто ${loud(mono(clean), true).toFixed(1)} пик ${peakOf(clean).toFixed(2)}, голосов ${raw.voices}`);
  console.log('  полосы      30    60   120   250   500    1k    2k    4k    8k');
  console.log('  чисто   ' + bands(mono(clean), 44100).map(f1).join(''));
  console.log('  плёнка  ' + bands(mono(tape), 44100).map(f1).join(''));
  const md = mono(raw),
    of = (d, s) => loud(d.subarray(Math.round(s.bar * bar * m.RATE), Math.round((s.bar + s.bars) * bar * m.RATE)), true);
  console.log('  части   ' + t.sections.map(s => `${s.id} ${of(md, s).toFixed(1)}`).join(' | '));
  if (process.argv.includes('--buses'))
    for (const b of Object.keys(m.BUS)) {
      const d = mono(perform(m, bank, t, { only: b }));
      console.log('  ' + b.padEnd(8) + t.sections.map(s => `${s.id} ${of(d, s).toFixed(0)}`).join(' | '));
    }
}
