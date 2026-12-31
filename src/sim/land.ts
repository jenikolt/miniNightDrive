// Открытая земля и вода: выпуклые многоугольники внутри тротуаров, по часовой сверху, первое ребро — к улице.
import type { Area, Block } from './schema';
import { axisOf, facadeOf, frame, INWARD, type Box } from './shape';
import type { Layout } from './plan';
import type { Rand } from './random';

export type Pt = { x: number; z: number };
/** Полуплоскость: внутри, где x·nx + z·nz ≥ c. */
interface Half {
  nx: number;
  nz: number;
  c: number;
}
const f = frame();
const through = (x: number, z: number, nx: number, nz: number): Half => ({ nx, nz, c: x * nx + z * nz });
export function clip(p: readonly Pt[], h: Half): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length],
      u = a.x * h.nx + a.z * h.nz - h.c,
      v = b.x * h.nx + b.z * h.nz - h.c;
    if (u >= 0) out.push(a);
    if (u >= 0 !== v >= 0) out.push({ x: a.x + ((b.x - a.x) * u) / (u - v), z: a.z + ((b.z - a.z) * u) / (u - v) });
  }
  return out;
}
export const size = (p: readonly Pt[]) => p.reduce((s, a, i) => s + a.x * p[(i + 1) % p.length].z - p[(i + 1) % p.length].x * a.z, 0) / 2;
/** Расстояние от точки до края изнутри; меньше 0 — снаружи. */
export function depthIn(p: readonly Pt[], x: number, z: number) {
  let d = 1e9;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length],
      l = Math.hypot(b.x - a.x, b.z - a.z);
    d = Math.min(d, ((b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x)) / l);
  }
  return d;
}
/** Граница вдоль стороны k на сдвиге off внутрь от линии фасадов. under — заходить под тротуар на вогнутой улице, а не отступать от него. */
function edge(b: Block, k: number, off: number, under: boolean): Half[] {
  const ax = axisOf(b.streets[k]),
    h = facadeOf(b, k) + INWARD[k] * off,
    N = 6,
    pts: (Pt & { nx: number; nz: number })[] = [];
  for (let i = 0; i <= N; i++) {
    ax.frame(5 + ((ax.len - 10) * i) / N, f);
    pts.push({ x: f.x - f.tz * h, z: f.z + f.tx * h, nx: -f.tz * INWARD[k], nz: f.tx * INWARD[k] });
  }
  const a = pts[0],
    e = pts[N],
    l = Math.hypot(e.x - a.x, e.z - a.z),
    s = INWARD[k],
    nx = (-(e.z - a.z) / l) * s,
    nz = ((e.x - a.x) / l) * s,
    dev = pts.map(p => (p.x - a.x) * nx + (p.z - a.z) * nz),
    hi = Math.max(...dev),
    lo = Math.min(...dev);
  // улица выгнута наружу: граница идёт за дугой
  if (hi < 0.1)
    return lo > -0.1
      ? [through(a.x, a.z, nx, nz)]
      : [0, 2, 4, 6].map(i => through(pts[i].x, pts[i].z, pts[i].nx, pts[i].nz)).map(h => (under ? h : { ...h, c: h.c + 0.12 }));
  const cut = through(a.x, a.z, nx, nz);
  cut.c += under ? lo : hi;
  return [cut];
}
/** Всё внутри тротуаров; deep — только полоса такой глубины у стороны front. */
export function inner(b: Block, front = 0, deep = 0, under = false): Pt[] {
  const { x, z } = b.nodes[0],
    q = 400;
  let p: Pt[] = [
    { x: x - q, z: z - q },
    { x: x + q, z: z - q },
    { x: x + q, z: z + q },
    { x: x - q, z: z + q },
  ];
  for (let k = 0; k < 4; k++) for (const h of edge(b, k, 0, under)) p = clip(p, h);
  if (deep) for (const h of edge(b, front, deep, false).slice(0, 1)) p = clip(p, { nx: -h.nx, nz: -h.nz, c: -h.c });
  return p;
}
/** Отрезать всё, что под домами: каждый раз теряя поменьше. */
function clear(p: Pt[], houses: readonly Box[], gap = 0.25): Pt[] {
  for (const h of houses) {
    const s = Math.sin(h.yaw),
      c = Math.cos(h.yaw),
      sides: Half[] = [
        through(h.x + s * (h.d / 2 + gap), h.z + c * (h.d / 2 + gap), s, c),
        through(h.x - s * (h.d / 2 + gap), h.z - c * (h.d / 2 + gap), -s, -c),
        through(h.x + c * (h.w / 2 + gap), h.z - s * (h.w / 2 + gap), c, -s),
        through(h.x - c * (h.w / 2 + gap), h.z + s * (h.w / 2 + gap), -c, s),
      ];
    // касается ли дом многоугольника
    let q = p;
    for (const e of sides) q = clip(q, { nx: -e.nx, nz: -e.nz, c: -e.c });
    if (q.length < 3 || size(q) < 0.01) continue;
    p = sides.map(e => clip(p, e)).reduce((a, e) => (size(e) > size(a) ? e : a));
  }
  return p;
}
/** Начать с ребра, обращённого к стороне front, и убрать лишние точки. */
function tidy(p: Pt[], b: Block, front: number): Pt[] {
  const q = p.filter((a, i) => {
    const e = p[(i + 1) % p.length];
    return Math.hypot(e.x - a.x, e.z - a.z) > 0.05;
  });
  axisOf(b.streets[front]).frame(axisOf(b.streets[front]).len / 2, f);
  let best = 0,
    top = -1e9;
  for (let i = 0; i < q.length; i++) {
    const a = q[i],
      e = q[(i + 1) % q.length],
      // внутренняя нормаль ребра против внутренней нормали стороны, с весом длины
      v = -(e.z - a.z) * (-f.tz * INWARD[front]) + (e.x - a.x) * (f.tx * INWARD[front]);
    if (v > top) ((top = v), (best = i));
  }
  return [...q.slice(best), ...q.slice(0, best)];
}
export function buildAreas(b: Block, L: Layout, r: Rand) {
  const put = (kind: Area['kind'], p: Pt[], front = L.front) => {
    if (p.length > 2 && size(p) > 12) b.areas.push({ kind, pts: tidy(p, b, front), seed: Math.floor(r() * 1e6) });
  };
  if (L.use === 'none') return;
  if (L.use === 'water') return put('water', inner(b, 0, 0, true));
  const back = L.sides[L.front].back;
  if (L.use === 'park') {
    // дорожка наискосок или поперёк режет поляну надвое
    const p = inner(b),
      [a, , c] = b.nodes,
      x = (a.x + c.x) / 2 + r.range(-9, 9),
      z = (a.z + c.z) / 2 + r.range(-16, 16),
      t = r.pick([0.25, -0.25, 0.6, -0.6, Math.PI / 2 + 0.12, Math.PI / 2 - 0.12]) + r.range(-0.1, 0.1),
      nx = Math.cos(t),
      nz = Math.sin(t),
      half = 1.3,
      A = through(x + nx * half, z + nz * half, nx, nz),
      B = through(x - nx * half, z - nz * half, -nx, -nz),
      flip = (h: Half): Half => ({ nx: -h.nx, nz: -h.nz, c: -h.c });
    put('grass', clip(p, A), 0);
    put('grass', clip(p, B), 2);
    // ход дорожки: первое ребро — её начало у улицы
    put('plaza', clip(clip(p, flip(A)), flip(B)), Math.abs(nx) > 0.8 ? 0 : 3);
    return;
  }
  const p = clear(inner(b, L.front, back ? Math.max(4, back - 0.3) : 0), b.houses),
    kind = ({ plaza: 'plaza', garden: 'grass', parking: 'parking', fuel: 'plaza', site: 'site', waste: 'yard' } as const)[L.use];
  put(kind, p);
}
