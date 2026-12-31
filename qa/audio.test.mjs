// Файлы звука: тишина, перегруз, щелчки на краях, швы петель, ровность вариантов, вес, источники. node --test qa/audio.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { SR, hp, loud, peak } from '../tools/audio/dsp.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
  at = (...p) => path.join(ROOT, ...p),
  { mark, packs, clips } = JSON.parse(readFileSync(at('assets/audio/clips.json'), 'utf8')),
  LEVELS = JSON.parse(readFileSync(at('src/audio/levels.json'), 'utf8')),
  /** Петли: играют по кругу, у них проверяем шов, а не края. */
  LOOPS = new Set(['engLow', 'engMid', 'engHigh', 'cabin', 'tyreDry', 'tyreWet', 'tyreFilm', 'tyreSpray', 'under', 'leaves', 'rainRoof', 'rainDrops', 'rainOut', 'hum', 'busy', 'voices', 'neon']),
  /** Набор как есть, оба канала. */
  pcm = new Map(),
  load = pack => {
    if (pcm.has(pack)) return pcm.get(pack);
    const b = execFileSync('ffmpeg', ['-v', 'error', '-i', at('assets/audio', pack + '.mp3'), '-f', 'f32le', '-ar', String(SR), '-'], { maxBuffer: 1 << 28 }),
      f = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)),
      n = 1,
      one = Array.from({ length: n }, (_, c) => Float32Array.from({ length: f.length / n }, (_, i) => f[i * n + c])),
      ch = [one[0], one[1] ?? one[0]];
    let m = 0;
    for (let i = 0; i < 0.14 * SR; i++) if (Math.abs(ch[0][i]) > Math.abs(ch[0][m])) m = i;
    const r = { ch, shift: m / SR - mark };
    pcm.set(pack, r);
    return r;
  },
  take = (n, i) => {
    const { pack, takes } = clips[n],
      { ch, shift } = load(pack),
      from = Math.round((takes[i][0] + shift) * SR);
    return ch.map(d => d.slice(from, from + Math.round(takes[i][1] * SR)));
  },
  each = f => Object.keys(clips).forEach(n => clips[n].takes.forEach((_, i) => f(n, i)));
test('у каждого SoundName есть записи, у частых — не меньше трёх', () => {
  const src = readFileSync(at('src/core/types.ts'), 'utf8'),
    names = [...src.slice(src.indexOf('type SoundName')).split(';')[0].matchAll(/'(\w+)'/g)].map(m => m[1]);
  assert.ok(names.length >= 24);
  for (const n of names) {
    assert.ok(clips[n], 'нет звука ' + n);
    assert.ok(n in LEVELS, 'нет громкости ' + n);
  }
  for (const n of ['shiftOut', 'shiftIn', 'signalTick', 'signalTock', 'knob', 'cassetteOut', 'cassetteIn', 'wheelRub', 'cloth', 'glassWipe', 'tapRim', 'handbrakeUp', 'steps', 'click'])
    assert.ok(clips[n].takes.length >= 3, n);
});
test('вес: все наборы вместе до 2,5 МБ, один — до 600 КБ', () => {
  let sum = 0;
  for (const p in packs) {
    const s = statSync(at('assets/audio', p + '.mp3')).size;
    sum += s;
    assert.ok(s < 600 * 1024, `${p}: ${s}`);
  }
  assert.ok(sum < 2.5e6, String(sum));
});
test('нет тишины, перегруза и постоянной составляющей', () =>
  each((n, i) => {
    for (const d of take(n, i)) {
      const p = peak(d);
      assert.ok(p > 0.2, `${n}:${i} тихо ${p}`);
      assert.ok(p < 0.99, `${n}:${i} перегруз ${p}`);
      assert.ok(Math.abs(d.reduce((s, x) => s + x, 0) / d.length) < 0.01, `${n}:${i} сдвиг`);
    }
  }));
test('одиночные звуки начинаются и кончаются без щелчка', () =>
  each((n, i) => {
    if (LOOPS.has(n)) return;
    const [d] = take(n, i),
      w = 4; // 0.1 мс: сам щелчок рычажка быстрый, ступеньки быть не должно
    assert.ok(peak(d.subarray(0, w)) < 0.12, `${n}:${i} начало ${peak(d.subarray(0, w)).toFixed(3)}`);
    assert.ok(peak(d.subarray(-w)) < 0.03, `${n}:${i} конец ${peak(d.subarray(-w)).toFixed(3)}`);
  }));
test('шов петли не слышен: скачок и верх на стыке не больше обычных', () => {
  for (const n of LOOPS)
    take(n, 0).forEach((d, c) => {
      const jump = Math.abs(d[0] - d[d.length - 1]),
        steps = [];
      for (let i = 1; i < d.length; i += 7) steps.push(Math.abs(d[i] - d[i - 1]));
      steps.sort((a, b) => a - b);
      const usual = steps[Math.floor(steps.length * 0.999)];
      assert.ok(jump <= usual * 1.6 + 0.004, `${n}/${c}: скачок ${jump.toFixed(4)}, обычный ${usual.toFixed(4)}`);
      // громкость верха вокруг стыка против остальной петли
      const x = new Float32Array(SR * 0.4);
      x.set(d.subarray(-SR * 0.2), 0);
      x.set(d.subarray(0, SR * 0.2), SR * 0.2);
      const h = hp(x, 2500),
        e = (a, m) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / m),
        w = 220,
        mid = h.subarray(SR * 0.2 - w / 2, SR * 0.2 + w / 2),
        all = hp(d, 2500),
        wins = [];
      for (let i = 2000; i + w < all.length; i += w) wins.push(e(all.subarray(i, i + w), w));
      wins.sort((a, b) => a - b);
      assert.ok(e(mid, w) <= wins[Math.floor(wins.length * 0.995)] * 1.5 + 1e-4, `${n}/${c}: треск на стыке ${e(mid, w).toFixed(5)}`);
      // и сама петля ровная: первая и последняя треть близки по силе
      const k = Math.floor(d.length / 3);
      assert.ok(Math.abs(loud(d.subarray(0, k), true) - loud(d.subarray(-k), true)) < 3, `${n}/${c}: неровная`);
    });
});
test('варианты звука одинаково громкие после выравнивания', () =>
  each((n, i) => {
    const l = clips[n].takes[i][2],
      [a, b] = take(n, i),
      m = a.map((x, k) => (x + b[k]) / 2);
    assert.ok(Math.abs(loud(m, LOOPS.has(n)) - l) < 2, `${n}:${i} в файле ${loud(m, LOOPS.has(n)).toFixed(1)}, в списке ${l}`);
  }));
test('петли мотора держат обещанный тон', () => {
  const src = readFileSync(at('src/audio/car.ts'), 'utf8');
  for (const [n, hz] of [...src.matchAll(/(eng\w+): (\d+)[,\s}]/g)].map(m => [m[1], +m[2]])) {
    const [d] = take(n, 0),
      power = f => {
        let a = 0,
          b = 0;
        const N = Math.floor((Math.min(d.length, SR * 2.5) * f) / SR) * (SR / f);
        for (let i = 0; i < N; i++) ((a += d[i] * Math.cos((2 * Math.PI * f * i) / SR)), (b += d[i] * Math.sin((2 * Math.PI * f * i) / SR)));
        return Math.hypot(a, b) / N;
      };
    let best = 0,
      top = 0;
    for (let f = hz * 0.85; f < hz * 1.15; f += 0.25) if (power(f) > top) ((top = power(f)), (best = f));
    assert.ok(Math.abs(best / hz - 1) < 0.05, `${n}: ${best} вместо ${hz}`);
  }
});
test('у каждой записи есть источник и лицензия', () => {
  const md = readFileSync(at('assets/audio/SOURCES.md'), 'utf8');
  for (const n in clips) assert.ok(md.includes('`' + n + '`'), n);
  assert.match(md, /CC0 1\.0/);
  assert.ok(!/@/.test(md), 'в источниках не должно быть почты');
  assert.ok(existsSync(at('assets/audio/clips.json')));
});

// ——— вода под колёсами
const out = await build({
    stdin: { contents: `export * from './src/audio/puddles'; export { layers, waterAt } from './src/audio/tyres'; export { createSim } from './src/sim'; export { streetAt } from './src/sim/curve';`, resolveDir: ROOT },
    bundle: true,
    write: false,
    format: 'esm',
    logLevel: 'error',
  }),
  A = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64')),
  /** Слой шин при громкостях levels.json, дБ; k — км/ч. */
  tyres = (k, wet, rain, pool = 1) => {
    const l = A.layers(k / 3.6, wet, rain, pool),
      e = (n, g) => 10 ** (LEVELS[n] / 10) * g * g;
    return 10 * Math.log10(e('tyreDry', l.dry) + e('tyreFilm', l.film) + e('tyreWet', l.hiss) + e('tyreSpray', l.spray) + 1e-12);
  },
  /** Поездка: где и как плеснуло. */
  ride = (seed, sec, wet) => {
    const sim = A.createSim({ seed }),
      p = new A.Puddles(seed),
      hits = [];
    let t = 0;
    for (let i = 0; i < sec * 60; i++) {
      sim.step();
      if (i % 2) continue;
      const h = p.step(1 / 30, sim.car, wet, sim.city);
      if (sim.car.speed >= 2.5) t += 1 / 30;
      if (h) hits.push({ ...h, t, x: +sim.car.x.toFixed(1), z: +sim.car.z.toFixed(1) });
    }
    return hits;
  };
test('шины: по воде на 45 км/ч громче сухого не меньше чем на 8 дБ, растёт со скоростью и водой, стоя молчит', () => {
  const wet = tyres(45, 1, 0.85),
    dry = tyres(45, 0.12, 0);
  assert.ok(wet >= -31 && wet <= -27.4, `по воде ${wet.toFixed(1)}`); // «немного убавить»: было −26
  assert.ok(wet - dry >= 8, `мокро ${wet.toFixed(1)}, сухо ${dry.toFixed(1)}`);
  assert.ok(tyres(0, 1, 1) < -80);
  for (let k = 5; k <= 60; k += 5) assert.ok(tyres(k, 1, 0.85) > tyres(k - 5, 1, 0.85), `${k} км/ч`);
  for (let w = 0.2; w <= 1; w += 0.1) assert.ok(tyres(45, w, 0.5) >= tyres(45, w - 0.1, 0.5) - 0.01, `мокрость ${w}`);
  assert.ok(tyres(60, 1, 1) < -23.5, 'быстрая езда не громче песни');
});
test('вода участками: не сплошь, с долгими тихими промежутками, и в дождь её больше', () => {
  const look = wet => {
      const runs = [[], []];
      let on = -1,
        from = 0,
        wetM = 0;
      for (let d = 0; d < 40000; d++) {
        const k = A.waterAt(d, wet) > 0.4 ? 1 : 0;
        wetM += k;
        if (k !== on) {
          if (on >= 0) runs[on].push(d - from);
          ((on = k), (from = d));
        }
      }
      const mid = a => a.sort((x, y) => x - y)[a.length >> 1];
      if (process.env.SHOW) console.log(wet, wetM / 400, '%', mid(runs[1]), mid(runs[0]), runs[1].at(-1), runs[0].at(-1));
      return { share: wetM / 40000, wet: mid(runs[1]), dry: mid(runs[0]), most: runs[1].at(-1), gap: runs[0].at(-1) };
    },
    rain = look(1),
    after = look(0.85),
    drizzle = look(0.75);
  assert.ok(rain.share > 0.25 && rain.share < 0.42, `доля в дождь ${rain.share}`);
  assert.ok(after.share < rain.share && drizzle.share < after.share && drizzle.share > 0.08);
  assert.ok(rain.most <= 60, `по воде подряд ${rain.most} м`);
  assert.ok(rain.dry >= 30 && rain.gap <= 500, `тихо обычно ${rain.dry} м, самое долгое ${rain.gap} м`);
  assert.ok(tyres(45, 1, 0.85) - tyres(45, 1, 0.85, 0) >= 6, 'между участками заметно тише');
  assert.ok(tyres(45, 1, 0.85, 0) > tyres(45, 0.12, 0), 'влажный асфальт всё же слышнее сухого');
});
test('шины: морось, дождь и мокро после дождя — разный состав слоёв', () => {
  const drizzle = A.layers(12.5, 0.75, 0.35),
    rain = A.layers(12.5, 1, 0.85),
    after = A.layers(12.5, 0.85, 0);
  assert.ok(drizzle.film / drizzle.hiss > 1.5 && rain.film / rain.hiss < 0.8, 'в мороси главная плёнка, в дождь шипение');
  assert.ok(rain.spray > 4 * after.spray && after.hiss > 1.2 * drizzle.hiss, 'после дождя шипение без брызг');
  assert.equal(A.layers(12.5, 0.12, 0).hiss, 0);
});
test('лужи: на сухом нет, на мокром раз в 8–40 с, все стороны и разная сила', () => {
  assert.equal(ride(3, 400, 0.12).length, 0);
  assert.equal(ride(3, 200, A.DRY - 0.01).length, 0);
  for (const seed of [1, 5]) {
    const h = ride(seed, 600, 1),
      gaps = h.map((x, i) => x.t - (h[i - 1]?.t ?? 0)),
      f = h.map(x => x.force);
    assert.ok(gaps.every(g => g > 7.9 && g < 45), `зерно ${seed}: ${gaps.map(g => g.toFixed(0)).join(' ')}`);
    assert.ok(new Set(h.map(x => x.side)).size === 3 && Math.max(...f) > 1.8 * Math.min(...f));
  }
});
test('лужи: то же зерно — те же места; второй проезд той же улицы плещет там же и так же', () => {
  assert.deepEqual(ride(7, 300, 1), ride(7, 300, 1));
  const { city } = A.createSim({ seed: 7 });
  let checked = 0;
  for (const s of [...city.streets.values()].slice(0, 40)) {
    const pass = dir => {
        const p = new A.Puddles(7),
          at = { x: 0, z: 0, tx: 0, tz: 0 },
          hits = [];
        // восемнадцать секунд пути до улицы: пауза между лужами прошла
        for (let i = 0; i < 540; i++) p.step(1 / 30, { x: 1e6, z: 1e6, yaw: 0, speed: 12 }, 1, city);
        for (let m = 1; m < s.len - 1; m += 0.4) {
          A.streetAt(s, dir > 0 ? m / s.len : 1 - m / s.len, 1.5 * dir, at);
          const h = p.step(1 / 30, { x: at.x, z: at.z, yaw: Math.atan2(-at.tx * dir, -at.tz * dir), speed: 12 }, 1, { streets: new Map([[s.key, s]]) });
          if (h) hits.push([m.toFixed(1), h.side, h.force]);
        }
        return hits;
      },
      a = pass(1);
    assert.deepEqual(a, pass(1), s.key);
    assert.equal(a.length, 1, `${s.key}: ${a.length}`);
    checked++;
  }
  assert.ok(checked > 20);
});
