// Сведение числами: node qa/music-mix.mjs --song=1,2 [--seed=1] [--tape=evening] [--short]   — громкость частей и шин, полосы, движение фильтров
// node qa/music-mix.mjs --files=qa/tmp/music-old   — те же полосы у готовых mp3, для сравнения
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { album, bands, centre, core, loud, mono, peakOf, perform, through } from '../tools/music/play.mjs';
const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d,
  f1 = x => x.toFixed(1).padStart(6),
  about = (d, sr) => {
    const c = centre(d, sr);
    return `центр ${c.hz.toFixed(0)} Гц, ниже 200 Гц ${(c.low * 100).toFixed(0)} %, выше 4 кГц ${(c.high * 100).toFixed(2)} %`;
  };
console.log('полосы, Гц    30    60   120   200   400   800  1600  4000  8000');
if (arg('files')) {
  const dir = arg('files');
  for (const f of readdirSync(dir).filter(x => /^\d+(-clean)?\.mp3$/.test(x))) {
    const b = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(dir, f), '-ac', '1', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }),
      d = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    console.log(f.padEnd(13), bands(d).map(f1).join(''), ' ', loud(d, true).toFixed(1), about(d));
  }
  process.exit();
}
const ids = arg('song', '1').split(',').map(Number),
  m = await core(),
  S = album(m, Math.max(...ids), +arg('seed', 1), arg('tape', 'evening'));
for (const id of ids) {
  const t = S[id - 1],
    bar = 240 / t.bpm,
    raw = perform(m, t, { stems: true }),
    tape = through(m, raw, true),
    md = mono(raw),
    cut = (d, s) => d.subarray(Math.round(s.bar * bar * m.RATE), Math.round((s.bar + s.bars) * bar * m.RATE));
  console.log(`\n${id} ${t.title} ${t.bpm}, бас ${t.plan.bass.id}, арпеджио ${t.plan.arp.id}, ударные ${t.plan.groove.id}: ${loud(mono(tape), true).toFixed(1)} дБ, пик ${peakOf(tape).toFixed(2)}, ${about(mono(tape))}`);
  console.log('плёнка   ' + bands(mono(tape)).map(f1).join(''));
  for (const s of t.sections) console.log(`${(s.id + ' ' + s.bars).padEnd(9)}` + bands(cut(md, s), m.RATE).map(f1).join('') + `  ${loud(cut(md, s), true).toFixed(1)} дБ, центр ${centre(cut(md, s), m.RATE).hz.toFixed(0)}`);
  if (!process.argv.includes('--short')) {
    console.log('шины      ' + t.sections.map(s => s.id.slice(0, 5).padStart(6)).join(''));
    for (const b of Object.keys(m.BUS)) {
      const d = raw.stems[b];
      console.log(b.padEnd(10) + t.sections.map(s => f1(Math.max(-99, loud(cut(d, s), true)))).join('') + '  центр ' + centre(d, m.RATE).hz.toFixed(0));
    }
  }
}
