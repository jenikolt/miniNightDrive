// Машина на слух: мотор по оборотам и нагрузке, шины по скорости и воде, дворники по фазе щётки, стыки дороги.
import { clamp, damp, lerp } from '../core/anim';
import type { CarView, Env } from '../core/types';
import type { Bank } from './bank';
import { type Engine, Loop } from './engine';
/** Тон петель мотора, Гц, и тон по оборотам: 0.12 — 800 об/мин, 1 — 4400, ровный ход (0.55) — около 2500. */
export const HZ = { engLow: 37, engMid: 75, engHigh: 110 } as const,
  toneOf = (rpm: number) => 26.7 + ((rpm - 0.12) * (147 - 26.7)) / 0.88;
/** Доли трёх петель: каждая звучит около своего тона, соседние сменяют друг друга без провала. */
export function blend(hz: number): [number, number, number] {
  const a = clamp(Math.log(hz / 44) / Math.log(62 / 44), 0, 1),
    b = clamp(Math.log(hz / 96) / Math.log(116 / 96), 0, 1);
  return [Math.cos((a * Math.PI) / 2), Math.sin((a * Math.PI) / 2) * Math.cos((b * Math.PI) / 2), Math.sin((b * Math.PI) / 2)];
}
const span = (a: number, b: number) => a + (b - a) * Math.random();
export class CarSound {
  private l: Record<'engLow' | 'engMid' | 'engHigh' | 'cabin' | 'tyreDry' | 'tyreWet', Loop>;
  private load = 0;
  private wait = 0;
  private phase = 0;
  private dir = 0;
  private sweep = 0.8;
  private since = 9;
  private joint = 40;
  private odo = -1;
  private rear = 0;
  private rearGain = 0;
  /** Мотор: 1 — работает. Глохнет с ключом, оживает в конце стартёра. */
  private run = 1;
  private crank = 0;
  private still = 0;
  constructor(
    private e: Engine,
    bank: Bank,
  ) {
    const L = (n: string, f = true, w = false) => new Loop(e, bank, n, 'car', f, w);
    this.l = { engLow: L('engLow'), engMid: L('engMid'), engHigh: L('engHigh'), cabin: L('cabin', false), tyreDry: L('tyreDry', true, true), tyreWet: L('tyreWet', true, true) };
  }
  key(on: boolean) {
    this.crank = on ? 1.35 : 0;
    if (!on) this.run = 0;
  }
  /** Обороты в симуляции не падают ниже холостых, поэтому заглох мотор или нет, знает ключ; без рук — режим машины. */
  private ignition(dt: number, car: CarView) {
    if (this.crank > 0 && (this.crank -= dt) <= 0) this.run = 1;
    this.still = car.mode === 'parked' ? this.still + dt : 0;
    if (this.still > 4 && this.crank <= 0) this.run = 0;
    if (car.mode === 'drive' || car.speed > 1) this.run = 1;
    return car.rpm > 0.03 ? this.run : 0;
  }
  update(dt: number, car: CarView, env: Env) {
    const on = this.ignition(dt, car);
    this.wipers(dt, car, env);
    this.road(dt, car, env);
    // мотор и шины ведём 20 раз в секунду: параметры плывут сами
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.05;
    const { l } = this,
      push = clamp(car.accel / 1.6, 0, 1) * (1 - car.shifting);
    this.load = damp(this.load, push, push > this.load ? 5 : 2.5, 0.05);
    const hz = toneOf(Math.max(0.09, car.rpm)),
      [a, b, c] = blend(hz),
      // ровный ход почти не слышен; разгон открывает и громкость, и верх
      cruise = car.speed > 1 ? 0.5 : 0.72,
      vol = on * (cruise + 0.95 * this.load + 0.25 * clamp((hz - 80) / 50, 0, 1)) * (1 - 0.25 * car.shifting),
      top = 260 + 900 * this.load + 2.2 * hz;
    l.engLow.set(vol * a, 0.07, hz / HZ.engLow, top);
    l.engMid.set(vol * b, 0.07, hz / HZ.engMid, top);
    l.engHigh.set(vol * c, 0.07, hz / HZ.engHigh, top);
    l.cabin.set(on * 0.9, 0.6);
    const v = clamp(car.speed / 14, 0, 1.4),
      wet = clamp(env.wet, 0, 1),
      roll = v ** 1.25;
    l.tyreDry.set(roll * lerp(1, 0.6, wet) * (1 + 0.35 * env.cover), 0.15, 0.72 + 0.32 * v, 300 + 900 * v);
    // вода шипит со скорости пешехода и гуще в дождь
    l.tyreWet.set(clamp((car.speed - 0.8) / 11, 0, 1.3) ** 1.15 * wet * (0.72 + 0.4 * env.rain), 0.15, 0.82 + 0.22 * v, 900 + 2100 * v);
  }
  /** Щётка пошла в другую сторону — перекладка и шорох; скорость записи — по длине прошлого хода. */
  private wipers(dt: number, car: CarView, env: Env) {
    const d = car.wiper - this.phase;
    this.phase = car.wiper;
    this.since += dt;
    if (Math.abs(d) < 1e-4) {
      if (this.since > 1.2) this.dir = 0;
      return;
    }
    const now = Math.sign(d);
    if (now === this.dir) return;
    if (this.dir && this.since < 2) this.sweep = damp(this.sweep, clamp(this.since, 0.45, 1.3), 6, 0.2);
    this.dir = now;
    this.since = 0;
    // по сухому стеклу щётка шуршит громче, по воде мягче
    this.e.shot(now > 0 ? 'wipeUp' : 'wipeDown', 'car', { gain: 1.1 - 0.3 * env.rain, rate: clamp(0.8 / this.sweep, 0.75, 1.35) * span(0.98, 1.02), pan: 0.12 * now });
  }
  /** Стыки и люки: передние колёса, следом задние. */
  private road(dt: number, car: CarView, env: Env) {
    if (this.rear > 0 && (this.rear -= dt) <= 0) this.e.shot('bump', 'car', { gain: this.rearGain * 0.8, rate: 0.9 });
    if (this.odo < 0) this.odo = car.odo;
    this.joint -= Math.max(0, car.odo - this.odo);
    this.odo = car.odo;
    if (this.joint > 0) return;
    this.joint = span(45, 190);
    if (car.speed < 3 || env.outside > 0.5) return;
    this.rearGain = span(0.35, 0.9) * clamp(car.speed / 12, 0.4, 1);
    this.e.shot('bump', 'car', { gain: this.rearGain, rate: span(0.94, 1.08), pan: span(-0.3, 0.3) });
    this.rear = 2.6 / car.speed;
  }
}
