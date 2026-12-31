// Земля квартала: двор под домами, участки (площадь, стоянка, пустырь, трава), вода с набережной, низ мостов.
// Всё — готовые треугольники в постоянных местах (Patch). Вид участка шейдер читает из aRoad, см. docs/WORLD.md.
import type { Area, Block } from '../sim/schema';
import type { Ctx } from '../core/types';
import type { Seen } from '../core/pool';
import { ROAD } from '../core/layout';
import { axisOf, ENDS, frame, INWARD } from '../sim/shape';
import type { P2 } from './bend';
import { Patch } from './patch';
export const WATER = -2.2;
const C = ROAD.curb,
  /** Двор чуть ниже участков и тротуара: стыки не мерцают. */
  YARD = C - 0.02,
  /** Въезд на стоянку: половина ширины. */
  GATE = 3,
  KIND: Record<Area['kind'], number> = { plaza: 0, parking: 1, yard: 2, grass: 3, site: 4, water: 5 },
  f = frame();
/** Точка внутри выпуклого многоугольника с запасом m, м (m < 0 — и рядом с ним). */
export function within(pts: readonly P2[], x: number, z: number, m = 0) {
  const s = turn(pts);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      q = pts[(i + 1) % pts.length],
      ex = q.x - p.x,
      ez = q.z - p.z,
      l = Math.hypot(ex, ez);
    if (l < 1e-3) continue;
    if ((s * (ex * (z - p.z) - ez * (x - p.x))) / l < m) return false;
  }
  return true;
}
/** Обход: +1 — по часовой, если смотреть сверху (x вправо, z вниз), −1 — против. */
export function turn(pts: readonly P2[]) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      q = pts[(i + 1) % pts.length];
    a += p.x * q.z - q.x * p.z;
  }
  return a < 0 ? -1 : 1;
}
/** Высота земли внутри квартала, за линией тротуара. */
export function groundAt(b: Pick<Block, 'areas'>, x: number, z: number) {
  for (const a of b.areas) if (a.kind === 'water' && within(a.pts, x, z)) return WATER;
  return C;
}
export class Ground {
  private land: Patch;
  private grass: Patch;
  private water: Patch;
  private wall: Patch;
  private rim: Patch;
  constructor(
    private ctx: Ctx,
    blocks: number,
  ) {
    const { mats } = ctx;
    this.land = new Patch(mats.get('ground'), blocks, 280, 480);
    this.grass = new Patch(mats.get('grass'), blocks, 96, 260);
    this.water = new Patch(mats.get('water'), blocks, 180, 420);
    this.wall = new Patch(mats.get('concrete'), Math.ceil(blocks / 2), 1500, 2250);
    this.rim = new Patch(mats.get('curb'), blocks, 560, 840, ctx.quality.level < 2 ? 130 : 260);
  }
  get parts() {
    return { land: this.land, grass: this.grass, water: this.water, wall: this.wall, rim: this.rim };
  }
  /** Координаты сцены: brink — задняя линия тротуара, yard — она же чуть глубже под тротуар. */
  build(b: Block, yard: P2[], brink: P2[]) {
    const pool = b.areas.find(a => a.kind === 'water');
    this.land.open(b.key);
    this.land.tag(KIND.yard);
    if (pool) this.shore(b, yard, brink, pool);
    else {
      const n = yard.length;
      let mx = 0,
        mz = 0;
      for (const p of yard) ((mx += p.x / n), (mz += p.z / n));
      const m = this.land.v(mx, YARD, mz);
      for (const p of yard) this.land.v(p.x, YARD, p.z);
      for (let i = 0; i < n; i++) this.land.t(m, m + 1 + ((i + 1) % n), m + 1 + i);
    }
    this.areas(b);
    this.land.close();
  }
  private areas(b: Block) {
    const { land, grass, rim } = this,
      { x: ox, z: oz } = this.ctx.origin,
      green = b.areas.some(a => a.kind === 'grass'),
      edged = green || b.areas.some(a => a.kind === 'parking');
    if (green) grass.open(b.key);
    if (edged) rim.open(b.key);
    for (const a of b.areas) {
      const n = a.pts.length;
      if (a.kind === 'water' || n < 3) continue;
      const g = a.kind === 'grass' ? grass : land,
        [p, q] = a.pts,
        L = Math.hypot(q.x - p.x, q.z - p.z) || 1,
        ux = (q.x - p.x) / L,
        uz = (q.z - p.z) / L,
        s = turn(a.pts),
        mx = (p.x + q.x) / 2,
        mz = (p.z + q.z) / 2;
      let deep = 0;
      for (const t of a.pts) deep = Math.max(deep, s * ((t.z - mz) * ux - (t.x - mx) * uz));
      g.tag(KIND[a.kind], L, deep);
      let first = 0;
      a.pts.forEach((t, i) => {
        const dx = t.x - mx,
          dz = t.z - mz,
          k = g.v(t.x - ox, C, t.z - oz, 0, 1, 0, dx * ux + dz * uz, s * (dz * ux - dx * uz));
        if (!i) first = k;
      });
      for (let i = 1; i < n - 1; i++) s > 0 ? g.t(first, first + i + 1, first + i) : g.t(first, first + i, first + i + 1);
      if (a.kind === 'grass' || a.kind === 'parking')
        for (let i = 0; i < n; i++) {
          const u = a.pts[i],
            w = a.pts[(i + 1) % n],
            l = Math.hypot(w.x - u.x, w.z - u.z);
          if (l < 0.3) continue;
          if (i === 0 && a.kind === 'parking' && l > GATE * 2 + 1) {
            const k = 0.5 - GATE / l;
            this.kerb(u, { x: u.x + (w.x - u.x) * k, z: u.z + (w.z - u.z) * k }, s);
            this.kerb({ x: w.x - (w.x - u.x) * k, z: w.z - (w.z - u.z) * k }, w, s);
          } else this.kerb(u, w, s);
        }
    }
    if (green) grass.close();
    if (edged) rim.close();
  }
  /** Низкий камень по краю участка, внутрь от линии. */
  private kerb(p: P2, q: P2, s: number) {
    const { x: ox, z: oz } = this.ctx.origin,
      l = Math.hypot(q.x - p.x, q.z - p.z),
      nx = (-(q.z - p.z) / l) * s * 0.14,
      nz = ((q.x - p.x) / l) * s * 0.14,
      [a, b] = s > 0 ? [p, q] : [q, p],
      ax = a.x - ox,
      az = a.z - oz,
      bx = b.x - ox,
      bz = b.z - oz,
      Y = C + 0.1,
      g = this.rim;
    g.quad([bx, C, bz], [ax, C, az], [ax, Y, az], [bx, Y, bz]);
    g.quad([bx, Y, bz], [ax, Y, az], [ax + nx, Y, az + nz], [bx + nx, Y, bz + nz]);
    g.quad([ax + nx, C, az + nz], [bx + nx, C, bz + nz], [bx + nx, Y, bz + nz], [ax + nx, Y, az + nz]);
  }
  /** Берег: суша между тротуаром и водой, сама вода, стенки, мосты по сторонам. */
  private shore(b: Block, yard: P2[], brink: P2[], a: Area) {
    const { land, water, wall } = this,
      { x: ox, z: oz } = this.ctx.origin,
      n = a.pts.length,
      s = turn(a.pts),
      pts = a.pts.map(p => ({ x: p.x - ox, z: p.z - oz })),
      c = { x: 0, z: 0 };
    for (const p of pts) ((c.x += p.x / n), (c.z += p.z / n));
    /** Ребро идёт вдоль моста: вода уходит под улицу, стенки нет. */
    const over = (x: number, z: number) => {
      for (let k = 0; k < 4; k++) {
        const t = b.streets[k];
        if (!t.bridge) continue;
        const ax = axisOf(t),
          at = ax.project(x + ox, z + oz);
        if (at.side * INWARD[k] < t.road / 2 + t.walk + 1.2 && at.s > 0 && at.s < ax.len) return true;
      }
      return false;
    };
    // суша: лучи из середины воды через все точки обоих контуров
    const rays: number[] = [],
      edge: P2[] = [];
    for (const p of [...yard, ...brink, ...pts]) rays.push(Math.atan2(p.z - c.z, p.x - c.x));
    rays.sort((p, q) => p - q);
    let last = -1,
      first = -1;
    const lay = (ang: number) => {
      const dx = Math.cos(ang),
        dz = Math.sin(ang),
        R = reachOf(yard, c, dx, dz),
        // вода может заходить под тротуар: видимый край не дальше него
        r = Math.min(R, reachOf(brink, c, dx, dz) || R, reachOf(pts, c, dx, dz)),
        i = land.v(c.x + dx * R, YARD, c.z + dz * R);
      edge.push({ x: c.x + dx * r, z: c.z + dz * r });
      land.v(c.x + dx * r, YARD, c.z + dz * r);
      return i;
    };
    for (let i = 0; i <= rays.length; i++) {
      if (i && i < rays.length && rays[i] - rays[i - 1] < 1e-4) continue;
      const k = i < rays.length ? lay(rays[i]) : first;
      if (last >= 0) {
        land.t(last, last + 1, k + 1);
        land.t(last, k + 1, k);
      } else first = k;
      last = k;
    }
    water.open(b.key);
    water.tag(KIND.water);
    const o = water.v(c.x, WATER, c.z);
    for (const p of pts) water.v(p.x, WATER, p.z);
    for (let i = 0; i < n; i++) {
      const u = o + 1 + i,
        w = o + 1 + ((i + 1) % n);
      s > 0 ? water.t(o, w, u) : water.t(o, u, w);
    }
    wall.open(b.key);
    // лучи идут по часовой, если смотреть сверху; почти прямые точки пропускаем
    const line = edge.filter((p, i) => {
      const o = edge[(i + edge.length - 1) % edge.length],
        q = edge[(i + 1) % edge.length],
        l = Math.hypot(q.x - o.x, q.z - o.z) || 1;
      return Math.abs((p.x - o.x) * (q.z - o.z) - (p.z - o.z) * (q.x - o.x)) / l > 0.004;
    });
    let long = 2,
      best: [P2, P2] | undefined;
    for (let i = 0; i < line.length; i++) {
      const p = line[i],
        q = line[(i + 1) % line.length];
      if (Math.hypot(q.x - p.x, q.z - p.z) < 0.05 || over((p.x + q.x) / 2, (p.z + q.z) / 2)) continue;
      this.quay(p, q);
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      if (l > long) ((long = l), (best = [p, q]));
    }
    if (best) this.steps(best[0], best[1]);
    for (let k = 0; k < 4; k++) if (b.streets[k].bridge) this.bridge(b, k);
    water.close();
    wall.close();
  }
  /** Стенка набережной p → q, вода справа: камень сверху, откос, уступ у воды. */
  private quay(p: P2, q: P2) {
    const g = this.wall,
      l = Math.hypot(q.x - p.x, q.z - p.z),
      nx = -(q.z - p.z) / l,
      nz = (q.x - p.x) / l,
      at = (t: P2, out: number, y: number) => [t.x + nx * out, y, t.z + nz * out],
      // поперёк: от суши к воде и вниз
      line: [number, number][] = [
        [-0.5, C + 0.004],
        [0.08, C + 0.004],
        [0.08, C - 0.3],
        [0, C - 0.3],
        [0.12, WATER + 0.45],
        [0.6, WATER + 0.45],
        [0.6, WATER - 0.2],
      ];
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      g.quad(at(p, b[0], b[1]), at(q, b[0], b[1]), at(q, a[0], a[1]), at(p, a[0], a[1]));
    }
  }
  /** Спуск к воде вдоль стенки: площадка, двенадцать ступеней, глухой бок. */
  private steps(p: P2, q: P2) {
    const g = this.wall,
      l = Math.hypot(q.x - p.x, q.z - p.z),
      ux = (q.x - p.x) / l,
      uz = (q.z - p.z) / l,
      n = 12,
      run = 0.32,
      top = C - 0.02,
      rise = (top - WATER - 0.1) / n,
      s0 = l / 2 - (n * run) / 2,
      at = (s: number, out: number, y: number) => [p.x + ux * s - uz * out, y, p.z + uz * s + ux * out],
      IN = 0.05,
      OUT = 1.75;
    for (let i = 0; i <= n; i++) {
      const a = i ? s0 + (i - 1) * run : s0 - 1.5,
        b = s0 + i * run,
        y = top - i * rise,
        low = i < n ? y - rise : WATER - 0.2;
      g.quad(at(a, OUT, y), at(b, OUT, y), at(b, IN, y), at(a, IN, y));
      g.quad(at(b, OUT, y), at(b, OUT, low), at(b, IN, low), at(b, IN, y));
      g.quad(at(a, OUT, WATER - 0.2), at(b, OUT, WATER - 0.2), at(b, OUT, y), at(a, OUT, y));
    }
    const a = s0 - 1.5;
    g.quad(at(a, IN, WATER - 0.2), at(a, OUT, WATER - 0.2), at(a, OUT, top), at(a, IN, top));
  }
  /** Половина моста со стороны квартала: вода до оси, край плиты, балка, быки, устои. */
  private bridge(b: Block, k: number) {
    const { wall: g, water } = this,
      t = b.streets[k],
      ax = axisOf(t),
      { x: ox, z: oz } = this.ctx.origin,
      dir = INWARD[k],
      half = t.road / 2 + t.walk,
      ends = ENDS[k].map(m => b.streets[m]),
      s0 = ends[0].road / 2 + ends[0].walk,
      s1 = ax.len - ends[1].road / 2 - ends[1].walk,
      at = (s: number, side: number, y: number) => {
        ax.frame(s, f);
        return [f.x - f.tz * side * dir - ox, y, f.z + f.tx * side * dir - oz];
      },
      // лицо считаем для стороны справа от хода; слева меняем концы местами
      face = (a: number, c: number, p: readonly [number, number], q: readonly [number, number]) => {
        const [u, w] = dir > 0 ? [a, c] : [c, a];
        g.quad(at(u, q[0], q[1]), at(w, q[0], q[1]), at(w, p[0], p[1]), at(u, p[0], p[1]));
      },
      N = 6,
      // край плиты: карниз, плита, балка под ней, низ
      edge: [number, number][] = [
        [half - 0.25, C + 0.004],
        [half + 0.22, C + 0.004],
        [half + 0.22, C - 0.24],
        [half + 0.04, C - 0.24],
        [half + 0.04, C - 0.5],
        [half - 0.45, C - 0.5],
        [half - 0.45, -1.15],
        [half - 1, -1.15],
      ];
    // широкое русло: перекрёсток целиком над водой, вода идёт до узла
    const w0 = ends[0].bridge ? 0 : s0,
      w1 = ends[1].bridge ? ax.len : s1;
    for (let i = 0; i < N; i++) {
      const a = w0 + ((w1 - w0) * i) / N,
        c = w0 + ((w1 - w0) * (i + 1)) / N,
        [u, w] = dir > 0 ? [a, c] : [c, a],
        p = at(u, 0, WATER),
        q = at(w, 0, WATER),
        e = at(w, half + 1.4, WATER),
        h = at(u, half + 1.4, WATER),
        o = water.v(p[0], WATER, p[2]);
      water.v(q[0], WATER, q[2]);
      water.v(e[0], WATER, e[2]);
      water.v(h[0], WATER, h[2]);
      water.t(o, o + 2, o + 1);
      water.t(o, o + 3, o + 2);
      for (let j = 1; j < edge.length; j++) face(s0 + ((s1 - s0) * i) / N, s0 + ((s1 - s0) * (i + 1)) / N, edge[j - 1], edge[j]);
    }
    // быки через 14–20 м
    const m = Math.max(1, Math.round((s1 - s0) / 17) - 1);
    for (let i = 1; i <= m; i++) {
      const s = s0 + ((s1 - s0) * i) / (m + 1),
        w = 0.65,
        r = half + 0.35;
      face(s - w, s + w, [r, -1.1], [r, WATER - 0.3]);
      for (const q of [-1, 1]) {
        const a = at(s + q * w, 0, -1.1),
          c = at(s + q * w, r, -1.1),
          d = at(s + q * w, r, WATER - 0.3),
          e = at(s + q * w, 0, WATER - 0.3);
        q * dir > 0 ? g.quad(e, d, c, a) : g.quad(a, c, d, e);
      }
    }
    // устои: стенка под мостом у берега
    for (const [s, q, on] of [
      [s0, 1, !ends[0].bridge],
      [s1, -1, !ends[1].bridge],
    ] as const)
      if (on) {
        const a = at(s, 0, C - 0.5),
          c = at(s, half + 0.3, C - 0.5),
          d = at(s, half + 0.3, WATER - 0.2),
          e = at(s, 0, WATER - 0.2);
        q * dir > 0 ? g.quad(e, d, c, a) : g.quad(a, c, d, e);
      }
  }
  drop(key: string) {
    for (const p of [this.land, this.grass, this.water, this.wall, this.rim]) p.drop(key);
  }
  show(seen: readonly Seen[]) {
    for (const p of [this.land, this.grass, this.water, this.wall, this.rim]) p.show(seen);
  }
}
/** Расстояние от точки внутри контура до него по лучу; пересечений может быть два — берём дальнее. */
function reachOf(pts: readonly P2[], c: P2, dx: number, dz: number) {
  let best = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      q = pts[(i + 1) % pts.length],
      ex = q.x - p.x,
      ez = q.z - p.z,
      d = dx * ez - dz * ex;
    if (Math.abs(d) < 1e-9) continue;
    const wx = p.x - c.x,
      wz = p.z - c.z,
      t = (wx * ez - wz * ex) / d,
      u = (wx * dz - wz * dx) / d;
    if (t > best && u > -1e-4 && u < 1.0001) best = t;
  }
  return best;
}
