// Песни в файлы: node tools/music.mjs [--n=10] [--seed=1] [--only=3,4] [--tape=evening]
// Пишет qa/tmp/music/01.mp3 (с плёнкой) и 01-clean.mp3 (без неё) и печатает таблицу песен.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { album, core, loud, mono, peakOf, perform, ROOT, through } from './music/play.mjs';
const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d,
  n = +arg('n', 10),
  only = arg('only', '').split(',').filter(Boolean).map(Number),
  dir = path.join(ROOT, 'qa/tmp/music'),
  MINOR = ['до', 'до♯', 'ре', 'ми♭', 'ми', 'фа', 'фа♯', 'соль', 'соль♯', 'ля', 'си♭', 'си'];
mkdirSync(dir, { recursive: true });
// считаем в четыре процесса: каждый берёт свои номера, список собирает старший
if (!only.length && n > 2) {
  const jobs = Array.from({ length: Math.min(4, n) }, (_, j) => Array.from({ length: n }, (_, i) => i + 1).filter(i => i % 4 === j % 4)),
    text = await Promise.all(
      jobs.map(
        ids =>
          new Promise((ok, no) => {
            const p = spawn(process.execPath, [process.argv[1], ...process.argv.slice(2), `--only=${ids}`], { stdio: ['ignore', 'pipe', 'inherit'] });
            let s = '';
            p.stdout.on('data', d => ((s += d), process.stdout.write(d)));
            p.on('close', c => (c ? no(new Error(`код ${c}`)) : ok(s)));
          }),
      ),
    ),
    rows = text.join('').split('\n').filter(l => /^\d\d «/.test(l)).map(l => l.split(' | ')[0]).sort();
  writeFileSync(path.join(dir, 'list.txt'), rows.join('\n') + '\n');
  process.exit();
}
const m = await core(),
  songs = album(m, n, +arg('seed', 1), arg('tape', 'evening'));
function save(f, { L, R }, title) {
  const x = new Float32Array(L.length * 2);
  for (let i = 0; i < L.length; i++) ((x[i * 2] = L[i]), (x[i * 2 + 1] = R[i]));
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', '44100', '-ac', '2', '-i', '-', '-metadata', `title=${title}`, '-c:a', 'libmp3lame', '-b:a', '192k', f], { input: Buffer.from(x.buffer), maxBuffer: 1 << 26 });
  if (r.status) throw new Error(String(r.stderr));
}
songs.forEach((t, i) => {
  if (only.length && !only.includes(i + 1)) return;
  const t0 = performance.now(),
    raw = perform(m, t),
    ms = performance.now() - t0,
    tape = through(m, raw, true),
    clean = through(m, raw, false),
    id = String(i + 1).padStart(2, '0'),
    p = t.plan,
    row = `${id} «${t.title}» ${MINOR[t.key]} минор, ${t.bpm} уд/мин, ударные ${p.groove.id}, ${Math.floor(t.sec / 60)}:${String(Math.round(t.sec % 60)).padStart(2, '0')}, бас ${p.bass.id}, арпеджио ${p.arp.id}, припев ведёт ${p.lead === 'voice' ? 'робот' : 'синтезатор'}, начало: ${{ arp: 'арпеджио', pad: 'подклад', bass: 'бас' }[p.intro]}`;
  save(path.join(dir, `${id}.mp3`), tape, t.title);
  save(path.join(dir, `${id}-clean.mp3`), clean, `${t.title} (без плёнки)`);
  console.log(row, `| громкость ${loud(mono(tape), true).toFixed(1)} / ${loud(mono(clean), true).toFixed(1)} дБ, пик ${peakOf(tape).toFixed(2)} / ${peakOf(clean).toFixed(2)}, голосов ${raw.voices}, расчёт ${((ms / t.sec / 1000) * 100).toFixed(1)} % ядра`);
});
