// Водитель: спокойная рука. Скорость, передачи, поворотник и список upcoming, по которому руки опережают машину.
import type { Drive, Turn, Upcoming } from './schema';
import { STEP } from './schema';
import type { City } from './city';
import { Along, Cross, pose, shiftLen, shiftSpeed, wheel } from './path';
import { LANE, Route, type Plan } from './route';
import { PACE } from './tables';
import { clamp, mix, random, type Rand } from './random';
import { park, type Halt } from './park';

const BRAKE = 1.7,
  /** Скорости, с которых пора вверх, и ниже которых пора вниз. */
  UP = [0, 4.3, 7.7, 12.2, 15.4, 99],
  DOWN = [0, 0, 3.2, 6.6, 10.4, 13.4],
  TOP = [8, 8, 14, 20.5, 27, 35],
  /** Заметный изгиб, 1/м. */
  BEND = 0.0035,
  /** Взгляд вперёд: шаг, с, и число шагов при поиске стоянки. */
  DT = 0.1,
  LOOK = 170;
interface Event {
  u: Upcoming;
  fire?: () => void;
  /** Место на пути: срок уточняется прогнозом, пока событие не началось. */
  at?: number;
  fired: boolean;
}
export class Driver {
  car: Drive;
  private at: Along | Cross;
  /** Пройдено по текущему куску и всего по плану, м. */
  private v = 0;
  private path = 0;
  private plan: Plan | null = null;
  /** Решение о перекрёстке объявлено: поворотник, перестроение. */
  private set = false;
  private pace: number;
  private nextPace = 10;
  private halt: (Halt & { left: number }) | null = null;
  /** Колёса стоят; wait — секунд до трогания. */
  private still = false;
  private wait = 0;
  private events: Event[] = [];
  /** Изгибы, снятые при смене плана: могут вернуться. */
  private stale: Event[] = [];
  private id = 0;
  private route: Route;
  private r: Rand;
  private p = pose();
  private q = pose();
  private w = { v: 0, ff: 0 };
  private tick = 0;
  private scanned = 0;
  private lastShift = -9;
  private time = 0;
  private later: 'go' | 'stop' | null = null;
  private smoothRpm = 0.3;
  private rain = 0;
  /** Прогноз: путь и скорость через каждые DT секунд. */
  private fx = new Float32Array(LOOK + 1);
  private fv = new Float32Array(LOOK + 1);
  private look = 0;
  constructor(
    private city: City,
    seed: number,
  ) {
    this.r = random(mix(seed, 37));
    this.route = new Route(city, random(mix(seed, 41)));
    const s = city.streets.get('1:0,0')!,
      a = new Along(s, 1, 24, LANE[s.kind].outer);
    this.at = a;
    this.car = {
      mode: 'drive',
      x: 0,
      z: 0,
      yaw: 0,
      speed: 8,
      accel: 0,
      lateral: 0,
      steer: 0,
      gear: 3,
      shifting: 0,
      rpm: 0.4,
      brake: 0,
      handbrake: false,
      signal: 0,
      wish: null,
      next: 'straight',
      nextIn: 100,
      upcoming: [],
      odo: 0,
      street: s.kind,
      district: 'plain',
      stop: null,
    };
    this.pace = this.paceOf(a);
    this.decide();
    this.place();
    this.where();
  }
  private paceOf(a: Along) {
    const [lo, hi] = PACE[a.street.kind];
    return this.r.range(lo, hi) * (1 - 0.07 * this.rain);
  }

  // ——— просьбы игрока
  wish(t: Turn) {
    this.car.wish = t;
    // у бордюра желание ждёт: сначала встанем, потом решим
    if (!(this.at instanceof Along) || this.plan?.turn === t || this.car.mode === 'stopping') return;
    const p = this.route.plan(this.at, t);
    if (!p || !this.fits(p, true)) return;
    this.accept(p);
    // от нового решения сроки меняются сразу, а не через пару взглядов
    if (!this.still) this.glance(1);
  }
  stop() {
    const c = this.car;
    this.later = null;
    if (c.mode === 'parked' || c.mode === 'stopping') return;
    if (this.still) {
      // ещё не тронулись: снова на ручник
      this.wait = 0;
      this.clear();
      this.settle();
      c.mode = 'stopping';
      return;
    }
    // начатое перестроение закончим, задуманное отменим
    const { at } = this;
    if (at instanceof Along) {
      // близкий поворот закончим, остальное отменяется: прямо доедем быстрее
      if (!this.set || this.plan!.turn === 'straight' || this.reach(this.plan!.cross.from - this.v) > 4) {
        const old = at.shifts;
        this.cancel(at, this.v);
        const p = [this.route.plan(at, 'straight')!, this.route.plan(at, 'straight', Math.max(this.v, at.settled))!].find(p =>
          this.fits(p, true),
        );
        if (p) this.accept(p);
        else at.shifts = old;
      }
    }
    this.foresee(LOOK);
    const h = park(
      this.city,
      this.route,
      this.ahead(),
      c.speed,
      x => this.reach(x),
      x => this.speedAt(x),
    );
    if (!h) {
      this.later = 'stop';
      return;
    }
    c.mode = 'stopping';
    this.halt = { ...h, left: h.x };
    if (h.on !== this.at) {
      if (this.at instanceof Along && !this.set) this.commit();
      this.shiftTo(h.on, h.off, h.v - h.ramp - 2, h.ramp, true);
      return;
    }
    // встаём до перекрёстка: поворот откладывается
    this.set = false;
    this.drop(e => e.u.kind === 'turn');
    this.plan = this.route.plan(h.on, 'straight', h.v);
    this.shiftTo(h.on, h.off, h.v - h.ramp - 2, h.ramp, true);
    this.blink(1, 0.45);
  }
  go() {
    const c = this.car;
    this.later = null;
    if (c.mode === 'drive' || c.mode === 'starting') return;
    if (c.mode === 'stopping') {
      if (this.still || this.halt!.left < 3) {
        this.later = 'go';
        return;
      }
      // передумали на ходу: возвращаемся в полосу; если до перекрёстка тесно — сначала встанем
      const h = this.halt!;
      if (h.on === this.at && this.roomBack(h.on, LANE[h.on.street.kind].outer - h.off) < 0) {
        this.later = 'go';
        return;
      }
      this.halt = null;
      c.mode = 'drive';
      this.drop(e => e.u.kind === 'halt' || (e.u.kind === 'signal' && !e.fired));
      if (h.on !== this.at) {
        h.on.shifts = [];
        return;
      }
      this.rejoin();
      this.blink(0, 0.6);
      return;
    }
    c.mode = 'starting';
    this.halt = null;
    this.wait = 2.1;
    this.blink(-1, 0.4);
    this.shift(1, 1, 0.8);
    this.event('go', this.wait, 1.4, 0, () => {
      c.handbrake = false;
      c.stop = null;
      this.still = false;
    });
    this.rejoin();
  }
  /** Дождь начался или кончился: рычажок дворников. */
  wipers(on: boolean) {
    this.event('wipers', 1.6, 0.6, on ? 1 : 0);
  }
  setRain(v: number) {
    this.rain = v;
  }

  // ——— план
  /** Успеваем ли показать поворотник, перестроиться, затормозить. */
  private fits(p: Plan, asked: boolean): boolean {
    const a = this.at as Along,
      v = this.car.speed,
      d = p.cross.from - this.v,
      vt = p.cross.speed;
    if (d < 0.5 || a.settled > p.cross.from) return false;
    if (Math.abs(p.lane - a.target) > 0.05 && d < 27 + Math.max(v * 1.6, a.settled - this.v)) return false;
    if (p.turn === 'straight') return true;
    if (v > vt && (v * v - vt * vt) / (2 * d) > 2) return false;
    return d / Math.max(2, (v + vt) / 2) + this.wait > (asked ? 3.1 : 3.6);
  }
  private decide() {
    const a = this.at as Along,
      list = this.route.prefer(a, this.car.odo);
    this.set = false;
    this.plan = null;
    if (this.car.wish) list.unshift(this.car.wish, ...(this.car.wish === 'back' ? this.route.roomy(a) : []));
    for (const t of list) {
      const p = this.route.plan(a, t);
      if (p && this.fits(p, false)) return this.accept(p);
    }
    // перекрёсток совсем рядом: прямо, как едем
    this.accept(this.route.plan(a, 'straight', Math.max(this.v, a.settled))!);
  }
  private accept(p: Plan) {
    const { car } = this,
      dir = p.turn === 'straight' ? 0 : p.turn === 'right' ? 1 : -1;
    this.plan = p;
    this.set = false;
    this.drop(e => e.u.kind === 'turn' || (e.u.kind === 'signal' && !e.fired && car.mode === 'drive'));
    if (car.mode === 'drive' && car.signal && car.signal !== dir) this.blink(0, 0.4);
  }
  /** Перестроиться. keep — после того, что уже задумано, а не вместо него. */
  private shiftTo(a: Along, off: number, at: number, len: number, keep = false) {
    const v = this.at === a ? this.v : 0;
    if (!keep) this.cancel(a, v);
    const by = off - a.target;
    if (Math.abs(by) < 0.01) return;
    const from = Math.max(at, v);
    a.shifts.push({ at: from, len, by });
    this.rescan(a, from);
  }
  /** Отменить перестроения, до которых ещё не доехали. */
  private cancel(a: Along, v: number) {
    for (const q of a.shifts) if (q.at >= v) this.rescan(a, q.at);
    a.shifts = a.shifts.filter(q => q.at < v);
  }
  /** Путь изменился с места v на куске a: изгибы дальше него объявить заново, ближние остаются в силе. */
  private rescan(a: Along, v: number) {
    const x = this.ahead().find(q => q.on === a)?.x ?? 0,
      from = this.path + Math.max(0, x + v - 1);
    const old = (e: Event) => e.u.kind === 'bend' && !e.fired && e.at! >= from;
    this.stale.push(...this.events.filter(old));
    this.drop(old);
    this.scanned = Math.min(this.scanned, from);
  }
  /** Решение принято: перестроение, поворотник, событие поворота. */
  private commit() {
    const a = this.at as Along,
      p = this.plan!,
      v = this.car.speed,
      d = p.cross.from - this.v;
    this.set = true;
    if (Math.abs(p.lane - a.target) > 0.01) {
      // руль уже обещан рукам (съезжаем от бордюра): то же движение начнётся там же, только станет длиннее
      const due = a.shifts.find(q => q.at >= this.v);
      this.cancel(a, this.v);
      const same = due && due.by * (p.lane - a.target) > 0,
        at = same ? due.at : Math.max(a.settled, this.v + Math.min(v * 1.5, Math.max(v * 1.3, d - 40)));
      // и руль войдёт в него так же резво, иначе начало уползёт
      const len = Math.min(same ? due.len * Math.sqrt((p.lane - a.target) / due.by) : 46, p.cross.from - at - 0.5);
      if (len < shiftLen(p.lane - a.target, 3)) {
        // уже не перестроиться: прямо, как едем
        this.accept(this.route.plan(a, 'straight', Math.max(this.v, a.settled))!);
        this.set = true;
        return;
      }
      this.shiftTo(a, p.lane, at, len);
    }
    if (p.turn === 'straight') return;
    this.drop(e => e.u.kind === 'shift' && !e.fired && e.u.gear! > this.car.gear);
    const dir = p.turn === 'right' ? 1 : -1,
      T = this.reach(d);
    this.blink(dir, clamp(T - 4.2, 0.35, 0.9));
    this.event('turn', T, p.cross.end / p.cross.speed, dir, undefined, { steer: wheel(p.cross.peak) }).at = this.path + d;
  }
  /** Где начнём возвращаться в полосу и сколько метров останется в запасе. */
  private back(a: Along) {
    const at = Math.max(this.v + (this.still ? 0.6 : this.car.speed * 1.6 + 1.2), a.settled);
    return { at, room: a.end - this.route.mouth(a) - 0.6 - at };
  }
  private roomBack(a: Along, by = LANE[a.street.kind].outer - a.target) {
    return this.back(a).room - shiftLen(by, Math.max(4, this.car.speed));
  }
  /** От бордюра обратно в полосу и дальше по плану. */
  private rejoin() {
    const a = this.at as Along,
      v = this.car.speed,
      off = LANE[a.street.kind].outer;
    // тесно: через перекрёсток прямо с того места, где стоим, в полосу вернёмся на нём
    this.cancel(a, this.v);
    if (this.roomBack(a) < 0) return this.accept(this.route.plan(a, 'straight', Math.max(this.v, a.settled))!);
    const { at, room } = this.back(a);
    this.shiftTo(a, off, at, Math.min(shiftLen(off - a.target, Math.max(6, v)), room));
    this.decide();
  }
  /** Куски пути впереди: кусок и сколько метров до его начала (отрицательно — уже едем). */
  private ahead(): { on: Along | Cross; x: number }[] {
    const l: { on: Along | Cross; x: number }[] = [{ on: this.at, x: -this.v }];
    if (this.at instanceof Along) {
      if (this.plan) {
        const x = this.plan.cross.from - this.v;
        l.push({ on: this.plan.cross, x }, { on: this.plan.cross.next, x: x + this.plan.cross.end });
      }
    } else l.push({ on: this.at.next, x: this.at.end - this.v });
    return l;
  }

  // ——— скорость
  /** Желаемая скорость в x метрах отсюда и торможение, которое её держит. */
  private want(x: number) {
    const { at, halt, w } = this,
      cross = at instanceof Cross ? at : this.plan!.cross,
      x0 = at instanceof Cross ? -this.v : cross.from - this.v;
    let v = this.pace,
      ff = 0;
    if (x < x0) {
      const vt = cross.turn === 'straight' ? Math.min(this.nextPace * 0.94, v * 0.94, cross.speed) : cross.speed,
        e = Math.sqrt(vt * vt + 2 * BRAKE * Math.max(0, x0 - x - 1.5));
      if (e < v) {
        v = e;
        ff = -BRAKE;
      }
    } else if (x < x0 + cross.end) {
      if (cross.turn === 'straight') v = Math.min(this.nextPace * 0.94, v * 0.94, cross.speed);
      else {
        const rest = x0 + cross.end - x;
        v = cross.speed * (rest < cross.exit * 0.4 ? 1.4 - rest / cross.exit : 1);
      }
    } else v = this.nextPace;
    // на перестроении руль успевает только до этой скорости
    for (let i = at instanceof Along ? 0 : 1; i < 2; i++) {
      const on = i ? cross.next : (at as Along),
        y = i ? x - x0 - cross.end : x + this.v;
      for (const q of on.shifts) {
        if (y >= q.at + q.len) continue;
        const top = Math.max(1.2, shiftSpeed(q.by, q.len)),
          d = q.at - y,
          t = d > 0 ? Math.sqrt(top * top + 2 * BRAKE * d) : top;
        if (t < v) {
          v = t;
          ff = d > 0 ? -BRAKE : 0;
        }
      }
    }
    if (halt) {
      const d = Math.max(0, halt.left - x),
        e = Math.min(Math.sqrt(2.9 * d), d / 0.75);
      if (e < v) {
        v = e;
        ff = d > 0.8 ? -1.45 : -e / 0.75;
      }
    }
    w.v = v;
    w.ff = ff;
    return w;
  }
  private law(v: number, a: number, x: number, dt: number): number {
    const w = this.want(x),
      goal = clamp((w.v - v) * 1.5 + (v > w.v - 0.6 ? w.ff : 0), -2.9, 1.35 - v * 0.03);
    return a + clamp(goal - a, (goal < 0 ? -4 : -2.5) * dt, 2 * dt);
  }
  /** Прогноз на n шагов по DT. */
  private foresee(n: number) {
    let { speed: v, accel: a } = this.car,
      x = 0;
    this.fx[0] = 0;
    this.fv[0] = v;
    for (let i = 1; i <= n; i++) {
      a = this.law(v, a, x, DT);
      v = Math.max(0, v + a * DT);
      x += v * DT;
      this.fx[i] = x;
      this.fv[i] = v;
    }
    this.look = n;
  }
  private index(x: number) {
    const { fx, look } = this;
    let i = 1;
    while (i < look && fx[i] < x) i++;
    return i;
  }
  /** Через сколько секунд проедем x метров. */
  private reach(x: number): number {
    if (x <= 0) return this.wait;
    const { fx, fv } = this,
      i = this.index(x);
    if (fx[i] < x) return this.wait + i * DT + (x - fx[i]) / Math.max(1, fv[i]);
    return this.wait + (i - 1 + (x - fx[i - 1]) / Math.max(1e-4, fx[i] - fx[i - 1])) * DT;
  }
  private speedAt(x: number) {
    return this.fv[this.index(x)];
  }

  // ——— события
  private event(kind: Upcoming['kind'], wait: number, sec: number, dir: -1 | 0 | 1, fire?: () => void, more?: Partial<Upcoming>): Event {
    const e: Event = { u: { kind, in: wait, sec, dir, id: ++this.id, ...more }, fire, fired: false };
    this.events.push(e);
    return e;
  }
  private drop(f: (e: Event) => boolean) {
    this.events = this.events.filter(e => !f(e));
  }
  private clear() {
    this.drop(e => !e.fired);
  }
  private blink(dir: -1 | 0 | 1, wait: number) {
    this.drop(e => e.u.kind === 'signal' && !e.fired);
    if (this.car.signal !== dir) this.event('signal', wait, 0.35, dir, () => (this.car.signal = dir));
  }
  private shift(gear: number, wait: number, sec = 0.9) {
    this.event('shift', wait, sec, 0, () => (this.lastShift = this.time), { gear });
  }
  /** Передачи: вниз до поворота и остановки, вверх на разгоне. Не чаще, чем успевает рука. */
  private gears() {
    const { car, fv, at, plan } = this,
      g = car.gear;
    if (!g || this.time - this.lastShift < 1.1 || this.events.some(e => e.u.kind === 'shift')) return;
    const inTurn = at instanceof Cross && at.turn !== 'straight',
      out = inTurn ? this.reach(at.end - this.v) : 0,
      turn = this.set && plan && plan.turn !== 'straight' && at instanceof Along ? this.reach(plan.cross.from - this.v) : 99,
      halt = this.halt ? this.reach(this.halt.left - 1) : 99;
    if (inTurn && out > 1.2) return;
    if (g > 2 && turn < 3.6) return this.shift(2, clamp(turn - 2.3, 0.45, 1.3), turn < 2 ? 0.75 : 0.9);
    if (g > 2 && halt < 5.4 && turn > 90) return this.shift(2, 0.8);
    if (halt < 7 || turn < 5.6 || this.time - this.lastShift < 2) return;
    for (let i = 0; i < 14; i++) {
      const t = i * DT;
      if (t < out + 0.15) continue;
      if (fv[i] > UP[g] && Math.min(fv[i + 12], fv[i + 26]) > UP[g] - 0.5) {
        let to = g + 1;
        while (to < 5 && fv[i] > UP[to] + 1) to++;
        return this.shift(to, Math.max(1, t));
      }
      if (g > 2 && fv[i] < DOWN[g] && fv[i + 10] < DOWN[g]) return this.shift(g - 1, Math.max(0.8, t));
    }
  }
  /** Кривизна пути в x метрах отсюда; null — там поворот на перекрёстке. */
  private bendAt(x: number): number | null {
    const l = this.ahead();
    for (let i = l.length - 1; i >= 0; i--) {
      const { on, x: x0 } = l[i];
      if (x < x0) continue;
      return on instanceof Along ? on.at(x - x0, this.q).k : on.turn === 'straight' ? on.bend(x - x0) : null;
    }
    return 0;
  }
  /** Пологие изгибы и перестроения: событие за пару секунд, один знак — одно движение. */
  private bends() {
    const { at, plan, path } = this;
    this.scanned = Math.max(this.scanned, path);
    if (at instanceof Cross && at.turn !== 'straight') this.scanned = Math.max(this.scanned, path + at.end - this.v);
    // пока не решили о перекрёстке, дальше него не заглядываем
    const far = path + Math.max(8, this.fx[24]),
      edge = at instanceof Along && !(this.set && plan!.turn === 'straight') ? path + plan!.cross.from - this.v : 1e12;
    while (this.scanned < Math.min(far, edge)) {
      const k = this.bendAt(this.scanned - path) ?? 0;
      if (Math.abs(k) < BEND) {
        this.scanned += 0.5;
        continue;
      }
      const from = this.scanned,
        sign = k > 0 ? 1 : -1,
        now = from <= path + 0.5 ? this.events.find(e => e.u.kind === 'bend' && e.fired && e.u.dir === -sign) : undefined;
      let peak = k,
        to = from;
      while (to < from + 90 && to < edge) {
        const q = this.bendAt(to - path);
        if (q === null || q * sign < BEND * 0.8) break;
        if (Math.abs(q) > Math.abs(peak)) peak = q;
        to += 1;
      }
      this.scanned = Math.max(to, from + 1);
      if (now) {
        // уже поворачиваем в эту сторону: то же движение, новая длина
        now.u.sec = -now.u.in + this.reach(to - path);
        now.u.steer = wheel(peak);
        continue;
      }
      const t = this.reach(from - path),
        // то же движение, что уже обещали рукам, остаётся тем же событием
        same = [...this.stale, ...this.events].find(
          e => e.u.kind === 'bend' && !e.fired && Math.abs(e.at! - from) < 3 && e.u.dir === -sign,
        );
      if (same) {
        same.at = from;
        same.u.sec = Math.max(0.6, this.reach(to - path) - t);
        same.u.steer = wheel(peak);
        this.drop(e => e === same);
        this.events.push(same);
        this.stale = this.stale.filter(e => e !== same);
        continue;
      }
      this.event('bend', t, Math.max(0.6, this.reach(to - path) - t), sign > 0 ? -1 : 1, undefined, { steer: wheel(peak) }).at = from;
    }
  }
  /** Встали: ручник, нейтраль, поворотник. */
  private settle() {
    const c = this.car,
      h = this.halt;
    c.speed = 0;
    c.accel = 0;
    this.still = true;
    this.drop(e => e.u.kind === 'halt' || (!e.fired && (e.u.kind === 'bend' || e.u.kind === 'shift' || e.u.kind === 'signal')));
    this.start(this.event('halt', 0, 2.4, 0));
    if (c.gear) this.shift(0, 0.35, 0.8);
    this.blink(0, 2);
    if (h) c.stop = { scene: h.scene, house: h.house, block: h.block };
  }

  // ——— шаг
  step() {
    const c = this.car;
    this.time += STEP;
    this.tick++;
    if (c.mode === 'parked' && this.later === 'go') this.go();
    if (c.mode === 'drive' && this.later === 'stop' && this.tick % 12 === 0) this.stop();
    let ds = 0;
    if (!this.still) {
      this.wait = 0;
      if (this.tick % 6 === 0) this.glance();
      let a = this.law(c.speed, c.accel, 0, STEP);
      if (c.shifting > 0.1 && a > 0) a = Math.min(a, 1.35 * (1 - 0.8 * c.shifting));
      c.accel = a;
      c.speed = Math.max(0, c.speed + a * STEP);
      ds = c.speed * STEP;
      if (c.mode === 'stopping' && this.halt && this.halt.left < 1.5 && (this.halt.left < 0.06 || c.speed < 0.05)) {
        ds = 0;
        this.settle();
      } else this.move(ds);
    } else if (this.wait > 0) {
      this.wait = Math.max(0, this.wait - STEP);
      if (this.tick % 6 === 0) this.glance();
    }
    this.run();
    this.place();
    if (this.tick % 15 === 0) this.where();
    this.city.update(c.x, c.z, -Math.sin(c.yaw), -Math.cos(c.yaw), ds, c.district);
  }
  /** Десять раз в секунду водитель смотрит вперёд. trust — насколько верить новому сроку против прежнего. */
  private glance(trust = 0.4) {
    const c = this.car,
      { at, plan } = this;
    this.foresee(90);
    if (at instanceof Along && plan && !this.set && c.mode !== 'stopping') {
      const d = plan.cross.from - this.v,
        need = Math.abs(plan.lane - at.target) > 0.05;
      if (this.reach(d) < (plan.turn === 'straight' ? 3 : 5.2) || (need && d < 40 + c.speed * 1.8)) this.commit();
    }
    this.bends();
    this.stale = this.stale.filter(e => e.at! > this.path + this.fx[24]);
    if (!this.still) this.gears();
    if (this.halt && !this.events.some(e => e.u.kind === 'halt')) {
      const t = this.reach(this.halt.left - 0.05);
      if (t < 6) this.event('halt', t, 2.4, 0).at = this.path + this.halt.left - 0.05;
    }
    for (const e of this.events)
      if (e.at !== undefined && !e.fired) {
        const t = this.reach(e.at - this.path);
        e.u.in += (t - e.u.in) * (e.u.in > 1.2 ? trust : 0.4);
        if (e.u.kind === 'turn' && plan) e.u.sec = this.reach(e.at - this.path + plan.cross.end) - t;
      }
  }
  private move(ds: number) {
    const c = this.car,
      dv = ds / this.at.at(this.v, this.p).rate;
    c.odo += ds;
    this.v += dv;
    this.path += dv;
    if (this.halt) this.halt.left -= dv;
    const end = this.at instanceof Along ? this.plan!.cross.from : this.at.end;
    if (this.v < end) return;
    const over = this.v - end;
    if (this.at instanceof Along) {
      const { cross, turn } = this.plan!;
      this.route.passed(this.at, turn, c.odo);
      if (c.wish === turn) c.wish = null;
      this.at = cross;
      this.v = over;
      this.nextPace = this.paceOf(cross.next);
      c.next = turn;
      for (const e of this.events) if (e.u.kind === 'turn' && !e.fired) this.start(e);
      return;
    }
    const { next: a, turn } = this.at;
    this.at = a;
    this.v = over;
    this.pace = this.nextPace;
    this.drop(e => e.u.kind === 'turn');
    if (this.halt?.on === a) {
      // куда дальше, решим, когда тронемся
      this.set = false;
      this.plan = this.route.plan(a, 'straight', this.halt.v);
      this.blink(1, 0.35);
      return;
    }
    if (turn !== 'straight') this.blink(0, 0.3);
    this.decide();
    // проспект: в правый ряд, если левый не понадобится
    const p = this.plan as Plan | null,
      l = LANE[a.street.kind];
    if (p && a.target < l.outer - 0.1 && p.turn === 'straight' && p.cross.next.street.kind === 'avenue' && p.cross.from > 66) {
      this.shiftTo(a, l.outer, this.v + c.speed * 1.6, 40);
      this.plan = this.route.plan(a, 'straight');
    }
  }
  private start(e: Event) {
    e.fired = true;
    e.u.in = Math.min(e.u.in, 0);
    e.fire?.();
  }
  private run() {
    const c = this.car;
    c.shifting = 0;
    for (const e of [...this.events]) {
      const u = e.u;
      u.in -= STEP;
      if (!e.fired) {
        // событие, привязанное к месту, ждёт этого места
        if (e.at !== undefined) u.in = this.path >= e.at && u.kind === 'bend' ? 0 : Math.max(u.in, 0.01);
        if (u.in <= 0) this.start(e);
      }
      if (!e.fired) continue;
      const k = clamp(-u.in / u.sec, 0, 1);
      if (u.kind === 'shift') {
        c.shifting = Math.sin(k * Math.PI);
        if (k >= 0.5) c.gear = u.gear!;
      } else if (u.kind === 'halt') {
        if (u.in < -1.1) c.handbrake = true;
        if (k === 1) c.mode = 'parked';
      } else if (u.kind === 'go' && k === 1 && c.mode === 'starting') {
        c.mode = 'drive';
        if (!this.set || this.plan!.turn === 'straight') this.blink(0, 0.8);
      }
    }
    this.drop(e => e.fired && e.u.in <= -e.u.sec && e.u.kind !== 'turn');
    this.events.sort((p, q) => p.u.in - q.u.in || p.u.id - q.u.id);
    c.upcoming.length = 0;
    for (const e of this.events) c.upcoming.push(e.u);
    if (this.at instanceof Along) {
      c.next = this.plan!.turn;
      c.nextIn = Math.max(0, this.plan!.cross.from - this.v);
    } else c.nextIn = 0;
  }
  private place() {
    const c = this.car,
      p = this.at.at(this.v, this.p),
      want = c.gear ? clamp(c.speed / TOP[c.gear], 0.12, 1) : 0.12;
    c.x = p.x;
    c.z = p.z;
    c.yaw = p.yaw;
    c.steer = wheel(p.k);
    c.lateral = c.speed * c.speed * p.k;
    c.brake = c.mode === 'parked' ? 0 : c.speed < 0.05 ? 0.4 : clamp((-c.accel - 0.35) / 2.4, 0, 1);
    this.smoothRpm += (Math.max(0.12, want * (1 - 0.3 * c.shifting)) - this.smoothRpm) * 0.12;
    c.rpm = this.smoothRpm;
  }
  private where() {
    const c = this.car,
      a = this.at instanceof Along ? this.at : this.v > this.at.end / 2 ? this.at.next : null;
    if (!a) return;
    c.street = a.street.kind;
    c.district = this.city.rightOf(a.street, a.dir)?.b.district ?? c.district;
  }
}
