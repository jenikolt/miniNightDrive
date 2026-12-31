// Места, куда кладут руку, кроме обода: набалдашник, рычажки, ручник, ключ, ручки, зеркало, стекло, колено.
// Наклон кисти выбирается сам: меньше всего излом запястья. Пальцы смыкаются по расстоянию до предмета.
// Координаты — пространство своей руки: у правой это салон, у левой — его отражение.
import * as THREE from 'three';
import { CABIN } from '../core/layout';
import { MID, STALK_PHI, type Anchor } from './arm';
import { KEY_Q, KEY_TURN, MIRROR, OUT, at3, brakeAt, knobAt, tapeAt, type State } from './controls';
import { DEG, frame, vec, type Frame, type Q, type V } from './maths';
import { SIZE, ballSdf, boneGap, capsuleSdf, close, palmGap, type Sdf } from './grips';
import { POSES, Skeleton, pose20, type Pose } from './skeleton';
import { WheelGrip, solveElbow } from './wheel-grip';
const X = vec(1, 0, 0),
  Y = vec(0, 1, 0),
  ONE = vec(1, 1, 1),
  SHOULDER = at3(CABIN.shoulder.right);
const quat = () => new THREE.Quaternion();
/** Излом запястья при таком положении кисти. */
function strain(p: V, q: Q, pole: V) {
  const e = solveElbow(SHOULDER.clone(), p, pole, vec()).sub(p).normalize().applyQuaternion(q.clone().invert()),
    flex = Math.atan2(e.y, e.z),
    dev = Math.atan2(e.x, e.z);
  return (flex + 0.15) ** 2 + 2.4 * dev ** 2;
}
/** Перебрать три угла в пределах и взять самый удобный. make строит рамку по углам (градусы). */
function comfy(make: (a: number, b: number, c: number, out: Frame) => void, range: [number, number, number][], pole: V, like = 0.2) {
  const f = frame(),
    best = { c: 1e9, a: [0, 0, 0] };
  const [A, B, C] = range;
  for (let a = A[0]; a <= A[1]; a += 10)
    for (let b = B[0]; b <= B[1]; b += 10)
      for (let c = C[0]; c <= C[1]; c += 10) {
        make(a, b, c, f);
        const e = strain(f.p, f.q, pole) + like * (((a - A[2]) * DEG) ** 2 + ((b - B[2]) * DEG) ** 2 + ((c - C[2]) * DEG) ** 2);
        if (e < best.c) {
          best.c = e;
          best.a = [a, b, c];
        }
      }
  make(best.a[0], best.a[1], best.a[2], f);
  return f;
}
const wrap = pose20([10, 20, 6, 10], [4, 18, 22, 10], [0, 18, 22, 10], [-3, 18, 22, 10], [-6, 18, 22, 10]);
export class Anchors {
  knob: Anchor;
  stalk: Anchor;
  brake: Anchor;
  key: Anchor;
  volume: Anchor;
  tape: Anchor;
  mirror: Anchor;
  glass: Anchor;
  knee: Anchor;
  watch: Anchor;
  air: Anchor;
  /** Место на стекле: x вдоль −1..1, поперёк −1..1; прижим 0..1. */
  wipe = { x: 0, y: 0 };
  /** Рука в воздухе у руля: поворот кисти, доля. */
  float = 0;
  constructor(
    private s: Skeleton,
    grip: WheelGrip,
  ) {
    this.knob = this.onBall('knob', (s, o) => knobAt(s, o).add(KNOB_LOW), SIZE.knob, vec(0, -0.02, -0.066), vec(0.55, -0.6, 0.45), [
      [-30, 40, 10],
      [-40, 20, -15],
      [-30, 30, 0],
    ]);
    const knee = at3(CABIN.knee);
    knee.x = MID - knee.x;
    knee.y -= 0.075;
    this.knee = this.onBall('knee', (_, o) => o.copy(knee), 0.075, vec(0, -0.02, -0.07), vec(0.8, -0.3, 0.4), [
      [-30, 40, 0],
      [-40, 20, -10],
      [-30, 30, 0],
    ]);
    this.stalk = this.onStalk(grip);
    this.brake = this.onBrake();
    const into = OUT.clone().negate(),
      kq = quat().set(...KEY_Q),
      kz = vec(0, 0, 1).applyQuaternion(kq),
      key = at3(CABIN.key).addScaledVector(kz, 0.028),
      vol = at3(CABIN.stereo.volume).addScaledVector(OUT, 0.002);
    // к ключу — снаружи обода и снизу, под рычажком дворников
    this.key = this.pinch('key', SIZE.key, vec(-0.7, 0.3, -0.65), vec(0, -1, 0).applyQuaternion(kq), 0, (s, o) => {
      o.p.copy(key);
      return (s.key - 1) * KEY_TURN;
    });
    this.volume = this.pinch('volume', SIZE.dial, into, vec(-1, 0, 0), 70, (s, o) => {
      o.p.copy(vol);
      // ручка крутится больше, чем кисть: пальцы чуть перебирают
      return (s.volume + 2.2) * -0.35;
    });
    this.tape = this.pinch('tape', SIZE.tape, into, vec(0, -1, 0), 0, (s, o) => {
      tapeAt(s.cassette, o.p).addScaledVector(OUT, 0.036);
      return 0;
      // локоть приподнят: предплечье проходит над рычагом
    }, vec(0.95, -0.05, 0.1));
    const m = at3(CABIN.mirror.at),
      // правый нижний угол корпуса: большой палец снизу, остальные за торцом, тыл кисти к водителю
      edge = vec(0.09, -0.012, 0.004),
      me = new THREE.Euler();
    this.mirror = this.pinch('mirror', SIZE.mirror, vec(-0.35, 0.3, -0.88), vec(-0.6, -0.8, 0), 0, (s, o) => {
      o.p.copy(edge).applyEuler(me.set(MIRROR.x + s.mirrorY, MIRROR.y + s.mirrorX, 0)).add(m);
      return 0;
    });
    this.glass = this.onGlass();
    this.watch = this.onWatch();
    this.air = {
      id: 'air',
      pose: POSES.relaxed,
      at: o => {
        grip.frame(34 * DEG, o, 0.055, 0.25 + this.float * 0.5);
        o.p.y += 0.035;
        o.p.z += 0.03;
        o.p.x += 0.02;
      },
    };
  }
  /** Ладонь сверху на шаре. */
  private onBall(id: string, where: (s: State, o: V) => V, r: number, core: V, pole: V, range: [number, number, number][]): Anchor {
    const zero = { sx: 0, sz: 0 } as State,
      center = where(zero, vec()),
      e = new THREE.Euler(0, 0, 0, 'YXZ'),
      c = core.clone();
    c.y -= r;
    const f = comfy(
        (a, b, d, o) => {
          o.q.setFromEuler(e.set(b * DEG, a * DEG, d * DEG));
          o.p.copy(c).applyQuaternion(o.q).negate().add(center);
        },
        range,
        pole,
      ),
      sdf = ballSdf(r, id === 'knob' ? 1.2 : 1),
      off = f.p.sub(center),
      up = vec(0, 1, 0).applyQuaternion(f.q),
      H = new THREE.Matrix4();
    this.seat(off, up, f.q, sdf, H);
    const pose = close(this.s, H, sdf, wrap, { max: [70, 60, 40] }),
      q = f.q.clone();
    return {
      id,
      pose,
      pole,
      at: (o, s) => {
        where(s, o.p).add(off);
        o.q.copy(q);
      },
    };
  }
  /** Прижать ладонь к предмету вдоль up. off — запястье относительно середины предмета. */
  private seat(off: V, up: V, q: Q, sdf: Sdf, H: THREE.Matrix4) {
    let a = -0.03,
      b = 0.03;
    const p = off.clone();
    for (let i = 0; i < 10; i++) {
      const m = (a + b) / 2;
      H.compose(off.copy(p).addScaledVector(up, m), q, ONE);
      if (palmGap(this.s, H, sdf) < 0.0006) a = m;
      else b = m;
    }
    H.compose(off.copy(p).addScaledVector(up, b), q, ONE);
  }
  /** Ладонь остаётся на ободе, рычажок — между указательным и средним. Поворотник у левой и дворники у правой стоят зеркально. */
  private onStalk(grip: WheelGrip): Anchor {
    const root = at3(CABIN.wipers.root),
      tip = at3(CABIN.wipers.tip),
      phi = STALK_PHI,
      pose = pose20([0, 0, 0, 0], [7, 9, 8, 4], [-5, 11, 9, 4], [-7, 24, 28, 12], [-10, 34, 32, 14]),
      f = frame();
    grip.pose(phi, 0, tmpPose);
    for (let i = 0; i < 4; i++) pose[i] = tmpPose[i];
    // указательный и средний слегка сгибаются до касания рычажка
    grip.frame(phi, f);
    const H = new THREE.Matrix4().compose(f.p, f.q, ONE),
      sdf = capsuleSdf(root, tip, SIZE.stalk);
    for (const [fi, dir] of [
      [1, -1],
      [2, 1],
    ])
      for (let i = 0; i < 24; i++) {
        this.s.finger(fi, pose);
        const d = Math.min(boneGap(this.s, fi, 1, H, sdf), boneGap(this.s, fi, 2, H, sdf));
        if (Math.abs(d - 0.0008) < 0.0004) break;
        pose[fi * 4] += dir * Math.max(-2, Math.min(2, ((d - 0.0008) / 0.075) * 57)) * DEG;
      }
    return {
      id: 'stalk',
      pose,
      pole: vec(0.75, -0.75, 0.1),
      at: (o, s, slip = 0) => {
        // кисть качается вокруг обода вслед за рычажком: конец ходит на ±13 мм
        const k = s.signal || s.wipers * -0.8;
        grip.frame(phi + slip, o);
        const y = V1.set(0, 1, 0).applyQuaternion(o.q);
        PIV.set(0.003, -0.034, -0.079).applyQuaternion(o.q).add(o.p);
        Q1.setFromAxisAngle(y, k * 0.17);
        o.p.sub(PIV).applyQuaternion(Q1).add(PIV);
        o.q.premultiply(Q1);
      },
    };
  }
  private onBrake(): Anchor {
    const s0 = { brake: 0 } as State,
      center = brakeAt(s0, vec()),
      pivot = at3(CABIN.handbrake.pivot),
      dir = center.clone().sub(pivot).normalize(),
      pole = vec(0.7, -0.1, 0.7),
      core = vec(0.003, -0.018 - SIZE.brake, -0.079),
      x = dir.clone().negate(),
      y0 = Y.clone().addScaledVector(dir, -Y.dot(dir)).normalize(),
      m = new THREE.Matrix4(),
      y = vec(),
      z = vec(),
      f = comfy(
        (a, b, _, o) => {
          y.copy(y0).applyAxisAngle(dir, a * DEG);
          z.crossVectors(x, y).applyAxisAngle(y, -b * DEG);
          o.q.setFromRotationMatrix(m.makeBasis(V1.crossVectors(y, z), y, z));
          o.p.copy(core).applyQuaternion(o.q).negate().add(center);
        },
        [
          [-90, 90, -20],
          [0, 40, 15],
          [0, 0, 0],
        ],
        pole,
      ),
      sdf = capsuleSdf(dir.clone().multiplyScalar(-0.12), dir.clone().multiplyScalar(0.055), SIZE.brake),
      off = f.p.sub(center),
      H = new THREE.Matrix4();
    this.seat(off, vec(0, 1, 0).applyQuaternion(f.q), f.q, sdf, H);
    const pose = close(this.s, H, sdf, wrap),
      q = f.q.clone(),
      rel = off.add(center).sub(pivot);
    return {
      id: 'brake',
      pose,
      pole,
      at: (o, s) => {
        Q1.setFromAxisAngle(X, s.brake * CABIN.handbrake.lift);
        o.p.copy(rel).applyQuaternion(Q1).add(pivot);
        o.q.copy(q).premultiply(Q1);
      },
    };
  }
  /** Щепоть: указательный и большой с двух сторон. into — куда смотрят пальцы, across — от указательного к большому, turn — свобода вокруг into, °. */
  private pinch(id: string, width: number, into: V, across: V, turn: number, where: (s: State, o: Frame) => number, pole = vec(0.7, -0.6, 0.2)): Anchor {
    const { s } = this,
      pose = pose20([0, 34, 10, 12], [0, 44, 40, 18], [0, 48, 48, 24], [0, 54, 56, 30], [0, 58, 60, 32]);
    // подушечки: большой палец встаёт напротив указательного
    s.set(pose);
    const n = vec(0, -1, 0).transformDirection(s.m[1][2]),
      d = s.pts[1][3].clone().sub(s.pts[1][2]).normalize();
    n.addScaledVector(d, -n.dot(d)).normalize();
    const tip = s.pts[1][3].clone().addScaledVector(d, -0.004),
      goal = tip.clone().addScaledVector(n, width + 0.0155),
      cost = () => {
        s.finger(0, pose);
        let e = s.pts[0][3].distanceTo(goal) * 100;
        for (let i = 0; i < 4; i++) e += (pose[i] * 0.12) ** 2;
        return e;
      };
    let best = cost();
    for (let step = 14 * DEG; step > 0.3 * DEG; step *= 0.65)
      for (let i = 0; i < 8; i++) {
        const k = i >> 1,
          old = pose[k];
        pose[k] = Math.max(-0.7, Math.min(1.35, old + (i & 1 ? -step : step)));
        const c = cost();
        if (c < best - 1e-9) {
          best = c;
          i = -1;
        } else pose[k] = old;
      }
    s.finger(0, pose);
    const mid = tip.clone().addScaledVector(n, width / 2 + 0.0072),
      from = new THREE.Matrix4().makeBasis(d, n, vec().crossVectors(d, n)),
      D = into.clone().normalize(),
      N = across.clone().addScaledVector(D, -across.dot(D)).normalize(),
      to = new THREE.Matrix4(),
      qa = quat().setFromRotationMatrix(from).invert(),
      qb = quat(),
      e = new THREE.Euler(),
      c = frame();
    const zero = { key: 0.5, volume: -2.2, cassette: 0, mirrorX: 0, mirrorY: 0 } as State;
    where(zero, c);
    const f = comfy(
      (a, b, g, o) => {
        o.q.setFromRotationMatrix(to.makeBasis(D, N, V1.crossVectors(D, N))).multiply(qa);
        o.q.premultiply(qb.setFromAxisAngle(D, a * DEG));
        o.q.premultiply(qb.setFromEuler(e.set(b * DEG, g * DEG, 0)));
        o.p.copy(mid).applyQuaternion(o.q).negate().add(c.p);
      },
      [
        [-turn, turn, 0],
        [-30, 30, 0],
        [-30, 30, 0],
      ],
      pole,
      0.35,
    );
    const q = f.q.clone();
    return {
      id,
      pose,
      pole,
      at: (o, st) => {
        const a = where(st, o);
        o.q.copy(q).premultiply(Q1.setFromAxisAngle(D, a));
        o.p.sub(V1.copy(mid).applyQuaternion(o.q));
      },
    };
  }
  /** Подушечки пальцев на лобовом стекле: пальцы вверх, тыл кисти к водителю, предплечье идёт снизу, под нижним краем стекла.
   *  Стекло лежит наклонно, поэтому ладонь, прижатая плашмя, смотрела бы вверх, как за подаянием. */
  private onGlass(): Anchor {
    const { s } = this,
      t = at3(CABIN.glass.top),
      b = at3(CABIN.glass.bottom),
      up = t.clone().sub(b).normalize(),
      n = vec().crossVectors(X, up).normalize();
    if (n.z < 0) n.negate();
    // ближайшее к CABIN.wipe место самого стекла
    const at = at3(CABIN.wipe);
    at.addScaledVector(n, -V1.copy(at).sub(b).dot(n));
    const pose = pose20([-2, 8, 8, 8], [-6, 13, 14, 8], [-1, 13, 15, 8], [4, 14, 16, 9], [11, 16, 17, 9]),
      // к локтю: вниз, вправо и к водителю, правее обода
      arm = vec(0.52, -0.4, 0.76).normalize(),
      z = vec(0.52, -0.82, 0.16).normalize(),
      y = arm.clone().addScaledVector(z, -arm.dot(z)).normalize(),
      q = quat().setFromRotationMatrix(new THREE.Matrix4().makeBasis(vec().crossVectors(y, z), y, z)),
      pad = vec();
    s.set(pose);
    let low = 1;
    for (let f = 1; f < 5; f++) {
      const p = s.pts[f][3].clone().applyQuaternion(q);
      if (f < 4) pad.addScaledVector(p, 1 / 3);
      low = Math.min(low, p.dot(n));
    }
    // самый дальний палец — в 2–10 мм от стекла на всём взмахе
    const off = pad.clone().negate().addScaledVector(n, pad.dot(n) - low + 0.013),
      shoulder = off.clone().add(at).addScaledVector(arm, 0.53);
    return {
      id: 'glass',
      pose,
      pole: vec(0.6, -0.8, 0.1),
      shoulder,
      at: o => {
        const { x, y: h } = this.wipe;
        // дуга от локтя: кончики идут шире запястья
        Q1.setFromAxisAngle(y, x * -0.3);
        o.p.copy(off).applyQuaternion(Q1).add(at).addScaledVector(X, x * 0.075).addScaledVector(up, h * 0.04 - x * x * 0.012);
        o.q.copy(q).premultiply(Q1);
      },
    };
  }
  /** Левая рука показывает часы: тыл запястья к глазам. */
  private onWatch(): Anchor {
    const eye = at3(CABIN.eye);
    eye.x = MID - eye.x;
    const p = vec(-0.25, 0.965, -0.2),
      y = eye.clone().sub(p).normalize(),
      z = vec(0.9, -0.42, 0.25),
      q = quat();
    z.addScaledVector(y, -z.dot(y)).normalize();
    q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(vec().crossVectors(y, z), y, z));
    return {
      id: 'watch',
      pose: pose20([0, 16, 14, 18], [0, 34, 44, 20], [0, 38, 48, 22], [0, 42, 50, 24], [0, 44, 50, 24]),
      pole: vec(0.7, -0.7, 0.2),
      at: o => {
        o.p.copy(p);
        o.q.copy(q);
      },
    };
  }
}
const KNOB_LOW = vec(0, -0.0075, 0);
const Q1 = quat(),
  V1 = vec(),
  PIV = vec(),
  tmpPose: Pose = new Float32Array(20);
