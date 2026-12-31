// Отрезок кривой улицы для ленты дороги. Те же формулы, что в src/sim/curve.ts: часть кубической кривой — снова кубическая кривая,
// поэтому лента от перекрёстка до перекрёстка точно ложится на ось. Черновые материалы повторяют их в шейдере, пока нет материалов художника.
import * as THREE from 'three';
import type { Street } from '../sim/schema';
import { reach } from '../sim/curve';
export interface P2 {
  x: number;
  z: number;
}
/** Точка и производная по t (не единичная). */
export function raw(s: Street, t: number, o: { x: number; z: number; dx: number; dz: number }) {
  const { a, b, axis } = s,
    l = reach(a, b),
    ax = (axis ? a.jx : a.ix) * l,
    az = (axis ? a.jz : a.iz) * l,
    bx = (axis ? b.jx : b.ix) * l,
    bz = (axis ? b.jz : b.iz) * l,
    t2 = t * t,
    t3 = t2 * t,
    h0 = 2 * t3 - 3 * t2 + 1,
    h1 = t3 - 2 * t2 + t,
    h2 = 3 * t2 - 2 * t3,
    h3 = t3 - t2,
    d0 = 6 * t2 - 6 * t,
    d1 = 3 * t2 - 4 * t + 1,
    d3 = 3 * t2 - 2 * t;
  o.x = h0 * a.x + h1 * ax + h2 * b.x + h3 * bx;
  o.z = h0 * a.z + h1 * az + h2 * b.z + h3 * bz;
  o.dx = d0 * (a.x - b.x) + d1 * ax + d3 * bx;
  o.dz = d0 * (a.z - b.z) + d1 * az + d3 * bz;
  return o;
}
const r = { x: 0, z: 0, dx: 0, dz: 0 };
/** t точки, до которой от конца (0 или 1) пройти m метров по оси. */
export function tAt(s: Street, end: 0 | 1, m: number) {
  let t: number = end;
  const n = 6,
    sign = end ? -1 : 1;
  for (let i = 0; i < n; i++) {
    raw(s, t, r);
    const h = (sign * m) / n / (Math.hypot(r.dx, r.dz) || 1);
    raw(s, t + h / 2, r);
    t += (sign * m) / n / (Math.hypot(r.dx, r.dz) || 1);
  }
  return t;
}
/** Отрезок улицы от t0 до t1; t0 > t1 — в обратную сторону. Направо от хода — положительный сдвиг. */
export class Cut {
  ax = 0;
  az = 0;
  bx = 0;
  bz = 0;
  tax = 0;
  taz = 0;
  tbx = 0;
  tbz = 0;
  len = 0;
  s!: Street;
  t0 = 0;
  t1 = 1;
  set(s: Street, t0: number, t1: number) {
    const k = t1 - t0;
    this.s = s;
    this.t0 = t0;
    this.t1 = t1;
    raw(s, t0, r);
    this.ax = r.x;
    this.az = r.z;
    this.tax = r.dx * k;
    this.taz = r.dz * k;
    raw(s, (t0 + t1) / 2, r);
    const mid = Math.hypot(r.dx, r.dz) * Math.abs(k);
    raw(s, t1, r);
    this.bx = r.x;
    this.bz = r.z;
    this.tbx = r.dx * k;
    this.tbz = r.dz * k;
    this.len = (Math.hypot(this.tax, this.taz) + 4 * mid + Math.hypot(this.tbx, this.tbz)) / 6;
    return this;
  }
  /** Точка на отрезке, u 0..1, со сдвигом вправо. */
  at(u: number, side: number, o: P2) {
    const k = this.t1 - this.t0;
    raw(this.s, this.t0 + k * u, r);
    const n = (Math.hypot(r.dx, r.dz) || 1) * Math.sign(k);
    o.x = r.x - (r.dz / n) * side;
    o.z = r.z + (r.dx / n) * side;
    return o;
  }
}
/** Пересечение прямых: точка p + направление u, точка q + направление v. Почти параллельны — середина. */
export function cross(p: P2, ux: number, uz: number, q: P2, vx: number, vz: number, o: P2) {
  const d = ux * vz - uz * vx;
  if (Math.abs(d) < 0.12) {
    o.x = (p.x + q.x) / 2;
    o.z = (p.z + q.z) / 2;
    return o;
  }
  const k = ((q.x - p.x) * vz - (q.z - p.z) * vx) / d;
  o.x = p.x + ux * k;
  o.z = p.z + uz * k;
  return o;
}
export const BEND = /* glsl */ `
attribute vec4 aEnds;
attribute vec4 aTan;
attribute vec4 aRoad;
void nightBend(inout vec3 p, inout vec3 n) {
  if (aRoad.z > 2.5) return;
  float t = p.z, t2 = t * t, t3 = t2 * t, side = p.x * aRoad.x + aRoad.y;
  vec2 c = (2.0 * t3 - 3.0 * t2 + 1.0) * aEnds.xy + (t3 - 2.0 * t2 + t) * aTan.xy + (3.0 * t2 - 2.0 * t3) * aEnds.zw + (t3 - t2) * aTan.zw,
    d = normalize((6.0 * t2 - 6.0 * t) * (aEnds.xy - aEnds.zw) + (3.0 * t2 - 4.0 * t + 1.0) * aTan.xy + (3.0 * t2 - 2.0 * t) * aTan.zw),
    r = vec2(-d.y, d.x);
  p = vec3(c.x + r.x * side, p.y, c.y + r.y * side);
  n = normalize(vec3(r.x * n.x + d.x * n.z, n.y, r.y * n.x + d.y * n.z));
}
`;
/** Настоящий материал художника или серый черновик с изгибом. */
export function roadMat(m: THREE.Material): THREE.Material {
  if (
    !(m as THREE.MeshLambertMaterial).isMeshLambertMaterial ||
    m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ||
    m.userData.bend
  )
    return m;
  const c = (m as THREE.MeshLambertMaterial).clone();
  c.color.set(m.name === 'road' ? 0x24232b : m.name === 'curb' ? 0x6a6770 : 0x3c3a42);
  c.onBeforeCompile = s => {
    s.vertexShader =
      BEND +
      s.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal, bent = position;\nnightBend(bent, objectNormal);')
        .replace('#include <begin_vertex>', 'vec3 transformed = bent;');
  };
  c.customProgramCacheKey = () => 'draft-bend';
  return c;
}
