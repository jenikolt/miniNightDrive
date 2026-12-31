// Дома квартала по плану сторон. Порядок: угловые дома, потом каждая сторона слева направо, если смотреть с улицы.
import type { Block, House } from './schema';
import { DISTRICT } from './tables';
import { axisOf, ENDS, facadeOf, frame, INWARD, overlap, type Box } from './shape';
import { clamp, type Rand } from './random';
import { signsFor } from './signs';
import { Chain, stepsOf, type Look, type Recent } from './look';
import type { Layout } from './plan';

/** Дома стороны слева направо. */
export interface Row {
  houses: House[];
}
type Placed = Box & { end: number };
const f = frame(),
  g = frame(),
  /** Что заслоняет вид через улицу. */
  TALL = new Set(['tree', 'pole', 'lamp', 'signal', 'booth', 'board', 'mark']),
  MIN_W = 4.8,
  /** Проход между домами плотного ряда не шире. */
  ALLEY = 2.05;

/** Прямоугольник на линии домов стороны k (сдвиг h от оси): от s в сторону sgn по оси улицы, передними углами на линии. */
function place(b: Block, k: number, h: number, s: number, sgn: number, w: number, d: number): Placed {
  const ax = axisOf(b.streets[k]);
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
/** Где на оси стороны k линия со сдвигом ha пересекает линию стороны m со сдвигом hb. */
export function crossing(b: Block, k: number, m: number, ha = facadeOf(b, k), hb = facadeOf(b, m)) {
  const A = axisOf(b.streets[k]),
    B = axisOf(b.streets[m]);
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
/** С той стороны улицы на особый дом смотрят, когда вышли из машины: напротив двери уже стоит столб или дерево. */
function blocked(b: Block, k: number, p: Box, recent: Recent) {
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw);
  return !!recent.across(k)?.props.some(q => {
    if (!TALL.has(q.kind)) return false;
    const dx = q.x - p.x,
      dz = q.z - p.z,
      out = s * dx + c * dz - p.d / 2;
    return out > 0 && out < 17 && Math.abs(c * dx - s * dz) < 2;
  });
}
/** Есть ли в ряду щель шире переулка: тогда это уже не плотный ряд. */
function gappy(b: Block, k: number) {
  const ax = axisOf(b.streets[k]),
    line = Math.abs(facadeOf(b, k)),
    runs: [number, number][] = [];
  for (const h of b.houses) {
    const s = [];
    for (const u of [-1, 1])
      for (const v of [-1, 1]) {
        const c = spot(h, u, v),
          q = ax.project(c.x, c.z);
        if (q.side * INWARD[k] < line + 2.5) s.push(q.s);
      }
    if (s.length > 1) runs.push([Math.min(...s), Math.max(...s)]);
  }
  runs.sort((p, q) => p[0] - q[0]);
  let end = crossing(b, k, k % 2 ? 0 : 3);
  for (const [p, q] of runs) {
    if (p - end > 2.5) return true;
    end = Math.max(end, q);
  }
  return crossing(b, k, k % 2 ? 2 : 1) - end > 2.5;
}
/** Поставить дома; yield — после каждых двух, чтобы стройка шла понемногу. */
export function* buildHouses(b: Block, L: Layout, r: Rand, recent: Recent): Generator<void, Row[], void> {
  const rows: Row[] = [0, 1, 2, 3].map(() => ({ houses: [] })),
    all = b.houses,
    D = DISTRICT[b.district],
    rank = { avenue: 3, street: 2, lane: 1 },
    line = [0, 1, 2, 3].map(k => facadeOf(b, k) + INWARD[k] * L.sides[k].back),
    /** Углы не вышли на чужой тротуар; k — своя сторона. */
    fits = (p: Box, k: number) =>
      [1, 2, 3].every(q => {
        const m = (k + q) % 4,
          st = b.streets[m],
          ax = axisOf(st),
          far = Math.abs(facadeOf(b, m)) + 0.02;
        // дом далеко от той улицы — считать нечего
        return [-1, 1, -2, 2].every(u => {
          const c = spot(p, Math.sign(u), Math.abs(u) > 1 ? 1 : -1),
            t = m % 2 ? (st.a.z - c.z) / (st.a.z - st.b.z) : (c.x - st.a.x) / (st.b.x - st.a.x),
            rough = m % 2 ? c.x - (st.a.x + (st.b.x - st.a.x) * t) : c.z - (st.a.z + (st.b.z - st.a.z) * t);
          return Math.abs(rough) > far + 7 || ax.project(c.x, c.z, t * ax.len).side * INWARD[m] >= far;
        });
      }),
    near = (p: Box, o: House) => Math.abs(o.x - p.x) + Math.abs(o.z - p.z) < 80 && overlap(o, p) > -0.03,
    add = (k: number, p: Box, l: Look) => {
      const { style, floors, h0, hf, base, roof, tint, lit, stairs, scene } = l,
        h: House = {
          key: `${b.key}#${b.gen}:${all.length}`,
          ...{ x: p.x, z: p.z, yaw: p.yaw, w: p.w, d: p.d, floors, h0, hf, style, base, roof, tint },
          seed: Math.floor(r() * 1e6),
          ...{ lit, stairs, steps: [], signs: [], scene },
        };
      h.steps = stepsOf(h, r);
      if (h.steps.length && h.roof === 'billboard') h.roof = 'aircon';
      all.push(h);
      rows[k].houses.push(h);
      return h;
    },
    // у каждого конца стороны: место на оси, откуда свободно, и угловой дом, если он есть
    from = [0, 1, 2, 3].map(() => [0, 0]),
    held: (House | null)[][] = [0, 1, 2, 3].map(() => [null, null]);
  for (const [c, m0] of [
    [0, 3],
    [0, 1],
    [2, 1],
    [2, 3],
  ] as const) {
    const C = L.sides[c],
      M0 = L.sides[m0],
      // угловой дом смотрит на улицу поважнее, а от пустой стороны отворачивается
      flip =
        C.fill === 'none' ||
        (M0.fill !== 'none' && rank[b.streets[m0].kind] - rank[b.streets[c].kind] + (M0.back - C.back) * -0.2 + r.range(-0.6, 0.6) > 0),
      k = flip ? m0 : c,
      m = flip ? c : m0,
      e = endAt(k, m),
      em = endAt(m, k),
      sgn = e ? -1 : 1,
      M = axisOf(b.streets[m]),
      hm = Math.abs(line[m]),
      node = b.nodes[c === 0 ? (m0 === 3 ? 0 : 1) : m0 === 1 ? 2 : 3];
    let s = crossing(b, k, m, line[k], line[m]);
    from[k][e] = s;
    from[m][em] = crossing(b, m, k, line[m], line[k]);
    const S = L.sides[k];
    if (S.fill === 'none' || S.max < 99) continue;
    // у этого конца стороны пусто по раскладке
    if (S.holes.some(([p, q]) => (e ? q > 1 : p < 0))) continue;
    if (S.fill === 'loose' && !S.holes.length && L.sides[m].fill !== 'row' && r.chance(0.3)) continue;
    const look = new Chain(r, b.district, b.streets[k].mood, recent).next({ max: 17, x: node.x, z: node.z, corner: true }),
      u = -INWARD[k] === sgn ? -1 : 1;
    look.w = clamp(look.w, 7, 16);
    look.d = clamp(look.d, 8.5, 13);
    let p = place(b, k, line[k], s, sgn, look.w, look.d),
      room = false;
    // в узком остатке квартала дом меньше, а то и вовсе не помещается
    for (let n = 0; n < 13 && !room; n++) {
      if (n) p = place(b, k, line[k], s, sgn, (look.w = Math.max(5, look.w - 1)), (look.d = Math.max(4.5, look.d - 0.8)));
      // боковая стена не выходит на тротуар второй улицы
      for (let i = 0; i < 5; i++) {
        let bad = -1e9;
        for (const v of [1, 0, -1]) {
          const q = spot(p, u, v);
          bad = Math.max(bad, hm + 0.03 - M.project(q.x, q.z).side * INWARD[m]);
        }
        if (bad <= 0 && bad > -0.005) break;
        s += sgn * (bad + 0.002);
        p = place(b, k, line[k], s, sgn, look.w, look.d);
      }
      room = fits(p, k) && !all.some(o => near(p, o));
    }
    if (!room) continue;
    const h = add(k, p, look),
      back = spot(p, u, -1);
    from[k][e] = p.end;
    from[m][em] = M.project(back.x, back.z).s;
    held[k][e] = held[m][em] = h;
    yield;
  }
  for (let k = 0; k < 4; k++) {
    const { fill, max, back, holes } = L.sides[k];
    if (fill === 'none') continue;
    const ax = axisOf(b.streets[k]),
      h = line[k],
      loose = fill === 'loose',
      // слева направо: на левой стороне улицы — по ходу оси, на правой — против
      sgn = -INWARD[k],
      A = sgn > 0 ? 0 : 1,
      chain = new Chain(r, b.district, b.streets[k].mood, recent),
      stop = from[k][1 - A],
      first = held[k][A],
      last = held[k][1 - A],
      // пустые куски в метрах оси, концы — у углов квартала
      e0 = crossing(b, k, k % 2 ? 0 : 3),
      e1 = crossing(b, k, k % 2 ? 2 : 1),
      voids = holes.map(([p, q]) => [e0 + (e1 - e0) * p, e0 + (e1 - e0) * q]);
    if (first && rows[k].houses.includes(first)) chain.left = { ...first, scene: null, inset: 0 };
    let s = from[k][A],
      prev = first,
      count = 0;
    for (let guard = 0; guard < 40 && count < max; guard++) {
      ax.frame((s + stop) / 2, f);
      // дом не заходит на пустой кусок: до него — короче, начался внутри — за него
      const inside = voids.find(([p, q]) => s > p - 5 * +(sgn > 0) && s < q + 5 * +(sgn < 0));
      if (inside) {
        s = sgn > 0 ? inside[1] : inside[0];
        prev = null;
        if ((stop - s) * sgn < 5) break;
        continue;
      }
      const next = voids.map(([p, q]) => (sgn > 0 ? p : q)).filter(v => (v - s) * sgn > 0),
        end = next.length ? (sgn > 0 ? Math.min(stop, ...next) : Math.max(stop, ...next)) : stop;
      ax.frame((s + end) / 2, f);
      const all1 = (end - s) * sgn * (1 + f.k * h),
        // дома порознь: дворы, иногда целый пустой участок; первый дом может стоять у самого края
        air = max < 99 ? r.range(0.05, 0.45) * all1 : r.chance(0.3) ? r.range(12.5, 19) : r.range(3.6, 11),
        gap = loose
          ? prev || count
            ? air
            : r.range(0, 5)
          : prev && prev !== first && r.chance(D.alley)
            ? r.range(1.1, 2)
            : r.range(0.12, 0.3),
        left = all1 - gap - (loose && last && end === stop ? 3.6 : 0.15);
      if (left < (loose || end !== stop ? 6 : 2.35)) {
        if (end === stop) break;
        s = end;
        continue;
      }
      ax.frame(s, f);
      chain.dark += gap;
      const look = chain.next({
        max: left,
        x: f.x - f.tz * h,
        z: f.z + f.tx * h,
        loose,
        stop: !back,
        giant: L.loose === 'giant' && max < 99 && k % 2 > 0,
      });
      // остаток плотного ряда не должен быть уже самого узкого дома
      if (!loose && left - look.w < MIN_W + 0.4) look.w = left <= 19 || look.scene ? left : left / 2;
      const at = h + INWARD[k] * look.inset;
      let q = s + (sgn * gap) / (1 + f.k * h),
        slid = gap,
        d = look.d,
        w = look.w,
        done: Placed | null = null;
      for (let i = 0; i < 60 && d >= 3 && w >= 2.2; i++) {
        const p = place(b, k, at, q, sgn, w, d),
          hit = all.find(o => near(p, o));
        if (!hit && fits(p, k)) {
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
      // между отдельными домами обрубок не нужен: пусть будет двор
      if (loose && done && (done.w < 5 || done.d < 6)) done = null;
      if (!done && !loose) {
        // тесный клин у поворота улицы: дом поменьше
        for (d = 8; d >= 3 && !done; d -= 1)
          for (let i = 0; i < 16 && !done; i++) {
            const p = place(b, k, h, s + sgn * (0.15 + i * 0.15), sgn, Math.max(2.1, Math.min(left, 5) - i * 0.12), d);
            if (!all.some(o => near(p, o)) && fits(p, k)) done = p;
          }
        if (look.scene) {
          look.scene = null;
          look.base = 'shop';
        }
      }
      if (!done) {
        s += sgn * (loose ? 6 : 1);
        continue;
      }
      if (look.scene && blocked(b, k, done, recent)) {
        look.scene = null;
        look.base = 'shop';
        recent.undo();
      }
      prev = add(k, done, look);
      s = done.end;
      count++;
      if (guard % 2) yield;
    }
    rows[k].houses.sort((p, q) => sgn * (ax.project(p.x, p.z).s - ax.project(q.x, q.z).s));
    yield;
  }
  for (let k = 0; k < 4; k++) {
    let edge = 0;
    for (const h of rows[k].houses) edge = signsFor(h, b.district, b.streets[k].mood, r, recent.texts, edge);
    yield;
  }
  if (b.plan === 'row' && [0, 1, 2, 3].some(k => gappy(b, k))) b.plan = 'loose';
  return rows;
}
