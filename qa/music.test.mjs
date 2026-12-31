// Музыка: 300 песен на бумаге и три — звуком. node --test qa/music.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { album, core, loadBank, loud, mono, peakOf, perform, through } from '../tools/music/play.mjs';
const m = await core(),
  N = 300,
  t0 = performance.now(),
  S = album(m, N, 2026),
  each = (performance.now() - t0) / N,
  mod = x => ((x % 12) + 12) % 12,
  chordAt = (t, at) => {
    const s = t.sections.find(s => at >= s.bar * 16 && at < (s.bar + s.bars) * 16);
    return s.chords[Math.floor((at - s.bar * 16) / 8)];
  },
  bad = (list, what) => assert.equal(list.length, 0, `${what}: ${list.slice(0, 5).join('; ')} … всего ${list.length}`),
  name = t => `«${t.title}» (${t.seed})`;
test('сочинение быстрое и повторимое', () => {
  assert.ok(each < 250, `${each.toFixed(0)} мс на песню`);
  const again = album(m, 3, 2026);
  assert.deepEqual(again[2].notes, S[2].notes);
  console.log(`  сочинение ${each.toFixed(0)} мс на песню`);
});
test('другие кассеты тоже сочиняются', () => {
  for (const tape of ['rain', 'late']) for (const t of album(m, 20, 3, tape)) assert.ok(t.sec > 180 && t.sec < 300 && t.notes.length > 1500, `${tape} ${t.sec} ${t.notes.length}`);
});
test('форма: 3–5 минут, 85–105 ударов, подъём в последнем припеве', () => {
  const o = [];
  for (const t of S) {
    if (t.sec < 180 || t.sec > 300) o.push(`${name(t)} ${t.sec | 0} с`);
    if (t.bpm < 85 || t.bpm > 105) o.push(`${name(t)} темп ${t.bpm}`);
    const c = t.sections.filter(s => s.id === 'chorus');
    if (c.length < 3 || !(c.at(-1).lift > 0) || c[0].lift) o.push(`${name(t)} припевы ${c.map(s => s.lift)}`);
    let bar = 0;
    for (const s of t.sections) {
      if (s.bar !== bar || s.chords.length !== s.bars * 2) o.push(`${name(t)} часть ${s.id}`);
      bar += s.bars;
    }
    if (bar !== t.bars) o.push(`${name(t)} такты`);
  }
  bad(o, 'форма');
});
test('ноты в ладу места', () => {
  const o = [];
  let pass = 0,
    bass = 0;
  for (const t of S)
    for (const n of t.notes) {
      if (n.track === 'drums' || n.inst === 'scratch' || n.inst === 'ghost') continue;
      if (n.track === 'bass') bass++;
      const c = chordAt(t, n.at),
        // нота перед самой сменой гармонии может принадлежать следующему аккорду
        d = n.at % 8 >= 6 && n.at + 2 < t.bars * 16 ? chordAt(t, n.at + 8 - (n.at % 8)) : c;
      assert.equal(c.scale.length, 7);
      assert.ok(c.tones.every(x => c.scale.includes(mod(c.root + x))), `лад ${c.name}`);
      if (n.pass) {
        pass++;
        if (n.track !== 'bass') o.push(`${name(t)} проходящая у ${n.track}`);
        else {
          // подход обязан прийти полутоном (перед перерывом бас замолкает)
          const nx = t.notes.find(x => x.inst === 'bass' && x.at > n.at);
          if (nx && nx.at - n.at <= 3 && Math.abs(nx.key - n.key) > 2) o.push(`${name(t)} подход ${n.key}→${nx.key} на ${n.at}`);
        }
      } else if (!c.scale.includes(mod(n.key)) && !d.scale.includes(mod(n.key))) o.push(`${name(t)} ${n.track} ${n.key} на ${n.at} ${c.name}`);
      if (n.key < 24 || n.key > 104 || !(n.vel > 0 && n.vel <= 1) || !(n.len > 0)) o.push(`${name(t)} нота ${JSON.stringify(n)}`);
    }
  bad(o, 'вне лада');
  assert.ok(pass / bass < 0.08, `проходящих ${pass} из ${bass}`);
  console.log(`  проходящих полутонов в басу ${((pass / bass) * 100).toFixed(1)} %`);
});
const leadOf = (t, s) => t.notes.filter(n => n.track === 'lead' && n.at >= s.bar * 16 && n.at < (s.bar + s.bars) * 16).map(n => [n.at - s.bar * 16, n.key - s.lift]);
test('припев возвращается узнаваемо', () => {
  const o = [];
  let sum = 0,
    q = 0;
  for (const t of S) {
    const cs = t.sections.filter(s => s.id === 'chorus').map(s => ({ s, l: leadOf(t, s) }));
    const long = cs.at(-1);
    for (const c of cs.slice(0, -1)) {
      // восьмитактный припев — это вторая половина шестнадцатитактного
      const off = (long.s.bars - c.s.bars) * 16,
        set = new Set(long.l.map(([a, k]) => `${a - off}:${k}`)),
        same = c.l.filter(([a, k]) => set.has(`${a}:${k}`)).length / c.l.length;
      sum += same;
      q++;
      if (same < 0.9) o.push(`${name(t)} ${same.toFixed(2)}`);
    }
  }
  bad(o, 'припевы разошлись');
  console.log(`  сходство припевов ${(sum / q).toFixed(3)}`);
});
test('соседние песни различаются, мелодии не повторяются', () => {
  const o = [],
    seen = new Map();
  S.forEach((t, i) => {
    const p = S[i - 1];
    if (p) {
      if (p.key === t.key) o.push(`${i} тональность`);
      if (Math.abs(p.bpm - t.bpm) < 4) o.push(`${i} темп ${p.bpm} ${t.bpm}`);
      if (p.plan.groove.id === t.plan.groove.id) o.push(`${i} рисунок`);
      if (p.plan.lead === t.plan.lead) o.push(`${i} голос мелодии`);
      if (p.title === t.title) o.push(`${i} название`);
    }
    const sig = t.scores.chorus.notes.map(n => `${n.at}:${n.key - t.key}`).join();
    if (seen.has(sig)) o.push(`${i} мелодия как у ${seen.get(sig)}`);
    seen.set(sig, i);
  });
  bad(o, 'соседи');
});
test('бас с бочкой, тишина мелодии, нет пустых тактов', () => {
  const o = [];
  for (const t of S) {
    const at = i => t.notes.filter(n => n.inst === i || (i === 'kick' && n.key === 36)),
      bass = new Set(at('bass').map(n => n.at)),
      kick = at('kick').filter(n => bass.size && n.at >= Math.min(...bass)),
      hit = kick.filter(n => bass.has(n.at)).length / kick.length;
    if (hit < 0.78) o.push(`${name(t)} бас и бочка ${hit.toFixed(2)} ${t.plan.groove.id}`);
    const bars = new Uint8Array(t.bars),
      lead = new Uint8Array(t.bars);
    for (const n of t.notes) {
      if (n.track === 'drums') continue;
      for (let b = Math.floor(n.at / 16); b <= Math.floor((n.at + n.len - 0.1) / 16) && b < t.bars; b++) {
        bars[b] = 1;
        if (n.track === 'lead') lead[b] = 1;
      }
    }
    if (bars.some(x => !x)) o.push(`${name(t)} пустой такт ${bars.indexOf(0)}`);
    const rest = lead.reduce((s, x) => s + (x ? 0 : 1), 0) / t.bars;
    if (rest < 0.12 || rest > 0.5) o.push(`${name(t)} мелодия молчит ${rest.toFixed(2)}`);
  }
  bad(o, 'аранжировка');
});
test('мелодии проходят правила', () => {
  const o = [],
    q = [];
  for (const t of S)
    for (const k of ['verse', 'chorus', 'chorus2']) {
      const j = t.scores[k];
      q.push(j.score);
      if (j.by.clash > 0.5 || !j.by.end || j.score < 11) o.push(`${name(t)} ${k} ${j.score.toFixed(1)}`);
    }
  q.sort((a, b) => a - b);
  console.log(`  счёт фраз: худшая ${q[0].toFixed(1)}, средняя ${q[q.length >> 1].toFixed(1)}`);
  assert.ok(o.length < N * 0.02, `слабых фраз ${o.length}: ${o.slice(0, 5)}`);
});
test('звук: нет тишины, перегрузки, щелчков; громкость ровная', () => {
  const bank = loadBank(m);
  for (const i of [0, 7, 19]) {
    const t = S[i],
      t1 = performance.now(),
      raw = perform(m, bank, t),
      cost = (performance.now() - t1) / 1000 / t.sec,
      d = mono(raw),
      sr = m.RATE;
    const tape = through(m, raw, true),
      L = loud(mono(tape), true);
    console.log(`  ${name(t)}: ${L.toFixed(1)} дБ, пик ${peakOf(tape).toFixed(2)}, голосов ${raw.voices}, расчёт ${(cost * 100).toFixed(1)} % ядра`);
    assert.ok(Math.abs(L + 20) < 1.3, `громкость ${L}`);
    assert.ok(peakOf(raw) <= 0.715 && peakOf(tape) <= 0.72, `пик ${peakOf(raw)} ${peakOf(tape)}`);
    assert.ok(cost < 0.12, `расчёт ${cost}`);
    const w = sr / 2,
      end = (t.fade ? t.fade[0] : t.sec - 5) * sr;
    for (let s = 0; s + w < end; s += w) {
      let e = 0;
      for (let k = 0; k < w; k++) e += d[s + k] ** 2;
      assert.ok(10 * Math.log10(e / w) > -48, `${name(t)} тишина на ${(s / sr).toFixed(1)} с`);
    }
    assert.ok(Math.abs(raw.L[0]) < 0.02 && Math.abs(raw.L.at(-1)) < 0.001, 'края песни');
    // щелчок — всплеск выше 6 кГц там, где нет барабанов: проверяем тянущиеся голоса по отдельности
    for (const only of ['bass', 'pad', 'lead', 'keys']) {
      const x = perform(m, bank, t, { only, sec: 90 }).L;
      let p = 0,
        jump = 0;
      for (let k = 1; k < x.length; k++) ((p = Math.max(p, Math.abs(x[k]))), (jump = Math.max(jump, Math.abs(x[k] - x[k - 1]))));
      assert.ok(jump < p * 0.75 + 0.02, `${name(t)} ${only}: скачок ${jump.toFixed(3)} при пике ${p.toFixed(3)}`);
      assert.ok(!x.some(Number.isNaN));
    }
  }
});
test('магнитола: куски любой длины дают один и тот же звук, песни идут подряд', () => {
  const bank = m.synthBank(),
    play = sizes => {
      const k = new m.Deck(bank, 48000, 5, 'evening'),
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
