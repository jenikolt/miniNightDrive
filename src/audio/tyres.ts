// Шины: сухой гул, плёнка воды, шипение, брызги в арках, лужи, стыки моста.
import { clamp, lerp } from '../core/anim';
import type { CarView, Env } from '../core/types';
import type { CityView } from '../sim/schema';
import type { Bank } from './bank';
import { type Engine, Loop } from './engine';
import { chance, Puddles } from './puddles';
/** Плавная ступень. */
const step = (a: number, b: number, x: number) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  },
  /** Неровность дороги −1..1 по пройденным метрам: плавная, без повторов. */
  rough = (x: number, n: number) => {
    const i = Math.floor(x),
      t = x - i,
      k = t * t * (3 - 2 * t);
    return (chance('', i * 7 + n) * (1 - k) + chance('', i * 7 + 7 + n) * k) * 2 - 1;
  },
  SLAB = 8.6;
/** Вода на дороге стоит участками: 0 — просто влажный асфальт, 1 — едем по воде. d — пройденные метры.
 *  На каждые 90 м не больше одного участка в 16–52 м, поэтому подряд вода не тянется. Чем мокрее, тем реже пропуски. */
export function waterAt(d: number, wet: number) {
  const i = Math.floor(d / 90),
    r = (n: number) => chance('water', i * 5 + n),
    len = 16 + 36 * r(1),
    from = 6 + (78 - len) * r(2),
    x = d - i * 90 - from,
    often = lerp(0.4, 0.92, clamp((wet - 0.6) / 0.4, 0, 1));
  // въезжаем резче, чем выезжаем: колёса ещё несут воду
  return step(0, 0.1, often - r(3)) * (0.65 + 0.35 * r(4)) * step(0, 7, x) * (1 - step(len - 6, len + 6, x));
}
export type Tyres = Record<'dry' | 'film' | 'hiss' | 'spray', number>;
/** Сила слоёв по скорости (м/с), мокрости, дождю и воде под колёсами (pool, см. waterAt). Морось — тонкий треск, дождь — шипение с брызгами, после дождя — открытое шипение без брызг. */
export function layers(speed: number, wet: number, rain: number, pool = 1, out: Tyres = { dry: 0, film: 0, hiss: 0, spray: 0 }): Tyres {
  // быстрее 45 км/ч шум растёт медленнее: музыка остаётся главной
  const fast = 1 + 0.5 * clamp(speed / 12.5 - 1, 0, 0.5),
    v = clamp(speed / 12.5, 0, 1),
    water = step(0.14, 0.62, wet),
    deep = step(0.66, 0.95, wet),
    pour = clamp(rain, 0, 1),
    // вне воды от шипения остаётся тихий след
    trace = 0.78 * lerp(0.3, 1, pool);
  out.dry = v ** 1.25 * fast * lerp(1, lerp(0.8, 0.55, pool), step(0.3, 0.64, wet));
  // плёнка слышна уже на ходу пешехода и дальше почти не растёт
  out.film = 0.78 * lerp(0.5, 1, pool) * water * clamp((speed - 0.5) / 7, 0, 1.15) ** 0.9 * lerp(1, 0.55, deep);
  out.hiss = trace * water * clamp((speed - 0.8) / 11.7, 0, 1) ** 1.05 * fast * lerp(0.5, 1, deep) * (1.17 - 0.2 * pour);
  out.spray = 0.75 * pool * deep * lerp(0.3, 1, pour) * clamp((speed - 3) / 9.5, 0, 1) ** 1.25 * fast ** 2;
  return out;
}
export class TyreSound {
  private l: Record<keyof Tyres, Loop>;
  private k: Tyres = { dry: 0, film: 0, hiss: 0, spray: 0 };
  private puddles: Puddles;
  private wait = 0;
  /** После лужи вода ещё льётся с арок. */
  private pour = 0;
  private side = 0;
  private rear = 0;
  private rearForce = 0;
  private slab = -1;
  private axle = 0;
  /** Сколько луж было: для проверок. */
  splashes = 0;
  constructor(
    private e: Engine,
    bank: Bank,
    seed: number,
  ) {
    const L = (n: string) => new Loop(e, bank, n, 'road', true, true);
    this.l = { dry: L('tyreDry'), film: L('tyreFilm'), hiss: L('tyreWet'), spray: L('tyreSpray') };
    this.puddles = new Puddles(seed);
  }
  update(dt: number, car: CarView, env: Env, city: Pick<CityView, 'streets'> | null) {
    if (this.rear > 0 && (this.rear -= dt) <= 0) this.hit(this.rearForce * 0.6, 0.9);
    const s = city && car.mode !== 'parked' ? this.puddles.step(dt, car, env.wet, city) : null;
    if (s) {
      this.splashes++;
      this.side = s.side;
      this.pour = Math.max(this.pour, s.force);
      this.hit(s.force, 1);
      this.rearForce = s.force;
      this.rear = 2.6 / car.speed;
    }
    this.pour *= Math.exp(-dt / 0.55);
    this.slabs(dt, car, env);
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.05;
    const { l, k } = this,
      d = car.odo,
      v = clamp(car.speed / 12.5, 0, 1.45),
      // дорога неровная: воды то больше, то меньше, и слева не столько, сколько справа
      wave = 10 ** ((2.1 * rough(d / 31, 1) + 1.5 * rough(d / 9, 2)) / 20),
      tilt = 0.3 * rough(d / 24, 3) + 0.16 * rough(d / 7, 4),
      gush = 10 ** ((2.6 * rough(d / 17, 5) + 2 * rough(d / 5, 6)) / 20),
      roof = 1 + 0.35 * env.cover + 0.12 * env.bridge,
      pool = waterAt(d, env.wet);
    layers(car.speed, clamp(env.wet, 0, 1), env.rain, pool, k);
    l.dry.set(k.dry * roof, 0.15, 0.72 + 0.29 * v, 300 + 800 * v);
    l.film.set(k.film * lerp(wave, 1, 0.5) * roof, 0.12, 0.8 + 0.24 * v, 4200 + 3200 * v, -tilt * 0.7);
    l.hiss.set(
      k.hiss * wave * roof,
      0.12,
      0.84 + 0.2 * v,
      (2300 + 3300 * v) * lerp(1.15, 0.95, env.rain) * (1 + 0.12 * rough(d / 13, 7)) * lerp(0.8, 1, pool),
      tilt,
    );
    l.spray.set(
      (k.spray * gush + 0.9 * this.pour * step(1, 6, car.speed)) * roof,
      0.08,
      0.86 + 0.2 * v,
      1900 + 2300 * v,
      clamp(tilt * 1.3 + 0.5 * this.side * this.pour, -0.8, 0.8),
    );
  }
  /** Лист воды сбоку и удар снизу. Большая лужа ниже тоном. */
  private hit(force: number, k: number) {
    const pan = this.side ? this.side * 0.6 : (Math.random() - 0.5) * 0.3,
      rate = (1.16 - 0.3 * force) * (0.96 + 0.08 * Math.random()) * k;
    this.e.shot('puddle', 'road', { gain: 0.7 * (0.2 + 0.8 * force), rate, pan, lp: 2600 + 4200 * force });
    this.e.shot('arch', 'road', { gain: 0.7 * (0.15 + 0.85 * force ** 1.2), rate, pan: pan * 0.5, delay: 0.018 });
  }
  /** Плиты моста: передняя ось, следом задняя; первый и последний стыки грубее. */
  private slabs(dt: number, car: CarView, env: Env) {
    if (this.axle > 0 && (this.axle -= dt) <= 0) this.e.shot('joint', 'road', { gain: 0.6, rate: 0.92 + 0.05 * Math.random(), pan: 0.05 });
    const n = Math.floor(car.odo / SLAB);
    if (n === this.slab) return;
    const first = this.slab < 0;
    this.slab = n;
    if (first || env.bridge < 0.5 || car.speed < 1.5) return;
    const g = clamp(0.4 + car.speed / 22, 0, 1) * (0.75 + 0.35 * chance('slab', n));
    this.e.shot('joint', 'road', { gain: g, rate: 0.98 + 0.06 * Math.random(), pan: -0.05 });
    this.axle = 2.6 / car.speed;
  }
}
