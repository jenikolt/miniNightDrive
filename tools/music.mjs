// Песни в файлы: node tools/music.mjs [--n=10] [--seed=1] [--only=3,4] [--tape=evening] [--wav]
// Пишет qa/tmp/music/01.mp3 (с плёнкой) и 01-clean.mp3 (без неё) и печатает таблицу песен.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { album, core, loadBank, loud, mono, peakOf, perform, ROOT, through } from './music/play.mjs';
const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d,
  n = +arg('n', 10),
  only = arg('only', '').split(',').filter(Boolean).map(Number),
  dir = path.join(ROOT, 'qa/tmp/music'),
  NAMES = ['до', 'ре♭', 'ре', 'ми♭', 'ми', 'фа', 'соль♭', 'соль', 'ля♭', 'ля', 'си♭', 'си'],
  MINOR = ['до', 'до♯', 'ре', 'ми♭', 'ми', 'фа', 'фа♯', 'соль', 'соль♯', 'ля', 'си♭', 'си'];
mkdirSync(dir, { recursive: true });
const m = await core(),
  bank = loadBank(m),
  songs = album(m, n, +arg('seed', 1), arg('tape', 'evening')),
  list = [];
function save(f, { L, R }, title) {
  const x = new Float32Array(L.length * 2);
  for (let i = 0; i < L.length; i++) ((x[i * 2] = L[i]), (x[i * 2 + 1] = R[i]));
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', '44100', '-ac', '2', '-i', '-', '-metadata', `title=${title}`, '-c:a', 'libmp3lame', '-b:a', '192k', f], { input: Buffer.from(x.buffer), maxBuffer: 1 << 26 });
  if (r.status) throw new Error(String(r.stderr));
}
songs.forEach((t, i) => {
  if (only.length && !only.includes(i + 1)) return;
  const t0 = performance.now(),
    raw = perform(m, bank, t),
    ms = performance.now() - t0,
    tape = through(m, raw, true),
    clean = through(m, raw, false),
    id = String(i + 1).padStart(2, '0'),
    p = t.plan,
    row = `${id} «${t.title}» ${p.mode === 'minor' ? MINOR[(t.key + 9) % 12] + ' минор' : NAMES[t.key] + ' мажор'}, ${t.bpm} уд/мин, рисунок ${p.groove.id}, ${Math.floor(t.sec / 60)}:${String(Math.round(t.sec % 60)).padStart(2, '0')}, мелодия ${p.lead}, соло ${p.solo}`;
  save(path.join(dir, `${id}.mp3`), tape, t.title);
  save(path.join(dir, `${id}-clean.mp3`), clean, `${t.title} (без плёнки)`);
  list.push(row);
  console.log(row, `| громкость ${loud(mono(tape), true).toFixed(1)} / ${loud(mono(clean), true).toFixed(1)} дБ, пик ${peakOf(tape).toFixed(2)} / ${peakOf(clean).toFixed(2)}, голосов ${raw.voices}, расчёт ${((ms / t.sec / 1000) * 100).toFixed(1)} % ядра`);
});
if (!only.length) writeFileSync(path.join(dir, 'list.txt'), list.join('\n') + '\n');
