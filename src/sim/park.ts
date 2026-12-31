// Где встать: свободное место у бордюра, лучше перед гостиницей или магазинчиком.
import type { House, SceneId } from './schema';
import type { City } from './city';
import { Along, shiftLen, type Cross } from './path';
import { LANE, type Route } from './route';
export interface Halt {
  on: Along;
  /** Место на улице (v), метров до него, сдвиг от оси и длина подъезда к бордюру. */
  v: number;
  x: number;
  off: number;
  ramp: number;
  scene: SceneId;
  house: House | null;
  block: string;
}
/** Не дольше стольких секунд до полной остановки. */
const LIMIT = 12.6,
  /** До гостиницы и магазинчика согласны ехать дольше. */
  SPECIAL_LIMIT = 13.7,
  FAR = 150;
/** reach — через сколько секунд проедем x метров; speedAt — с какой скоростью. */
export function park(
  city: City,
  route: Route,
  ahead: { on: Along | Cross; x: number }[],
  speed: number,
  reach: (x: number) => number,
  speedAt: (x: number) => number,
): Halt | null {
  // едем как ехали, потом тормозим
  const time = (x: number) => {
      const v = speedAt(Math.max(0, x - 40)),
        brake = Math.min(x, (v * v) / 2.9);
      return reach(x - brake) + (2 * brake) / Math.max(1, v) + 1;
    },
    least = (speed * speed) / 3.2 + 4;
  let spot: Halt | null = null,
    /** Прямо в своей полосе: крайний случай, когда иначе ехать слишком долго. */
    lane: Halt | null = null,
    beside: Halt | null = null,
    special: Halt | null = null;
  for (const { on, x } of ahead) {
    if (!(on instanceof Along)) continue;
    const side = city.rightOf(on.street, on.dir);
    if (!side) continue;
    const half = on.street.road / 2,
      kerb = half - 1.09,
      now = Math.max(0, -x),
      cars = side.parked.map(s => on.v(s)),
      // оставить место, чтобы потом выехать до перекрёстка
      last = on.end - route.mouth(on) - 1.5,
      make = (v: number, off: number, house: House | null): Halt | null => {
        const X = x + v,
          by = off - on.target;
        // место, чтобы потом вернуться в полосу до перекрёстка
        const back = off - LANE[on.street.kind].outer;
        // у особого дома встаём и вплотную к углу: оттуда тронемся прямо через перекрёсток
        if (X < least || X > FAR || v > last - (house || Math.abs(back) < 0.05 ? 0 : shiftLen(back, 5))) return null;
        let ramp = 0;
        // скорость там, где начнём прижиматься: уже тормозим
        if (Math.abs(by) > 0.01)
          for (let i = 0; i < 3; i++) ramp = shiftLen(by, Math.min(speedAt(Math.max(0, X - ramp - 2)), Math.sqrt(2.9 * (ramp + 2))));
        // за секунду до начала рука уже знает
        if (Math.abs(by) > 0.01 && reach(X - ramp - 2) < 1.4) return null;
        if (v - ramp - 2 < Math.max(0.5, on.settled)) return null;
        return { on, v, x: X, off, ramp, scene: house?.scene ?? 'street', house, block: side.b.key };
      },
      free = (m: Halt) => !cars.some(q => q > m.v - m.ramp * 0.75 - 2.5 && q < m.v + 13);
    for (const h of side.b.houses) {
      if (!h.scene) continue;
      const q = on.axis.project(h.x + (Math.sin(h.yaw) * h.d) / 2, h.z + (Math.cos(h.yaw) * h.d) / 2);
      // дом смотрит именно на эту улицу
      if (Math.abs(Math.abs(q.side) - half - on.street.walk) > 1.2 || q.side * on.dir < 0) continue;
      for (const by of [0, -3, 3, -6, 6]) {
        const m = make(on.v(q.s) + by, kerb, h);
        if (!m || !free(m) || time(m.x) > SPECIAL_LIMIT) continue;
        if (!special || m.x < special.x) special = m;
        break;
      }
    }
    if (!spot)
      for (let v = now; v < last; v += 1.5) {
        // рядом с чужими машинами, не доезжая до бордюра
        beside ??= make(v, Math.max(LANE[on.street.kind].outer, half - 3.2), null);
        lane ??= make(v, on.target, null);
        const m = make(v, kerb, null);
        if (m && free(m)) {
          spot = m;
          break;
        }
      }
  }
  if (special) return special;
  const ok = [spot, beside, lane].filter(h => !!h);
  return ok.find(h => time(h.x) < LIMIT) ?? ok.sort((p, q) => p.x - q.x)[0] ?? null;
}
