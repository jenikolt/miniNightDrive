// Проверяющий города и водителя. Геометрию считает сам, не заимствуя расчёты из src/sim/shape.ts и path.ts.
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
const out = await build({
  stdin: {
    contents: `export { createSim } from './src/sim'; export { mouthOf, cornerOf } from './src/sim/shape'; export { streetAt } from './src/sim/curve';
      export { SIGN_COUNT, signRow } from './src/decor/signs'; export { Sky } from './src/sim/weather'; export { MEMORY } from './src/sim/schema'; export { NEAR } from './src/sim/tables';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true,
  write: false,
  format: 'esm',
  logLevel: 'error',
});
export const S = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const { streetAt } = S;
export const wrap = a => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
/** Сдвиг точки от оси улицы вправо от a→b и место t: перебор и уточнение. */
const N = 16,
  grids = new WeakMap(),
  tmp = { x: 0, z: 0, tx: 0, tz: 0 };
const grid = s => {
  let g = grids.get(s);
  if (!g) grids.set(s, (g = Array.from({ length: N + 1 }, (_, i) => ({ ...streetAt(s, i / N, 0, tmp) }))));
  return g;
};
export function side(s, x, z) {
  const g = grid(s);
  let best = 0,
    d = 1e18;
  for (let i = 0; i <= N; i++) {
    const q = (g[i].x - x) ** 2 + (g[i].z - z) ** 2;
    if (q < d) ((d = q), (best = i));
  }
  let t = best / N;
  for (let i = 0; i < 4; i++) {
    streetAt(s, t, 0, tmp);
    t = Math.min(1, Math.max(0, t + ((x - tmp.x) * tmp.tx + (z - tmp.z) * tmp.tz) / s.len));
  }
  streetAt(s, t, 0, tmp);
  const along = (x - tmp.x) * tmp.tx + (z - tmp.z) * tmp.tz;
  return { side: (x - tmp.x) * -tmp.tz + (z - tmp.z) * tmp.tx, t, over: t <= 0 || t >= 1 ? Math.abs(along) : 0 };
}
/** Точка точно дальше r метров от оси: сетка точек идёт через 8 м. */
const beyond = (s, x, z, r) => grid(s).every(g => Math.hypot(g.x - x, g.z - z) > r + 4.5);
export const corners = h => {
  const c = Math.cos(h.yaw),
    s = Math.sin(h.yaw);
  return [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ].map(([u, v]) => [h.x + (c * u * h.w + s * v * h.d) / 2, h.z + (-s * u * h.w + c * v * h.d) / 2]);
};
/** Наложение выпуклых многоугольников: наименьшая глубина по нормалям всех рёбер. */
export function depth(P, Q) {
  let min = 1e9;
  for (const [A, B] of [
    [P, Q],
    [Q, P],
  ])
    for (let i = 0; i < A.length; i++) {
      const [x0, z0] = A[i],
        [x1, z1] = A[(i + 1) % A.length],
        l = Math.hypot(x1 - x0, z1 - z0),
        nx = (z1 - z0) / l,
        nz = (x0 - x1) / l,
        at = p => p[0] * nx + p[1] * nz;
      let a0 = 1e18,
        a1 = -1e18,
        b0 = 1e18,
        b1 = -1e18;
      for (const p of A) ((a0 = Math.min(a0, at(p))), (a1 = Math.max(a1, at(p))));
      for (const p of B) ((b0 = Math.min(b0, at(p))), (b1 = Math.max(b1, at(p))));
      min = Math.min(min, a1 - b0, b1 - a0);
      if (min <= 0) return min;
    }
  return min;
}
const INW = [-1, -1, 1, 1];
/** Луч из точки на линии фасадов внутрь квартала: сколько метров до дома (99 — пусто). */
function hit(P, x, z, dx, dz) {
  let best = 99;
  for (const p of P)
    for (let i = 0; i < 4; i++) {
      const [ax, az] = p[i],
        [bx, bz] = p[(i + 1) % 4],
        ex = bx - ax,
        ez = bz - az,
        det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-9) continue;
      const t = ((ax - x) * ez - (az - z) * ex) / det,
        u = ((ax - x) * dz - (az - z) * dx) / det;
      if (t > -0.05 && t < best && u >= 0 && u <= 1) best = t;
    }
  return best;
}
const inside = (P, x, z) =>
  P.every(([ax, az], i) => (P[(i + 1) % P.length][0] - ax) * (z - az) - (P[(i + 1) % P.length][1] - az) * (x - ax) >= 0);
/** Открытая земля и вода: выпуклые, по часовой, не под домами и не на дороге; план квартала не врёт. */
function land(b, P, say, max) {
  const A = b.areas.map(a => a.pts.map(p => [p.x, p.z])),
    has = (...k) => b.areas.some(a => k.includes(a.kind));
  if (A.length > 6) say('много участков', A.length);
  b.areas.forEach((a, n) => {
    const p = A[n];
    if (p.length < 3 || p.length > 16 || !p.flat().every(Number.isFinite)) return say('негодный участок', p.length);
    for (let i = 0; i < p.length; i++) {
      const [ax, az] = p[i],
        [bx, bz] = p[(i + 1) % p.length],
        [cx, cz] = p[(i + 2) % p.length];
      if ((bx - ax) * (cz - bz) - (bz - az) * (cx - bx) < -0.02) say('участок не выпуклый', i);
    }
    P.forEach((h, i) => {
      if (depth(p, h) > 0.02) say(`участок ${a.kind} под домом`, i);
    });
    for (let m = 0; m < n; m++) if (depth(p, A[m]) > 0.05) say('участки налезли', `${n} и ${m}`);
    b.streets.forEach((s, k) => {
      const line = s.road / 2 + s.walk;
      for (const [x, z] of p) {
        if (beyond(s, x, z, line)) continue;
        const over = line - side(s, x, z).side * INW[k];
        max('land', over);
        // вода уходит под тротуар, земля — почти нет
        if (over > (a.kind === 'water' ? s.walk : 0.45)) say(`участок ${a.kind} на тротуаре стороны ${k}`, over);
      }
    });
  });
  if (b.plan === 'water' && !(A.length === 1 && has('water') && !b.houses.length)) say('вода без воды');
  if (b.plan === 'park' && !(has('grass') && !b.houses.length)) say('парк без травы');
  if (b.plan === 'lot' && !has('parking', 'plaza', 'site', 'yard')) say('пустырь без земли');
  if (b.plan === 'court' && !has('plaza', 'grass')) say('площадь без площади');
  if (b.plan === 'row' && A.length) say('участок в плотном ряду');
  // перила у воды идут без разрывов
  if (b.plan === 'water')
    b.streets.forEach((s, k) => {
      const at = b.props
        .filter(p => p.kind === 'fence' && p.v === 3 && !beyond(s, p.x, p.z, s.road / 2 + s.walk))
        .map(p => side(s, p.x, p.z))
        .filter(q => q.side * INW[k] > 0 && Math.abs(Math.abs(q.side) - s.road / 2 - s.walk) < 0.5)
        .map(q => q.t * s.len)
        .sort((p, q) => p - q);
      if (at.length < 15 || at.some((v, i) => i && v - at[i - 1] > 2.3)) say(`дыра в перилах стороны ${k}`, at.length);
    });
}
/** Беды одного квартала. */
export function auditBlock(b, stat = {}) {
  const bad = [],
    P = b.houses.map(corners),
    say = (what, v = '') => bad.push(`${b.key}#${b.gen} ${b.district}: ${what} ${typeof v === 'number' ? v.toFixed(2) : v}`),
    max = (k, v) => (stat[k] = Math.max(stat[k] ?? -1e9, v));
  for (let i = 0; i < P.length; i++)
    for (let j = i + 1; j < P.length; j++) {
      if (Math.hypot(b.houses[i].x - b.houses[j].x, b.houses[i].z - b.houses[j].z) > 32) continue;
      const d = depth(P[i], P[j]);
      max('overlap', d);
      if (d > 0.01) say(`дома ${i} и ${j} налезли`, d);
    }
  b.streets.forEach((s, k) => {
    const line = s.road / 2 + s.walk;
    const near = P.filter((_, i) => !beyond(s, b.houses[i].x, b.houses[i].z, line + 20));
    for (const p of near)
      for (const [x, z] of p) {
        if (beyond(s, x, z, line)) continue;
        const q = side(s, x, z),
          d = line - q.side * INW[k];
        max('walk', d);
        if (d > 0.03) say(`дом на тротуаре стороны ${k}`, d);
      }
    // непрерывный пустой кусок вдоль линии фасадов между углами: в плотном ряду щелей нет
    if (b.plan !== 'row') return;
    const next = b.streets[[3, 0, 3, 0][k]],
      last = b.streets[[1, 2, 1, 2][k]],
      a0 = next.road / 2 + next.walk + 0.3,
      a1 = s.len - last.road / 2 - last.walk - 0.3;
    let run = 0;
    for (let v = a0; v < a1; v += 0.4) {
      const f = streetAt(s, v / s.len, line * INW[k]),
        dx = -f.tz * INW[k],
        dz = f.tx * INW[k];
      // у косого угла начало линии лежит ещё на тротуаре соседней улицы
      const out = [
        [next, [3, 0, 3, 0][k]],
        [last, [1, 2, 1, 2][k]],
      ].some(([o, m]) => !beyond(o, f.x, f.z, o.road / 2 + o.walk) && side(o, f.x, f.z).side * INW[m] < o.road / 2 + o.walk);
      if (out) continue;
      if (hit(near, f.x, f.z, dx, dz) > 3) run += 0.4;
      else {
        if (run > 3) say(`пустое место у стороны ${k}`, `${run.toFixed(1)} м, место ${v.toFixed(0)} из ${s.len.toFixed(0)}`);
        run = 0;
      }
      max('gap', run);
    }
    if (run > 3) say(`пустое место у стороны ${k}`, `${run.toFixed(1)} м в конце`);
  });
  land(b, P, say, max);
  for (const h of b.houses) {
    h.steps.forEach((s, i) => {
      const p = h.steps[i - 1];
      if (!(s.from >= 2 && s.from < h.floors && s.left >= 0 && s.right >= 0 && s.front >= 0 && s.back >= 0))
        say('негодный уступ', JSON.stringify(s));
      else if (h.w - s.left - s.right < 4 || h.d - s.front - s.back < 4) say('уступ съел дом', JSON.stringify(s));
      else if (p && (s.from <= p.from || s.left < p.left || s.right < p.right || s.front < p.front || s.back < p.back))
        say('уступ шире нижнего', JSON.stringify(s));
    });
    if (!(h.w >= 2 && h.d >= 3 && h.floors >= 1 && h.floors < 60 && h.lit >= 0 && h.lit <= 1))
      say('негодный дом', JSON.stringify([h.w, h.d, h.floors]));
    if ((h.scene === 'hotel') !== (h.base === 'hotel') || (h.scene === 'konbini') !== (h.base === 'konbini'))
      say('сцена и первый этаж спорят', h.base);
    for (const q of h.signs) {
      if (!(q.text >= 0 && q.text < S.SIGN_COUNT[q.kind] && q.hue >= 0 && q.hue < 8)) say('нет такой надписи', q.text);
      else if (Math.abs(q.w / q.h - S.signRow(q).aspect) > 0.01) say('надпись растянута', q.w / q.h);
      if (q.y - q.h / 2 < -0.01 || q.y + q.h / 2 > h.h0 + h.hf * (h.floors - 1) + (q.kind === 'roof' ? 5 : 0.3))
        say(`вывеска ${q.kind} мимо дома`, q.y);
    }
  }
  // перед остановкой вид открыт: у двери гостиницы пусто, столбы магазинчика у краёв фасада
  const show = b.houses.filter(h => h.scene);
  for (const p of b.props) {
    for (const h of show) {
      if (['manhole', 'steam', 'car'].includes(p.kind)) continue;
      const c = Math.cos(h.yaw),
        n = Math.sin(h.yaw),
        at = Math.abs(c * (p.x - h.x) - n * (p.z - h.z)),
        out = n * (p.x - h.x) + c * (p.z - h.z) - h.d / 2;
      if (out < -0.5 || out > 6) continue;
      if (h.scene === 'hotel' && at < 3) say(`${p.kind} у двери гостиницы`, at);
      if (h.scene === 'konbini' && at < h.w / 2 - 0.7 && ['lamp', 'pole', 'signal'].includes(p.kind))
        say(`${p.kind} перед магазинчиком`, at);
    }
    if (![p.x, p.z, p.yaw, p.v].every(Number.isFinite)) say('негодная мелочь', p.kind);
    for (let i = 0; i < P.length; i++)
      if (
        Math.hypot(b.houses[i].x - p.x, b.houses[i].z - p.z) < 16 &&
        P[i].every(([x, z], n) => {
          const [u, w] = P[i][(n + 1) % 4];
          return (u - x) * (p.z - z) - (w - z) * (p.x - x) < 0;
        })
      )
        say('мелочь в доме', p.kind);
    if (['manhole', 'steam', 'car'].includes(p.kind)) continue;
    b.streets.forEach(s => {
      if (beyond(s, p.x, p.z, s.road / 2)) return;
      const q = side(s, p.x, p.z);
      if (!q.over && Math.abs(q.side) < s.road / 2) say(`${p.kind} на дороге`, q.side);
    });
  }
  return bad;
}
/** Переулки с лавками: самый длинный кусок каждой улицы без единой вывески, м. Тёмным переулкам огонёк не обещан. */
export function darkness(blocks) {
  const at = new Map();
  for (const b of blocks)
    if (b.district === 'lanes')
      for (const s of b.streets) {
        if (s.kind !== 'lane' || (s.mood !== 'shops' && s.mood !== 'strip')) continue;
        const o = at.get(s) ?? { n: 0, l: [0, s.len] };
        at.set(s, o);
        o.n++;
        for (const h of b.houses) {
          if (!h.signs.length) continue;
          const q = side(s, h.x + (Math.sin(h.yaw) * h.d) / 2, h.z + (Math.cos(h.yaw) * h.d) / 2);
          if (!q.over && Math.abs(Math.abs(q.side) - s.road / 2 - s.walk) < 1.2) o.l.push(q.t * s.len);
        }
      }
  return [...at.values()].filter(o => o.n === 2).map(({ l }) => Math.max(...l.sort((p, q) => p - q).map((v, i) => (i ? v - l[i - 1] : 0))));
}
/** Напротив двери особого дома через улицу ничего высокого: оттуда на него смотрят, выйдя из машины. */
export function auditDoors(city) {
  const bad = [];
  for (const b of city.blocks.values())
    for (const h of b.houses)
      if (h.scene)
        for (const [di, dj] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          for (const p of city.blocks.get(`${b.i + di},${b.j + dj}`)?.props ?? []) {
            if (!['tree', 'pole', 'lamp', 'signal', 'board'].includes(p.kind)) continue;
            const c = Math.cos(h.yaw),
              n = Math.sin(h.yaw),
              dx = p.x - h.x,
              dz = p.z - h.z,
              out = n * dx + c * dz - h.d / 2;
            if (out > 0 && out < 15 && Math.abs(c * dx - n * dz) < 1.8)
              bad.push(`${b.key}: ${p.kind} напротив двери, ${h.scene}, ${out.toFixed(1)} м`);
          }
  return bad;
}
/** Соседи видят одни и те же улицы и узлы; карты города сходятся с кварталами. */
export function auditCity(city) {
  const bad = [],
    streets = new Set(),
    nodes = new Set();
  for (const b of city.blocks.values()) {
    b.streets.forEach(s => {
      streets.add(s);
      if (city.streets.get(s.key) !== s) bad.push(`улица ${s.key} квартала ${b.key} не та, что в городе`);
      if (city.nodes.get(s.a.key) !== s.a || city.nodes.get(s.b.key) !== s.b) bad.push(`узел улицы ${s.key} потерян`);
    });
    b.nodes.forEach(n => nodes.add(n));
    // мост — там и только там, где вода с обеих сторон
    for (const [di, dj, k] of [
      [1, 0, 1],
      [-1, 0, 3],
      [0, 1, 2],
      [0, -1, 0],
    ]) {
      const o = city.blocks.get(`${b.i + di},${b.j + dj}`);
      if (o && b.streets[k].bridge !== (b.plan === 'water' && o.plan === 'water'))
        bad.push(`${b.key}: мост ${b.streets[k].key} не над водой`);
    }
    for (const [di, dj, k, m] of [
      [1, 0, 1, 3],
      [0, 1, 2, 0],
    ]) {
      const o = city.blocks.get(`${b.i + di},${b.j + dj}`);
      if (!o) continue;
      if (o.streets[m] !== b.streets[k]) bad.push(`${b.key} и ${o.key} видят разные улицы`);
      if (!S.NEAR[b.district][o.district]) bad.push(`${b.district} вплотную к ${o.district}`);
    }
  }
  return bad;
}
/** Точка на проезжей части: в ленте улицы или в закруглении угла. Сколько метров не хватает (≤ 0 — на дороге). */
export function offRoad(city, x, z) {
  const i = Math.round(x / 80),
    j = Math.round(-z / 120);
  let best = 9;
  for (let di = -1; di <= 1; di++)
    for (let dj = -1; dj <= 1; dj++) {
      const n = city.nodes.get(`${i + di},${j + dj}`);
      if (!n || Math.hypot(n.x - x, n.z - z) > 100) continue;
      const arms = [`0:${n.i},${n.j}`, `1:${n.i},${n.j}`, `0:${n.i - 1},${n.j}`, `1:${n.i},${n.j - 1}`].map(k => {
        const s = city.streets.get(k);
        if (!s) return null;
        const q = side(s, x, z);
        return { s, d: Math.abs(q.side) - s.road / 2, over: q.over };
      });
      for (const a of arms) if (a && !a.over) best = Math.min(best, a.d);
      for (let k = 0; k < 4; k++) {
        const a = arms[k],
          b = arms[(k + 1) % 4];
        if (!a || !b || a.over || b.over) continue;
        const r = S.cornerOf(a.s.kind, b.s.kind);
        if (a.d > 0 && b.d > 0 && a.d < r && b.d < r) best = Math.min(best, r - Math.hypot(r - a.d, r - b.d));
      }
    }
  return best;
}
/** Следит за машиной каждый шаг. see() — после шага; report() — беды и наибольшие величины. */
export class Watch {
  bad = [];
  max = { steerRate: 0, yaw: 0, pos: 0, kerb: -9, lateral: 0, brake: 0, late: 0 };
  events = new Map();
  turns = [];
  lead = { turn: [], signal: [], shift: [], bend: [], halt: [], go: [] };
  constructor(sim) {
    this.sim = sim;
    this.keep();
  }
  keep() {
    const c = this.sim.car;
    this.p = {
      x: c.x,
      z: c.z,
      yaw: c.yaw,
      steer: c.steer,
      speed: c.speed,
      accel: c.accel,
      signal: c.signal,
      gear: c.gear,
      nextIn: c.nextIn,
      mode: c.mode,
      plan: `${c.wish}${c.next}${c.mode === 'stopping'}`,
    };
  }
  say(what, v = '') {
    if (this.bad.length < 400) this.bad.push(`${this.sim.time.toFixed(2)} с: ${what} ${typeof v === 'number' ? v.toFixed(2) : v}`);
  }
  top(k, v) {
    if (v > this.max[k]) this.max[k] = v;
  }
  see(near = false) {
    const c = this.sim.car,
      p = this.p,
      t = this.sim.time,
      rate = Math.abs(c.steer - p.steer) * 60;
    this.top('steerRate', rate);
    if (rate > 4.3) this.say('руль быстрее рук, рад/с', rate);
    // курс и место следуют из руля и скорости: иначе машина скользит или прыгает
    const yaw = Math.abs(wrap(c.yaw - p.yaw) * 60 - (c.speed * Math.tan((c.steer + p.steer) / 28)) / 2.6),
      pos = Math.abs(Math.hypot(c.x - p.x, c.z - p.z) * 60 - c.speed);
    this.top('yaw', yaw);
    this.top('pos', pos);
    if (yaw > 0.05) this.say('курс не следует за рулём', yaw);
    if (pos > 0.35) this.say('машина прыгнула', pos);
    this.top('lateral', Math.abs(c.lateral));
    this.top('brake', -c.accel);
    if (Math.abs(c.lateral) > 3) this.say('занос в повороте', c.lateral);
    if (c.speed > 17.5 || (c.street === 'lane' && c.speed > 12.6 && c.nextIn > 20)) this.say('гонка', c.speed);
    if (![c.x, c.z, c.yaw, c.speed, c.steer, c.rpm].every(Number.isFinite)) this.say('не число');
    if (near) {
      const s = Math.sin(c.yaw),
        k = Math.cos(c.yaw);
      for (const [u, v] of [
        [0.8, 1.3],
        [0.8, -1.3],
        [-0.8, 1.3],
        [-0.8, -1.3],
      ]) {
        const d = offRoad(this.sim.city, c.x + k * u - s * v, c.z - s * u - k * v);
        this.top('kerb', d);
        if (d > 0.05) this.say(`колесо на бордюре (${c.next}, ${c.street}, ${c.mode})`, d);
      }
    }
    // решение изменилось — изменились и сроки того, что ещё не началось
    if (`${c.wish}${c.next}${c.mode === 'stopping'}` !== p.plan) for (const e of this.events.values()) if (e.start === null) e.two = null;
    for (const u of c.upcoming) {
      let e = this.events.get(u.id);
      if (!e)
        this.events.set(
          u.id,
          (e = { kind: u.kind, dir: u.dir, gear: u.gear, steer: u.steer, seen: t, first: u.in, start: null, two: null, last: t, peak: 0 }),
        );
      e.last = t;
      if (e.start === null && u.in > 0.02) {
        if (u.in <= 2 && e.two === null) e.two = t + u.in;
      } else if (e.start === null) {
        // держится у нуля, пока не началось
        if (u.in <= 0) e.start = t;
      }
      if (u.kind === 'turn' && u.in <= 0) e.peak = Math.abs(c.steer) > Math.abs(e.peak) ? c.steer : e.peak;
    }
    const done = kind => [...this.events.values()].filter(e => e.kind === kind && e.start !== null && t - e.start < 1.2);
    if (c.signal !== p.signal && !done('signal').some(e => e.dir === c.signal)) this.say('поворотник без события', c.signal);
    if (c.gear !== p.gear && !done('shift').some(e => e.gear === c.gear)) this.say('передача без события', c.gear);
    // начался перекрёсток
    if (c.nextIn === 0 && p.nextIn > 0) {
      const turn = c.next !== 'straight',
        dir = c.next === 'right' ? 1 : -1;
      this.turns.push({ t, turn: c.next, x: c.x, z: c.z, odo: c.odo, gear: c.gear });
      if (turn) {
        const e = [...this.events.values()].find(q => q.kind === 'turn' && q.start !== null && t - q.start < 0.1);
        if (!e) this.say('поворот без события');
        else if (e.start - e.seen < 1) this.say('поворот объявлен поздно', e.start - e.seen);
        const s = [...this.events.values()].filter(q => q.kind === 'signal' && q.start !== null && q.dir === dir).pop();
        if (c.signal !== dir) this.say('поворот без поворотника', c.next);
        else if (s && t - s.start < 2) this.say('поворотник поздно', t - s.start);
        if (c.gear > 2) this.say('поворот на высокой передаче', c.gear);
      }
    }
    if (this.events.size > 60)
      for (const [id, e] of this.events)
        if (e.last < t - 6) {
          this.close(e);
          this.events.delete(id);
        }
    this.keep();
  }
  close(e) {
    if (e.start === null) return;
    this.lead[e.kind]?.push(e.start - e.seen);
    if (e.two !== null && ['turn', 'bend', 'halt', 'shift', 'signal'].includes(e.kind)) {
      const off = Math.abs(e.two - e.start);
      this.top('late', off);
      if (off > 0.8) this.say(`${e.kind}: за две секунды срок врал`, off);
    }
    if (e.kind === 'bend' && Math.abs(e.steer) > 0.5 && e.start - e.seen < 1)
      this.say(`съезд с рулём ${e.steer.toFixed(1)} объявлен поздно, начало ${e.start.toFixed(1)},`, e.start - e.seen);
    if (e.kind === 'turn' && Math.abs(e.peak - e.steer) > 0.15) this.say('steer поворота неверен', e.peak - e.steer);
  }
  report() {
    for (const e of this.events.values()) if (e.last < this.sim.time - 0.1) this.close(e);
    return this.bad;
  }
}
