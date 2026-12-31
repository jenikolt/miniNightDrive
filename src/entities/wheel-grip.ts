// Хват обода в любом месте круга. Для каждого угла заранее подобраны удобный наклон кисти и сгибы пальцев.
// Всё для правой руки; левая — её отражение относительно середины руля.
import * as THREE from 'three';
import { CABIN } from '../core/layout';
import { DEG, frame, sstep, vec, type Frame, type V } from './maths';
import { close, palmGap, rimLocal, rimSdf, wheelToCabin } from './grips';
import { POSES, Skeleton, pose20, type Pose } from './skeleton';
export const ARM = { upper: CABIN.shoulder.upper, fore: CABIN.shoulder.fore };
const SHOULDER = vec(...(CABIN.shoulder.right as unknown as [number, number, number])),
  REACH = (ARM.upper + ARM.fore) * 0.965,
  D = vec(),
  U = vec();
/** Локоть по плечу, запястью и направлению, куда он смотрит. shoulder сдвигается, если рука не достаёт. */
export function solveElbow(shoulder: V, wrist: V, pole: V, elbow: V) {
  D.copy(wrist).sub(shoulder);
  let l = D.length();
  if (l > REACH) {
    shoulder.copy(wrist).addScaledVector(D, -REACH / l);
    D.multiplyScalar(REACH / l);
    l = REACH;
  }
  D.multiplyScalar(1 / l);
  const { upper: a, fore: b } = ARM,
    x = (a * a - b * b + l * l) / (2 * l),
    h = Math.sqrt(Math.max(0, a * a - x * x));
  U.copy(pole).addScaledVector(D, -pole.dot(D)).normalize();
  return elbow.copy(shoulder).addScaledVector(D, x).addScaledVector(U, h);
}
/** Куда смотрит локоть у руки на руле: вниз и в сторону; наверху обода — поднимается. */
export const rimPole = (phi: number, out: V) => {
  const up = sstep(60 * DEG, 150 * DEG, phi);
  return out.set(0.75 + up * 0.2, -0.75 + up * 0.35, 0.1);
};
const LO = -110,
  HI = 180,
  STEP = 10,
  N = (HI - LO) / STEP + 1;
export class WheelGrip {
  roll = new Float32Array(N);
  slant = new Float32Array(N);
  private off = new Float32Array(N);
  private tight: Pose[] = [];
  private loose: Pose[] = [];
  /** Наибольший излом запястья на угле, для настройки: сгиб и отклонение, градусы. */
  bend: [number, number][] = [];
  constructor(s: Skeleton) {
    this.comfort();
    this.fit(s);
  }
  private comfort() {
    const f = frame(),
      e = vec(),
      sh = vec(),
      p = vec(),
      q = new THREE.Quaternion();
    for (let i = 0; i < N; i++) {
      const phi = (LO + i * STEP) * DEG;
      let best = 1e9;
      for (let a = -30; a <= 85; a += 5)
        for (let b = -20; b <= 35; b += 5) {
          rimLocal({ phi, roll: a * DEG, slant: b * DEG, off: 0 }, f);
          wheelToCabin(f);
          solveElbow(sh.copy(SHOULDER), f.p, rimPole(phi, p), e);
          p.copy(e).sub(f.p).normalize().applyQuaternion(q.copy(f.q).invert());
          const flex = Math.atan2(p.y, p.z),
            dev = Math.atan2(p.x, p.z),
            c = (flex + 0.15) ** 2 + 2.6 * dev ** 2 + 0.25 * ((a - 30) * DEG) ** 2 + 0.6 * ((b - 10) * DEG) ** 2;
          if (c < best) {
            best = c;
            this.roll[i] = a * DEG;
            this.slant[i] = b * DEG;
            this.bend[i] = [Math.round(flex / DEG), Math.round(dev / DEG)];
          }
        }
    }
    for (const a of [this.roll, this.slant])
      for (let n = 0; n < 6; n++) {
        const c = a.slice();
        for (let i = 0; i < N; i++) a[i] = (c[Math.max(0, i - 1)] + 2 * c[i] + c[Math.min(N - 1, i + 1)]) / 4;
      }
  }
  private fit(s: Skeleton) {
    const f = frame(),
      H = new THREE.Matrix4(),
      one = vec(1, 1, 1),
      start = pose20([2, 34, 10, 16], [1, 24, 30, 12], [0, 24, 30, 12], [-1, 24, 30, 12], [-2, 24, 30, 12]);
    for (let i = 0; i < N; i++) {
      const h = { phi: (LO + i * STEP) * DEG, roll: this.roll[i], slant: this.slant[i], off: 0 },
        rim = rimSdf();
      const place = () => {
        rimLocal(h, f);
        H.compose(f.p, f.q, one);
      };
      // ладонь — вплотную к трубке
      let a = -0.012,
        b = 0.02;
      for (let n = 0; n < 9; n++) {
        h.off = (a + b) / 2;
        place();
        if (palmGap(s, H, rim) < 0.0006) a = h.off;
        else b = h.off;
      }
      this.off[i] = h.off = b;
      place();
      this.tight.push(close(s, H, rim, i ? relax(this.tight[i - 1], start) : start));
      this.loose.push(close(s, H, rimSdf(0.0055), relax(this.tight[i], start), { gap: 0.0002 }));
    }
  }
  /** Рамка запястья в салоне на мировом угле phi; lift — отрыв от обода наружу, tilt — покачивание. */
  frame(phi: number, out: Frame, lift = 0, tilt = 0) {
    const [i, k] = at(phi);
    H1.phi = phi;
    H1.roll = this.roll[i] + (this.roll[i + 1] - this.roll[i]) * k + tilt;
    H1.slant = this.slant[i] + (this.slant[i + 1] - this.slant[i]) * k;
    H1.off = this.off[i] + (this.off[i + 1] - this.off[i]) * k + lift;
    return wheelToCabin(rimLocal(H1, out));
  }
  /** Пальцы на ободе: loose 0 — держит, 1 — обод скользит внутри. */
  pose(phi: number, loose: number, out: Pose) {
    const [i, k] = at(phi),
      a = this.tight[i],
      b = this.tight[i + 1],
      c = this.loose[i],
      d = this.loose[i + 1];
    for (let j = 0; j < 20; j++) {
      const t = a[j] + (b[j] - a[j]) * k;
      out[j] = t + (c[j] + (d[j] - c[j]) * k - t) * loose;
    }
    return out;
  }
}
const H1 = { phi: 0, roll: 0, slant: 0, off: 0 },
  IK: [number, number] = [0, 0];
const at = (phi: number) => {
  const x = Math.min(N - 1.001, Math.max(0, (phi / DEG - LO) / STEP));
  IK[0] = Math.floor(x);
  IK[1] = x - IK[0];
  return IK;
};
/** Разжать позу к начальной: пальцы снова ищут касание. */
const relax = (p: Pose, to: Pose) => p.map((v, i) => (i < 4 ? v : Math.min(v, to[i])));
export { POSES };
