// Город: бесконечная сетка, память вокруг машины, районы пятнами, стройка понемногу.
import type { Block, CityNode, CityView, DistrictId, Street, StreetKind, StreetMood } from './schema';
import { MEMORY } from './schema';
import {
  ALONG,
  BESIDE,
  DARK_MAX,
  LAMPS,
  LIVE,
  MARK,
  MOOD_KIND,
  MOOD_RUN,
  MOODS,
  NEAR,
  NEXT_DISTRICT,
  PROFILE,
  REACH,
  SPECIAL,
  STREET,
  STRIP_MAX,
  WANTED,
  WIDE_RIVER,
  WIRES,
} from './tables';
import { axisOf, INWARD } from './shape';
import { clamp, mix, random, type Rand } from './random';
import { buildHouses } from './houses';
import { buildAreas } from './land';
import { buildLights } from './lights';
import { layout, solid, type Layout } from './plan';
import { buildProps, type Parked } from './props';
import { openProps } from './open';
import { Texts } from './signs';

export const CELL = { w: 80, d: 120 } as const;
/** Наибольший сдвиг узла от сетки вдоль x и z и наибольший наклон улиц. */
const OX = 10,
  OZ = 13,
  SLOPE = 0.12;
interface Patch {
  d: DistrictId;
  x: number;
  z: number;
  r: number;
  /** Сколько клеток её держит. */
  cells: number;
  /** Русло: вдоль i (0) или j (1), номер первого ряда и ширина в кварталах. */
  bed: { axis: 0 | 1; line: number; wide: number } | null;
}
/** Решение о месте: принимается раньше стройки, чтобы улица знала, что по обе её стороны. */
interface Cell {
  i: number;
  j: number;
  d: DistrictId;
  patch: Patch;
  water: boolean;
  green: boolean;
}
/** Отрезок линии с одним характером или одним светом: сколько перекрёстков он ещё протянется. */
interface Stretch {
  left: number;
}
interface Line {
  mood: Stretch;
  lamp: Stretch;
}
interface Job {
  b: Block;
  run: Generator<void, Parked[], void>;
}
interface Bend {
  /** Сколько перекрёстков подряд линия идёт прямо. */
  run: number;
  slope: number;
  off: number;
}
interface NodeInfo {
  i: Bend;
  j: Bend;
  used: number;
}
export class City implements CityView {
  blocks = new Map<string, Block>();
  streets = new Map<string, Street>();
  nodes = new Map<string, CityNode>();
  /** Сколько метров подряд машина едет в одном районе. */
  run = 0;
  private here: DistrictId | null = null;
  /** Район, где машина сейчас. */
  get now() {
    return this.here;
  }
  private info = new Map<string, NodeInfo>();
  private used = new Map<string, number>();
  private patches: Patch[] = [];
  private cells = new Map<string, Cell>();
  private layouts = new Map<string, Layout>();
  private lines = new WeakMap<Street, Line>();
  private jobs: Job[] = [];
  private parked = new WeakMap<Block, Parked[]>();
  private added: Block[] = [];
  private removed: Block[] = [];
  private specials: { kind: string; x: number; z: number }[] = [];
  private share: Record<string, number> = { neon: 1000, lanes: 1400, downtown: 1300, plain: 1000, river: 1100, park: 800 };
  private r: Rand;
  private texts = new Texts();
  private gen = 0;
  private tick = 0;
  private car = { x: 0, z: 0, fx: 0, fz: -1 };
  constructor(
    private seed: number,
    private only?: DistrictId,
  ) {
    this.r = random(mix(seed, 11));
  }
  /** Каждый шаг: машина здесь, смотрит туда, проехала ds. */
  update(x: number, z: number, fx: number, fz: number, ds: number, d: DistrictId) {
    this.car.x = x;
    this.car.z = z;
    this.car.fx = fx;
    this.car.fz = fz;
    if (d === this.here) this.run += ds;
    else {
      this.here = d;
      this.run = 0;
    }
    this.share[d] += ds;
    if (this.tick++ % 30 === 0) this.scan();
    this.work();
  }
  /** Построить всё вокруг сразу: начало поездки. */
  start(x: number, z: number) {
    this.car.x = x;
    this.car.z = z;
    this.scan();
    while (this.jobs.length) this.work();
  }
  drain() {
    const c = this.car,
      far = (b: Block) => {
        const dx = (b.i + 0.5) * CELL.w - c.x,
          dz = -(b.j + 0.5) * CELL.d - c.z;
        return Math.hypot(dx, dz) - 0.35 * (dx * c.fx + dz * c.fz);
      },
      r = { added: this.added.sort((p, q) => far(p) - far(q)), removed: this.removed };
    this.added = [];
    this.removed = [];
    return r;
  }
  blockAt(x: number, z: number): Block | null {
    let i = Math.floor(x / CELL.w),
      j = Math.floor(-z / CELL.d);
    for (let n = 0; n < 2; n++) {
      const b = this.blocks.get(`${i},${j}`);
      if (!b) return null;
      let moved = false;
      for (let k = 0; k < 4; k++)
        if (axisOf(b.streets[k]).project(x, z).side * INWARD[k] < 0) {
          if (k === 0) j--;
          else if (k === 1) i++;
          else if (k === 2) j++;
          else i--;
          moved = true;
        }
      if (!moved) return b;
    }
    return this.blocks.get(`${i},${j}`) ?? null;
  }
  district(x: number, z: number) {
    return this.blockAt(x, z)?.district ?? null;
  }
  /** Квартал справа от хода по улице и номер его стороны. */
  rightOf(s: Street, dir: 1 | -1): { b: Block; k: number; parked: Parked } | null {
    const { i, j } = s.a,
      k = s.axis ? (dir > 0 ? 3 : 1) : dir > 0 ? 2 : 0,
      b = this.blocks.get(s.axis ? (dir > 0 ? `${i},${j}` : `${i - 1},${j}`) : dir > 0 ? `${i},${j - 1}` : `${i},${j}`);
    return b ? { b, k, parked: this.parked.get(b)![k] } : null;
  }
  /** Улица от узла: 0 +i, 1 +j, 2 −i, 3 −j. */
  from(n: CityNode, way: number): Street | null {
    const i = way === 2 ? n.i - 1 : n.i,
      j = way === 3 ? n.j - 1 : n.j;
    return this.streets.get(`${way % 2}:${i},${j}`) ?? null;
  }
  /** Расстояние от машины до клетки квартала. */
  private far(i: number, j: number) {
    const { x, z } = this.car,
      dx = Math.max(i * CELL.w - x, x - (i + 1) * CELL.w, 0),
      dz = Math.max(-(j + 1) * CELL.d - z, z + j * CELL.d, 0);
    return Math.hypot(dx, dz);
  }
  private scan() {
    const { x, z } = this.car,
      ci = Math.floor(x / CELL.w),
      cj = Math.floor(-z / CELL.d),
      todo: { i: number; j: number; d: number }[] = [];
    for (const b of this.blocks.values()) if (this.far(b.i, b.j) > MEMORY.forget) this.forget(b);
    for (let i = ci - 8; i <= ci + 8; i++)
      for (let j = cj - 6; j <= cj + 6; j++) {
        const key = `${i},${j}`,
          d = this.far(i, j);
        if (d <= MEMORY.build && !this.blocks.has(key) && !this.jobs.some(q => q.b.key === key)) todo.push({ i, j, d });
      }
    // решение о месте живёт дольше квартала: пока не забыт никто из соседей
    for (const [key, c] of this.cells)
      if (this.far(c.i, c.j) > MEMORY.forget + 150 && !this.blocks.has(key)) {
        this.cells.delete(key);
        if (!--c.patch.cells) this.patches.splice(this.patches.indexOf(c.patch), 1);
      }
    todo.sort((p, q) => p.d - q.d || p.i - q.i || p.j - q.j);
    for (const t of todo) this.begin(t.i, t.j);
    this.specials = this.specials.filter(s => Math.hypot(s.x - x, s.z - z) < 1100);
    this.texts.forget(x, z, 1300, 40);
  }
  /** Одна порция работы. Счёт в порциях, а не во времени: город не зависит от скорости машины. */
  private work() {
    const n = this.jobs.length > 14 ? 2 : 1;
    for (let q = 0; q < n && this.jobs.length; q++) {
      const { b, run } = this.jobs[0],
        r = run.next();
      if (!r.done) continue;
      this.parked.set(b, r.value);
      this.blocks.set(b.key, b);
      this.added.push(b);
      this.jobs.shift();
    }
  }
  private begin(i: number, j: number) {
    const nodes: Block['nodes'] = [this.node(i, j), this.node(i + 1, j), this.node(i + 1, j + 1), this.node(i, j + 1)],
      cell = this.cell(i, j),
      district = cell.d,
      streets: Block['streets'] = [this.street(i, j, 0), this.street(i + 1, j, 1), this.street(i, j + 1, 0), this.street(i, j, 1)],
      gen = ++this.gen,
      seed = mix(this.seed, i, j, gen),
      plan = layout(
        {
          district,
          water: cell.water,
          green: cell.green,
          streets,
          near: [`${i},${j - 1}`, `${i + 1},${j}`, `${i},${j + 1}`, `${i - 1},${j}`].map(k => this.layouts.get(k)),
          hall: k => (this.wallAt(streets[k], i, j) ? this.joined(streets[k], s => this.hall(s)) : 0),
        },
        this.r,
      ),
      b: Block = { key: `${i},${j}`, i, j, gen, district, nodes, streets, plan: plan.plan, areas: [], houses: [], props: [], seed };
    this.layouts.set(b.key, plan);
    for (const n of nodes) this.info.get(n.key)!.used++;
    for (const s of streets) this.used.set(s.key, (this.used.get(s.key) ?? 0) + 1);
    const recent = {
      texts: this.texts,
      special: (kind: 'hotel' | 'konbini' | 'mark', x: number, z: number) => {
        const apart = kind === 'mark' ? MARK : SPECIAL[kind].apart;
        if (
          this.specials.some(s => Math.hypot(s.x - x, s.z - z) < (s.kind === kind ? apart : kind === 'mark' || s.kind === 'mark' ? 0 : 60))
        )
          return false;
        this.specials.push({ kind, x, z });
        return true;
      },
      undo: () => void this.specials.pop(),
      across: (k: number) => this.blocks.get([`${i},${j - 1}`, `${i + 1},${j}`, `${i},${j + 1}`, `${i - 1},${j}`][k]),
    };
    this.jobs.push({
      b,
      run: (function* () {
        const r = random(seed),
          rows = yield* buildHouses(b, plan, r, recent);
        buildAreas(b, plan, r);
        yield;
        yield* openProps(b, plan, rows, r, recent);
        yield* buildLights(b, plan, rows, r, recent);
        return yield* buildProps(b, plan, rows, r, recent);
      })(),
    });
  }
  /** Кварталы по обе стороны улицы: ключи и номера их сторон. */
  private both(s: Street): [string, number][] {
    const { i, j } = s.a;
    return s.axis
      ? [
          [`${i},${j}`, 3],
          [`${i - 1},${j}`, 1],
        ]
      : [
          [`${i},${j}`, 0],
          [`${i},${j - 1}`, 2],
        ];
  }
  /** Напротив квартала i,j по улице s уже стоит глухая стена. */
  private wallAt(s: Street, i: number, j: number) {
    return this.both(s).some(([key, k]) => key !== `${i},${j}` && this.layouts.has(key) && solid(this.layouts.get(key)!.sides[k]));
  }
  /** Коридор: сплошные ряды с обеих сторон. */
  private hall(s: Street) {
    return this.both(s).every(([key, k]) => this.layouts.has(key) && solid(this.layouts.get(key)!.sides[k]));
  }
  /** Длина всего, что связано перекрёстками с улицей s и ею самой, если is верно. */
  private joined(s: Street, is: (s: Street) => boolean) {
    const seen = new Set([s]);
    let len = 0;
    for (const q of seen) {
      len += q.len;
      for (const n of [q.a, q.b])
        for (let w = 0; w < 4; w++) {
          const o = this.from(n, w);
          if (o && is(o)) seen.add(o);
        }
    }
    return len;
  }
  /** Улицы и узлы общие: уходят, когда их не держит ни один квартал. */
  private forget(b: Block) {
    this.blocks.delete(b.key);
    this.layouts.delete(b.key);
    for (const s of b.streets) {
      const n = this.used.get(s.key)! - 1;
      if (n) this.used.set(s.key, n);
      else {
        this.used.delete(s.key);
        this.streets.delete(s.key);
      }
    }
    for (const n of b.nodes)
      if (!--this.info.get(n.key)!.used) {
        this.info.delete(n.key);
        this.nodes.delete(n.key);
      }
    const i = this.added.indexOf(b);
    if (i >= 0) this.added.splice(i, 1);
    else this.removed.push(b);
  }
  /** Цепь одной линии: прямая, потом изгиб; чем дольше прямо, тем вероятнее изгиб. p, q — соседние узлы линии. */
  private bend(p: Bend | undefined, q: Bend | undefined, step: number, max: number): Bend {
    const r = this.r;
    if (p && q) {
      const off = (p.off + q.off) / 2 + (step * (p.slope - q.slope)) / 8;
      return { run: 0, off: clamp(off, -max, max), slope: clamp((q.off - p.off) / (2 * step), -SLOPE, SLOPE) };
    }
    const from = p ?? q;
    if (!from) return { run: 0, off: r.range(-4, 4), slope: 0 };
    // sgn: идём по линии вперёд или назад
    const sgn = p ? 1 : -1;
    if (Math.abs(from.slope) < 0.004 && r.chance(0.72 - 0.16 * from.run)) return { run: from.run + 1, off: from.off, slope: 0 };
    let slope: number;
    if (Math.abs(from.slope) >= 0.004 && r.chance(0.45)) slope = 0;
    else slope = clamp(from.slope + r.pick([-1, 1]) * r.range(0.05, 0.13), -SLOPE, SLOPE);
    // к краю допуска линия возвращается
    if (Math.abs(from.off) > max * 0.5 && slope * sgn * from.off > 0) slope = -slope;
    const off = clamp(from.off + sgn * step * (from.slope + slope) * 0.5, -max, max);
    return { run: 0, off, slope: clamp(slope, ((off - from.off) * sgn) / step - 0.07, ((off - from.off) * sgn) / step + 0.07) };
  }
  private node(i: number, j: number): CityNode {
    const key = `${i},${j}`;
    let n = this.nodes.get(key);
    if (n) return n;
    const at = (a: number, b: number) => this.info.get(`${a},${b}`),
      // линия вдоль j отклоняется по x, линия вдоль i — по −z
      bj = this.bend(at(i, j - 1)?.j, at(i, j + 1)?.j, CELL.d, OX),
      bi = this.bend(at(i - 1, j)?.i, at(i + 1, j)?.i, CELL.w, OZ),
      li = Math.hypot(1, bi.slope),
      lj = Math.hypot(1, bj.slope);
    n = {
      key,
      i,
      j,
      level: 0,
      x: i * CELL.w + bj.off,
      z: -(j * CELL.d + bi.off),
      ix: 1 / li,
      iz: -bi.slope / li,
      jx: bj.slope / lj,
      jz: -1 / lj,
    };
    this.nodes.set(key, n);
    this.info.set(key, { i: bi, j: bj, used: 0 });
    return n;
  }
  private street(i: number, j: number, axis: 0 | 1): Street {
    const key = `${axis}:${i},${j}`,
      old = this.streets.get(key);
    if (old) return old;
    const r = this.r,
      cells = [this.cell(i, j), axis ? this.cell(i - 1, j) : this.cell(i, j - 1)],
      [d, e] = cells.map(c => c.d),
      at = (a: number, b: number) => this.streets.get(`${axis}:${a},${b}`),
      along = axis ? [at(i, j - 1), at(i, j + 1)] : [at(i - 1, j), at(i + 1, j)],
      beside = axis ? [at(i - 1, j), at(i + 1, j)] : [at(i, j - 1), at(i, j + 1)],
      bridge = cells.every(c => c.water),
      shore = cells.some(c => c.water),
      w = blend(STREET[d], STREET[e]);
    for (const k in w) {
      for (const a of along) if (a) w[k as StreetKind]! *= ALONG[a.kind][k as StreetKind];
      for (const a of beside) if (a) w[k as StreetKind]! *= BESIDE[a.kind][k as StreetKind];
    }
    // сплошные переулки утомляют и не дают развернуться: к узлу из одних переулков чаще подходит улица
    for (const [p, q] of [[i, j], axis ? [i, j + 1] : [i + 1, j]] as const) {
      const cross = (axis ? [`0:${p},${q}`, `0:${p - 1},${q}`] : [`1:${p},${q}`, `1:${p},${q - 1}`]).map(k => this.streets.get(k)?.kind);
      if (cross.every(k => k === 'lane')) w.lane = (w.lane ?? 0) * 0.35;
    }
    if (shore) w.lane = 0;
    const kind = r.weigh(w) ?? 'street',
      a = this.node(i, j),
      b = axis ? this.node(i, j + 1) : this.node(i + 1, j),
      wires = !shore && r.chance(((WIRES[d][kind] ?? 0) + (WIRES[e][kind] ?? 0)) / 2),
      s: Street = { key, axis, a, b, kind, ...PROFILE[kind], wires, mood: 'quiet', lamp: 0, bridge, len: 0 };
    s.len = axisOf(s).len;
    this.temper(s, d, e, shore, along, beside);
    this.streets.set(key, s);
    return s;
  }
  /** Характер и свет: продолжают линию, пока не кончился отрезок; потом меняются. */
  private temper(s: Street, d: DistrictId, e: DistrictId, shore: boolean, along: (Street | undefined)[], beside: (Street | undefined)[]) {
    const r = this.r,
      // вместе с соседними такими же: яркое и тёмное не тянутся
      length = (m: StreetMood) => this.joined(s, o => o.mood === m),
      fits = (m: StreetMood) =>
        (m !== 'strip' || (!shore && length(m) <= STRIP_MAX)) &&
        (m !== 'dark' || length(m) <= DARK_MAX) &&
        (m !== 'trees' || s.kind !== 'lane'),
      on = along.filter(a => !!a),
      go = on.find(a => this.lines.get(a)!.mood.left > 0 && fits(a.mood)) ?? (on.length > 1 ? on.find(a => fits(a.mood)) : undefined);
    let mood: Stretch, lamp: Stretch;
    if (go) {
      s.mood = go.mood;
      mood = this.lines.get(go)!.mood;
      mood.left--;
    } else {
      const w = blend(MOODS[d], MOODS[e]);
      for (const k in w) {
        const m = k as StreetMood;
        w[m]! *= MOOD_KIND[s.kind][m] ?? 0;
        for (const a of on) if (a.mood === m) w[m] = 0;
        for (const a of beside) if (a?.mood === m) w[m]! *= m === 'strip' ? 0.1 : 0.6;
      }
      if (!fits('strip') || length('strip') > s.len + 1) w.strip = 0;
      if (!fits('dark')) w.dark = 0;
      s.mood = r.weigh(w) ?? 'quiet';
      mood = { left: r.int(...MOOD_RUN) - 1 };
    }
    const lit = on.find(a => this.lines.get(a)!.lamp.left > 0);
    if (lit) {
      s.lamp = lit.lamp;
      lamp = this.lines.get(lit)!.lamp;
      lamp.left--;
    } else {
      // цвет фонарей — первое, чем улица отличается от соседней
      const [p, q] = [LAMPS[d], LAMPS[e]],
        w = [0, 1, 2].map(c => p[c] * q[c] * (beside.some(o => o?.lamp === c) ? 0.15 : 1));
      s.lamp = Number(r.weigh({ 0: w[0], 1: w[1], 2: w[2] })) as Street['lamp'];
      lamp = { left: r.int(4, 9) };
    }
    this.lines.set(s, { mood, lamp });
  }
  /** Решение о месте i,j: район, вода, середина парка. Ближайшее пятно, если дотягивается; иначе новое. Не подошёл соседям — обычная улица. */
  private cell(i: number, j: number): Cell {
    const key = `${i},${j}`,
      old = this.cells.get(key);
    if (old) return old;
    const x = (i + 0.5) * CELL.w,
      z = -(j + 0.5) * CELL.d;
    let best: Patch | null = null,
      near = 1;
    for (const p of this.patches) {
      const q = reach(p, x, z);
      if (q <= near) {
        near = q;
        best = p;
      }
    }
    if (!best) {
      this.patches.push((best = this.spread(i, j, x, z)));
      for (const q in this.share) this.share[q] *= 0.94;
      near = reach(best, x, z);
    }
    best.cells++;
    const bed = best.bed,
      n = bed ? (bed.axis ? i : j) - bed.line : -1,
      c: Cell = { i, j, d: best.d, patch: best, water: n >= 0 && n < (bed?.wide ?? 0), green: best.d === 'park' && near < 0.72 };
    if (!this.only)
      for (const [a, b] of [
        [i - 1, j],
        [i + 1, j],
        [i, j - 1],
        [i, j + 1],
      ]) {
        const o = this.cells.get(`${a},${b}`);
        if (o && !NEAR[o.d][c.d]) c.d = 'plain';
      }
    this.cells.set(key, c);
    return c;
  }
  /** Новое пятно, которое накрывает клетку i,j и растёт от машины наружу. */
  private spread(i: number, j: number, x: number, z: number): Patch {
    const r = this.r,
      dx = x - this.car.x,
      dz = z - this.car.z,
      n = Math.hypot(dx, dz) || 1,
      w: Partial<Record<DistrictId, number>> = {};
    let sum = 0;
    for (const d of LIVE) sum += this.share[d];
    for (const d of LIVE) {
      // чего давно не было, то вероятнее
      w[d] = Math.pow(WANTED[d]! / (this.share[d] / sum + 0.04), 1.6);
      for (const p of this.patches) {
        const gap = (reach(p, x, z) - 1) * p.r;
        if (gap < 260) w[d]! *= p.d === d ? 0.01 : (NEXT_DISTRICT[p.d][d] ?? 0.1);
      }
    }
    const d = this.only ?? r.weigh(w) ?? 'plain',
      R = r.range(...REACH[d]),
      // середина пятна дальше от машины: край города растёт наружу
      k = n < 200 ? 0 : R * 0.75;
    if (d !== 'river') return { d, r: R, x: x + (dx / n) * k, z: z + (dz / n) * k, cells: 0, bed: null };
    const axis = r.chance(0.5) ? 0 : 1,
      out = (v: number) => (n < 200 ? 0 : v < 0 ? -1 : 1),
      wide = r.chance(WIDE_RIVER) ? 2 : 1,
      // первой стоит набережная: до воды один квартал
      line = axis ? i + (out(dx) || 1) - (dx < 0 ? wide - 1 : 0) : j + (out(-dz) || 1) - (dz > 0 ? wide - 1 : 0);
    return {
      d,
      r: R,
      x: axis ? (line + wide / 2) * CELL.w : x + out(dx) * R * 0.6,
      z: axis ? z + out(dz) * R * 0.6 : -(line + wide / 2) * CELL.d,
      cells: 0,
      bed: { axis, line, wide },
    };
  }
}
/** Расстояние до середины пятна в долях его размера; у реки пятно вытянуто вдоль русла. */
const reach = (p: Patch, x: number, z: number) => {
  if (!p.bed) return Math.hypot(p.x - x, p.z - z) / p.r;
  const { axis, wide } = p.bed,
    across = (wide / 2 + 1.1) * (axis ? CELL.w : CELL.d);
  return Math.max(Math.abs(axis ? p.z - z : p.x - x) / p.r, Math.abs(axis ? p.x - x : p.z - z) / across);
};
/** Вкус двух районов вместе. */
const blend = <K extends string>(a: Partial<Record<K, number>>, b: Partial<Record<K, number>>) => {
  const w: Partial<Record<K, number>> = {};
  for (const k in a) if (a[k] && b[k]) w[k] = Math.sqrt(a[k]! * b[k]!);
  return w;
};
