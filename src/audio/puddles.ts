// Где лужи. Место, сторона и сила — от зерна поездки и улицы, поэтому на том же месте плеснёт так же. Чистая логика, без звука.
import { type At, streetAt } from '../sim/curve';
import type { CityView, Street } from '../sim/schema';
export interface Splash {
  /** Какие колёса: −1 левые, 1 правые, 0 все. */
  side: -1 | 0 | 1;
  /** Сила 0..1: размер лужи, скорость и сколько в ней воды. */
  force: number;
}
export interface Puddle {
  /** Метры от начала улицы по ходу машины и доля размера. */
  at: number;
  side: -1 | 0 | 1;
  size: number;
  /** Мелкая: плещет, только если давно не было других. */
  spare: boolean;
}
/** Суше этого луж нет. */
export const DRY = 0.4;
/** Не чаще и не реже, с хода по мокрому. */
export const GAP = { min: 8, spare: 15 } as const;
/** Ровный шум 0..1 по строке и числу. */
export function chance(key: string, n: number) {
  let h = 2166136261 ^ Math.imul(n | 0, 0x9e3779b1);
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Лужа улицы: чаще у перекрёстка, где вода стоит у бордюра, реже посередине. dir 1 — едем от a к b. */
export function puddleOf(s: Pick<Street, 'key' | 'len'>, dir: 1 | -1, seed: number): Puddle {
  const r = (n: number) => chance(s.key, seed * 31 + n * 2 + (dir > 0 ? 1 : 0)),
    where = r(1),
    // конец улицы: перед зеброй; начало: сразу за углом
    at = where < 0.42 ? s.len - 9 - 9 * r(2) : where < 0.75 ? 9 + 9 * r(2) : s.len * (0.3 + 0.4 * r(2)),
    side = r(3);
  return { at, side: side < 0.58 ? 1 : side < 0.86 ? -1 : 0, size: 0.35 + 0.65 * r(4) ** 1.4, spare: r(5) < 0.5 };
}
const p: At = { x: 0, z: 0, tx: 0, tz: 0 };
/** Место на улице: доля пути, расстояние до оси, ход вдоль оси −1..1. */
function locate(s: Street, x: number, z: number, hx: number, hz: number) {
  const dx = s.b.x - s.a.x,
    dz = s.b.z - s.a.z,
    q = dx * dx + dz * dz;
  let t = ((x - s.a.x) * dx + (z - s.a.z) * dz) / q;
  if (t < -0.1 || t > 1.1) return null;
  // улица гнётся: два уточнения по касательной
  for (let i = 0; i < 2; i++) {
    streetAt(s, Math.min(1, Math.max(0, t)), 0, p);
    t += ((x - p.x) * p.tx + (z - p.z) * p.tz) / Math.sqrt(q);
  }
  if (t < 0 || t > 1) return null;
  streetAt(s, t, 0, p);
  return { t, off: Math.hypot(x - p.x, z - p.z), along: p.tx * hx + p.tz * hz };
}
export class Puddles {
  private on: Street | null = null;
  private dir: 1 | -1 = 1;
  private was = 0;
  private spot: Puddle | null = null;
  private since = 0;
  private look = 0;
  constructor(private seed: number) {}
  /** Каждый кадр. Возвращает удар в тот миг, когда передние колёса вошли в лужу. */
  step(dt: number, car: { x: number; z: number; yaw: number; speed: number }, wet: number, city: Pick<CityView, 'streets'>): Splash | null {
    if (car.speed < 2.5) return null;
    this.since += dt;
    const hx = -Math.sin(car.yaw),
      hz = -Math.cos(car.yaw);
    let here = this.on && locate(this.on, car.x, car.z, hx, hz);
    if (!here || here.off > this.on!.road || Math.abs(here.along) < 0.7) {
      this.on = null;
      if ((this.look -= dt) > 0) return null;
      this.look = 0.1;
      let best = Infinity;
      for (const s of city.streets.values()) {
        const h = locate(s, car.x, car.z, hx, hz);
        if (h && h.off < s.road * 0.5 && Math.abs(h.along) > 0.8 && h.off < best) ((best = h.off), (this.on = s), (here = h));
      }
      if (!this.on || !here) return null;
      this.dir = here.along > 0 ? 1 : -1;
      this.spot = puddleOf(this.on, this.dir, this.seed);
      this.was = (this.dir > 0 ? here.t : 1 - here.t) * this.on.len;
      return null;
    }
    const at = (this.dir > 0 ? here.t : 1 - here.t) * this.on!.len,
      { was, spot } = this;
    this.was = at;
    if (!spot || was >= spot.at || at < spot.at) return null;
    this.spot = null;
    if (wet < DRY || this.since < (spot.spare ? GAP.spare : GAP.min)) return null;
    this.since = 0;
    const deep = (wet - DRY) / (1 - DRY);
    return { side: spot.side, force: Math.min(1, spot.size * (0.55 + 0.45 * deep) * Math.min(1.15, 0.35 + car.speed / 16)) };
  }
}
