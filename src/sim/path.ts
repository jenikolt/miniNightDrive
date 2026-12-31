// Путь машины: отрезок улицы со сдвигом от оси и кривая перекрёстка. Кривизна всюду непрерывна.
import type { Street, Turn } from './schema';
import { axisOf, frame, type Axis } from './shape';
import { yawOf } from './curve';
import { BODY } from '../core/layout';

/** Положение на пути: курс и кривизна (+ влево). rate — метров пути на метр параметра. */
export interface Pose {
  x: number;
  z: number;
  yaw: number;
  k: number;
  rate: number;
}
export const pose = (): Pose => ({ x: 0, z: 0, yaw: 0, k: 0, rate: 1 });
export const wrap = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
const f = frame();
/** Угол руля по кривизне пути, рад. */
export const wheel = (k: number) => 14 * Math.atan(BODY.base * k);
/** Быстрее руки не перехватят обод: в городе держим запас до 4.3 рад/с. */
export const HAND = 3.75;
/** Длина перестроения на by метров при скорости v: руль успевает, бок не тянет. */
export const shiftLen = (by: number, v: number) =>
  Math.max(Math.cbrt((14 * BODY.base * 60 * Math.abs(by) * v) / HAND), v * Math.sqrt((5.8 * Math.abs(by)) / 1.7), 9);
/** Наибольшая скорость на перестроении длиной len. */
export const shiftSpeed = (by: number, len: number) =>
  Math.min((HAND * len ** 3) / (14 * BODY.base * 60 * Math.abs(by) + 1e-6), len * Math.sqrt(2.1 / (5.8 * Math.abs(by) + 1e-6)));
interface Shift {
  at: number;
  len: number;
  by: number;
}
/** Проезд по улице. Параметр v — метры по оси от точки входа. */
export class Along {
  axis: Axis;
  /** Где кончается: начало кривой перекрёстка. */
  end: number;
  shifts: Shift[] = [];
  constructor(
    public street: Street,
    public dir: 1 | -1,
    /** Место входа на оси улицы. */
    public s0: number,
    /** Сдвиг вправо от оси по ходу. */
    public off: number,
  ) {
    this.axis = axisOf(street);
    this.end = dir > 0 ? this.axis.len - s0 : s0;
  }
  s(v: number) {
    return this.s0 + this.dir * v;
  }
  v(s: number) {
    return (s - this.s0) * this.dir;
  }
  offset(v: number) {
    let o = this.off;
    for (const q of this.shifts) {
      const t = Math.min(1, Math.max(0, (v - q.at) / q.len));
      o += q.by * t * t * t * (t * (6 * t - 15) + 10);
    }
    return o;
  }
  /** Сдвиг после всех перестроений и место, где они кончаются. */
  get target() {
    return this.shifts.reduce((a, q) => a + q.by, this.off);
  }
  get settled() {
    return this.shifts.reduce((a, q) => Math.max(a, q.at + q.len), 0);
  }
  at(v: number, out: Pose): Pose {
    let o = this.off,
      o1 = 0,
      o2 = 0;
    for (const q of this.shifts) {
      const t = (v - q.at) / q.len;
      if (t >= 1) o += q.by;
      else if (t > 0) {
        o += q.by * t * t * t * (t * (6 * t - 15) + 10);
        o1 += (q.by * 30 * t * t * (t - 1) * (t - 1)) / q.len;
        o2 += (q.by * 60 * t * (2 * t * t - 3 * t + 1)) / (q.len * q.len);
      }
    }
    this.axis.frame(this.s(v), f);
    const d = this.dir,
      k = f.k * d,
      a = 1 + k * o,
      n = Math.hypot(a, o1),
      tx = f.tx * d,
      tz = f.tz * d;
    out.x = f.x - tz * o;
    out.z = f.z + tx * o;
    out.yaw = yawOf(tx, tz) - Math.atan(o1 / a);
    out.k = (a * (k * a - o2) + 2 * k * o1 * o1) / (n * n * n);
    out.rate = n;
    return out;
  }
}
/** Кривая перекрёстка, посчитанная точками. */
export class Cross {
  s: number[] = [];
  x: number[] = [];
  z: number[] = [];
  yaw: number[] = [];
  k: number[] = [];
  end = 0;
  /** Наибольшая кривизна по модулю и скорость прохода, м/с. */
  peak = 0;
  speed = 9;
  /** Длина выхода из дуги: руль возвращается, можно разгоняться. */
  exit = 0;
  /** Откуда начинается на прежней улице (v) и куда приходит. */
  from = 0;
  next!: Along;
  private i = 0;
  constructor(public turn: Turn) {}
  add(s: number, x: number, z: number, yaw: number, k: number) {
    this.s.push(s);
    this.x.push(x);
    this.z.push(z);
    this.yaw.push(yaw);
    this.k.push(k);
    this.end = s;
    if (Math.abs(k) > Math.abs(this.peak)) this.peak = k;
  }
  private find(v: number) {
    const s = this.s;
    let i = this.i;
    if (s[i] > v) i = 0;
    while (i < s.length - 2 && s[i + 1] < v) i++;
    return (this.i = i);
  }
  bend(v: number) {
    const i = this.find(v),
      t = Math.min(1, Math.max(0, (v - this.s[i]) / (this.s[i + 1] - this.s[i])));
    return this.k[i] + (this.k[i + 1] - this.k[i]) * t;
  }
  at(v: number, out: Pose): Pose {
    const i = this.find(v),
      l = this.s[i + 1] - this.s[i],
      t = Math.min(1, Math.max(0, (v - this.s[i]) / l)),
      m = (a: number[]) => a[i] + (a[i + 1] - a[i]) * t;
    out.x = m(this.x);
    out.z = m(this.z);
    out.yaw = this.yaw[i] + wrap(this.yaw[i + 1] - this.yaw[i]) * t;
    out.k = m(this.k);
    out.rate = 1;
    return out;
  }
}
const p = pose(),
  q = pose();
/** Прямо: кривая пятой степени, на концах совпадают место, курс и кривизна. */
export function straight(a: Along, from: number, b: Along): Cross {
  const c = new Cross('straight');
  a.at(from, p);
  b.at(0, q);
  const L = Math.hypot(q.x - p.x, q.z - p.z),
    ax = -Math.sin(p.yaw) * L,
    az = -Math.cos(p.yaw) * L,
    bx = -Math.sin(q.yaw) * L,
    bz = -Math.cos(q.yaw) * L,
    // влево от хода: (−cos yaw, sin yaw)
    cx = -Math.cos(p.yaw) * p.k * L * L,
    cz = Math.sin(p.yaw) * p.k * L * L,
    dx = -Math.cos(q.yaw) * q.k * L * L,
    dz = Math.sin(q.yaw) * q.k * L * L,
    poly = (p0: number, v0: number, a0: number, p1: number, v1: number, a1: number) => {
      const d = p1 - p0;
      return [
        p0,
        v0,
        a0 / 2,
        10 * d - 6 * v0 - 4 * v1 - 1.5 * a0 + 0.5 * a1,
        -15 * d + 8 * v0 + 7 * v1 + 1.5 * a0 - a1,
        6 * d - 3 * v0 - 3 * v1 - 0.5 * a0 + 0.5 * a1,
      ];
    },
    X = poly(p.x, ax, cx, q.x, bx, dx),
    Z = poly(p.z, az, cz, q.z, bz, dz),
    n = Math.ceil(L / 0.5);
  let s = 0,
    px = p.x,
    pz = p.z;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      val = (w: number[]) => w[0] + t * (w[1] + t * (w[2] + t * (w[3] + t * (w[4] + t * w[5])))),
      d1 = (w: number[]) => w[1] + t * (2 * w[2] + t * (3 * w[3] + t * (4 * w[4] + t * 5 * w[5]))),
      d2 = (w: number[]) => 2 * w[2] + t * (6 * w[3] + t * (12 * w[4] + t * 20 * w[5])),
      x = val(X),
      z = val(Z),
      ux = d1(X),
      uz = d1(Z);
    s += Math.hypot(x - px, z - pz);
    px = x;
    pz = z;
    c.add(s, x, z, yawOf(ux, uz), (d2(X) * uz - d2(Z) * ux) / Math.hypot(ux, uz) ** 3);
  }
  c.from = from;
  c.next = b;
  return c;
}
const DS = 0.2,
  /** Плавный ход руля: 0..1. */
  soft = (t: number) => t * t * (3 - 2 * t);
/** Дуга с заданным ходом руля: отрезки [длина, кривизна в конце]. Записывает точки в c, если он дан; конец — в q. */
function trace(start: Pose, legs: readonly (readonly [number, number])[], c?: Cross) {
  let total = 0;
  for (const l of legs) total += l[0];
  const n = Math.max(8, Math.ceil(total / DS)),
    ds = total / n;
  let { x, z, yaw } = start,
    k = start.k,
    leg = 0,
    base = 0,
    k0 = start.k;
  c?.add(0, x, z, yaw, k);
  const bend = (s: number) => {
    while (leg < legs.length - 1 && s > base + legs[leg][0]) {
      base += legs[leg][0];
      k0 = legs[leg++][1];
    }
    const [l, k1] = legs[leg];
    return k0 + (k1 - k0) * (l > 0 ? soft(Math.min(1, (s - base) / l)) : 1);
  };
  for (let i = 1; i <= n; i++) {
    const s = i * ds,
      km = bend(s - ds / 2),
      ke = bend(s),
      my = yaw + ((k + km) * ds) / 4,
      dy = ((k + 4 * km + ke) * ds) / 6;
    x -= Math.sin(my + (km * ds) / 48) * ds;
    z -= Math.cos(my + (km * ds) / 48) * ds;
    yaw += dy;
    k = ke;
    c?.add(s, x, z, yaw, k);
  }
  q.x = x;
  q.z = z;
  q.yaw = yaw;
  q.k = k;
}
/**
 * Поворот с a на b (b — улица с началом у перекрёстка). Подбирает начало и длину дуги так, чтобы выйти точно в свою полосу.
 * Вход и выход из дуги такие длинные, чтобы руки успели перехватить руль на этой скорости.
 * peak — наибольшая кривизна со знаком; swing — для разворота: сначала чуть вправо, величину подбирает сам. null — не сошлось.
 */
export function arc(a: Along, near: number, b: Along, peak: number, speed: number, turn: Turn): Cross | null {
  const back = turn === 'back',
    // путь, за который руль успевает повернуться на кривизну k
    turnIn = (k: number) => ((1.5 * wheel(Math.abs(k))) / HAND) * speed,
    ramp = turnIn(peak);
  let start = near,
    hold = Math.max(0.5, ((back ? Math.PI : Math.PI / 2) - Math.abs(peak) * ramp) / Math.abs(peak)),
    swing = back ? -peak * 0.3 : 0,
    s = b.s0,
    side = 0,
    turned = 0;
  // угол мал — дуги не хватает: руль не доходит до упора
  const legs = (): [number, number][] => {
      const top = peak * (1 + Math.min(0, hold) / 8),
        r = turnIn(top),
        w = turnIn(swing),
        h = Math.max(0, hold);
      return back
        ? // груша: чуть вправо, петля влево, чуть вправо
          [
            [w + 0.5, swing],
            [r + w, top],
            [h, top],
            [r + w, swing],
            [w + 0.5, b.dir * axisK(b, s)],
          ]
        : [
            [r, top],
            [h, top],
            [r, b.dir * axisK(b, s)],
          ];
    },
    run = (c?: Cross) => {
      a.at(start, p);
      trace(p, legs(), c);
      const r = b.axis.project(q.x, q.z, s);
      s = r.s;
      side = r.side * b.dir - b.off;
      b.axis.frame(s, f);
      turned = wrap(q.yaw - yawOf(f.tx * b.dir, f.tz * b.dir));
    };
  for (let n = 0; n < 14; n++) {
    run();
    const e1 = side,
      e2 = turned;
    if (Math.abs(e1) < 1e-4 && Math.abs(e2) < 1e-5) {
      const c = new Cross(turn);
      run(c);
      b.s0 = s;
      b.end = b.dir > 0 ? b.axis.len - s : s;
      c.from = start;
      c.next = b;
      c.speed = speed;
      c.exit = back ? 1 : ramp;
      return c;
    }
    const h = 0.01,
      keep = s;
    hold += h;
    run();
    const a1 = (side - e1) / h,
      a2 = (turned - e2) / h;
    hold -= h;
    let b1: number, b2: number;
    if (back) {
      const g = 0.001;
      swing += g;
      run();
      b1 = (side - e1) / g;
      b2 = (turned - e2) / g;
      swing -= g;
    } else {
      start += h;
      run();
      b1 = (side - e1) / h;
      b2 = (turned - e2) / h;
      start -= h;
    }
    s = keep;
    const det = a1 * b2 - a2 * b1;
    if (Math.abs(det) < 1e-9) return null;
    const dh = (-e1 * b2 + e2 * b1) / det,
      dx = (-e2 * a1 + e1 * a2) / det;
    hold = Math.max(-7, hold + Math.max(-4, Math.min(4, dh)));
    if (back) swing += Math.max(-0.08, Math.min(0.08, dx));
    else start += Math.max(-8, Math.min(8, dx));
    if (Math.abs(swing) > 0.21 || !isFinite(start + hold + swing)) return null;
  }
  return null;
}
/** Кривизна полосы улицы b в точке s, по ходу a→b. */
function axisK(b: Along, s: number) {
  b.axis.frame(s, f);
  return f.k / (1 + f.k * b.off * b.dir);
}
