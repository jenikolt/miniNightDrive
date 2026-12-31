// Кисть: суставы, позы пальцев, точки кожи. Всё в пространстве кисти: запястье в нуле, пальцы −z, ладонь −y, большой палец у −x.
// Левая рука считается как правая в отражённом пространстве, поэтому здесь только правая.
import * as THREE from 'three';
import { DEG, vec, type V } from './maths';
export const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;
/** 20 чисел, радианы: у пальцев [разведение, три сгиба от прямой]; у большого [в сторону, к ладони, два сгиба от исходной позы]. */
export type Pose = Float32Array;
const D: Record<string, [V, number[], number, number[], number[]]> = {
  // пястный сустав, длины, разведение °, сгибы исходной позы °, радиусы — как в tools/blender hand.py
  index: [vec(-0.0275, 0.0035, -0.084), [0.042, 0.0255, 0.0195], 7, [10, 20, 11], [0.0104, 0.0093, 0.0084, 0.0071]],
  middle: [vec(-0.0055, 0.0065, -0.0885), [0.046, 0.029, 0.0205], 1.5, [13, 23, 12], [0.0106, 0.0095, 0.0086, 0.0073]],
  ring: [vec(0.0155, 0.004, -0.0835), [0.042, 0.0265, 0.02], -5, [16, 26, 13], [0.0101, 0.009, 0.0081, 0.0069]],
  pinky: [vec(0.034, -0.002, -0.0735), [0.033, 0.0205, 0.0175], -13, [17, 26, 13], [0.009, 0.0079, 0.0071, 0.006]],
};
/** Точки суставов донора: [палец][0..3], последняя — кончик. */
export function defaultJoints(): V[][] {
  const out: V[][] = [];
  const t = [vec(-0.0165, -0.0065, -0.02)];
  for (const [d, l] of [
    [vec(-0.66, -0.24, -0.72), 0.044],
    [vec(-0.4, -0.2, -0.9), 0.0325],
    [vec(-0.2, -0.2, -0.96), 0.0215],
  ] as [V, number][])
    t.push(t[t.length - 1].clone().addScaledVector(d.normalize(), l));
  out.push(t);
  for (const n of FINGERS.slice(1)) {
    const [m, L, sp, fl] = D[n],
      a = sp * DEG,
      p = [m.clone()];
    let s = 0;
    L.forEach((l, i) => {
      s += fl[i] * DEG;
      p.push(p[i].clone().add(vec(-Math.sin(a) * Math.cos(s) * l, -Math.sin(s) * l, -Math.cos(a) * Math.cos(s) * l)));
    });
    out.push(p);
  }
  return out;
}
export const RADII = [[0.0145, 0.0118, 0.0106, 0.0083], D.index[4], D.middle[4], D.ring[4], D.pinky[4]];
const PALM = vec(0, -1, 0),
  THUMB_IN = vec(0.62, -0.72, -0.1).normalize(),
  UP = vec(0, 1, 0),
  FWD = vec(0, 0, 1);
export class Skeleton {
  /** Кожа по костям в исходной позе: [палец][фаланга] → xyz подряд; palm — пясть. */
  skin: Float32Array[][] = [];
  palm = new Float32Array(0);
  /** Итог последней позы: преобразование каждой кости из исходного положения (пространство кисти) и точки. */
  m: THREE.Matrix4[][] = [];
  pts: V[][] = [];
  private flexAxis: V[][] = [];
  private bind: number[][] = [];
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private v = vec();
  constructor(public joints = defaultJoints()) {
    joints.forEach((p, f) => {
      this.m.push([new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()]);
      this.pts.push(p.map(q => q.clone()));
      this.skin.push([new Float32Array(0), new Float32Array(0), new Float32Array(0)]);
      const ax: V[] = [],
        b: number[] = [];
      let prev = 0;
      for (let i = 0; i < 3; i++) {
        const d = p[i + 1].clone().sub(p[i]).normalize();
        if (f) {
          const flat = vec(p[3].x - p[0].x, 0, p[3].z - p[0].z).normalize();
          ax.push(flat.clone().cross(PALM).normalize());
          const s = Math.atan2(-d.y, d.x * flat.x + d.z * flat.z);
          b.push(s - prev);
          prev = s;
        } else {
          const n = THUMB_IN.clone().addScaledVector(d, -THUMB_IN.dot(d)).normalize();
          ax.push(d.clone().cross(n).normalize());
          b.push(0);
        }
      }
      this.flexAxis.push(ax);
      this.bind.push(b);
    });
  }
  /** Поставить один палец; k — номер первого числа позы. */
  finger(f: number, pose: Pose) {
    const k = f * 4,
      J = this.joints[f],
      ax = this.flexAxis[f],
      b = this.bind[f],
      M = this.m[f],
      P = this.pts[f],
      { q, q2, v } = this;
    // первый сустав: разведение, затем сгиб
    if (f) {
      q.setFromAxisAngle(UP, pose[k]);
      q.multiply(q2.setFromAxisAngle(ax[0], pose[k + 1] - b[0]));
    } else {
      q.setFromAxisAngle(UP, pose[0]);
      q.multiply(q2.setFromAxisAngle(FWD, pose[1]));
    }
    P[0].copy(J[0]);
    for (let i = 0; i < 3; i++) {
      if (i) q.multiply(q2.setFromAxisAngle(ax[i], pose[k + 1 + i] - b[i]));
      // точка X исходной позы → P[i] + q·(X − J[i])
      M[i].makeRotationFromQuaternion(q);
      v.copy(J[i]).applyQuaternion(q);
      M[i].setPosition(P[i].x - v.x, P[i].y - v.y, P[i].z - v.z);
      P[i + 1].copy(J[i + 1]).applyMatrix4(M[i]);
    }
  }
  set(pose: Pose) {
    for (let f = 0; f < 5; f++) this.finger(f, pose);
  }
  /** Разобрать кожу сетки по костям. names — кости skinIndex; хватает точек с весом больше половины. */
  readSkin(mesh: THREE.SkinnedMesh, toHand: THREE.Matrix4) {
    const pos = mesh.geometry.attributes.position,
      si = mesh.geometry.attributes.skinIndex,
      sw = mesh.geometry.attributes.skinWeight,
      names = mesh.skeleton.bones.map(b => b.name),
      out: number[][][] = FINGERS.map(() => [[], [], []]),
      palm: number[] = [],
      p = vec();
    for (let i = 0; i < pos.count; i++) {
      let best = 0,
        bw = 0;
      for (let j = 0; j < 4; j++) {
        const w = sw.getComponent(i, j);
        if (w > bw) {
          bw = w;
          best = si.getComponent(i, j);
        }
      }
      if (bw < 0.5) continue;
      p.fromBufferAttribute(pos, i).applyMatrix4(toHand);
      const n = names[best] ?? '',
        f = FINGERS.findIndex(q => n.startsWith(q));
      if (f >= 0) out[f][+n.slice(-1) - 1]?.push(p.x, p.y, p.z);
      else if (n === 'wrist') palm.push(p.x, p.y, p.z);
    }
    if (palm.length) {
      const f32 = (a: number[], b: Float32Array) => (b.length ? Float32Array.from([...b, ...a]) : Float32Array.from(a));
      this.skin = out.map((f, i) => f.map((a, j) => f32(a, this.skin[i][j])));
      this.palm = f32(palm, this.palm);
    }
  }
}
export const pose20 = (thumb: number[], index: number[], middle = index, ring = middle, pinky = ring): Pose =>
  Float32Array.from([...thumb, ...index, ...middle, ...ring, ...pinky].map(d => d * DEG));
/** Свободные позы. Хваты предметов считает grips.ts. */
export const POSES = {
  relaxed: pose20([0, 12, 8, 10], [0, 22, 30, 14], [0, 28, 34, 16], [0, 34, 38, 18], [0, 38, 40, 20]),
  open: pose20([6, 0, 0, -5], [2, 10, 12, 6], [0, 12, 14, 6], [-1, 14, 15, 7], [-3, 16, 16, 8]),
  reach: pose20([14, 4, 0, -6], [1, 20, 24, 10], [0, 22, 27, 12], [0, 26, 30, 13], [-1, 30, 32, 14]),
  spread: pose20([22, -14, -14, -14], [8, -10, 3, 2], [1, -8, 3, 2], [-6, -8, 4, 2], [-13, -6, 5, 3]),
  fist: pose20([-8, 42, 34, 34], [0, 68, 92, 48], [0, 72, 95, 50], [0, 74, 96, 50], [0, 74, 94, 50]),
  point: pose20([-6, 36, 30, 28], [0, 8, 10, 5], [0, 58, 82, 42], [0, 66, 88, 46], [0, 70, 88, 46]),
  pinch: pose20([-4, 40, 14, 18], [0, 50, 42, 20], [0, 46, 50, 26], [0, 50, 56, 30], [0, 52, 58, 30]),
  flat: pose20([10, -4, 0, -6], [0, 2, 4, 2], [0, 2, 4, 2], [0, 3, 5, 2], [0, 4, 6, 3]),
};
