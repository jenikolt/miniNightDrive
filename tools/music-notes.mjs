// Наборы нот для музыки: скачать CC0-записи, вырезать, настроить, уложить в mp3 (assets/audio/notes) и таблицу src/music/notes.ts.
// node tools/music-notes.mjs [--only=bass]  Исходники лежат в qa/tmp/music-src и в репозиторий не попадают.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bell, decode, fade, hp, lp, onset, peak, pitch, scale, SR } from './music/dsp.mjs';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))),
  SRC = path.join(ROOT, 'qa/tmp/music-src'),
  OUT = path.join(ROOT, 'assets/audio/notes'),
  only = process.argv.find(a => a.startsWith('--only='))?.slice(7).split(',');
const REPO = {
  basses: 'sfzinstruments/karoryfer.black-and-blue-basses',
  guitars: 'sfzinstruments/karoryfer.black-and-green-guitars',
  shiny: 'sfzinstruments/karoryfer.shinyguitar',
  vcsl: 'sgossner/VCSL',
};
/** Отметка в начале файла: mp3 сдвигает звук на неизвестное число отсчётов, поток находит щелчок и отсчитывает от него. */
const MARK = 0.05,
  GAP = 0.06;
async function get(repo, file) {
  const to = path.join(SRC, repo, file.replace(/[\\/ #]/g, '_'));
  if (existsSync(to)) return to;
  mkdirSync(path.dirname(to), { recursive: true });
  const r = await fetch(`https://raw.githubusercontent.com/${REPO[repo]}/HEAD/${file.split('/').map(encodeURIComponent).join('/')}`);
  if (!r.ok) throw new Error(`${r.status} ${file}`);
  writeFileSync(to, Buffer.from(await r.arrayBuffer()));
  return to;
}
const NAMES = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'],
  SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'],
  hz = n => 440 * 2 ** ((n - 69) / 12),
  every = (a, b, s) => Array.from({ length: Math.floor((b - a) / s) + 1 }, (_, i) => a + i * s);
/** Язычок электропиано: короткий звон на 14-й гармонике, как в фабричных тембрах тех лет. */
const tine = (n, sec, g) => {
  const f = hz(n),
    d = new Float32Array(Math.round(sec * SR)),
    k = Math.min(14, Math.floor(9500 / f));
  if (k < 3) return d;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR,
      e = Math.exp(-t * 16) * Math.min(1, t * 1500);
    d[i] = g * e * Math.sin(2 * Math.PI * f * t + 0.9 * Math.exp(-t * 22) * Math.sin(2 * Math.PI * f * k * t));
  }
  return d;
};
/** Рецепт: note — звучащая MIDI-нота, v — слой силы (0 тише), sec — длина, lv — пик. */
const SETS = {
  ep: {
    kbps: 64,
    list: every(40, 88, 4).flatMap(n =>
      [1, 2].map(v => ({
        repo: 'vcsl',
        file: `Electrophones/TX81Z/FM Piano/FMPiano_${SHARP[n % 12]}${n / 12 - 1 | 0}_vl${v}.wav`,
        note: n,
        v: v - 1,
        sec: n < 60 ? 3.4 : n < 76 ? 2.8 : 2,
        fx: d => {
          const t = tine(n, d.length / SR, peak(d) * (v === 2 ? 0.5 : 0.22));
          return hp(d.map((x, i) => x + t[i]), 60);
        },
      })),
    ),
  },
  bass: {
    kbps: 64,
    th: 0.16,
    list: [
      ...every(28, 52, 3).flatMap(n => ['mp', 'f'].map((l, v) => ({ repo: 'basses', file: `Samples/darkblack/reg/darkblack_${NAMES[n % 12]}${n / 12 | 0}_${l}_rr1.wav`, note: n, v, sec: 1.9, fx: d => hp(d, 32) }))),
      // глухие удары: нота 0..3
      ...[['e2', 1], ['a2', 2], ['e3', 1], ['a3', 2]].map(([n, r], i) => ({ repo: 'basses', file: `Samples/darkblack/ghost/darkblack_${n}_ghost_f_rr${r}.wav`, key: i, v: 0, sec: 0.2, fx: d => hp(d, 45) })),
    ],
  },
  guitar: {
    kbps: 64,
    th: 0.08,
    list: [
      // короткие: слой 0 и 1 — два разных удара
      ...every(55, 79, 3).flatMap(n => [1, 2].map(r => ({ repo: 'guitars', file: `Samples/black/stac/staccato_${NAMES[n % 12]}${n / 12 | 0}_rr${r}.wav`, note: n, v: r - 1, sec: 0.42, fx: d => bell(hp(d, 170), 3600, 5, 0.7) }))),
      // длинные: слой 2
      ...every(55, 82, 3).map(n => ({ repo: 'guitars', file: `Samples/black/ord/twang_${NAMES[n % 12]}${n / 12 | 0}_mf_rr1.wav`, note: n, v: 2, sec: 2.3, fx: d => bell(hp(d, 130), 3200, 4, 0.7) })),
      // приглушённые струны: нота 0..3
      ...[1, 2, 3, 4].map(r => ({ repo: 'shiny', file: `Samples/electric/mute_strings${r < 3 ? 3 : 4}_rr${r < 3 ? r : r - 2}_2.wav`, key: r - 1, v: 0, sec: 0.13, fx: d => bell(hp(d, 300), 3000, 4, 0.7) })),
    ],
  },
  vibes: {
    kbps: 56,
    th: 0.06,
    // в именах файлов октава ниже звучащей
    list: [['F2', 53], ['A2', 57], ['C3', 60], ['E3', 64], ['G3', 67], ['B3', 71], ['D4', 74], ['F4', 77], ['A4', 81], ['C5', 84]].map(([f, n]) => ({
      repo: 'vcsl',
      file: `Idiophones/Struck Idiophones/Vibraphone/Soft Mallets/Vibes_soft_${f}_v1_rr${/^[CE]3/.test(f) ? 2 : 1}_Main.wav`,
      note: n,
      v: 0,
      sec: 2.4,
      fx: d => hp(d, 90),
    })),
  },
  perc: {
    kbps: 72,
    // ключи: 0,1 кабаса; 2,3 хлопок; 4,5 конга низкая; 6,7 конга; 8,9 квинто; 10 глухая квинто
    list: [
      ['Cabasa/Cabasa1_Hit_rr1_Mid', 0.2],
      ['Cabasa/Cabasa1_Hit_rr2_Mid', 0.2],
      ['Claps/Clap_rr2', 0.35],
      ['Claps/Clap_rr4', 0.35],
      ['M:Conga/Tumba_HitN_v3_rr1_Sum', 0.55],
      ['M:Conga/Tumba_HitN_v3_rr2_Sum', 0.55],
      ['M:Conga/Conga_HitN_v3_rr1_Sum', 0.5],
      ['M:Conga/Conga_HitN_v3_rr2_Sum', 0.5],
      ['M:Conga/Quinto_HitN_v3_rr1_Sum', 0.45],
      ['M:Conga/Quinto_HitN_v3_rr2_Sum', 0.45],
      ['M:Conga/Quinto_HitFM1_v2_rr1_Sum', 0.25],
    ].map(([f, sec], i) => ({
      repo: 'vcsl',
      file: f.startsWith('M:') ? `Membranophones/Struck Membranophones/${f.slice(2)}.wav` : `Idiophones/Struck Idiophones/${f}.wav`,
      key: i,
      v: 0,
      sec,
      fx: d => hp(d, i < 4 ? 400 : 70),
    })),
  },
};
const table = {};
if (existsSync(path.join(ROOT, 'src/music/notes.ts'))) {
  const m = readFileSync(path.join(ROOT, 'src/music/notes.ts'), 'utf8').match(/NOTES[^=]*= (\{[\s\S]*\});/);
  if (m) Object.assign(table, JSON.parse(m[1]));
}
mkdirSync(OUT, { recursive: true });
for (const [name, set] of Object.entries(SETS)) {
  if (only && !only.includes(name)) continue;
  const parts = [],
    rows = [];
  let at = MARK + 0.05;
  for (const it of set.list) {
    // у щипка перед звуком слышен шорох пальца: начало — там, где струна уже звучит, иначе бас отстаёт от бочки как попало
    let d = onset(decode(await get(it.repo, it.file)), set.th ?? 0.02, 0.002);
    d = d.slice(0, Math.round(it.sec * SR));
    let key = it.key ?? it.note;
    if (it.note !== undefined) {
      const f = pitch(d, hz(it.note) * 0.955, hz(it.note) * 1.047, 0.05, Math.min(0.6, it.sec - 0.1));
      key = 69 + 12 * Math.log2(f / 440);
      if (Math.abs(key - it.note) > 0.6) throw new Error(`${it.file}: звучит ${key.toFixed(2)}, ждали ${it.note}`);
    }
    d = it.fx(d);
    d = fade(d, 0.0007, Math.min(0.35, it.sec * 0.35));
    // громкость слоя — внутри рецепта одинаковая, силу даёт исполнение
    let e = 0;
    const m = Math.min(d.length, Math.round(0.25 * SR));
    for (let i = 0; i < m; i++) e += d[i] * d[i];
    const g = Math.min(0.9 / peak(d), (it.note === undefined ? 0.16 : 0.2) / Math.sqrt(e / m));
    d = scale(d, g);
    parts.push([d, at]);
    // [высота, слой, начало с, длина с]
    rows.push([+key.toFixed(3), it.v, +at.toFixed(4), +(d.length / SR).toFixed(4)]);
    at += d.length / SR + GAP;
  }
  const all = new Float32Array(Math.ceil((at + 0.1) * SR));
  const m0 = Math.round(MARK * SR);
  for (let i = -12; i <= 12; i++) all[m0 + i] = 0.95 * Math.exp((-i * i) / 10);
  for (const [d, t] of parts) all.set(d, Math.round(t * SR));
  const f = path.join(OUT, `${name}.mp3`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', `${set.kbps}k`, '-map_metadata', '-1', '-fflags', '+bitexact', f], { input: Buffer.from(all.buffer) });
  table[name] = rows;
  console.log(name.padEnd(8), `${rows.length} нот, ${at.toFixed(1)} с, ${(statSync(f).size / 1024).toFixed(0)} КБ`);
}
writeFileSync(
  path.join(ROOT, 'src/music/notes.ts'),
  `// Таблица нот, пишет tools/music-notes.mjs. Строка: высота MIDI (или номер удара), слой, начало и длина в файле, с. Отсчёт — от щелчка-отметки на MARK.
export const MARK = ${MARK};
export type SetName = ${Object.keys(table).map(k => `'${k}'`).join(' | ')};
export const NOTES: Record<SetName, [number, number, number, number][]> = ${JSON.stringify(table).replace(/\]\],/g, ']],\n ')};
`,
);
