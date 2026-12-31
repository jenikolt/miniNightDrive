// Кривая улицы: кубический Эрмит. Её же повторяют шейдеры дороги, поэтому формулы менять только вместе с src/world.
import type { CityNode, Street } from './schema';
export interface At {
  x: number;
  z: number;
  /** Единичная касательная в сторону b. */
  tx: number;
  tz: number;
}
/** Длина касательных: расстояние между концами. */
export const reach = (a: CityNode, b: CityNode) => Math.hypot(b.x - a.x, b.z - a.z);
/** Точка на оси улицы, t 0..1; side — сдвиг вправо от направления a→b, м. */
export function streetAt(s: Street, t: number, side = 0, out: At = { x: 0, z: 0, tx: 0, tz: 0 }): At {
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
    d3 = 3 * t2 - 2 * t,
    dx = d0 * (a.x - b.x) + d1 * ax + d3 * bx,
    dz = d0 * (a.z - b.z) + d1 * az + d3 * bz,
    n = Math.hypot(dx, dz) || 1;
  out.tx = dx / n;
  out.tz = dz / n;
  // вправо от (tx, tz) при взгляде сверху с осью z к зрителю: (−tz, tx)
  out.x = h0 * a.x + h1 * ax + h2 * b.x + h3 * bx - out.tz * side;
  out.z = h0 * a.z + h1 * az + h2 * b.z + h3 * bz + out.tx * side;
  return out;
}
/** Курс машины по направлению движения. */
export const yawOf = (tx: number, tz: number) => Math.atan2(-tx, -tz);
