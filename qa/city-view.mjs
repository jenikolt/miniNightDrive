// Что видно из машины по сторонам: просветы, открытая земля, стены, яркие полосы, непохожесть соседних домов. Считает сам, планам правил не верит.
import { S, corners, side } from './city-audit.mjs';
/** Через сколько метров пути луч влево и вправо; просвет — от GAP м вдоль пути, где дома не ближе DEEP м; сплошная стена — без щели от SLIT м. */
const EVERY = 2,
  GAP = 12,
  DEEP = 30,
  SLIT = 3.6,
  AHEAD = 60;
const walls = new WeakMap();
const wall = h => {
  let c = walls.get(h);
  if (!c) walls.set(h, (c = corners(h)));
  return c;
};
function ray(blocks, x, z, dx, dz, far) {
  let best = far;
  for (const b of blocks)
    for (const h of b.houses) {
      if (Math.abs(h.x - x) + Math.abs(h.z - z) > far + 60) continue;
      const p = wall(h);
      for (let i = 0; i < 4; i++) {
        const [ax, az] = p[i],
          [bx, bz] = p[(i + 1) % 4],
          ex = bx - ax,
          ez = bz - az,
          det = dx * ez - dz * ex;
        if (Math.abs(det) < 1e-9) continue;
        const t = ((ax - x) * ez - (az - z) * ex) / det,
          u = ((ax - x) * dz - (az - z) * dx) / det;
        if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
      }
    }
  return best;
}
/** Огни квартала: вывески, гостиница и магазинчик, автоматы, телефонные будки, заправки. */
const lamps = new WeakMap();
const lights = b => {
  let l = lamps.get(b);
  if (!l)
    lamps.set(
      b,
      (l = [
        ...b.houses.filter(h => h.signs.length || h.scene).map(h => [h.x + (Math.sin(h.yaw) * h.d) / 2, h.z + (Math.cos(h.yaw) * h.d) / 2]),
        ...b.props.filter(p => ['vending', 'phone', 'pump'].includes(p.kind)).map(p => [p.x, p.z]),
      ]),
    );
  return l;
};
const inside = (pts, x, z) =>
  pts.every((a, i) => {
    const b = pts[(i + 1) % pts.length];
    return (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x) >= -0.01;
  });
export class View {
  /** Точки пути: просвет слева и справа, что за тротуаром, стена, характер улицы. */
  at = [];
  next = 0;
  see(sim) {
    const c = sim.car;
    if (c.odo < this.next) return;
    this.next += EVERY;
    const { city } = sim,
      i = Math.round(c.x / 80),
      j = Math.round(-c.z / 120),
      blocks = [];
    for (let a = i - 2; a <= i + 1; a++)
      for (let b = j - 2; b <= j + 1; b++) {
        const q = city.blocks.get(`${a},${b}`);
        if (q) blocks.push(q);
      }
    // своя улица — та, к оси которой ближе всего
    let street = null,
      off = 1e9;
    for (const s of new Set(blocks.flatMap(b => b.streets))) {
      if (
        Math.min(s.a.x, s.b.x) - 25 > c.x ||
        Math.max(s.a.x, s.b.x) + 25 < c.x ||
        Math.min(s.a.z, s.b.z) - 25 > c.z ||
        Math.max(s.a.z, s.b.z) + 25 < c.z
      )
        continue;
      const q = side(s, c.x, c.z);
      if (!q.over && Math.abs(q.side) < off) ((off = Math.abs(q.side)), (street = s));
    }
    // на мосту приманка — вода и цепочка фонарей
    const light = !!street?.bridge || blocks.some(b => lights(b).some(([x, z]) => Math.hypot(x - c.x, z - c.z) < 30));
    if (!street) return this.at.push({ cross: true, light, x: c.x, z: c.z });
    const cross = [street.a, street.b].some(n =>
        ['0:0,0', '1:0,0', '0:-1,0', '1:0,-1'].some(k => {
          const [axis, d] = k.split(':'),
            [p, q] = d.split(',').map(Number),
            s = city.streets.get(`${axis}:${n.i + p},${n.j + q}`);
          return s && s.axis !== street.axis && Math.hypot(n.x - c.x, n.z - c.z) < s.road / 2 + s.walk + 1;
        }),
      ),
      line = street.road / 2 + street.walk,
      rx = Math.cos(c.yaw),
      rz = -Math.sin(c.yaw),
      o = {
        cross,
        light,
        mood: street.mood,
        bridge: street.bridge,
        street: street.key,
        free: [0, 0],
        land: [null, null],
        line,
        x: c.x,
        z: c.z,
      };
    this.at.push(o);
    if (cross) return;
    for (const u of [-1, 1]) {
      const n = u < 0 ? 0 : 1;
      o.free[n] = ray(blocks, c.x, c.z, rx * u, rz * u, 90);
      // что лежит в пяти метрах за линией фасадов
      const t = line + 5 + Math.abs(side(street, c.x, c.z).side),
        X = c.x + rx * u * t,
        Z = c.z + rz * u * t;
      if (o.free[n] > t) for (const b of blocks) for (const a of b.areas) if (inside(a.pts, X, Z)) o.land[n] = a.kind;
    }
  }
  /** Итог поездки, доли пути. */
  sum() {
    const { at } = this,
      n = at.length,
      gap = at.map(() => false);
    for (const u of [0, 1])
      for (let i = 0; i < n; i++) {
        let e = i;
        while (e < n && !at[e].cross && at[e].free[u] >= DEEP) e++;
        if ((e - i) * EVERY >= GAP) gap.fill(true, i, e);
        i = Math.max(i, e);
      }
    let near = 0,
      last = -1e9,
      open = 0,
      strip = 0,
      run = 0,
      wall = 0,
      been = [],
      hall = 0,
      bright = 0,
      brightest = 0,
      dark = 0,
      gloom = 0,
      gloomiest = 0,
      dim = 0,
      dimmest = 0,
      slit = [0, 0];
    for (let i = n - 1; i >= 0; i--) {
      if (gap[i]) last = i;
      if ((last - i) * EVERY <= AHEAD && last >= i) near++;
    }
    const land = {};
    for (const o of at) {
      if (!o.cross) {
        const k = o.land.find((q, u) => q && o.free[u] > o.line + 12);
        if (k) {
          open++;
          land[k] = (land[k] ?? 0) + 1;
        }
        for (const u of [0, 1]) slit[u] = o.free[u] > o.line + 6 ? slit[u] + EVERY : 0;
        if (o.mood === 'strip') strip++;
        if (o.mood === 'dark') dark++;
      }
      // перекрёсток стену не прерывает
      run = slit.some(q => q >= SLIT) ? 0 : run + EVERY;
      wall = Math.max(wall, run);
      // та же стена без мест, проеханных второй раз после разворота
      if (!run) been = [];
      else if (!been.some((q, k) => been.length - k > 15 && Math.hypot(q.x - o.x, q.z - o.z) < 12)) been.push(o);
      hall = Math.max(hall, been.length * EVERY);
      bright = o.mood === 'strip' ? bright + EVERY : o.cross ? bright : 0;
      brightest = Math.max(brightest, bright);
      gloom = o.mood === 'dark' ? gloom + EVERY : o.cross ? gloom : 0;
      gloomiest = Math.max(gloomiest, gloom);
      dim = o.light ? 0 : dim + EVERY;
      dimmest = Math.max(dimmest, dim);
    }
    const street = at.filter(o => !o.cross).length;
    return {
      gap: gap.filter(Boolean).length / street,
      near: near / n,
      open: open / street,
      strip: strip / street,
      wall,
      hall,
      dark: dark / street,
      gloomiest,
      dimmest,
      light: at.filter(o => o.light).length / n,
      brightest,
      land: Object.fromEntries(Object.entries(land).map(([k, v]) => [k, v / street])),
      points: n,
    };
  }
}
/** Вывески и непохожесть соседей по кварталам. */
export function streetStat(blocks) {
  const o = { houses: 0, signs: 0, bare: 0, pairs: 0, twins: 0, varied: 0, lit: 0, blocks: 0, row: 0, loud: 0 };
  for (const b of blocks) {
    o.blocks++;
    if (b.plan === 'row') o.row++;
    for (const h of b.houses) {
      o.houses++;
      o.signs += h.signs.length;
      o.lit += h.lit;
      if (!h.signs.length) o.bare++;
    }
    for (const s of b.streets) {
      const l = b.houses
        .map(h => {
          const q = side(s, h.x + (Math.sin(h.yaw) * h.d) / 2, h.z + (Math.cos(h.yaw) * h.d) / 2);
          return { h, t: q.t, back: Math.abs(q.side) - s.road / 2 - s.walk, over: q.over };
        })
        // только дома, которые смотрят на эту улицу
        .filter(({ h, back, over }) => {
          if (over || back > 26) return false;
          const f = S.streetAt(s, 0.5);
          return Math.abs(Math.sin(h.yaw) * f.tx + Math.cos(h.yaw) * f.tz) < 0.5;
        })
        .sort((p, q) => p.t - q.t);
      for (let i = 1; i < l.length; i++) {
        const p = l[i - 1],
          q = l[i],
          tall = e => e.h.h0 + e.h.hf * (e.h.floors - 1),
          far = (u, v, k) => Math.abs(u - v) > k * Math.max(u, v),
          n = +(p.h.style !== q.h.style) + +far(tall(p), tall(q), 0.2) + +far(p.h.w, q.h.w, 0.25) + +(Math.abs(p.back - q.back) > 1);
        o.pairs++;
        if (!n) o.twins++;
        if (n > 1) o.varied++;
      }
    }
  }
  return o;
}
