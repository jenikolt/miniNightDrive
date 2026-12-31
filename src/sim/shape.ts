// Геометрия улиц и домов: длина по дуге, кривизна, углы кварталов, пересечение прямоугольников.
import type { Block, House, Street, StreetKind } from './schema';
import { ROAD } from '../core/layout';
import { reach } from './curve';
import { clamp } from './random';

export interface Frame {
  x: number;
  z: number;
  tx: number;
  tz: number;
  /** Кривизна оси, 1/м, + влево по ходу a→b. */
  k: number;
}
export const frame = (): Frame => ({ x: 0, z: 0, tx: 0, tz: -1, k: 0 });
const N = 24;
/** Коэффициенты кривой (степени t) и таблица длины. */
export class Axis {
  len: number;
  private cx: number[];
  private cz: number[];
  private at = new Float64Array(N + 1);
  constructor(s: Pick<Street, 'a' | 'b' | 'axis'>) {
    const { a, b, axis } = s,
      l = reach(a, b),
      m = (p: number, q: number, u: number, v: number) => [p, u, 3 * (q - p) - 2 * u - v, 2 * (p - q) + u + v];
    this.cx = m(a.x, b.x, (axis ? a.jx : a.ix) * l, (axis ? b.jx : b.ix) * l);
    this.cz = m(a.z, b.z, (axis ? a.jz : a.iz) * l, (axis ? b.jz : b.iz) * l);
    for (let i = 0; i < N; i++) {
      const t = i / N,
        h = 1 / N;
      this.at[i + 1] = this.at[i] + ((this.speed(t) + 4 * this.speed(t + h / 2) + this.speed(t + h)) * h) / 6;
    }
    this.len = this.at[N];
  }
  private speed(t: number) {
    const x = this.cx,
      z = this.cz;
    return Math.hypot(x[1] + t * (2 * x[2] + 3 * t * x[3]), z[1] + t * (2 * z[2] + 3 * t * z[3]));
  }
  /** Доля t по длине от a. */
  t(s: number) {
    const v = clamp(s, 0, this.len);
    let i = Math.min(N - 1, Math.floor((v / this.len) * N));
    while (i > 0 && this.at[i] > v) i--;
    while (i < N - 1 && this.at[i + 1] < v) i++;
    return (i + (v - this.at[i]) / (this.at[i + 1] - this.at[i])) / N;
  }
  /** Точка оси на расстоянии s от a; за концами — по касательной. */
  frame(s: number, out: Frame): Frame {
    const t = this.t(s),
      { cx: x, cz: z } = this,
      dx = x[1] + t * (2 * x[2] + 3 * t * x[3]),
      dz = z[1] + t * (2 * z[2] + 3 * t * z[3]),
      ex = 2 * x[2] + 6 * t * x[3],
      ez = 2 * z[2] + 6 * t * z[3],
      n = Math.hypot(dx, dz),
      over = s < 0 ? s : s > this.len ? s - this.len : 0;
    out.tx = dx / n;
    out.tz = dz / n;
    out.x = x[0] + t * (x[1] + t * (x[2] + t * x[3])) + out.tx * over;
    out.z = z[0] + t * (z[1] + t * (z[2] + t * z[3])) + out.tz * over;
    out.k = (ex * dz - ez * dx) / (n * n * n);
    return out;
  }
  /** Ближайшее место на оси: s и сдвиг вправо от хода a→b. */
  project(x: number, z: number, guess = this.len / 2, f = frame()): { s: number; side: number } {
    let s = guess;
    for (let i = 0; i < 8; i++) {
      this.frame(s, f);
      const along = (x - f.x) * f.tx + (z - f.z) * f.tz,
        left = (x - f.x) * f.tz - (z - f.z) * f.tx,
        ds = along / Math.max(0.3, 1 - f.k * left);
      s = clamp(s + ds, -40, this.len + 40);
      if (Math.abs(ds) < 1e-5) break;
    }
    this.frame(s, f);
    return { s, side: -(x - f.x) * f.tz + (z - f.z) * f.tx };
  }
}
const axes = new WeakMap<Street, Axis>();
export function axisOf(s: Street): Axis {
  let a = axes.get(s);
  if (!a) axes.set(s, (a = new Axis(s)));
  return a;
}
/** Радиус закругления бордюра на углу двух улиц: в переулках тротуар узкий, дуга меньше. */
export const cornerOf = (a: StreetKind, b: StreetKind) => (a === 'lane' ? (b === 'lane' ? 3.5 : 5) : b === 'lane' ? 5 : ROAD.corner);
/** Квартал справа (+1) или слева (−1) от хода a→b своей стороны k. */
export const INWARD = [-1, -1, 1, 1] as const;
/** Край фасадов стороны k: сдвиг вправо от оси. */
export const facadeOf = (b: Pick<Block, 'streets'>, k: number) => INWARD[k] * (b.streets[k].road / 2 + b.streets[k].walk);
/** Соседние стороны у концов a и b стороны k. */
export const ENDS = [
  [3, 1],
  [0, 2],
  [3, 1],
  [0, 2],
] as const;
/** От перекрёстка до конца закругления вдоль стороны k у конца e (0 — a, 1 — b). */
export function mouthOf(b: Pick<Block, 'streets'>, k: number, e: 0 | 1) {
  const o = b.streets[ENDS[k][e]];
  return o.road / 2 + cornerOf(b.streets[k].kind, o.kind);
}
export type Box = Pick<House, 'x' | 'z' | 'yaw' | 'w' | 'd'>;
/** Глубина наложения двух повёрнутых прямоугольников, м; ≤ 0 — не касаются. */
export function overlap(a: Box, b: Box): number {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    ca = Math.cos(a.yaw),
    sa = Math.sin(a.yaw),
    cb = Math.cos(b.yaw),
    sb = Math.sin(b.yaw),
    c = Math.abs(ca * cb + sa * sb),
    s = Math.abs(sa * cb - ca * sb);
  return Math.min(
    a.w / 2 + (b.w * c + b.d * s) / 2 - Math.abs(dx * ca - dz * sa),
    a.d / 2 + (b.w * s + b.d * c) / 2 - Math.abs(dx * sa + dz * ca),
    b.w / 2 + (a.w * c + a.d * s) / 2 - Math.abs(dx * cb - dz * sb),
    b.d / 2 + (a.w * s + a.d * c) / 2 - Math.abs(dx * sb + dz * cb),
  );
}
