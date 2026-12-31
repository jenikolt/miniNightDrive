// Подгонка кисти к предмету: пальцы сгибаются, пока кожа не коснётся поверхности. Предмет задан расстоянием до него.
import * as THREE from 'three';
import { CABIN } from '../core/layout';
import { DEG, vec, type Frame, type V } from './maths';
import { Skeleton, type Pose } from './skeleton';
/** Расстояние от точки предмета (его координаты) до поверхности, м; внутри — меньше нуля. */
export type Sdf = (x: number, y: number, z: number) => number;
/** Размеры предметов под пальцами, м. */
export const SIZE = { knob: 0.0245, stalk: 0.0068, brake: 0.0174, key: 0.008, dial: 0.018, tape: 0.012, mirror: 0.046 };
const { radius: R, rim: TUBE } = CABIN.wheel;
export const rimSdf =
  (fat = 0): Sdf =>
  (x, y, z) =>
    Math.hypot(Math.hypot(x, y) - R, z) - TUBE - fat;
export const ballSdf =
  (r: number, sy = 1): Sdf =>
  (x, y, z) =>
    Math.hypot(x, y / sy, z) - r;
export const capsuleSdf = (a: V, b: V, r: number): Sdf => {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z,
    l = dx * dx + dy * dy + dz * dz;
  return (x, y, z) => {
    x -= a.x;
    y -= a.y;
    z -= a.z;
    const h = Math.min(1, Math.max(0, (x * dx + y * dy + z * dz) / l));
    return Math.hypot(x - dx * h, y - dy * h, z - dz * h) - r;
  };
};
export const boxSdf =
  (hx: number, hy: number, hz: number, r = 0.002): Sdf =>
  (x, y, z) => {
    const a = Math.abs(x) - hx + r,
      b = Math.abs(y) - hy + r,
      c = Math.abs(z) - hz + r;
    return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(0, Math.max(a, b, c)) - r;
  };
/** Наименьшее расстояние точек кости до предмета; H — кисть → предмет. */
const near = (pts: Float32Array, m: THREE.Matrix4 | null, H: THREE.Matrix4, sdf: Sdf, step = 1) => {
  const e = m ? tmp.multiplyMatrices(H, m).elements : H.elements;
  let best = 1;
  for (let i = 0; i < pts.length; i += 3 * step) {
    const x = pts[i],
      y = pts[i + 1],
      z = pts[i + 2],
      d = sdf(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    if (d < best) best = d;
  }
  return best;
};
const tmp = new THREE.Matrix4();
export const palmGap = (s: Skeleton, H: THREE.Matrix4, sdf: Sdf) => near(s.palm, null, H, sdf);
export const boneGap = (s: Skeleton, f: number, i: number, H: THREE.Matrix4, sdf: Sdf) => near(s.skin[f][i], s.m[f][i], H, sdf);
export interface CloseOptions {
  gap?: number;
  /** Наибольшие сгибы суставов, градусы. */
  max?: [number, number, number];
  thumb?: boolean;
  fingers?: number[];
}
/** Сомкнуть пальцы на предмете, начиная с позы from. */
export function close(s: Skeleton, H: THREE.Matrix4, sdf: Sdf, from: Pose, o: CloseOptions = {}): Pose {
  const pose = from.slice(),
    gap = o.gap ?? 0.0006,
    max = o.max ?? [82, 98, 60];
  for (const f of o.fingers ?? [1, 2, 3, 4]) {
    const k = f * 4 + 1,
      gapFrom = (j: number) => {
        s.finger(f, pose);
        let d = 1;
        for (let i = j; i < 3; i++) d = Math.min(d, boneGap(s, f, i, H, sdf));
        return d;
      };
    for (let j = 0; j < 3; j++) {
      // концевой сустав сам не гнётся: идёт за средним
      const lim = j === 2 ? Math.min(max[2] * DEG, pose[k + 1] * 0.85 + 8 * DEG) : max[j] * DEG,
        put = (v: number) => {
          pose[k + j] = v;
          if (j === 1) pose[k + 2] = v * 0.6;
        };
      if (gapFrom(j) < gap) {
        // уже внутри: разогнуть до касания
        for (let n = 0; n < 40 && gapFrom(j) < gap; n++) put(pose[k + j] - 2 * DEG);
        continue;
      }
      let a = pose[k + j],
        b = a,
        hit = false;
      while (b < lim && !hit) {
        b = Math.min(lim, b + 5 * DEG);
        put(b);
        hit = gapFrom(j) < gap;
        if (!hit) a = b;
      }
      if (hit)
        for (let n = 0; n < 6; n++) {
          const m = (a + b) / 2;
          put(m);
          if (gapFrom(j) < gap) b = m;
          else a = m;
        }
      put(a);
    }
  }
  if (o.thumb !== false) closeThumb(s, H, sdf, pose, from, gap);
  return pose;
}
const LO = [-30, -20, -15, -20],
  HI = [78, 75, 55, 70];
/** Большой палец: подушечка и средняя фаланга ложатся на предмет, поза недалеко от исходной. */
function closeThumb(s: Skeleton, H: THREE.Matrix4, sdf: Sdf, pose: Pose, from: Pose, gap: number) {
  // слагаемые только растут: вариант хуже найденного бросаем на полпути, ответ от этого не меняется
  const cost = (top = Infinity) => {
    let e = 0;
    for (let i = 0; i < 4; i++) {
      e += ((pose[i] - from[i]) * 0.55) ** 2;
      const lo = LO[i] * DEG,
        hi = HI[i] * DEG;
      if (pose[i] < lo) e += ((lo - pose[i]) * 20) ** 2;
      if (pose[i] > hi) e += ((pose[i] - hi) * 20) ** 2;
    }
    if (e >= top) return e;
    s.finger(0, pose);
    for (let n = 2; n >= 0 && e < top; n--) {
      const d = boneGap(s, 0, n, H, sdf);
      if (d < gap) e += ((gap - d) * 4000) ** 2;
      if (n) e += ((d - gap) * (n > 1 ? 260 : 120)) ** 2;
    }
    return e;
  };
  let best = cost();
  for (let step = 12 * DEG; step > 0.4 * DEG; step *= 0.6)
    for (let i = 0; i < 8; i++) {
      const k = i >> 1,
        old = pose[k];
      pose[k] = old + (i & 1 ? -step : step);
      const c = cost(best);
      if (c < best) {
        best = c;
        i = -1;
      } else pose[k] = old;
    }
  s.finger(0, pose);
}
// ---------- Обод ----------
const X = vec(),
  Y = vec(),
  Z = vec(),
  Rr = vec(),
  T = vec(),
  AX = vec(0, 0, 1),
  M = new THREE.Matrix4(),
  AT = vec(...(CABIN.wheel.at as unknown as [number, number, number])),
  TILT = new THREE.Quaternion().setFromAxisAngle(vec(1, 0, 0), -CABIN.wheel.tilt);
/** Где в кисти проходит ось обода: у оснований пальцев. */
const CORE = vec(0.003, -0.034, -0.079);
export interface RimHold {
  /** Угол на колесе от «3 часов» против часовой, как видит водитель. */
  phi: number;
  /** Ладонь перекатывается по трубке: 0 — снаружи обода, + — на сторону водителя. */
  roll: number;
  /** Наклон пальцев вдоль обода, + к большому. */
  slant: number;
  /** Отступ ладони от трубки, м. */
  off: number;
}
/** Запястье и поворот кисти в координатах руля (ось обода = z). */
export function rimLocal(h: RimHold, out: Frame) {
  const c = Math.cos(h.phi),
    s = Math.sin(h.phi),
    ca = Math.cos(h.roll),
    sa = Math.sin(h.roll);
  Rr.set(c, s, 0);
  T.set(-s, c, 0);
  Y.copy(Rr).multiplyScalar(ca).addScaledVector(AX, sa);
  Z.copy(AX).multiplyScalar(ca).addScaledVector(Rr, -sa).multiplyScalar(Math.cos(h.slant)).addScaledVector(T, -Math.sin(h.slant));
  X.crossVectors(Y, Z);
  out.q.setFromRotationMatrix(M.makeBasis(X, Y, Z));
  out.p
    .copy(Rr)
    .multiplyScalar(R)
    .addScaledVector(X, -CORE.x)
    .addScaledVector(Y, -CORE.y + h.off)
    .addScaledVector(Z, -CORE.z);
  return out;
}
export function wheelToCabin(f: Frame) {
  f.p.applyQuaternion(TILT).add(AT);
  f.q.premultiply(TILT);
  return f;
}
export function rimFrame(h: RimHold, out: Frame) {
  return wheelToCabin(rimLocal(h, out));
}
export const WHEEL = { at: AT, q: TILT, r: R, tube: TUBE };
