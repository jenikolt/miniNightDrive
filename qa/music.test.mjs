// Музыка: 300 песен на бумаге и шесть — звуком, каждая в своём процессе. node --test qa/music.test.mjs
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { album, core, ROOT } from '../tools/music/core.mjs';
/** Прежняя музыка (city pop): средний центр тяжести спектра десяти проб с плёнкой, замер qa/music-mix.mjs --files. */
const OLD = 2481;
const m = await core(),
  N = 300,
  t0 = performance.now(),
  S = album(m, N, 2026),
  each = (performance.now() - t0) / N,
  mod = x => ((x % 12) + 12) % 12,
  bad = (list, what) => assert.equal(list.length, 0, `${what}: ${list.slice(0, 5).join('; ')} … всего ${list.length}`),
  name = t => `«${t.title}» (${t.seed})`,
  /** Шесть песен звуком сразу начинают считаться, пока идут проверки на бумаге. */
  probe = (i, tape) =>
    new Promise((ok, no) =>
      execFile(process.execPath, [path.join(ROOT, 'qa/music-probe.mjs'), `--i=${i}`, `--tape=${tape}`, '--seed=2026'], (e, out) => (e ? no(e) : ok({ tape, ...JSON.parse(out) }))),
    ),
  sounds = Promise.all([probe(0, 'evening'), probe(3, 'evening'), probe(11, 'evening'), probe(26, 'evening'), probe(0, 'rain'), probe(1, 'late')]);
sounds.catch(() => {});
test('сочинение быстрое и повторимое', () => {
  assert.ok(each < 60, `${each.toFixed(1)} мс на песню`);
  assert.deepEqual(album(m, 3, 2026)[2].notes, S[2].notes);
});
test('форма, темп 80–96, минор, длина 3–5 минут', () => {
  const o = [];
  for (const t of S) {
    if (t.sec < 190 || t.sec > 300) o.push(`${name(t)} ${t.sec | 0} с`);
    if (t.bpm < 80 || t.bpm > 96) o.push(`${name(t)} темп ${t.bpm}`);
    if (t.sections.filter(s => s.id === 'chorus').length < 2 || t.sections.some(s => s.lift)) o.push(`${name(t)} припевы`);
    let bar = 0,
      major = 0,
      all = 0;
    for (const s of t.sections) {
      if (s.bar !== bar || s.chords.length !== s.bars * 2) o.push(`${name(t)} часть ${s.id}`);
      bar += s.bars;
      for (const c of s.chords) (all++, (major += c.tones.includes(4) && c.low === c.root ? 1 : 0));
    }
    if (bar !== t.bars) o.push(`${name(t)} такты`);
    // минор: начинается с минорной тоники, мажорных аккордов меньше половины
    const c0 = t.sections[0].chords[0];
    if (c0.root !== t.key || !c0.tones.includes(3) || major / all > 0.5) o.push(`${name(t)} мажора ${((major / all) * 100) | 0} %, начало ${c0.name}`);
  }
  bad(o, 'форма');
});
test('ноты в ладу места', () => {
  const o = [];
  for (const t of S)
    for (const n of t.notes) {
      if (!(n.vel > 0 && n.vel <= 1) || !(n.len > 0) || n.at < 0 || n.at >= t.bars * 16) o.push(`${name(t)} нота ${JSON.stringify(n)}`);
      if (n.inst === 'drum') continue;
      const s = t.sections.find(s => n.at >= s.bar * 16 && n.at < (s.bar + s.bars) * 16),
        q = (n.at - s.bar * 16) >> 3,
        now = s.chords[q],
        next = s.chords[q + 1] ?? t.sections[t.sections.indexOf(s) + 1]?.chords[0] ?? now;
      for (const k of [n.key, ...(n.under ?? [])]) if (!now.scale.includes(mod(k)) && !next.scale.includes(mod(k))) o.push(`${name(t)} ${n.inst} ${k} на ${n.at} ${now.name}`);
      if (n.inst === 'bass' && (n.key < 27 || n.key > 52)) o.push(`${name(t)} бас ${n.key}`);
    }
  bad(o, 'вне лада');
});
test('низко и редко: мелодия не выше A5, в среднем не выше D5, молчит половину песни', () => {
  const o = [];
  let sum = 0,
    all = 0,
    top = 0;
  for (const t of S) {
    const mel = t.notes.filter(n => n.track === 'lead'),
      busy = new Uint8Array(t.bars * 16);
    let s = 0;
    for (const n of mel) {
      s += n.key;
      top = Math.max(top, n.key);
      busy.fill(1, n.at, n.at + n.len);
    }
    sum += s;
    all += mel.length;
    const quiet = 1 - busy.reduce((a, b) => a + b, 0) / busy.length,
      others = Math.max(...t.notes.filter(n => n.inst !== 'drum').map(n => n.key));
    if (Math.max(...mel.map(n => n.key)) > 81 || s / mel.length > 74) o.push(`${name(t)} высоко`);
    if (others > 81) o.push(`${name(t)} высокая нота ${others}`);
    if (quiet < 0.4 || quiet > 0.85) o.push(`${name(t)} молчит ${quiet.toFixed(2)}`);
  }
  bad(o, 'мелодия');
  console.log(`  самая высокая нота мелодии ${top}, средняя ${(sum / all).toFixed(1)} (A5 = 81, D5 = 74)`);
});
test('развитие: пустое начало, полный последний припев, пустой конец', () => {
  const o = [];
  for (const t of S) {
    const layers = (a, b) => new Set(t.notes.filter(n => n.at >= a * 16 && n.at < b * 16).map(n => (n.inst === 'drum' ? 'd' + n.key : n.inst))).size,
      c = t.sections.filter(s => s.id === 'chorus').at(-1),
      z = t.sections.at(-1),
      [first, full, last] = [layers(0, 4), layers(c.bar, c.bar + c.bars), layers(z.bar + z.bars - 3, z.bar + z.bars)];
    if (first > 3 || full < 8 || last > 3) o.push(`${name(t)} ${first} → ${full} → ${last}`);
    for (const k of ['arp', 'pad', 'bass']) {
      const v = t.moves[k].map(x => x[1]);
      if (Math.max(...v) - v[0] < 0.4) o.push(`${name(t)} фильтр ${k} стоит`);
    }
  }
  bad(o, 'развитие');
});
test('припев возвращается узнаваемо', () => {
  const o = [];
  for (const t of S) {
    const cs = t.sections
      .filter(s => s.id === 'chorus')
      .map(s => t.notes.filter(n => n.inst === t.plan.lead && n.at >= s.bar * 16 && n.at < (s.bar + 8) * 16).map(n => `${n.at - s.bar * 16}:${n.key}`));
    if (cs.some(c => c.join() !== cs[0].join()) || cs[0].length < 4) o.push(name(t));
  }
  bad(o, 'припевы');
});
test('соседние песни различаются, мелодии не повторяются, чужие ходы не взяты', () => {
  const o = [],
    seen = new Map();
  S.forEach((t, i) => {
    const p = S[i - 1];
    if (p) {
      if (p.key === t.key) o.push(`${i} тональность`);
      if (Math.abs(p.bpm - t.bpm) < 4) o.push(`${i} темп ${p.bpm} ${t.bpm}`);
      for (const k of ['bass', 'arp', 'groove']) if (p.plan[k].id === t.plan[k].id) o.push(`${i} ${k} ${t.plan[k].id}`);
      if (p.plan.verse === t.plan.verse || p.plan.chorus === t.plan.chorus) o.push(`${i} аккорды`);
      if (p.title === t.title) o.push(`${i} название`);
    }
    const sig = t.scores.sing.notes.map(n => `${n.at}:${n.key - t.key}`).join() + t.plan.chorus;
    if (seen.has(sig)) o.push(`${i} мелодия как у ${seen.get(sig)}`);
    seen.set(sig, i);
    // корни подряд, по кругу
    for (const line of [t.plan.verse, t.plan.chorus]) {
      const r = [line].flatMap(l => l.split(' ').filter(w => w !== '.').map(w => mod(m.chord(w, t.key).root - t.key))).filter((x, j, a) => x !== a[j - 1]),
        round = [...r, ...r].join(' ');
      for (const x of m.TAKEN) if (` ${round} `.includes(` ${x} `)) o.push(`${i} ход ${x} в «${line}»`);
    }
  });
  bad(o, 'соседи');
});
test('другие кассеты: дождь медленнее и почти без ударных, поздняя плотнее', () => {
  const beats = tape => {
    const a = album(m, 60, 3, tape);
    for (const t of a) assert.ok(t.sec > 190 && t.sec < 310 && t.bpm >= m.TEMPO[tape][0] && t.bpm <= m.TEMPO[tape][1], `${tape} ${t.sec} ${t.bpm}`);
    return a.reduce((s, t) => s + t.notes.filter(n => n.inst === 'drum').length / t.sec, 0) / a.length;
  };
  const [rain, evening, late] = ['rain', 'evening', 'late'].map(beats);
  console.log(`  ударов в секунду: дождь ${rain.toFixed(2)}, вечер ${evening.toFixed(2)}, поздняя ${late.toFixed(2)}`);
  assert.ok(rain < evening * 0.4 && late > evening * 1.3);
});
test('записанных инструментов нет', () => {
  const dir = path.join(ROOT, 'src/music'),
    code = readdirSync(dir).map(f => readFileSync(path.join(dir, f), 'utf8')).join('\n');
  assert.ok(!existsSync(path.join(ROOT, 'assets/audio/notes')));
  assert.ok(!/\.mp3|decodeAudioData|fetch\(/.test(code), 'музыка читает файлы');
});
test('звук: спектр, движение, громкость, щелчки, доли', async () => {
  for (const x of await sounds) {
    const n = `${x.tape} «${x.title}»`;
    console.log(`  ${n}: ${x.loud.toFixed(1)} дБ, пик ${x.peak.toFixed(2)}, центр ${x.centre | 0} Гц, ниже 200 Гц ${(x.low * 100) | 0} %, выше 4 кГц ${(x.high * 100).toFixed(2)} %, рост ${x.grow.toFixed(1)} дБ, фильтры ×${x.open.bass.toFixed(1)} ×${x.open.pad.toFixed(1)}, бочка ${x.kick.toFixed(1)} мс, расчёт ${(x.cost * 100).toFixed(1)} % ядра`);
    assert.ok(!x.bad, `${n}: не число`);
    assert.ok(Math.abs(x.loud + 20) < 1.5, `${n}: громкость ${x.loud}`);
    assert.ok(x.peak <= 0.72, `${n}: пик ${x.peak}`);
    assert.ok(x.centre < (OLD * 2) / 3, `${n}: центр ${x.centre}, а прежний ${OLD}`);
    assert.ok(x.low > 0.5 && x.low < 0.88 && x.high < 0.01, `${n}: низ ${x.low}, верх ${x.high}`);
    assert.ok(x.hush > (x.tape === 'rain' ? -60 : -48), `${n}: тишина посреди песни ${x.hush}`);
    assert.ok(x.edge[0] < 0.02 && x.edge[1] < 0.001, `${n}: края`);
    assert.ok(x.grow > 2.5 && x.fall > 2.5, `${n}: рост ${x.grow}, спад ${x.fall}`);
    assert.ok(x.open.bass > 1.15 && x.open.pad > 1.15 && x.open.all > 1.5, `${n}: фильтры стоят ${JSON.stringify(x.open)}`);
    for (const [k, v] of Object.entries(x.jump)) assert.ok(v < 0.5, `${n}: щелчок у ${k} ${v}`);
    assert.ok(Math.abs(x.kick) < 10 && (x.kickMax ?? 0) < 10, `${n}: бочка мимо доли на ${x.kick}, до ${x.kickMax} мс`);
    assert.ok(x.twin.snare < 0.995 && x.twin.bass < 0.9999, `${n}: удары одинаковы ${JSON.stringify(x.twin)}`);
    // шесть процессов разом мешают друг другу; строгий предел 5 % меряет qa/music-cost.mjs
    assert.ok(x.cost < 0.15, `${n}: расчёт ${x.cost}`);
  }
});
test('магнитола: куски любой длины дают один и тот же звук', () => {
  const play = sizes => {
      const k = new m.Deck(48000, 5, 'evening'),
        n = 48000 * 6,
        L = new Float32Array(n),
        starts = [];
      for (let at = 0, i = 0; at < n; i++) {
        const z = Math.min(n - at, sizes[i % sizes.length]),
          l = new Float32Array(z),
          r = new Float32Array(z);
        k.read(l, r, z, (t, x) => starts.push([t.title, Math.round(x)]));
        L.set(l, at);
        at += z;
      }
      return { L, starts };
    },
    a = play([48000]),
    b = play([4096, 997, 20000]);
  assert.deepEqual(a.starts, b.starts);
  assert.ok(a.L.every((x, i) => x === b.L[i]));
});
