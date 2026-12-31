// Пальцы не проходят сквозь обод и набалдашник: каждый кадр сгиб останавливается там, где кожа встретила предмет.
// Доля сгиба k помнится от кадра к кадру: палец закрывается от прямого до касания и не перескакивает на другую сторону трубки.
import * as THREE from 'three';
import { CABIN } from '../core/layout';
import { knobAt, type Controls } from './controls';
import { SIZE, WHEEL, ballSdf, boneGap, palmGap, rimSdf, type Sdf } from './grips';
import { Spring, vec, type Frame } from './maths';
import { pose20, type Pose, type Skeleton } from './skeleton';
const FREE = pose20([0, -16, 0, 0], [0, -8, 4, 2]),
  GAP = 0.0002,
  RIM = rimSdf(),
  KNOB = ballSdf(SIZE.knob, 1.2),
  ONE = vec(1, 1, 1),
  UN = new THREE.Matrix4().compose(WHEEL.at, WHEEL.q, ONE).invert(),
  MID = CABIN.wheel.at[0] * 2;
/** Шары вдоль кисти и предплечья: грубая форма для расхождения рук. */
export interface Ball {
  x: number;
  y: number;
  z: number;
  r: number;
}
export type Balls = Ball[];
const SHAPE: [number, number, number, number][] = [
  [0, 0, 0, 0.03],
  [0.004, -0.002, -0.05, 0.037],
  [0.004, -0.004, -0.088, 0.04],
  [0.004, -0.05, -0.1, 0.034],
  [-0.045, -0.02, -0.06, 0.02],
];
export const balls = (): Balls => [...SHAPE.map(s => ({ x: 0, y: 0, z: 0, r: s[3] })), { x: 0, y: 0, z: 0, r: 0.043 }, { x: 0, y: 0, z: 0, r: 0.05 }];
const BP = vec();
export function shape(out: Balls, f: Frame, elbow: { x: number; y: number; z: number }) {
  SHAPE.forEach((s, i) => {
    BP.set(s[0], s[1], s[2]).applyQuaternion(f.q).add(f.p);
    out[i].x = BP.x;
    out[i].y = BP.y;
    out[i].z = BP.z;
  });
  for (let i = 0; i < 2; i++) {
    const k = i ? 0.62 : 0.32,
      o = out[SHAPE.length + i];
    o.x = f.p.x + (elbow.x - f.p.x) * k;
    o.y = f.p.y + (elbow.y - f.p.y) * k;
    o.z = f.p.z + (elbow.z - f.p.z) * k;
  }
}
/** Плавное max(0, x). */
const soft = (x: number, w: number) => (x > 4 * w ? x : x < -4 * w ? 0 : w * Math.log(1 + Math.exp(x / w)));
/** К водителю вдоль оси руля. */
const AXLE = vec(0, 0, 1).applyQuaternion(WHEEL.q);
export class Touch {
  /** Доля сгиба каждого пальца: 0 прямой, 1 как задумано. */
  k = new Float32Array(5).fill(1);
  private H = [new THREE.Matrix4(), new THREE.Matrix4()];
  private on = [false, false];
  private p = vec();
  private d = vec();
  private off = [new Spring(28), new Spring(28), new Spring(28)];
  private t: Pose = new Float32Array(20);
  constructor(
    private s: Skeleton,
    private side: 1 | -1,
    private c: Controls,
  ) {}
  /** Насколько отвести кисть в полёте, чтобы ладонь прошла мимо обода, а рука — над другой рукой. Считает по кадру без отвода. */
  clear(cur: Frame, share: number, mine: Balls, other: Balls | null, dt: number, room: number) {
    const { H, p, d } = this;
    d.set(0, 0, 0);
    if (share > 0.001) {
      H[0].compose(cur.p, cur.q, ONE).premultiply(UN);
      p.set(0, -0.012, -0.065).applyMatrix4(H[0]);
      const l = Math.hypot(p.x, p.y) || 1e-6,
        k = 1 - WHEEL.r / l,
        P = palmGap(this.s, H[0], RIM);
      let g = P;
      // прямые пальцы тоже должны сойти с трубки
      for (let f = 1; f < 5; f++) for (let i = 0; i < 3; i++) g = Math.min(g, boneGap(this.s, f, i, H[0], RIM));
      // от оси трубки к ладони
      d.set(p.x * k, p.y * k, p.z)
        .normalize()
        .applyQuaternion(WHEEL.q)
        .multiplyScalar(soft(room - g, 0.001 + room * 0.7) * share);
      if (other) {
        let up = 0;
        for (let i = 0; i < mine.length; i++)
          for (let j = 0; j < other.length; j++) {
            const a = mine[i],
              b = other[j],
              x = a.x - (MID - b.x),
              y = a.y - b.y,
              z = a.z - b.z,
              R = a.r + b.r + 0.014,
              n = x * AXLE.x + y * AXLE.y + z * AXLE.z,
              q = R * R - (x * x + y * y + z * z) + n * n;
            if (q > 0) up = Math.max(up, Math.sqrt(q) - n);
          }
        d.addScaledVector(AXLE, Math.min(0.12, up) * share);
      }
    }
    for (let i = 0; i < 3; i++) d.setComponent(i, this.off[i].step(d.getComponent(i), dt));
    cur.p.add(d);
  }
  private put(f: number, k: number, pose: Pose) {
    const { t } = this,
      i = f * 4;
    t[i] = pose[i];
    for (let j = 1; j < 4; j++) {
      const free = Math.min(pose[i + j], FREE[i + j]);
      t[i + j] = free + (pose[i + j] - free) * k;
    }
    this.s.finger(f, t);
  }
  /** Наименьший зазор пальца f при доле k. */
  private gap(f: number, k: number, pose: Pose) {
    this.put(f, k, pose);
    let d = 1;
    for (let n = 0; n < 2; n++) {
      if (!this.on[n]) continue;
      const sdf: Sdf = n ? KNOB : RIM;
      for (let b = 0; b < 3; b++) d = Math.min(d, boneGap(this.s, f, b, this.H[n], sdf));
    }
    return d;
  }
  /** Поправить позу на месте. Скелет остаётся в этой позе. */
  step(cur: Frame, pose: Pose, dt: number) {
    const { H, on, p, k } = this;
    // обод: координаты руля; далеко — не считаем
    H[0].compose(cur.p, cur.q, ONE).premultiply(UN);
    p.setFromMatrixPosition(H[0]);
    on[0] = Math.hypot(Math.hypot(p.x, p.y) - WHEEL.r, p.z) < 0.24;
    knobAt(this.c.now, p);
    if (this.side < 0) p.x = MID - p.x;
    p.y -= 0.0075;
    on[1] = p.distanceTo(cur.p) < 0.24;
    if (on[1]) {
      H[1].compose(cur.p, cur.q, ONE);
      const e = H[1].elements;
      e[12] -= p.x;
      e[13] -= p.y;
      e[14] -= p.z;
    }
    for (let f = 0; f < 5; f++) {
      const to = Math.min(1, k[f] + dt * 9);
      if ((on[0] || on[1]) && this.gap(f, to, pose) < GAP) {
        // уже внутри — разогнуть; иначе остановиться у касания между прежним и новым
        let a = k[f],
          b = to,
          n = 0;
        while (a > 0 && this.gap(f, a, pose) < GAP && n++ < 14) {
          b = a;
          a = Math.max(0, a - 0.075);
        }
        for (n = 0; n < 5; n++) {
          const m = (a + b) / 2;
          if (this.gap(f, m, pose) < GAP) b = m;
          else a = m;
        }
        k[f] = a;
      } else k[f] = to;
      this.put(f, k[f], pose);
    }
    for (let i = 0; i < 20; i++) pose[i] = this.t[i];
  }
}
