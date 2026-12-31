// Мелкая математика рук: рамки, кривая без рывка, повороты через вектор. Ничего не создаёт на ходу.
import * as THREE from 'three';
export type V = THREE.Vector3;
export type Q = THREE.Quaternion;
/** Положение и поворот: запястье, предмет. */
export interface Frame {
  p: V;
  q: Q;
}
export const frame = (): Frame => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() });
export const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const DEG = Math.PI / 180;
export const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Кривая с наименьшим рывком 0→1. */
export const minjerk = (s: number) => (s <= 0 ? 0 : s >= 1 ? 1 : s * s * s * (10 + s * (-15 + 6 * s)));
/** Горб с нулевыми скоростью и ускорением на концах: ранний и поздний. Вершина 1. Ранний круче в начале: рука сперва отрывается, потом едет. */
export const humpOut = (s: number) => (s <= 0 || s >= 1 ? 0 : (s ** 2.5 * (1 - s) ** 4) / 0.01316);
export const humpIn = (s: number) => (s <= 0 || s >= 1 ? 0 : (s ** 4 * (1 - s) ** 3) / 0.00839);
const Q1 = new THREE.Quaternion();
/** Вектор поворота (ось × угол) из кватерниона, кратчайший. */
export function qlog(q: Q, out: V) {
  const s = q.w < 0 ? -1 : 1,
    l = Math.hypot(q.x, q.y, q.z);
  if (l < 1e-9) return out.set(q.x * 2 * s, q.y * 2 * s, q.z * 2 * s);
  const a = (2 * Math.atan2(l, q.w * s)) / l;
  return out.set(q.x * a * s, q.y * a * s, q.z * a * s);
}
export function qexp(v: V, out: Q) {
  const a = Math.hypot(v.x, v.y, v.z),
    k = a < 1e-9 ? 0.5 : Math.sin(a / 2) / a;
  return out.set(v.x * k, v.y * k, v.z * k, Math.cos(a / 2));
}
/** ρ: a = exp(ρ)·b. */
export const qdiff = (a: Q, b: Q, out: V) => qlog(Q1.copy(b).invert().premultiply(a), out);
/** Число, идущее к нулю за время T из любого начального движения без скачка скорости и ускорения (многочлен 5-й степени). */
export class Fade {
  x0 = 0;
  c1 = 0;
  c2 = 0;
  c3 = 0;
  c4 = 0;
  c5 = 0;
  set(x: number, v: number, a: number, T: number) {
    v *= T;
    a *= T * T;
    this.x0 = x;
    this.c1 = v;
    this.c2 = a / 2;
    this.c3 = -(20 * x + 12 * v + 3 * a) / 2;
    this.c4 = (30 * x + 16 * v + 3 * a) / 2;
    this.c5 = -(12 * x + 6 * v + a) / 2;
  }
  at(s: number) {
    return s >= 1 ? 0 : this.x0 + s * (this.c1 + s * (this.c2 + s * (this.c3 + s * (this.c4 + s * this.c5))));
  }
  acc(s: number, T: number) {
    return s >= 1 ? 0 : (2 * this.c2 + s * (6 * this.c3 + s * (12 * this.c4 + s * 20 * this.c5))) / (T * T);
  }
}
/** Пружина с критическим затуханием: x догоняет цель без перелёта. */
export class Spring {
  x = 0;
  v = 0;
  constructor(public w: number) {}
  step(to: number, dt: number) {
    const e = Math.exp(-this.w * dt),
      d = this.x - to,
      t = (this.v + this.w * d) * dt;
    this.v = (this.v - this.w * t) * e;
    return (this.x = to + (d + t) * e);
  }
}
