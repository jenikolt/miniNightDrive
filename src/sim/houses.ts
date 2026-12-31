// Ряды домов вокруг квартала. Порядок: угловые дома, потом каждая сторона слева направо, если смотреть с улицы.
import type { BaseKind, Block, DistrictId, House, SceneId } from './schema';
import { BASE_AFTER, BASE_STYLE, DARK, DISTRICT, SPECIAL, STYLE } from './tables';
import { axisOf, ENDS, facadeOf, frame, INWARD, overlap, type Box } from './shape';
import { clamp, type Rand } from './random';
import { signsFor, type Texts } from './signs';

/** Память города о недавнем: особые дома не стоят рядом, надписи не повторяются. */
export interface Recent {
  /** Можно ли поставить особый дом в этой точке; если да — запоминает. */
  special(kind: 'hotel' | 'konbini', x: number, z: number): boolean;
  texts: Texts;
}
/** Дома стороны слева направо. */
export interface Row {
  houses: House[];
}
interface Look extends Pick<House, 'style' | 'floors' | 'base' | 'roof' | 'tint' | 'lit' | 'stairs' | 'h0' | 'hf' | 'scene'> {
  w: number;
  d: number;
}
type Placed = Box & { end: number };
const f = frame(),
  g = frame(),
  MIN_W = 4.8,
  /** Проход между домами не шире. */
  ALLEY = 2.4;

/** Прямоугольник на линии фасадов стороны k: от s в сторону sgn (по оси улицы), передними углами на линии. */
function place(b: Block, k: number, s: number, sgn: number, w: number, d: number): Placed {
  const ax = axisOf(b.streets[k]),
    h = facadeOf(b, k);
  ax.frame(s, f);
  const px = f.x - f.tz * h,
    pz = f.z + f.tx * h;
  let e = s + (sgn * w) / (1 + f.k * h),
    qx = 0,
    qz = 0;
  for (let i = 0; i < 3; i++) {
    ax.frame(e, g);
    qx = g.x - g.tz * h;
    qz = g.z + g.tx * h;
    if (i < 2) e += (sgn * (w - Math.hypot(qx - px, qz - pz))) / (1 + g.k * h);
  }
  // локальная +x дома — вправо, если смотреть с улицы: против хода оси на правой стороне
  const n = Math.hypot(qx - px, qz - pz) * (-INWARD[k] === sgn ? 1 : -1),
    nx = -(qz - pz) / n,
    nz = (qx - px) / n;
  // улица выгнута к дому: отодвигаем, чтобы середина фасада не вышла на тротуар
  let push = 0;
  for (const u of [0.25, 0.5, 0.75]) {
    ax.frame(s + (e - s) * u, g);
    push = Math.max(push, -((g.x - g.tz * h - px) * nx + (g.z + g.tx * h - pz) * nz));
  }
  push += d / 2 + 0.02;
  return { x: (px + qx) / 2 - nx * push, z: (pz + qz) / 2 - nz * push, yaw: Math.atan2(nx, nz), w, d, end: e };
}
/** Точка прямоугольника: u вправо, v к улице, в долях половин. */
const spot = (b: Box, u: number, v: number) => {
  const c = Math.cos(b.yaw),
    s = Math.sin(b.yaw);
  return { x: b.x + (c * u * b.w + s * v * b.d) / 2, z: b.z + (-s * u * b.w + c * v * b.d) / 2 };
};
/** Конец (0 — a, 1 — b) стороны m, который упирается в сторону k. */
const endAt = (m: number, k: number): 0 | 1 => (ENDS[m][0] === k ? 0 : 1);
/** Где на оси стороны k линия её фасадов пересекает линию фасадов стороны m. */
function crossing(b: Block, k: number, m: number) {
  const A = axisOf(b.streets[k]),
    B = axisOf(b.streets[m]),
    ha = facadeOf(b, k),
    hb = facadeOf(b, m);
  let sa = endAt(k, m) ? A.len - Math.abs(hb) : Math.abs(hb),
    sb = endAt(m, k) ? B.len - Math.abs(ha) : Math.abs(ha);
  for (let i = 0; i < 6; i++) {
    A.frame(sa, f);
    B.frame(sb, g);
    const dx = g.x - g.tz * hb - (f.x - f.tz * ha),
      dz = g.z + g.tx * hb - (f.z + f.tx * ha),
      det = f.tx * g.tz - f.tz * g.tx;
    sa += (dx * g.tz - dz * g.tx) / det / (1 + f.k * ha);
    sb += (dx * f.tz - dz * f.tx) / det / (1 + g.k * hb);
  }
  return sa;
}
/** Цепь домов: следующий зависит от соседа слева и от района. */
class Chain {
  left: Look | null = null;
  /** Метров фасада после последнего огонька. */
  private dark = 0;
  constructor(
    private r: Rand,
    private district: DistrictId,
    private recent: Recent,
  ) {}
  next(maxW: number, x: number, z: number, corner = false): Look {
    const { r, left } = this,
      D = DISTRICT[this.district],
      styles = { ...D.styles };
    if (left && styles[left.style]) styles[left.style]! *= 1 + D.keep;
    const scene = corner ? null : this.scene(maxW, x, z), // у самого угла не встать
      style = scene === 'hotel' ? (this.district === 'lanes' ? 'tile' : r.pick(['concrete', 'brick'] as const)) : r.weigh(styles)!,
      S = STYLE[style],
      // высота тянется за соседом; башня среди низких домов — редкое событие
      lo = Math.max(S.floors[0], D.floors[0]),
      hi = Math.max(lo, Math.min(S.floors[1], D.floors[1]));
    let floors = r.range(lo, hi + 0.99);
    if (left) floors = floors * 0.55 + clamp(left.floors, lo, hi) * 0.45;
    if (r.chance(0.025)) floors *= 1.7;
    if (corner) floors *= 1.12;
    const bases = { ...D.base },
      after = left ? BASE_AFTER[left.base] : undefined,
      fits = BASE_STYLE[style];
    delete bases.konbini;
    for (const q in bases) bases[q as BaseKind]! *= (after?.[q as BaseKind] ?? 1) * (fits?.[q as BaseKind] ?? 1);
    if (this.district === 'lanes') for (const q of ['bar', 'shop'] as const) bases[q]! *= Math.max(1, (this.dark / DARK) ** 3);
    let base: BaseKind = r.weigh(bases) ?? 'blank',
      w = r.range(S.w[0], S.w[1]) * D.wide,
      h0 = S.h0;
    if (scene === 'hotel') {
      base = 'hotel';
      w = r.range(12, 17);
      floors = this.district === 'lanes' ? 3 : Math.max(6, floors);
      h0 = 4.2;
    } else if (scene === 'konbini') {
      base = 'konbini';
      w = r.range(8.6, 11.5);
      h0 = 3.8;
      if (style === 'glass' || style === 'pencil') floors = Math.min(floors, 8);
    }
    const look: Look = {
      style,
      base,
      h0,
      scene,
      floors: Math.max(2, Math.floor(floors)),
      roof: r.weigh(S.roof) ?? 'flat',
      tint: left && left.style === style ? clamp(left.tint + r.range(-0.3, 0.3), 0, 1) : r(),
      lit: clamp(r.range(S.lit[0], S.lit[1]) * D.lit, 0.02, 0.9),
      stairs: r.chance(S.stairs),
      hf: S.hf,
      w: Math.min(maxW, w),
      d: r.range(S.d[0], S.d[1]),
    };
    this.dark = base === 'bar' || base === 'shop' || scene ? 0 : this.dark + look.w;
    if (look.roof === 'pitched' && look.floors > 4) look.roof = 'antenna';
    return (this.left = look);
  }
  private scene(maxW: number, x: number, z: number): SceneId | null {
    if (!this.left) return null;
    if (maxW > 12 && this.r.chance(SPECIAL.hotel.p * (this.district === 'lanes' ? 0.4 : 1)) && this.recent.special('hotel', x, z))
      return 'hotel';
    if (maxW > 8.7 && this.r.chance(SPECIAL.konbini.p) && this.recent.special('konbini', x, z)) return 'konbini';
    return null;
  }
}
/** Поставить дома; yield — после каждых двух, чтобы стройка шла понемногу. */
export function* buildHouses(b: Block, r: Rand, recent: Recent): Generator<void, Row[], void> {
  const rows: Row[] = [0, 1, 2, 3].map(() => ({ houses: [] })),
    all = b.houses,
    D = DISTRICT[b.district],
    rank = { avenue: 3, street: 2, lane: 1 },
    add = (k: number, p: Box, l: Look) => {
      const h: House = {
        key: `${b.key}#${b.gen}:${all.length}`,
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        w: p.w,
        d: p.d,
        floors: l.floors,
        h0: l.h0,
        hf: l.hf,
        style: l.style,
        base: l.base,
        roof: l.roof,
        tint: l.tint,
        seed: Math.floor(r() * 1e6),
        lit: l.lit,
        stairs: l.stairs,
        steps: [],
        signs: [],
        scene: l.scene,
      };
      all.push(h);
      rows[k].houses.push(h);
      return h;
    },
    // у каждого конца стороны: место на оси, откуда свободно, и угловой дом
    from = [0, 1, 2, 3].map(() => [0, 0]),
    held: House[][] = [[], [], [], []];
  for (const [c, m0] of [
    [0, 3],
    [0, 1],
    [2, 1],
    [2, 3],
  ] as const) {
    // угловой дом смотрит на улицу поважнее
    const flip = rank[b.streets[m0].kind] - rank[b.streets[c].kind] + r.range(-0.6, 0.6) > 0,
      k = flip ? m0 : c,
      m = flip ? c : m0,
      e = endAt(k, m),
      sgn = e ? -1 : 1,
      M = axisOf(b.streets[m]),
      hm = Math.abs(facadeOf(b, m)),
      node = b.nodes[c === 0 ? (m0 === 3 ? 0 : 1) : m0 === 1 ? 2 : 3],
      look = new Chain(r, b.district, recent).next(14, node.x, node.z, true),
      u = -INWARD[k] === sgn ? -1 : 1;
    look.w = clamp(look.w, 8, 14);
    look.d = clamp(look.d, 8.5, 11.5);
    let s = crossing(b, k, m),
      p = place(b, k, s, sgn, look.w, look.d);
    // боковая стена не выходит на тротуар второй улицы
    for (let i = 0; i < 5; i++) {
      let bad = -1e9;
      for (const v of [1, 0, -1]) {
        const q = spot(p, u, v);
        bad = Math.max(bad, hm + 0.03 - M.project(q.x, q.z).side * INWARD[m]);
      }
      if (bad <= 0 && bad > -0.005) break;
      s += sgn * (bad + 0.002);
      p = place(b, k, s, sgn, look.w, look.d);
    }
    const h = add(k, p, look),
      back = spot(p, u, -1),
      em = endAt(m, k);
    from[k][e] = p.end;
    from[m][em] = M.project(back.x, back.z).s;
    held[k][e] = held[m][em] = h;
    yield;
  }
  for (let k = 0; k < 4; k++) {
    const ax = axisOf(b.streets[k]),
      h = facadeOf(b, k),
      // слева направо: на левой стороне улицы — по ходу оси, на правой — против
      sgn = -INWARD[k],
      L = sgn > 0 ? 0 : 1,
      chain = new Chain(r, b.district, recent),
      stop = from[k][1 - L],
      first = held[k][L],
      last = held[k][1 - L];
    if (rows[k].houses.includes(first)) chain.left = { ...first, scene: null };
    let s = from[k][L],
      prev = first;
    for (let guard = 0; guard < 40; guard++) {
      ax.frame((s + stop) / 2, f);
      const gap = prev !== first && r.chance(D.alley) ? r.range(1.1, 2) : r.range(0.12, 0.3),
        left = (stop - s) * sgn * (1 + f.k * h) - gap - 0.15;
      if (left < 2.6) break;
      ax.frame(s, f);
      const look = chain.next(left, f.x, f.z);
      // остаток не должен быть уже самого узкого дома
      if (left - look.w < MIN_W + 0.4) look.w = left <= 19 || look.scene ? left : left / 2;
      let q = s + (sgn * gap) / (1 + f.k * h),
        slid = gap,
        d = look.d,
        w = look.w,
        done: Placed | null = null;
      for (let i = 0; i < 60 && d >= 3 && w >= 2.2; i++) {
        const p = place(b, k, q, sgn, w, d);
        let hit: House | null = null;
        for (const o of all)
          if (Math.abs(o.x - p.x) + Math.abs(o.z - p.z) < 60 && overlap(o, p) > -0.03) {
            hit = o;
            break;
          }
        if (!hit) {
          done = p;
          break;
        }
        if (hit === prev && slid < ALLEY) {
          q += sgn * 0.15;
          slid += 0.15;
          w -= 0.15;
        } else if (hit === last && left - w < ALLEY) w -= 0.15;
        else d -= 0.7;
      }
      if (!done) {
        // тесный клин у поворота улицы: дом поменьше
        for (d = 8; d >= 3 && !done; d -= 1)
          for (let i = 0; i < 16 && !done; i++) {
            const p = place(b, k, s + sgn * (0.15 + i * 0.15), sgn, Math.min(left, 5) - i * 0.12, d);
            if (!all.some(o => Math.abs(o.x - p.x) + Math.abs(o.z - p.z) < 60 && overlap(o, p) > -0.03)) done = p;
          }
        if (look.scene) {
          look.scene = null;
          look.base = 'shop';
        }
      }
      if (!done) {
        s += sgn;
        continue;
      }
      prev = add(k, done, look);
      s = done.end;
      if (guard % 2) yield;
    }
    rows[k].houses.sort((p, q) => sgn * (ax.project(p.x, p.z).s - ax.project(q.x, q.z).s));
    yield;
  }
  for (const row of rows) {
    let edge = 0;
    for (const h of row.houses) edge = signsFor(h, b.district, r, recent.texts, edge);
    yield;
  }
  return rows;
}
