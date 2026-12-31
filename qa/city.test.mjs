// Город и водитель без экрана: 200 км с поворотами и разворотами, остановки, память, повторяемость, скорость шага.
// Каждая проверка показана и на нарочно испорченном состоянии: последние тесты ломают город и машину и ждут отказа.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { S, auditBlock, auditCity, darkness, depth, corners, Watch } from './city-audit.mjs';
import { dice, mark, rides, TURNS } from './city-ride.mjs';

const { createSim, MEMORY } = S;
const show = l => l.slice(0, 6).join('\n');
let bot = [],
  hour = null;
test('Бот проезжает 200 км с поворотами и разворотами: ни тупика, ни наложения, ни пустого места, руль плавный, upcoming не врёт', async () => {
  bot = await rides(
    [
      [901, 30, 'turns'],
      [902, 30, 'turns'],
      [903, 30, 'turns'],
      [904, 25, 'spam'],
      [905, 25, 'spam'],
      [906, 25, 'spam'],
      [907, 18, 'back'],
      [908, 17, 'back'],
    ],
    3,
  );
  for (const o of bot) {
    const { seed, style } = o;
    assert.deepEqual(o.bad, [], `зерно ${seed}, ${style}:\n${show(o.bad)}`);
    assert.ok(o.hole > MEMORY.seeHi + 100, `${seed}: дыра в ${o.hole.toFixed(0)} м`);
  }
  assert.ok(bot.reduce((a, o) => a + o.km, 0) >= 200);
  const n = {};
  for (const o of bot) for (const t of o.turns) n[t.turn] = (n[t.turn] ?? 0) + 1;
  for (const t of TURNS) assert.ok(n[t] > 60, `${t}: ${n[t]}`);
  const lead = bot.flatMap(o => o.lead);
  assert.ok(Math.min(...lead) >= 1, 'поворот известен рукам за секунду');
  console.log(
    'повороты',
    n,
    'поворот объявлен за, с: не меньше',
    Math.min(...lead).toFixed(1),
    'руль, рад/с:',
    Math.max(...bot.map(o => o.steerRate)).toFixed(2),
  );
});
/** Поездка без рук: едет, не кружит, районы сменяются в меру. */
function fair(o) {
  assert.ok(o.time > 3600, 'час езды');
  assert.ok(o.odo / o.time > 7.5, 'средняя скорость');
  assert.ok(o.loops <= 2, `${o.seed}: кружит, ${o.loops}`);
  for (const d of ['neon', 'lanes', 'downtown']) {
    const k = (o.share[d] ?? 0) / o.odo;
    assert.ok(k > 0.04 && k < 0.4, `${o.seed}: доля ${d} ${(k * 100).toFixed(0)} %`);
  }
  assert.ok(o.longest < 4000, `${o.seed}: подряд ${o.longest}`);
}
test('Просьба развернуться выполняется в пределах двух минут', () => {
  const l = bot.flatMap(o => o.wishes).sort((a, b) => a - b);
  assert.ok(l.length > 60 && l.at(-1) < 120, `${l.length}, ${l.at(-1)}`);
  console.log('разворот, с: медиана', l[l.length >> 1].toFixed(0), 'дольше всего', l.at(-1).toFixed(0));
});
test('Вернулись после километра: на том же месте другой квартал', () => {
  const again = bot.reduce((a, o) => a + o.again, 0);
  assert.ok(again > 100, `возвращений ${again}`);
  assert.equal(
    bot.reduce((a, o) => a + o.same, 0),
    0,
  );
});
test('Три часа без касания: едет, не кружит; каждый район от 4 до 40 % пути и не длиннее 4 км подряд', async () => {
  const all = {};
  for (const o of await rides(
    [
      [921, 35, 'idle'],
      [922, 35, 'idle'],
      [923, 35, 'idle'],
    ],
    6,
  )) {
    assert.deepEqual(o.bad, [], show(o.bad));
    fair(o);
    for (const d in o.share) all[d] = [...(all[d] ?? []), Math.round((o.share[d] / o.odo) * 100)];
    hour = o;
  }
  console.log('доли по часам, %', all);
});
/** Просим встать и тронуться в случайные мгновения. halt — как просим встать: в испорченном случае просьба теряется. */
function stops(from, to, halt = sim => sim.command({ do: 'stop' })) {
  const T = [],
    scenes = {};
  for (let seed = from; seed < to; seed++) {
    const sim = createSim({ seed }),
      c = sim.car,
      r = dice(seed),
      w = new Watch(sim);
    let ask = null,
      at = null,
      left = 0;
    for (let i = 0; i < 3600 * 14; i++) {
      if (c.mode === 'drive' && ask === null && r() < 0.0035) {
        halt(sim);
        ask = sim.time;
      }
      if (c.mode === 'parked' && at && --left < 0) {
        assert.ok(Math.hypot(c.x - at.x, c.z - at.z) < 0.01, 'машина уползла на стоянке');
        sim.command({ do: 'go' });
        at = null;
        ask = null;
      }
      sim.step();
      w.see(i % 15 === 0);
      if (i % 60 === 0) sim.city.drain();
      if (ask !== null && !at) {
        assert.ok(sim.time - ask < 15.2, `${seed}: едет ${(sim.time - ask).toFixed(1)} с после просьбы`);
        if (c.speed === 0) T.push(sim.time - ask);
        if (c.speed === 0) {
          at = { x: c.x, z: c.z };
          left = 60 + r() * 200;
          const s = c.stop;
          assert.ok(s && sim.city.blocks.has(s.block), 'место остановки');
          assert.equal(s.scene === 'street', s.house === null);
          if (s.house) assert.ok(s.house.scene === s.scene && Math.hypot(s.house.x - c.x, s.house.z - c.z) < 32, 'особый дом рядом');
          scenes[s.scene] = (scenes[s.scene] ?? 0) + 1;
        }
      }
      if (c.mode === 'parked') assert.ok(c.handbrake && c.gear === 0 && c.speed === 0);
      if (c.mode === 'drive') assert.ok(!c.handbrake && c.stop === null);
    }
    const bad = w.report();
    assert.deepEqual(bad, [], `${seed}:\n${show(bad)}`);
  }
  return { T, scenes };
}
test('Остановка из любого места: стоит не позже 15 с, сцена есть, едет дальше с того же места', () => {
  const { T, scenes } = stops(940, 952);
  assert.ok(T.length > 400 && Math.max(...T) <= 15, `${T.length}, ${Math.max(...T)}`);
  for (const s of ['street', 'konbini', 'hotel']) assert.ok(scenes[s] > 3, `${s}: ${scenes[s]}`);
  T.sort((a, b) => a - b);
  console.log('остановок', T.length, 'медиана', T[T.length >> 1].toFixed(1), 'дольше всего', T.at(-1).toFixed(1), scenes);
});
test('Команды вперемешку в любой миг: без исключений и вечных стоянок', () => {
  for (let seed = 960; seed < 975; seed++) {
    const sim = createSim({ seed }),
      r = dice(seed),
      c = sim.car,
      w = new Watch(sim);
    for (let i = 0; i < 3600 * 6; i++) {
      if (r() < 0.012) sim.command(r() < 0.4 ? { do: 'turn', to: TURNS[Math.floor(r() * 4)] } : { do: r() < 0.5 ? 'stop' : 'go' });
      sim.step();
      w.see(i % 30 === 0);
    }
    assert.deepEqual(w.report(), [], `${seed}:\n${show(w.bad)}`);
    sim.command({ do: 'go' });
    for (let i = 0; i < 60 * 25; i++) sim.step();
    assert.ok(c.mode === 'drive' && c.speed > 2, `${seed}: ${c.mode} ${c.speed}`);
  }
});
/** Отпечаток поездки. every — как часто сцена забирает изменения. */
function print(seed, every, script = [], min = 6) {
  const sim = createSim({ seed });
  let h = 0;
  const add = s => {
    for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  };
  for (let i = 0; i < min * 3600; i++) {
    for (const [at, cmd] of script) if (at * 60 === i) sim.command(cmd);
    sim.step();
    if (every && i % every === 0) sim.city.drain();
    if (i % 600 === 0) add(`${sim.car.x},${sim.car.z},${sim.car.steer},${sim.weather.rain}`);
  }
  for (const b of sim.city.blocks.values()) add(b.key + b.gen + mark(b) + b.houses.flatMap(q => q.signs.map(s => s.text)).join());
  return h;
}
test('Одно зерно и одни команды дают один город, и он не зависит от того, как часто сцена забирает кварталы', () => {
  const script = [
    [20, { do: 'turn', to: 'left' }],
    [70, { do: 'stop' }],
    [100, { do: 'go' }],
    [150, { do: 'turn', to: 'back' }],
  ];
  for (const seed of [981, 982]) {
    const a = print(seed, 1, script);
    assert.equal(print(seed, 37, script), a);
    assert.equal(print(seed, 0, script), a);
    assert.notEqual(print(seed + 100, 1, script), a);
    assert.notEqual(print(seed, 1, script.slice(1)), a);
  }
});
test('Погода меняется плавно, бывает всякой, о дворниках предупреждают', () => {
  const sec = {};
  let wipers = 0;
  for (let seed = 991; seed < 1001; seed++) {
    const w = new S.Sky(seed);
    let { rain, wet, haze } = w;
    for (let i = 0; i < 3600 * 180; i++) {
      w.step();
      assert.ok(Math.abs(w.rain - rain) < 0.002 && Math.abs(w.wet - wet) < 0.002 && Math.abs(w.haze - haze) < 0.002);
      ({ rain, wet, haze } = w);
      sec[w.id] = (sec[w.id] ?? 0) + 1 / 3600;
    }
  }
  const min = 1800;
  console.log(
    'погода, доли',
    Object.entries(sec)
      .map(([k, v]) => `${k} ${((v / min) * 100).toFixed(0)} %`)
      .join(', '),
  );
  for (const id of ['clear', 'drizzle', 'rain', 'wet', 'fog']) assert.ok(sec[id] / min > 0.03, `${id}: ${sec[id]}`);
  for (const seed of [991, 992]) {
    const sim = createSim({ seed }),
      ids = new Set();
    for (let i = 0; i < 3600 * 25; i++) {
      sim.step();
      for (const u of sim.car.upcoming)
        if (u.kind === 'wipers' && !ids.has(u.id)) {
          ids.add(u.id);
          assert.ok(u.in > 1);
          wipers++;
        }
    }
  }
  assert.ok(wipers >= 3, `${wipers}`);
  const held = createSim({ seed: 3, district: 'lanes', weather: 'fog' });
  for (let i = 0; i < 9000; i++) held.step();
  assert.ok(held.weather.id === 'fog' && [...held.city.blocks.values()].every(b => b.district === 'lanes'));
});
test('Шаг правил в среднем до 0,05 мс, ни один не дольше 2 мс', () => {
  // чужая нагрузка и сборка мусора не считаются: одинаковую поездку повторяем и берём лучший раз для каждого шага
  const n = 3600 * 15,
    best = new Float64Array(n).fill(1e9);
  let mean = 1e9;
  for (let k = 0; k < 5; k++) {
    const sim = createSim({ seed: 995 }),
      t0 = performance.now();
    for (let i = 0; i < n; i++) {
      const t = performance.now();
      sim.step();
      best[i] = Math.min(best[i], performance.now() - t);
    }
    mean = Math.min(mean, (performance.now() - t0) / n);
  }
  const worst = Math.max(...best);
  console.log('шаг, мс: в среднем', mean.toFixed(4), 'самый долгий', worst.toFixed(2));
  assert.ok(mean < 0.05, `в среднем ${mean}`);
  assert.ok(worst < 2, `самый долгий ${worst}`);
});

test('В переулке всегда есть огонёк впереди', () => {
  const blocks = [];
  for (let seed = 1001; seed < 1013; seed++) blocks.push(...createSim({ seed }).city.blocks.values());
  const check = () => {
    const l = darkness(blocks).sort((a, b) => a - b),
      p95 = l[Math.floor(l.length * 0.95)];
    assert.ok(l.length > 100 && p95 < 50 && l.at(-1) < 80, `без огней подряд: 95 % ${p95}, дольше всего ${l.at(-1)}`);
    return l;
  };
  const l = check();
  console.log('в переулках без вывесок подряд, м: медиана', l[l.length >> 1].toFixed(0), 'дольше всего', l.at(-1).toFixed(0));
  for (const b of blocks) if (b.district === 'lanes') for (const h of b.houses) if (h.seed % 4) h.signs = [];
  assert.throws(check, /без огней/);
});
// ——— проверки проверок
const some = () => createSim({ seed: 7 });
test('Испорченный квартал не проходит', () => {
  const sim = some(),
    fresh = () => structuredClone([...sim.city.blocks.values()].find(b => b.houses.some(h => h.signs.length > 1) && b.district === 'neon'));
  assert.deepEqual(auditBlock(fresh()), []);
  const front = (b, scene, kind) => {
    const h = b.houses[5];
    h.scene = h.base = scene;
    b.props.push({ kind, x: h.x + Math.sin(h.yaw) * (h.d / 2 + 2), z: h.z + Math.cos(h.yaw) * (h.d / 2 + 2), yaw: 0, v: 0 });
  };
  const breaks = {
    налезли: b => ((b.houses[6].x += (b.houses[7].x - b.houses[6].x) * 0.3), (b.houses[6].z += (b.houses[7].z - b.houses[6].z) * 0.3)),
    тротуаре: b => ((b.houses[7].x += Math.sin(b.houses[7].yaw) * 0.2), (b.houses[7].z += Math.cos(b.houses[7].yaw) * 0.2)),
    'пустое место': b => b.houses.splice(8, 1),
    'нет такой надписи': b => (b.houses.find(h => h.signs.length).signs[0].text = 9999),
    растянута: b => (b.houses.find(h => h.signs.length).signs[0].w *= 1.4),
    'мимо дома': b => (b.houses.find(h => h.signs.length).signs[0].y = 90),
    'на дороге': b => (
      (b.props.find(p => p.kind === 'lamp').x = b.nodes[0].x),
      (b.props.find(p => p.kind === 'lamp').z = b.nodes[0].z - 30)
    ),
    'мелочь в доме': b => ((b.props[0].x = b.houses[3].x), (b.props[0].z = b.houses[3].z)),
    'у двери гостиницы': b => front(b, 'hotel', 'vending'),
    'перед магазинчиком': b => front(b, 'konbini', 'pole'),
    спорят: b => (b.houses[3].scene = b.houses[3].scene === 'hotel' ? 'konbini' : 'hotel'),
    негодный: b => (b.houses[2].floors = NaN),
  };
  for (const [word, f] of Object.entries(breaks)) {
    const b = fresh();
    f(b);
    assert.ok(
      auditBlock(b).some(l => l.includes(word)),
      `не замечено: ${word}`,
    );
  }
  const square = { x: 0, z: 0, yaw: 0, w: 4, d: 4 };
  assert.ok(
    depth(corners(square), corners({ ...square, x: 3.5, yaw: 0.7 })) > 0 && depth(corners(square), corners({ ...square, x: 4.1 })) <= 0,
  );
});
test('Разные улицы у соседей и забытый узел не проходят', () => {
  const sim = some();
  assert.deepEqual(auditCity(sim.city), []);
  const b = sim.city.blocks.get('0,0');
  b.streets[1] = { ...b.streets[1] };
  assert.ok(auditCity(sim.city).some(l => l.includes('разные улицы')));
  const other = some();
  other.city.nodes.delete('1,1');
  assert.ok(auditCity(other.city).some(l => l.includes('потерян')));
});
test('Испорченная машина не проходит', () => {
  /** Настоящая поездка, в которую вмешиваемся на выходе. */
  const spoil = (word, change, steps = 3600 * 3) => {
    const sim = createSim({ seed: 12 }),
      fake = {
        city: sim.city,
        car: null,
        get time() {
          return sim.time;
        },
      },
      copy = () => (fake.car = { ...sim.car, upcoming: sim.car.upcoming.map(u => ({ ...u })) });
    copy();
    const w = new Watch(fake);
    for (let i = 0; i < steps; i++) {
      if (i % 700 === 0) sim.command({ do: 'turn', to: i % 1400 ? 'left' : 'right' });
      sim.step();
      copy();
      change?.(fake.car, i);
      w.see(i % 10 === 0);
    }
    const bad = w.report();
    if (word)
      assert.ok(
        bad.some(l => l.includes(word)),
        `не замечено: ${word}; ${show(bad)}`,
      );
    else assert.deepEqual(bad, []);
  };
  spoil('');
  spoil('руль быстрее', c => (c.steer = Math.round(c.steer * 4) / 4));
  spoil('курс не следует', c => (c.yaw *= 1.05));
  spoil('прыгнула', (c, i) => (c.x += i > 500 ? 0.4 : 0));
  spoil('на бордюре', c => ((c.x += Math.cos(c.yaw) * 7), (c.z -= Math.sin(c.yaw) * 7)));
  spoil('без поворотника', c => ((c.signal = 0), (c.upcoming = c.upcoming.filter(u => u.kind !== 'signal'))));
  spoil('поворот без события', c => (c.upcoming = c.upcoming.filter(u => u.kind !== 'turn')));
  spoil('объявлен поздно', c => (c.upcoming = c.upcoming.filter(u => u.kind !== 'turn' || u.in < 0.6)));
  spoil('передача без события', c => (c.upcoming = c.upcoming.filter(u => u.kind !== 'shift')));
  spoil('срок врал', c => c.upcoming.forEach(u => u.kind === 'turn' && u.in > 1 && (u.in -= 1)));
  spoil('steer поворота', c => c.upcoming.forEach(u => u.kind === 'turn' && (u.steer *= 0.8)));
  spoil('высокой передаче', c => (c.gear = Math.max(3, c.gear)));
  spoil('гонка', c => (c.speed *= 1.9));
});
test('Испорченная поездка не проходит', () => {
  // просьба встать потерялась
  assert.throws(() => stops(940, 941, () => {}), /после просьбы/);
  assert.doesNotThrow(() => fair(hour));
  assert.throws(() => fair({ ...hour, share: { ...hour.share, lanes: 0 } }), /доля lanes/);
  assert.throws(() => fair({ ...hour, share: { ...hour.share, neon: hour.odo * 0.41 } }), /доля neon/);
  assert.throws(() => fair({ ...hour, longest: 4001 }), /подряд/);
  assert.throws(() => fair({ ...hour, loops: 3 }), /кружит/);
  // тот же квартал после возвращения узнаётся, соседнее зерно — нет
  const [a, b, c] = [7, 7, 8].map(seed => mark(createSim({ seed }).city.blocks.get('0,0')));
  assert.equal(a, b);
  assert.notEqual(a, c);
});
