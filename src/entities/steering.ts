// Обе руки на ободе: держат, перехватывают на большом угле, пропускают обод в ослабленных пальцах на выходе из поворота.
// Углы — в пространстве своей руки: 0 — «3 часа», + вверх; у левой то же в отражении.
import type { Arm } from './arm';
import type { Controls } from './controls';
import { DEG, Spring, vec } from './maths';
import { damp } from '../core/anim';
import { POSES } from './skeleton';
/** Докуда рука ведёт обод вверх и вниз и где берётся заново. */
export const LIMIT = { up: 130 * DEG, low: -66 * DEG, catchLow: -4 * DEG, catchTop: 104 * DEG };
/** Наименьший угол между ладонями на ободе. */
const APART = 48 * DEG;
const OVER = vec(0.02, 0.055, 0.1),
  OVER2 = vec(0.0, 0.05, 0.09),
  BACK = vec(0.05, 0.02, 0.1),
  BACK2 = vec(0.045, 0.01, 0.075),
  HOME = vec(0.012, 0.02, 0.05);
export class Steering {
  /** Сколько раз переложили руку. */
  swaps = 0;
  /** Обод трёт о ладони: рад/с. */
  rub = 0;
  private slide = { left: false, right: false };
  private path = { left: new Spring(4.5), right: new Spring(4.5) };
  private still = 0;
  /** Поправка места посадки в полёте, рад/с. */
  private veer = { left: 0, right: 0 };
  /** Разгон руля, рад/с². */
  private gain = 0;
  private fast = 0;
  constructor(
    private c: Controls,
    private R: Arm,
    private L: Arm,
    /** Рука свободна от дел: ею распоряжается руль. */
    private free: (a: Arm) => boolean,
  ) {}
  /** Обе руки на своих местах: можно отпускать руль ради дела. */
  get settled() {
    for (const a of [this.R, this.L]) if (a.anchor.rim && (!a.arrived || Math.abs(a.theta - a.base) > 0.7)) return false;
    return true;
  }
  private key(a: Arm) {
    return a.side > 0 ? 'right' : 'left';
  }
  /** Вернуть руку на руль. */
  home(a: Arm, T?: number) {
    const w = this.c.omega * a.side,
      // руль крутится — берёмся там, откуда есть запас хода
      th = w > 0.8 ? LIMIT.catchLow + 0.1 : w < -0.8 ? 60 * DEG : a.base;
    a.phi = th - this.c.now.steer * a.side;
    a.land = th;
    a.loose = a.lift = 0;
    this.slide[this.key(a)] = false;
    a.go(a.rim, { T, fly: POSES.reach, arr: HOME, shut: 0.72 });
  }
  /** Перенести хват: рука встретит обод на угле land, пока тот уйдёт на run. */
  move(a: Arm, land: number, T: number, over: boolean, run = 0) {
    a.land = land;
    a.phi = land - run - this.c.now.steer * a.side;
    a.loose = 0;
    this.slide[this.key(a)] = false;
    a.go(a.rim, { T, fly: POSES.reach, dep: over ? OVER : BACK, arr: over ? OVER2 : BACK2, shut: 0.7, wrist: over ? 0.95 : 0.85 });
    this.veer[this.key(a)] = 0;
    this.swaps++;
  }
  /** Перевести руку по ободу к её обычному месту, не отрывая: пальцы ослабли. */
  slideTo(a: Arm) {
    if (a.anchor.rim && a.arrived) this.glide(a, a.base, 0);
  }
  /** Обод скользит в пальцах, рука идёт к углу want без скачка скорости. */
  private glide(a: Arm, want: number, dt: number) {
    const k = this.key(a),
      sp = this.path[k];
    if (!this.slide[k]) {
      this.slide[k] = true;
      sp.x = a.theta;
      sp.v = this.c.omega * a.side;
    } else a.phi = sp.step(want, dt) - this.c.now.steer * a.side;
    a.loose = damp(a.loose, 1, 18, dt);
    this.rub = Math.max(this.rub, Math.abs(this.c.omega * a.side - sp.v));
  }
  /** Пальцы сжались: рука подхватывает ход обода. */
  private hold(a: Arm) {
    if (!this.slide[this.key(a)]) return;
    this.slide[this.key(a)] = false;
    a.land = a.theta;
    a.go(a.rim, { T: 0.2, soft: true });
  }
  /** steerEnd — куда руль придёт в этом повороте. */
  update(dt: number, steerEnd: number) {
    const { c, R, L } = this,
      s = c.now.steer,
      w = c.omega,
      fast = Math.abs(w),
      winding = fast > 0.35 && s * w >= 0,
      back = s * w < 0 && fast > 0.15;
    this.gain = damp(this.gain, dt > 0 ? (fast - this.fast) / dt : 0, 10, dt);
    this.fast = fast;
    this.still = fast < 0.25 ? this.still + dt : 0;
    this.rub = 0;
    for (const a of [R, L]) {
      if (!a.anchor.rim) continue;
      const o = a === R ? L : R,
        key = this.key(a),
        wo = w * a.side,
        th = a.theta;
      if (!a.arrived || !this.free(a)) {
        if (!a.arrived && o.anchor.rim) {
          // вторая рука уехала не туда, куда думали: садимся чуть дальше от неё
          const rest = Math.min(Math.abs(steerEnd - s), fast * (a.T - a.t)) * Math.sign(w) * o.side * (this.slide[this.key(o)] ? 0 : 1),
            there = Math.PI - o.theta - rest,
            gap = a.land - there,
            want = o.arrived ? Math.sign(gap || 1) * Math.max(0, Math.min(2.2, (APART * 1.08 - Math.abs(gap)) * 11)) : 0;
          this.veer[key] = damp(this.veer[key], want, 14, dt);
          a.land += this.veer[key] * dt;
          a.phi += this.veer[key] * dt;
        }
        if (this.free(a) || !this.slide[key]) a.loose = damp(a.loose, 0, 12, dt);
        continue;
      }
      const up = wo > 0,
        left = up ? LIMIT.up - th : th - LIMIT.low;
      // перехват: одному из двух не хватит хода. Отпускает тот, у кого его меньше, пока второй ещё может вести
      if (winding && o.anchor.rim) {
        const T = Math.max(0.4, Math.min(0.66, 0.35 + 0.55 / Math.max(1, fast))),
          rest = Math.abs(steerEnd - s),
          // насколько уйдёт обод, пока рука летит
          run = Math.min(rest, Math.max(0, fast * T + 0.5 * this.gain * T * T)),
          oleft = o.onWheel && !this.slide[this.key(o)] ? (up ? o.theta - LIMIT.low : LIMIT.up - o.theta) : -1,
          span = up ? th - LIMIT.catchLow : LIMIT.catchTop - th;
        if ((rest > left || rest > oleft) && span > 0.35 && left < oleft && oleft > run * 0.85 && (left < 0.3 || oleft < run * 1.45 + 0.25)) {
          // ладони не ложатся друг на друга: своя — позади чужой, а не выйдет — перед ней
          const there = Math.PI - o.theta + Math.sign(wo) * run;
          let land = up ? Math.min(LIMIT.catchLow, there - APART) : Math.max(LIMIT.catchTop, there + APART);
          if (land > LIMIT.up) land = there - APART;
          this.move(a, land, T, !up && land > there, Math.sign(wo) * run);
          continue;
        }
      }
      if (this.slide[key]) {
        // выход из поворота кончился: рука доходит до своего места и сжимает пальцы
        if (winding && left > 0.12) this.hold(a);
        else if (winding) this.glide(a, up ? LIMIT.up : LIMIT.low, dt);
        else {
          // чужая рука садится рядом — подвинуться
          const room = o.anchor.rim ? Math.PI - (o.arrived ? o.theta : o.land) - APART * 0.95 : 9;
          this.glide(a, Math.min(room, a.base + Math.max(-0.2, Math.min(0.2, wo * 0.05))), dt);
          if (Math.abs(a.theta - a.base) < 0.05 && fast < 0.3) this.hold(a);
        }
        continue;
      }
      a.loose = damp(a.loose, 0, 9, dt);
      // хват увело далеко от обычного места: phi — угол, на который рука придёт, когда руль встанет прямо
      if (back && Math.abs(a.phi - a.base) > 32 * DEG && Math.abs(s) > 0.2) {
        // руки скрещены: верхняя перелетает на свою сторону, нижняя скользит
        if (R.theta + L.theta > Math.PI - APART * 0.7 && o.onWheel && a.theta >= o.theta) {
          this.move(a, a.base, 0.55, true);
          continue;
        }
        this.glide(a, a.base, dt);
        continue;
      }
      // край хода, а сменить некому
      if (left < 0.1 && fast > 0.05 && !back) this.glide(a, up ? LIMIT.up : LIMIT.low, dt);
      // руль спокоен, а рука не на своём месте
      else if (this.still > 0.7 && Math.abs(th - a.base) > 0.22 && o.onWheel && Math.abs(s) < 0.35) this.move(a, a.base, 0.75, false);
    }
  }
}
