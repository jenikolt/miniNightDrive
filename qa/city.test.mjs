// Город и водитель без экрана: 200 км с поворотами и разворотами, остановки, память, повторяемость, скорость шага.
// Каждая проверка показана и на нарочно испорченном состоянии: последние тесты ломают город и машину и ждут отказа.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { S, auditBlock, auditCity, auditDoors, darkness, depth, corners, Watch } from './city-audit.mjs';
import { View, streetStat } from './city-view.mjs';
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
  for (const d of ['neon', 'lanes', 'downtown', 'plain', 'river', 'park']) {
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
let calm = [];
test('Три часа без касания: едет, не кружит; каждый район от 4 до 40 % пути и не длиннее 4 км подряд', async () => {
  const all = {};
  calm = await rides(
    [
      [921, 35, 'idle'],
      [922, 35, 'idle'],
      [923, 35, 'idle'],
    ],
    6,
  );
  for (const o of calm) {
    assert.deepEqual(o.bad, [], show(o.bad));
    fair(o);
    for (const d in o.share) all[d] = [...(all[d] ?? []), Math.round((o.share[d] / o.odo) * 100)];
    hour = o;
  }
  console.log('доли по часам, %', all);
});
const pc = v => `${(v * 100).toFixed(0)} %`;
/** Дорога не колодец (строка 21) и яркого мало (строка 20): по лучам от машины в стороны. */
function roomy(v, who = '') {
  assert.ok(v.gap >= 0.35, `${who}: просветы шире 12 м прямо сбоку, доля пути ${pc(v.gap)}`);
  assert.ok(v.near >= 0.35, `${who}: просвет в пределах 60 м, доля пути ${pc(v.near)}`);
  assert.ok(v.open >= 0.15, `${who}: вдоль воды, парка и открытой земли ${pc(v.open)}`);
  assert.ok(v.wall <= 250, `${who}: сплошная стена с двух сторон ${v.wall} м`);
  assert.ok(v.strip <= 0.15, `${who}: яркие полосы ${pc(v.strip)}`);
  assert.ok(v.brightest <= 400, `${who}: яркая полоса подряд ${v.brightest} м`);
  assert.ok(v.dark <= 0.15, `${who}: почти без света ${pc(v.dark)} пути`);
  assert.ok(v.gloomiest <= 250, `${who}: темнота подряд ${v.gloomiest} м`);
  assert.ok(v.dimmest <= 150, `${who}: ни одного огонька ${v.dimmest} м пути`);
}
/** Вывесок мало (20), соседние дома разные (22), плотных кварталов не больше трети. */
function modest(o) {
  assert.ok(o.signs / o.houses <= 0.6, `вывесок на дом ${(o.signs / o.houses).toFixed(2)}`);
  assert.ok(o.bare / o.houses > 0.5, `домов без вывесок ${pc(o.bare / o.houses)}`);
  assert.ok(o.row / o.blocks <= 1 / 3, `плотных кварталов ${pc(o.row / o.blocks)}`);
  assert.ok(o.twins / o.pairs < 0.03, `соседи-двойники ${pc(o.twins / o.pairs)}`);
  assert.ok(o.varied / o.pairs > 0.85, `соседи разные по двум признакам ${pc(o.varied / o.pairs)}`);
}
const total = l => l.reduce((a, o) => (Object.keys(o).forEach(k => (a[k] = (a[k] ?? 0) + o[k])), a), {});
test('Строки 20–22: просветы, открытая земля, без долгих стен, редкие вывески и яркие полосы, непохожие соседи', () => {
  const free = [...calm, ...bot.filter(o => o.style === 'turns')];
  for (const o of free) roomy(o.view, `${o.seed} ${o.style}`);
  // кто разворачивается, проезжает один коридор дважды: повторно проеханное в длину стены не идёт
  for (const o of bot) assert.ok(o.view.hall <= 250, `${o.seed} ${o.style}: стена ${o.view.hall} м`);
  for (const o of bot) assert.ok(o.view.dimmest <= 150, `${o.seed} ${o.style}: без огней ${o.view.dimmest} м`);
  const sum = total([...bot, ...calm].map(o => o.streets)),
    span = k => `${pc(Math.min(...free.map(o => o.view[k])))}…${pc(Math.max(...free.map(o => o.view[k])))}`;
  modest(sum);
  console.log(
    `огонёк рядом ${span('light')} пути, без огней не дольше ${Math.max(...[...bot, ...calm].map(o => o.view.dimmest))} м; dark ${span('dark')}, подряд до ${Math.max(...free.map(o => o.view.gloomiest))} м`,
  );
  console.log(
    `просвет сбоку ${span('gap')}, в пределах 60 м ${span('near')}, открытая земля ${span('open')}, strip ${span('strip')},`,
    `стена до ${Math.max(...free.map(o => o.view.wall))} м, яркая до ${Math.max(...free.map(o => o.view.brightest))} м`,
  );
  console.log(
    `вывесок на дом ${(sum.signs / sum.houses).toFixed(2)}, без вывесок ${pc(sum.bare / sum.houses)}, плотных кварталов ${pc(sum.row / sum.blocks)},`,
    `двойников ${((sum.twins / sum.pairs) * 100).toFixed(1)} %, разных по двум признакам ${pc(sum.varied / sum.pairs)}, горит окон ${pc(sum.lit / sum.houses)}`,
  );
});
test('Яркая полоса и правда яркая, спящая улица и правда спит', () => {
  const at = {};
  for (let seed = 1101; seed < 1109; seed++)
    for (const b of createSim({ seed }).city.blocks.values())
      b.streets.forEach(s => {
        const o = (at[s.mood] ??= { signs: 0, len: 0 });
        o.len += s.len / 2;
        for (const h of b.houses) {
          const f = S.streetAt(s, 0.5),
            x = h.x + (Math.sin(h.yaw) * h.d) / 2,
            z = h.z + (Math.cos(h.yaw) * h.d) / 2;
          if (
            Math.abs(Math.sin(h.yaw) * f.tx + Math.cos(h.yaw) * f.tz) < 0.5 &&
            Math.hypot(x - f.x, z - f.z) < 75 &&
            Math.abs((x - f.x) * f.tz - (z - f.z) * f.tx) < 32
          )
            o.signs += h.signs.length;
        }
      });
  const per = k => (at[k].signs / at[k].len) * 100;
  console.log(
    'вывесок на 100 м улицы:',
    Object.keys(at)
      .map(k => `${k} ${per(k).toFixed(1)}`)
      .join(', '),
  );
  assert.ok(per('strip') > 9, `${per('strip')}`);
  for (const k of ['dark', 'quiet', 'trees']) assert.ok(per(k) < per('strip') / 6 && per(k) < per('shops') / 2, `${k} ${per(k)}`);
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

test('Характер улицы тянется вдоль линии, ориентиры редки, все новые предметы, планы и стили встречаются', () => {
  const kinds = {},
    plans = {},
    styles = {},
    mood = [0, 0],
    home = [0, 0];
  for (let seed = 1121; seed < 1129; seed++) {
    const { city } = createSim({ seed });
    for (const s of city.streets.values()) {
      const { i, j } = s.a,
        o = city.streets.get(s.axis ? `1:${i},${j + 1}` : `0:${i + 1},${j}`);
      if (o) (mood[0]++, (mood[1] += +(o.mood === s.mood)));
    }
    for (const b of city.blocks.values()) {
      plans[b.plan] = (plans[b.plan] ?? 0) + 1;
      const o = city.blocks.get(`${b.i + 1},${b.j}`);
      if (o) (home[0]++, (home[1] += +(o.district === b.district)));
      for (const h of b.houses) styles[h.style] = (styles[h.style] ?? 0) + 1;
      for (const p of b.props) kinds[p.kind] = (kinds[p.kind] ?? 0) + 1;
    }
  }
  const near = Math.min(...[...bot, ...calm].map(o => o.marks));
  assert.ok(near > 600 && near < 2000, `ориентиры в ${near} м`);
  for (const k of ['tree', 'fence', 'pump', 'booth', 'glow', 'board', 'mark']) assert.ok(kinds[k] > 3, `${k}: ${kinds[k]}`);
  for (const k of ['row', 'loose', 'court', 'lot', 'park', 'water']) assert.ok(plans[k] > 20, `план ${k}: ${plans[k]}`);
  for (const k of ['brick', 'pencil', 'glass', 'concrete', 'flats', 'tile', 'wood', 'shed', 'deck', 'slab', 'deco'])
    assert.ok(styles[k] > 40, `стиль ${k}: ${styles[k]}`);
  assert.ok(
    mood[1] / mood[0] > 0.5 && home[1] / home[0] > 0.6,
    `тянется: характер ${pc(mood[1] / mood[0])}, район ${pc(home[1] / home[0])}`,
  );
  console.log(
    `за перекрёстком прежний характер ${pc(mood[1] / mood[0])}, прежний район ${pc(home[1] / home[0])}, ориентиров вокруг машины ${(kinds.mark / 8).toFixed(1)}`,
  );
});
test('В переулке с лавками всегда есть огонёк впереди', () => {
  const blocks = [];
  for (let seed = 1001; seed < 1021; seed++) blocks.push(...createSim({ seed }).city.blocks.values());
  const check = () => {
    const l = darkness(blocks).sort((a, b) => a - b),
      p90 = l[Math.floor(l.length * 0.9)];
    assert.ok(l.length > 60 && l[l.length >> 1] < 50 && p90 < 90, `без огней подряд: 90 % ${p90}, дольше всего ${l.at(-1)}`);
    return l;
  };
  const l = check();
  console.log(
    'в переулках без вывесок подряд, м: медиана',
    l[l.length >> 1].toFixed(0),
    'девять из десяти до',
    l[Math.floor(l.length * 0.9)].toFixed(0),
  );
  for (const b of blocks) if (b.district === 'lanes') for (const h of b.houses) if (h.seed % 4) h.signs = [];
  assert.throws(check, /без огней/);
});
// ——— проверки проверок
const some = () => createSim({ seed: 7 });
test('Испорченный город не проходит строки 20–22', () => {
  /** Поездка, в которой каждый новый квартал портим до того, как его увидели; водитель едет прежний. */
  const ride = change => {
    const sim = createSim({ seed: 1201 }),
      v = new View(),
      met = [],
      copy = new Map(),
      fake = { car: sim.car, city: { blocks: copy, streets: sim.city.streets } },
      take = () => {
        const { added, removed } = sim.city.drain();
        for (const b of removed) copy.delete(b.key);
        for (const b of added) {
          const q = { ...b, houses: b.houses.map(h => ({ ...h })) };
          change?.(q);
          copy.set(b.key, q);
          met.push(q);
        }
      };
    while (sim.car.odo < 6000) {
      if (Math.round(sim.time * 60) % 60 === 0) take();
      sim.step();
      v.see(fake);
    }
    return { v: v.sum(), s: streetStat(met) };
  };
  // образец — целый час езды: на шести километрах доли ещё пляшут
  const good = calm[0] ? { v: calm[0].view, s: calm[0].streets } : ride();
  roomy(good.v);
  modest(good.s);
  // дом-стена вдоль каждой стороны
  const well = ride(b => {
    b.streets.forEach((s, k) => {
      const w = [-1, -1, 1, 1][k],
        f = S.streetAt(s, 0.5, w * (s.road / 2 + s.walk + 5));
      b.houses.push({
        ...(b.houses[0] ?? { style: 'tile', signs: [], floors: 3, h0: 3, hf: 3, lit: 0, steps: [] }),
        x: f.x,
        z: f.z,
        yaw: Math.atan2(f.tz * w, -f.tx * w),
        w: s.len,
        d: 10,
      });
    });
  });
  assert.throws(() => roomy(well.v), /просветы/);
  assert.throws(() => roomy({ ...good.v, wall: well.v.wall }), /сплошная стена/);
  assert.ok(well.v.hall > 250, 'стена без повторов её тоже видит');
  assert.throws(() => roomy({ ...good.v, open: ride(b => (b.areas = [])).v.open }), /открытой земли/);
  assert.throws(() => modest(ride(b => b.houses.forEach(h => (h.signs = [...h.signs, {}, {}]))).s), /вывесок на дом/);
  assert.throws(() => modest(ride(b => b.houses.forEach(h => (h.signs = h.seed % 20 < 11 ? [{}] : []))).s), /без вывесок/);
  assert.throws(
    () => modest(ride(b => b.houses.forEach(h => Object.assign(h, { style: 'tile', floors: 4, h0: 3, hf: 3, w: 8 }))).s),
    /соседи/,
  );
  assert.throws(() => modest(ride(b => (b.plan = 'row')).s), /плотных кварталов/);
  // погасили пять огней из шести
  const out = ride(b => {
    b.houses.forEach(h => h.seed % 6 && ((h.signs = []), (h.scene = null)));
    b.props = b.props.filter((p, i) => i % 6 === 0 || !['vending', 'phone', 'pump'].includes(p.kind));
  });
  assert.throws(() => roomy({ ...good.v, dimmest: out.v.dimmest }), /ни одного огонька/);
  // все улицы одного характера
  const painted = mood => {
    const sim = createSim({ seed: 1202 }),
      v = new View();
    while (sim.car.odo < 1500) {
      for (const s of sim.city.streets.values()) s.mood = mood;
      sim.step();
      v.see(sim);
    }
    return v.sum();
  };
  const [neon, night] = [painted('strip'), painted('dark')];
  assert.throws(() => roomy({ ...good.v, strip: neon.strip }), /яркие полосы/);
  assert.throws(() => roomy({ ...good.v, brightest: neon.brightest }), /яркая полоса подряд/);
  assert.throws(() => roomy({ ...good.v, dark: night.dark }), /почти без света/);
  assert.throws(() => roomy({ ...good.v, gloomiest: night.gloomiest }), /темнота подряд/);
});
test('Испорченный квартал не проходит', () => {
  const sim = some(),
    pick = is => structuredClone([...sim.city.blocks.values()].find(is)),
    fresh = () =>
      pick(
        b =>
          b.plan === 'row' &&
          b.houses.some(h => h.signs.length) &&
          b.props.some(p => p.kind === 'lamp') &&
          !b.houses.slice(0, 9).some(h => h.scene),
      ),
    water = () => pick(b => b.plan === 'water'),
    lot = () => pick(b => b.plan === 'lot' && b.houses.length > 2),
    tower = () => pick(b => b.houses.some(h => h.steps.length > 1));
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
  const more = {
    'под домом': [
      lot,
      b => (
        (b.houses[2].x = (b.areas[0].pts[0].x + b.areas[0].pts[2].x) / 2),
        (b.houses[2].z = (b.areas[0].pts[0].z + b.areas[0].pts[2].z) / 2)
      ),
    ],
    'на тротуаре': [
      lot,
      b => (
        (b.areas[0].pts[0].x += (b.areas[0].pts[0].x - b.areas[0].pts[2].x) * 0.06),
        (b.areas[0].pts[0].z += (b.areas[0].pts[0].z - b.areas[0].pts[2].z) * 0.06)
      ),
    ],
    'не выпуклый': [lot, b => b.areas[0].pts.reverse()],
    'участки налезли': [lot, b => b.areas.push(structuredClone(b.areas[0]))],
    'пустырь без земли': [lot, b => (b.areas = [])],
    'вода без воды': [water, b => (b.areas[0].kind = 'grass')],
    'дыра в перилах': [water, b => b.props.splice(b.props.findIndex(p => p.kind === 'fence') + 5, 2)],
    'уступ съел дом': [tower, b => (b.houses.find(h => h.steps.length > 1).steps[1].left = 40)],
    'уступ шире нижнего': [
      tower,
      b => (b.houses.find(h => h.steps.length > 1).steps[0].front = b.houses.find(h => h.steps.length > 1).steps[1].front + 0.5),
    ],
    'негодный уступ': [tower, b => (b.houses.find(h => h.steps.length > 1).steps[0].from = 1)],
  };
  for (const [word, [make, f]] of Object.entries(more)) {
    const b = make();
    assert.deepEqual(auditBlock(b), [], word);
    f(b);
    assert.ok(
      auditBlock(b).some(l => l.includes(word)),
      `не замечено: ${word}`,
    );
  }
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
  for (const s of b.streets) s.bridge = !s.bridge;
  assert.ok(auditCity(sim.city).some(l => l.includes('не над водой')));
  // дерево напротив двери гостиницы или магазинчика
  const town = some();
  assert.deepEqual(auditDoors(town.city), []);
  const home = [...town.city.blocks.values()].find(q => town.city.blocks.has(`${q.i + 1},${q.j}`) && q.houses.some(h => h.scene)),
    h = home.houses.find(q => q.scene);
  town.city.blocks
    .get(`${home.i + 1},${home.j}`)
    .props.push({ kind: 'tree', x: h.x + Math.sin(h.yaw) * (h.d / 2 + 11), z: h.z + Math.cos(h.yaw) * (h.d / 2 + 11), yaw: 0, v: 0 });
  assert.ok(auditDoors(town.city).some(l => l.includes('напротив двери')));
  const other = some();
  other.city.nodes.delete('1,1');
  assert.ok(auditCity(other.city).some(l => l.includes('потерян')));
});
test('Испорченная машина не проходит', () => {
  /** Настоящая поездка, в которую вмешиваемся на выходе. */
  const spoil = (word, change, steps = 3600 * 3) => {
    const sim = createSim({ seed: 13 }),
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
  spoil('курс не следует', c => (c.yaw *= 1.15));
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
