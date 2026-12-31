// Звуки игры из записей: qa/tmp/audio → assets/audio/*.mp3, clips.json, SOURCES.md. Нужен ffmpeg в PATH.
// node tools/audio.mjs [--fetch — сначала скачать исходники]
// Рецепты — tools/audio/recipes.mjs, громкость — src/audio/levels.json (влияет на предел пика: поменяли сильно — пересоберите).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './bundle.mjs';
import { SR, db, fade, hp, loud, peak, round, scale } from './audio/dsp.mjs';
import { BEDS, RECIPES, bake } from './audio/recipes.mjs';
import { about, fetchAll, used } from './audio/sources.mjs';
if (process.argv.includes('--fetch')) await fetchAll();
const OUT = path.join(ROOT, 'assets/audio'),
  LV = JSON.parse(readFileSync(path.join(ROOT, 'src/audio/levels.json'), 'utf8'));
/** Наборы грузятся в этом порядке: сначала руки и мотор, потом погода, потом город. */
const PACKS = {
  cabin: {
    list: ['click', 'signalOn', 'signalOff', 'signalTick', 'signalTock', 'shiftOut', 'shiftIn', 'handbrakeUp', 'handbrakeDown', 'keyOff', 'keyOn', 'wiperLever', 'knob']
      .concat(['cassetteOut', 'cassetteIn', 'tapeStart', 'wheelRub', 'cloth', 'glassWipe', 'mirrorMove', 'tapRim', 'doorOpen', 'doorClose', 'steps']),
    sr: 44100,
    kbps: 80,
  },
  motor: { list: ['engLow', 'engMid', 'engHigh', 'cabin', 'wipeUp', 'wipeDown', 'bump', 'drip'], sr: 24000, kbps: 64 },
  road: { list: ['tyreDry', 'tyreWet', 'tyreFilm', 'tyreSpray', 'puddle', 'arch', 'rainRoof', 'rainDrops'], sr: 24000, kbps: 64 },
  city: { list: ['hum', 'busy', 'voices', 'rainOut', 'neon'], sr: 24000, kbps: 56 },
  far: { list: ['pass', 'passWet', 'siren', 'train', 'horn', 'dog', 'doorFar', 'thunder', 'dishes', 'sliding'], sr: 24000, kbps: 32 },
  place: { list: ['joint', 'under', 'lap', 'leaves'], sr: 16000, kbps: 40 },
};
/** Щелчок-метка в начале набора: по нему игра узнаёт, сколько тишины добавил кодек. */
const MARK = 0.05,
  FIRST = 0.15,
  GAP = 0.05,
  /** Запас петли по краям: ошибка в несколько отсчётов стыка не портит. */
  PAD = 0.12,
  TOP = 0.9;
const N = s => Math.round(s * SR);
/** Пик после подъёма до нужной громкости держим ниже предела мягкой кривой; хвост тише −62 дБ отрезаем. */
function finish(d, lv, whole) {
  let o = whole ? round(d, x => hp(x, 35)) : hp(d, 35);
  for (let k = 0; k < 4; k++) {
    const g = db(lv - loud(o, whole)),
      top = TOP / g;
    if (peak(o) <= top) break;
    o = o.map(v => v / Math.sqrt(Math.sqrt(1 + (v / top) ** 4)));
  }
  if (!whole) {
    const p = peak(o) * 0.0008;
    let end = o.length;
    while (end > 1 && Math.abs(o[end - 1]) < p) end--;
    o = fade(o.slice(0, end), 0.0003, Math.min(0.03, end / SR / 3));
  }
  return o;
}
mkdirSync(OUT, { recursive: true });
const index = { packs: {}, clips: {} },
  from = {};
let total = 0;
for (const [pack, { list, sr, kbps }] of Object.entries(PACKS)) {
  const parts = [];
  let at = FIRST;
  for (const n of list) {
    const bed = BEDS[n],
      takes = [];
    used.clear();
    for (let i = 0; i < (bed ? 1 : RECIPES[n].n); i++) {
      const raw = bake(n, i),
        lr = [finish(raw, LV[n], !!bed)],
        p = 0.7 / Math.max(...lr.map(peak)),
        done = lr.map(d => scale(d, p)),
        len = done[0].length,
        db1 = done.reduce((s, d) => s + loud(d, !!bed), 0) / done.length,
        pad = bed ? N(PAD) : 0,
        // по краям петли — её же продолжение
        put = pad ? done.map(d => new Float32Array([...d.slice(-pad), ...d, ...d.slice(0, pad)])) : done;
      parts.push([N(at), put]);
      takes.push([+(at + pad / SR).toFixed(5), +(len / SR).toFixed(5), +db1.toFixed(2)]);
      at += (len + 2 * pad) / SR + GAP;
    }
    index.clips[n] = { pack, takes };
    from[n] = [...used];
  }
  const ch = 1,
    pcm = new Float32Array(N(at + 0.1));
  for (let c = 0; c < ch; c++) {
    // метка — короткий колокольчик в пару отсчётов: пик переживает сжатие
    for (let i = -24; i <= 24; i++)
      pcm[(N(MARK) + i) * ch + c] = 0.8 * (0.5 + 0.5 * Math.cos((Math.PI * i) / 24)) * Math.cos((Math.PI * i) / 8);
    for (const [i0, lr] of parts) lr[c % lr.length].forEach((v, i) => (pcm[(i0 + i) * ch + c] = v));
  }
  const file = path.join(OUT, pack + '.mp3');
  execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-y',
      '-f',
      'f32le',
      '-ar',
      String(SR),
      '-ac',
      String(ch),
      '-i',
      '-',
      '-ar',
      String(sr),
      '-c:a',
      'libmp3lame',
      '-b:a',
      kbps + 'k',
      '-compression_level',
      '0',
      '-map_metadata',
      '-1',
      '-id3v2_version',
      '0',
      file,
    ],
    { input: Buffer.from(pcm.buffer) },
  );
  const b = readFileSync(file);
  total += b.length;
  index.packs[pack] = { sr, v: createHash('sha1').update(b).digest('hex').slice(0, 8) };
  console.log(`${pack.padEnd(6)} ${(b.length / 1024).toFixed(0)} КБ, ${at.toFixed(1)} с, звуков ${parts.length}`);
}
writeFileSync(path.join(OUT, 'clips.json'), JSON.stringify({ mark: MARK, ...index }).replace(/("\w+":\{"pack")/g, '\n$1') + '\n');
const WHAT = JSON.parse(readFileSync(path.join(ROOT, 'tools/audio/names.json'), 'utf8')),
  all = [...new Set(Object.values(from).flat())].sort(),
  link = n => `[${about(n).title}](${about(n).page})`;
writeFileSync(
  path.join(OUT, 'SOURCES.md'),
  `# Откуда звуки

Файл пишет \`node tools/audio.mjs\`. Все записи ниже — [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/deed.ru), общественное достояние: авторов называть не обязательно, мы называем из благодарности. Ноты и запись музыки описаны отдельно, в \`SOURCES-MUSIC.md\`.

Где проверена лицензия:

- **Freesound** — клипы взяты из датасета [FSD50K](https://zenodo.org/records/4060432): в его \`dev_clips_info_FSD50K.json\` и \`eval_clips_info_FSD50K.json\` у каждого клипа указана своя лицензия, у всех здешних — \`creativecommons.org/publicdomain/zero/1.0\`. Файлы скачаны с зеркала датасета на [Hugging Face](https://huggingface.co/datasets/Fhrozen/FSD50k).
- **Собрание USC** — эффекты старых киностудий из архива школы кино Университета Южной Калифорнии, выложенные на archive.org; у каждого набора на его странице стоит CC0 1.0.
- **Kenney** — License.txt (CC0) внутри архивов [Impact Sounds](https://kenney.nl/assets/impact-sounds), [RPG Audio](https://kenney.nl/assets/rpg-audio), [UI Audio](https://kenney.nl/assets/ui-audio).

Что сделано со всеми: вырезка, подстройка высоты, фильтры, огибающая, сведение слоёв, выравнивание громкости, MP3. Точный рецепт каждого звука — \`tools/audio/recipes*.mjs\`.

## Звук игры → записи

| Звук | Что это | Из чего |
|---|---|---|
${Object.keys(from)
  .map(n => `| \`${n}\` | ${WHAT[n]} | ${from[n].map(link).join(', ') || 'синтез'} |`)
  .join('\n')}

## Записи

| Запись | Автор |
|---|---|
| Наборы Kenney: ${all.filter(n => n.includes('/')).length} файлов, перечислены выше | Kenney |
${all
  .filter(n => !n.includes('/'))
  .map(n => `| ${link(n)} | ${about(n).author} |`)
  .join('\n')}
`,
);
console.log(`всего ${(total / 1048576).toFixed(2)} МБ, записей-источников ${all.length}`);
