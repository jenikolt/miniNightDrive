// Всё, за что берётся рука: положение руля, рычагов, ручек. Руки двигают, машина рисует, хват считает точку по тем же числам.
import type * as THREE from 'three';
import type { Ctx } from '../core/types';
import { CABIN } from '../core/layout';
import { vec, type V } from './maths';
export interface State {
  /** Руль, + влево. */
  steer: number;
  /** Рычаг передач в долях хода: x −1..1, z −1 вперёд .. 1 назад. */
  sx: number;
  sz: number;
  /** Рычажки: поворотник −1 налево (вниз) .. 1 направо (вверх); дворники 0..1. */
  signal: number;
  wipers: number;
  /** Ручник 0 опущен .. 1 затянут; кнопка 0..1. */
  brake: number;
  button: number;
  /** Повороты ручек, радианы. */
  volume: number;
  tune: number;
  key: number;
  /** Кассета: 0 внутри, 1 вынута наружу. */
  cassette: number;
  /** Сдвиг зеркала, радианы. */
  mirrorX: number;
  mirrorY: number;
}
export type StateKey = keyof State;
const zero = (): State => ({
  steer: 0, sx: 0, sz: 0, signal: 0, wipers: 0, brake: 0, button: 0, volume: 0, tune: 0, key: 0, cassette: 0, mirrorX: 0, mirrorY: 0,
});
export class Controls {
  now = zero();
  prev = zero();
  /** Скорость руля, рад/с, сглаженная. */
  omega = 0;
  /** Есть руки: рычаги двигают они. Иначе машина — сама. */
  hands = false;
  /** Поворотник включён щелчком рычажка (стрелка мигает), −1 0 1. */
  blink: -1 | 0 | 1 = 0;
  /** Рука сейчас держит рычажок поворотника. */
  pushing = false;
  /** Перенести числа на узлы моделей. Ставит машина, зовут руки после своей работы. */
  apply: () => void = () => {};
  /** Группа салона в осях машины; join() склеивает её в один вызов на материал. Зовётся раз, когда всё на местах. */
  rig: THREE.Group | null = null;
  join: () => void = () => {};
  begin(dt: number, steer: number) {
    Object.assign(this.prev, this.now);
    this.now.steer = steer;
    if (dt > 0) this.omega += ((steer - this.prev.steer) / dt - this.omega) * (1 - Math.exp(-14 * dt));
  }
}
const all = new WeakMap<Ctx, Controls>();
export const controls = (ctx: Ctx) => {
  let c = all.get(ctx);
  if (!c) all.set(ctx, (c = new Controls()));
  return c;
};
/** Место передачи: x −1 0 1, z −1 вперёд, 1 назад. */
export const gate = (gear: number): [number, number] => (gear <= 0 ? [0, 0] : [Math.floor((gear - 1) / 2) - 1, gear % 2 ? -1 : 1]);
export const at3 = (p: readonly [number, number, number]) => vec(p[0], p[1], p[2]);
const S = CABIN.shifter,
  PIVOT = at3(S.pivot),
  KNOB = at3(S.knob).sub(PIVOT);
/** Наклон рычага: вокруг x и вокруг z, радианы. */
export const stickTilt = (s: State): [number, number] => {
  const l = Math.hypot(KNOB.y, KNOB.z);
  return [(s.sz * S.throwZ) / l, (-s.sx * S.throwX) / l];
};
/** Середина набалдашника, координаты салона. */
export function knobAt(s: State, out: V) {
  const [rx, rz] = stickTilt(s),
    cx = Math.cos(rx),
    sx = Math.sin(rx),
    cz = Math.cos(rz),
    sz = Math.sin(rz),
    // порядок XYZ: сначала вокруг z, потом вокруг x
    x = KNOB.x * cz - KNOB.y * sz,
    y = KNOB.x * sz + KNOB.y * cz;
  return out.set(x, y * cx - KNOB.z * sx, y * sx + KNOB.z * cx).add(PIVOT);
}
const B = CABIN.handbrake,
  BP = at3(B.pivot),
  BG = at3(B.grip).sub(BP);
/** Середина рукояти ручника: рычаг поднимается вокруг оси x. */
export function brakeAt(s: State, out: V) {
  const a = s.brake * B.lift,
    c = Math.cos(a),
    n = Math.sin(a);
  return out.set(BG.x, BG.y * c - BG.z * n, BG.y * n + BG.z * c).add(BP);
}
/** Зеркало повёрнуто к водителю: наклон вокруг x и y. */
export const MIRROR = { x: 0.1, y: -0.27 },
  /** Ключ: наклон замка из модели и ход поворота. */
  KEY_Q: [number, number, number, number] = [-0.184, 0.223, 0.043, 0.956],
  KEY_TURN = 1.05,
  /** Ручка громкости: угол по громкости 0..1. */
  dial = (v: number) => -4.4 * Math.max(0, Math.min(1, v));
/** Путь кассеты: 0 в щели, 1 вынута, 2 — в кармане консоли, где лежат другие. */
const SLOT = at3(CABIN.stereo.at).add(vec(0.006, -0.009, -0.05)),
  POCKET = vec(0.19, 0.7, -0.45);
export const OUT = vec(0, 0, 1).applyAxisAngle(vec(0, 1, 0), CABIN.stereo.yaw);
export function tapeAt(s: number, out: V) {
  const a = Math.min(1, s),
    b = Math.max(0, s - 1);
  out.copy(SLOT).addScaledVector(OUT, a * 0.1);
  if (b > 0) {
    out.x += (POCKET.x - out.x) * b;
    out.z += (POCKET.z - out.z) * b + Math.sin(b * Math.PI) * 0.04;
    out.y += (POCKET.y - out.y) * b + Math.sin(b * Math.PI) * 0.03;
  }
  return out;
}
