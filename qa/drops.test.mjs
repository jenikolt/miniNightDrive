// Вода на стёклах и щётки без экрана: размеры, разнобой, направление, разгон и торможение, след щётки, площадь дворников, цена шага.
// Каждая проверка — функция со списком бед; последний тест подаёт ей нарочно испорченное и ждёт отказа.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))),
  built = await esbuild.build({ stdin: { contents: "export * from './src/art/drops.ts';export * from './src/art/wipeArc.ts';export { CABIN, VIEWS } from './src/core/layout.ts'", resolveDir: ROOT }, bundle: true, write: false, format: 'esm' }),
  M = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64')),
  { Drops, SIZE, BLADE, REACH, WIPERS, gToUv, glassPoint, wiperAngle, CABIN, VIEWS } = M,
  DT = 1 / 60,
  DEG = 180 / Math.PI,
  at = (l, k) => [...l].sort((a, b) => a - b)[Math.floor((l.length - 1) * k)] ?? 0,
  mm = r => r * 2000,
  /** Прожить: speed — м/с, меняется на accel. */
  live = (d, o, sec, each) => {
    for (let i = 0; i < sec * 60; i++) {
      o.speed = Math.max(0, o.speed + o.accel * DT);
      o.t = (o.t ?? 0) + DT;
      d.step(DT, { rain: 1, lateral: 0, ...o, wiper: o.wipe ? 0.5 - 0.5 * Math.cos((o.t / 1.25) * Math.PI * 2) : 0 });
      each?.(o.t);
    }
    return d;
  },
  ids = (d, m) => Array.from({ length: d.top }, (_, i) => i).filter(i => d.mode[i] === m),
  fresh = (kind, cap = kind === 'side' ? 12000 : 15000) => {
    const d = new Drops(kind, cap, 5);
    d.fill(1);
    return d;
  };
// ---- проверки
function sizes(d) {
  const bad = [],
    sit = ids(d, 1).map(i => mm(d.r[i])),
    run = ids(d, 2).map(i => mm(d.r[i]));
  if (at(sit, 0.05) < 0.8 || at(sit, 0.99) > 3.05) bad.push(`сидящие ${at(sit, 0.05).toFixed(2)}…${at(sit, 0.99).toFixed(2)} мм`);
  if (Math.max(0, ...run) > 6) bad.push(`бегущая ${Math.max(...run).toFixed(1)} мм`);
  return { bad, sit, run };
}
/** Копилка скоростей бегущих за время езды. */
function flow(d, o, sec, near = true) {
  const v = [],
    pairs = [];
  let n = 0;
  live(d, o, sec, () => {
    if (n++ % 15) return;
    const run = ids(d, 2).filter(i => d.tail[i] > 0.002);
    for (const i of run) v.push([d.vx[i], d.vy[i]]);
    if (near) for (const i of run) for (const j of run) if (i < j && Math.hypot(d.x[i] - d.x[j], d.y[i] - d.y[j]) < 0.05) pairs.push([i, j].map(k => [d.vx[k], d.vy[k]]));
  });
  return { v, pairs };
}
function motion({ v, pairs }, from, to) {
  const bad = [],
    speed = v.map(q => Math.hypot(...q) * 1000),
    angle = v.map(q => Math.atan2(q[1], q[0]) * DEG),
    mid = at(angle, 0.5),
    spread = at(speed, 0.9) / Math.max(1e-6, at(speed, 0.1)),
    // соседи в 5 см: насколько различаются их скорости
    differ = at(pairs.map(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]) / Math.max(1e-9, Math.hypot(...a), Math.hypot(...b))), 0.5);
  if (v.length < 40) bad.push(`бегущих мало: ${v.length}`);
  if (mid < from || mid > to) bad.push(`направление ${mid.toFixed(0)}°, ждали ${from}…${to}`);
  if (spread < 3) bad.push(`скорости одинаковы: ${spread.toFixed(1)} раза`);
  if (pairs.length < 5 || differ < 0.3) bad.push(`соседи бегут вместе: ${differ.toFixed(2)} (${pairs.length} пар)`);
  return { bad, mid, spread, differ, speed };
}
/** Сколько капель сдвинулось за кадр: общий сдвиг или поворот двигает все сразу. */
function jerk(d, o, sec, move = () => {}) {
  let worst = 0;
  const x = new Float32Array(d.cap),
    y = new Float32Array(d.cap),
    // та же капля в той же ячейке: у новой другое зерно
    who = new Float32Array(d.cap).fill(-1);
  live(d, o, sec, t => {
    move(d, t);
    let n = 0,
      all = 0;
    for (let i = 0; i < d.top; i++) {
      if (!d.mode[i]) continue;
      if (d.seed[i] === who[i]) {
        all++;
        if (Math.hypot(d.x[i] - x[i], d.y[i] - y[i]) > 2e-5) n++;
      }
      x[i] = d.x[i];
      y[i] = d.y[i];
      who[i] = d.seed[i];
    }
    if (all > 500) worst = Math.max(worst, n / all);
  });
  return { bad: worst > 0.08 ? [`за кадр сдвинулось ${(worst * 100).toFixed(0)}% капель`] : [], worst };
}
/** Площадь лобового и то, что видно из глаз водителя (взгляд на дорогу 16:9), под дугами щёток. */
function cover(wipers, from, reach) {
  const bad = [],
    { yaw, pitch, fov } = VIEWS.road,
    T = Math.tan(fov / 2 / DEG),
    F = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)],
    R = [Math.cos(yaw), 0, Math.sin(yaw)],
    U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    pt = (u, v) => Object.values(glassPoint(u, v, { x: 0, y: 0, z: 0 })),
    scr = p => {
      const d = p.map((a, i) => a - CABIN.eye[i]),
        z = dot(d, F);
      return [((dot(d, R) / z / T) * 9) / 16, dot(d, U) / z / T];
    },
    N = 60,
    e = 0.5 / N;
  let area = 0,
    seen = 0,
    aIn = 0,
    sIn = 0;
  for (let i = 0; i < N * 2; i++)
    for (let j = 0; j < N; j++) {
      const u = -1 + (i + 0.5) / N,
        v = (j + 0.5) / N,
        p = pt(u, v),
        [a, b, c, d] = [pt(u + e, v), pt(u - e, v), pt(u, v + e), pt(u, v - e)],
        A = a.map((q, k) => q - b[k]),
        B = c.map((q, k) => q - d[k]),
        w = Math.hypot(A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]),
        [sa, sb, sc, sd] = [a, b, c, d].map(scr),
        q = scr(p),
        s = Math.abs(q[0]) < 1 && Math.abs(q[1]) < 1 ? Math.abs((sa[0] - sb[0]) * (sc[1] - sd[1]) - (sa[1] - sb[1]) * (sc[0] - sd[0])) : 0,
        gx = p[0],
        gy = M.rimLow(u) + (M.rimHigh(u) - M.rimLow(u)) * v,
        hit = wipers.some(W => {
          const dx = gx - W.x,
            dy = gy - W.y,
            l = Math.hypot(dx, dy),
            t = Math.atan2(dy, dx);
          return l > from && l < reach && t > W.rest && t < W.rest + W.sweep;
        });
      area += w;
      seen += s;
      if (hit) {
        aIn += w;
        sIn += s;
      }
    }
  if (aIn / area < 0.75) bad.push(`стирают ${((aIn / area) * 100).toFixed(0)}% площади`);
  if (sIn / seen < 0.85) bad.push(`стирают ${((sIn / seen) * 100).toFixed(0)}% видимого`);
  return { bad, area: aIn / area, view: sIn / seen };
}
/** Резинки не выходят за стекло и не задевают друг друга вместе с поводками. */
function clash(wipers) {
  const bad = [];
  let gap = 9;
  for (let k = 0; k <= 60; k++) {
    const P = wipers.map(W => l => {
      const a = W.rest + (W.sweep * k) / 60;
      return [W.x + l * Math.cos(a), W.y + l * Math.sin(a)];
    });
    for (const p of P)
      for (let l = BLADE.from; l <= REACH + 1e-9; l += BLADE.len / 14) {
        const { u, v } = gToUv(...p(l), { u: 0, v: 0 });
        if (Math.abs(u) > 0.99 || v < 0.005 || v > 0.995) bad.push(`фаза ${k / 60}: резинка за краем u ${u.toFixed(2)} v ${v.toFixed(2)}`);
      }
    for (let i = 0; i <= 38; i++) for (let j = 0; j <= 38; j++) gap = Math.min(gap, Math.hypot(...[0, 1].map(c => P[0]((REACH * i) / 38)[c] - P[1]((REACH * j) / 38)[c])));
  }
  if (gap < 0.02) bad.push(`щётки сходятся до ${(gap * 1000).toFixed(0)} мм`);
  return { bad, gap };
}
const ok = (r, name) => assert.deepEqual(r.bad, [], name);
// ---- тесты
test('Капли в размер машины: сидящие 1–3 мм, бегущие до 6 мм; стекло живёт под дождём минутами', () => {
  for (const [kind, speed] of [['side', 0], ['side', 13.9], ['front', 0], ['front', 13.9]]) {
    const d = live(fresh(kind), { speed, accel: 0, wipe: kind === 'front' }, 45),
      r = sizes(d);
    ok(r, `${kind} ${speed}`);
    assert.ok(r.sit.length > 3000, `${kind}: капель ${r.sit.length}`);
    console.log(`${kind}, ${(speed * 3.6).toFixed(0)} км/ч: капель ${r.sit.length}, сидящие ${at(r.sit, 0.05).toFixed(1)}–${at(r.sit, 0.99).toFixed(1)} мм (половина мельче ${at(r.sit, 0.5).toFixed(1)}), бегут ${r.run.length}, до ${Math.max(0, ...r.run).toFixed(1)} мм`);
  }
});
test('Боковое стекло: на месте вниз, на 50 км/ч назад и вниз, каждая со своей скоростью', () => {
  const a = motion(flow(fresh('side'), { speed: 0, accel: 0 }, 40), -115, -65),
    b = motion(flow(fresh('side'), { speed: 13.9, accel: 0 }, 40), -75, -15);
  ok(a, 'на месте');
  ok(b, '50 км/ч');
  for (const [n, r] of [['на месте', a], ['50 км/ч', b]]) console.log(`${n}: угол ${r.mid.toFixed(0)}° (0 — назад, −90 — вниз), скорости ${at(r.speed, 0.1).toFixed(0)}–${at(r.speed, 0.9).toFixed(0)} мм/с, соседи расходятся на ${(r.differ * 100).toFixed(0)}%`);
});
test('Лобовое: на месте вниз, на 60 км/ч вода лезет вверх и в стороны', () => {
  const up = speed => {
    const { v } = flow(fresh('front'), { speed, accel: 0 }, 25, false);
    return at(v.map(q => q[1]), 0.5) * 1000;
  };
  assert.ok(up(0) < -5 && up(16.7) > 3, `${up(0)} ${up(16.7)}`);
});
test('Разгон 0–50 и торможение: общего рывка и общего поворота нет', () => {
  const d = live(fresh('side'), { speed: 0, accel: 0 }, 20),
    go = jerk(d, { speed: 0, accel: 2.2 }, 6.3),
    ride = jerk(d, { speed: 13.9, accel: 0 }, 5),
    stop = jerk(d, { speed: 13.9, accel: -3.5 }, 4);
  for (const [n, r] of [['разгон', go], ['ход', ride], ['торможение', stop]]) ok(r, n);
  console.log(`за кадр движется не больше: разгон ${(go.worst * 100).toFixed(1)}%, ход ${(ride.worst * 100).toFixed(1)}%, торможение ${(stop.worst * 100).toFixed(1)}%`);
});
/** Капель явно под дугами и явно вне их; полоска у края дуги не в счёт. */
const under = (d, keep = 0.01) => {
  let n = 0,
    out = 0;
  for (const i of [...ids(d, 1), ...ids(d, 2)]) {
    const hit = m =>
      WIPERS.some(W => {
        const dx = d.x[i] - W.x,
          dy = d.y[i] - W.y,
          l = Math.hypot(dx, dy),
          t = Math.atan2(dy, dx);
        return l > BLADE.from + m && l < REACH - m && t > W.rest + m && t < W.rest + W.sweep - m * 3;
      });
    if (hit(keep)) n++;
    else if (!hit(-keep)) out++;
  }
  return { n, out };
};
test('Щётка стирает всё под собой и не трогает остальное; после дождя стекло сохнет', () => {
  const d = live(fresh('front'), { speed: 0, accel: 0 }, 5),
    was = under(d);
  for (let i = 0; i <= 30; i++) d.step(DT, { rain: 0, speed: 0, accel: 0, lateral: 0, wiper: i / 30 });
  const now = under(d);
  assert.ok(was.n > 3000 && now.n < was.n * 0.02, `под дугой было ${was.n}, осталось ${now.n}`);
  assert.ok(now.out > was.out * 0.9, `вне дуг было ${was.out}, стало ${now.out}`);
  const s = fresh('side');
  live(s, { speed: 10, accel: 0, rain: 0 }, 240);
  assert.ok(s.count < 600, `через 4 минуты без дождя осталось ${s.count}`);
});
test('Дворники в размер стекла: площадь, видимое водителю, края, зазор; модель той же длины', () => {
  const c = cover(WIPERS, BLADE.from, REACH),
    g = clash(WIPERS);
  ok(c);
  ok(g);
  assert.ok(BLADE.len >= 0.5 && BLADE.len <= 0.58);
  // размах узла arm в cabin.glb вдоль щётки
  const b = readFileSync(path.join(ROOT, 'assets/models/cabin.glb')),
    j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()),
    root = j.nodes.find(n => n.name === 'wiperBlade' || n.extras?.name === 'wiperBlade'),
    xs = [],
    dig = n => {
      if (n.mesh !== undefined) for (const p of j.meshes[n.mesh].primitives) xs.push([j.materials[p.material].name, j.accessors[p.attributes.POSITION].min[0], j.accessors[p.attributes.POSITION].max[0]]);
      for (const k of n.children ?? []) dig(j.nodes[k]);
    };
  dig(root);
  const far = Math.max(...xs.filter(q => q[0].startsWith('rubber')).map(q => q[2]));
  assert.ok(Math.abs(far - REACH) < 0.004, `конец резинки в модели ${far}`);
  // концы резинки на стекле, середина не отходит дальше 3 мм
  let off = 0;
  for (const i of [0, 1])
    for (let k = 0; k <= 10; k++) {
      const a = wiperAngle(i, k / 10),
        p = l => {
          const { u, v } = gToUv(WIPERS[i].x + l * Math.cos(a), WIPERS[i].y + l * Math.sin(a), { u: 0, v: 0 });
          return Object.values(glassPoint(u, v, { x: 0, y: 0, z: 0 }));
        },
        [A, B, C] = [p(BLADE.from), p(REACH), p((BLADE.from + REACH) / 2)];
      off = Math.max(off, Math.abs(Math.hypot(...C.map((c, q) => c - (A[q] + B[q]) / 2)) - BLADE.bow));
    }
  assert.ok(off < 0.003, `резинка отходит от стекла на ${(off * 1000).toFixed(1)} мм`);
  console.log(`стирают ${(c.area * 100).toFixed(1)}% площади, ${(c.view * 100).toFixed(1)}% видимого; резинка ${BLADE.len} м, до ${far.toFixed(3)} м от оси; между щётками не ближе ${(g.gap * 1000).toFixed(0)} мм; прогиб сходится до ${(off * 1000).toFixed(1)} мм`);
});
test('Телефон: шаг трёх стёкол до 0,4 мс', () => {
  const all = [fresh('front', 4500), fresh('side', 3600), fresh('side', 3600)],
    ms = [];
  for (let i = 0; i < 1500; i++) {
    const t = performance.now();
    for (const d of all) d.step(DT, { rain: 1, speed: 12, accel: 0, lateral: 0, wiper: 0.5 - 0.5 * Math.cos(i / 12) });
    if (i > 200) ms.push(performance.now() - t);
  }
  console.log(`шаг ${at(ms, 0.5).toFixed(3)} мс, худшие 5% от ${at(ms, 0.95).toFixed(3)}`);
  assert.ok(at(ms, 0.5) < 0.4);
});
test('Проверки ловят поломку', () => {
  // крупные капли
  const big = fresh('side');
  for (let i = 0; i < big.top; i++) big.r[i] *= 4;
  assert.ok(sizes(big).bad.length);
  // весь рисунок поворачивается, как раньше
  const turn = jerk(live(fresh('side'), { speed: 0, accel: 0 }, 1), { speed: 0, accel: 2 }, 1, d => {
    for (let i = 0; i < d.top; i++) {
      const y = d.y[i];
      d.y[i] += d.x[i] * 0.002;
      d.x[i] -= y * 0.002;
    }
  });
  assert.ok(turn.bad.length);
  // все бегут одинаково
  const same = Array.from({ length: 60 }, () => [0.03, -0.03]);
  assert.ok(motion({ v: same, pairs: same.map(q => [q, q]) }, -75, -15).bad.length >= 2);
  // вода не уходит назад
  assert.ok(motion(flow(fresh('side'), { speed: 0, accel: 0 }, 15), -75, -15).bad.length);
  // прежние дворники
  const old = [{ x: -0.534, y: 0.004, rest: 0, sweep: 1.658 }, { x: 0.082, y: -0.038, rest: 0, sweep: 1.658 }];
  assert.equal(cover(old, 0.065, 0.495).bad.length, 2);
  assert.ok(clash([WIPERS[0], { ...WIPERS[1], rest: 0.9 }]).bad.length);
  // сломанная щётка: дуга не там
  const d = live(fresh('front'), { speed: 0, accel: 0 }, 5),
    was = under(d).n;
  for (let i = 0; i <= 30; i++) d.step(DT, { rain: 0, speed: 0, accel: 0, lateral: 0, wiper: (i / 30) * 0.4 });
  assert.ok(under(d).n > was * 0.1);
});
