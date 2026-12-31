// Вода на стёклах: каждая капля — частица с местом, объёмом и скоростью. Чистый счёт без three.js, метры и секунды.
// Сидячая капля растёт от попаданий и держится трением; когда силы его пересиливают, бежит рывками, теряет воду дорожкой и собирает встречных.
import { BLADE, PANE, REACH, WIPERS, rimHigh, rimLow, wiperAngle } from './wipeArc';
/** Что действует на воду. */
export interface Ride {
  /** Дождь по стеклу 0..1, скорость м/с, разгон м/с² (+ вперёд), боковое ускорение м/с² (+ прижимает вправо), фаза щёток 0..1. */
  rain: number;
  speed: number;
  accel: number;
  lateral: number;
  wiper: number;
}
export type PaneKind = 'front' | 'side';
/** Полуразмеры r — радиус пятна на стекле. */
export const SIZE = {
  born: 0.0005, // самая мелкая капля
  sit: 0.0015, // крупнее держаться не может
  run: 0.0029, // крупнее бегущая не бывает: лишнее остаётся дорожкой
  gone: 0.00042, // высохла
} as const;
/** Прямоугольник стекла в его координатах, м: лобовое — g из wipeArc.ts; боковое — (z машины, y − 0.95). */
export const RECT = {
  front: { x: -0.71, y: -0.01, w: 1.42, h: 0.82 },
  side: { x: -0.87, y: 0.01, w: 1.12, h: 0.385 },
} as const;
const CELL = 0.006,
  VOL = 0.85, // объём шапки = VOL · r³
  VISC = 4e-4, // вязкое торможение: v = a · r² / VISC
  FREE = 0,
  SIT = 1,
  RUN = 2,
  // удержание: пороговое ускорение = grip / r²; лобовое пологое и чаще чистое
  GRIP = { front: 1.35e-5, side: 2.5e-5 },
  // тяга воздуха = air · скорость² · (0.4 + 0.6 · r / sit)
  AIR = { front: 0.052, side: 0.05 },
  // попаданий на м² за секунду при полном дожде: стоя и прибавка на каждый м/с
  HITS = { front: [1500, 110], side: [620, 34] };
/** Запас, при котором частота попаданий настоящая. */
const PLENTY = { front: 15000, side: 12000 };
/** Плавный шум −1..1, свой у каждого места. */
function noise(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j,
    u = a * a * (3 - 2 * a),
    v = b * b * (3 - 2 * b),
    h = (p: number, q: number) => {
      let n = Math.imul(p, 374761393) ^ Math.imul(q, 668265263);
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
    },
    p = h(i, j),
    r = h(i, j + 1);
  return (p + (h(i + 1, j) - p) * u) * (1 - v) + (r + (h(i + 1, j + 1) - r) * u) * v;
}
export class Drops {
  readonly rect: { x: number; y: number; w: number; h: number };
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly r: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly mode: Uint8Array;
  readonly age: Float32Array;
  readonly seed: Float32Array;
  /** Длина мокрого следа за бегущей. */
  readonly tail: Float32Array;
  count = 0;
  running = 0;
  /** Верхняя занятая ячейка + 1. */
  top = 0;
  /** Направление общей силы: к нему капля тяжелее. */
  lean = -Math.PI / 2;
  private grip: Float32Array;
  private rest: Float32Array;
  private gap: Float32Array;
  private next: Int32Array;
  private prev: Int32Array;
  private cell: Int32Array;
  private head: Int32Array;
  private free: Int32Array;
  private nFree: number;
  private runs: Int32Array;
  private nw: number;
  private nh: number;
  private due = 0;
  private time = 0;
  private wiper = 0;
  private tick = 0;
  private dir = 0;
  private load = [0, 0];
  private rnd: number;
  constructor(
    readonly kind: PaneKind,
    readonly cap: number,
    seed = 1,
  ) {
    this.rect = RECT[kind];
    this.rnd = (seed * 2654435761) >>> 0 || 1;
    const f = () => new Float32Array(cap),
      i = () => new Int32Array(cap);
    this.x = f();
    this.y = f();
    this.r = f();
    this.vx = f();
    this.vy = f();
    this.age = f();
    this.seed = f();
    this.tail = f();
    this.grip = f();
    this.rest = f();
    this.gap = f();
    this.mode = new Uint8Array(cap);
    this.next = i();
    this.prev = i();
    this.cell = i();
    this.free = i();
    this.runs = i();
    this.nw = Math.ceil(this.rect.w / CELL);
    this.nh = Math.ceil(this.rect.h / CELL);
    this.head = new Int32Array(this.nw * this.nh).fill(-1);
    for (let k = 0; k < cap; k++) this.free[k] = cap - 1 - k;
    this.nFree = cap;
  }
  private rand() {
    // xorshift: свой у каждого стекла, поэтому поездка повторяется
    let s = this.rnd;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.rnd = s >>> 0;
    return this.rnd / 4294967296;
  }
  /** Точка на стекле, а не под рамкой. */
  inside(x: number, y: number) {
    const q = this.rect;
    if (x < q.x || x > q.x + q.w || y < q.y || y > q.y + q.h) return false;
    if (this.kind === 'side') return x > -0.845 + (y - 0.015) * 1.66 - 0.01;
    const u = Math.min(1, Math.abs(x) / (PANE.half0 + (PANE.half1 - PANE.half0) * Math.min(1, Math.max(0, y / PANE.len))));
    return u < 1 && y > rimLow(u) - 0.006 && y < rimHigh(u) + 0.004;
  }
  private link(i: number) {
    const q = this.rect,
      cx = Math.min(this.nw - 1, Math.max(0, ((this.x[i] - q.x) / CELL) | 0)),
      cy = Math.min(this.nh - 1, Math.max(0, ((this.y[i] - q.y) / CELL) | 0)),
      c = cy * this.nw + cx,
      h = this.head[c];
    this.cell[i] = c;
    this.next[i] = h;
    this.prev[i] = -1;
    if (h >= 0) this.prev[h] = i;
    this.head[c] = i;
  }
  private unlink(i: number) {
    const n = this.next[i],
      p = this.prev[i];
    if (n >= 0) this.prev[n] = p;
    if (p >= 0) this.next[p] = n;
    else this.head[this.cell[i]] = n;
  }
  add(x: number, y: number, r: number): number {
    if (!this.nFree || !this.inside(x, y)) return -1;
    const i = this.free[--this.nFree];
    this.x[i] = x;
    this.y[i] = y;
    this.r[i] = r;
    this.vx[i] = this.vy[i] = this.age[i] = this.tail[i] = this.rest[i] = 0;
    this.seed[i] = this.rand();
    // шероховатость под каплей: соседние срываются при разных силах
    this.grip[i] = 0.62 + 0.72 * this.rand();
    this.mode[i] = SIT;
    this.link(i);
    this.count++;
    if (i >= this.top) this.top = i + 1;
    return i;
  }
  remove(i: number) {
    if (this.mode[i] === FREE) return;
    this.unlink(i);
    this.mode[i] = FREE;
    this.free[this.nFree++] = i;
    this.count--;
  }
  clear() {
    for (let i = 0; i < this.top; i++) this.remove(i);
    this.top = 0;
  }
  /** Стекло, которое давно под дождём: старт поездки. */
  fill(k: number) {
    const q = this.rect,
      n = this.cap * 0.9 * k;
    for (let i = 0; i < n; i++) {
      const x = q.x + this.rand() * q.w,
        y = q.y + this.rand() * q.h,
        r = SIZE.born + (SIZE.sit - SIZE.born) * this.rand() ** 1.6;
      if (this.nearest(x, y, r) < 0) {
        const j = this.add(x, y, r);
        if (j >= 0) this.age[j] = 9;
      }
    }
  }
  /** Капля, которой касается круг (x, y, r); без неё −1. */
  private nearest(x: number, y: number, r: number, skip = -1) {
    const q = this.rect,
      cx = ((x - q.x) / CELL) | 0,
      cy = ((y - q.y) / CELL) | 0;
    let best = -1,
      m = 1;
    for (let b = Math.max(0, cy - 1); b <= cy + 1 && b < this.nh; b++)
      for (let a = Math.max(0, cx - 1); a <= cx + 1 && a < this.nw; a++)
        for (let j = this.head[b * this.nw + a]; j >= 0; j = this.next[j]) {
          if (j === skip) continue;
          const dx = this.x[j] - x,
            dy = this.y[j] - y,
            s = (this.r[j] + r) * 0.92,
            d = (dx * dx + dy * dy) / (s * s);
          if (d < m) {
            m = d;
            best = j;
          }
        }
    return best;
  }
  private grow(i: number, vol: number) {
    const r = this.r[i];
    this.r[i] = Math.min(SIZE.run, Math.cbrt(r * r * r + vol / VOL));
  }
  private hits(dt: number, o: Ride) {
    const q = this.rect,
      [a, b] = HITS[this.kind],
      // меньший запас — реже попадания: картина стекла та же, капель меньше
      share = Math.min(1, this.cap / PLENTY[this.kind]);
    this.due += o.rain * (a + b * o.speed) * share * q.w * q.h * dt;
    if (this.due > 400) this.due = 400;
    const full = this.count / this.cap;
    for (; this.due >= 1; this.due--) {
      const x = q.x + this.rand() * q.w,
        y = q.y + this.rand() * q.h;
      if (!this.inside(x, y)) continue;
      const r = 0.0006 + 0.0008 * this.rand() ** 1.5,
        // полное стекло: брызги чаще достаются соседям, чем садятся на сухое
        j = this.nearest(x, y, r + (full > 0.6 ? (full - 0.6) * 0.01 : 0) + (share < 1 ? 0.0005 * (1 - share) : 0));
      if (j >= 0) this.grow(j, VOL * r * r * r);
      else this.add(x, y, r);
    }
  }
  /** Пороговое ускорение. Мотор и дорога трясут стекло: тяжёлая капля держится хуже. */
  private hold(i: number, grip: number) {
    const q = this.r[i],
      k = q > 0.00132 ? Math.max(0, 1 - (q - 0.00132) / (SIZE.sit - 0.00132)) : 1;
    return (grip * this.grip[i] * (0.3 + 0.7 * k)) / (q * q);
  }
  private release(i: number) {
    this.mode[i] = RUN;
    this.gap[i] = 0.003 + 0.006 * this.rand();
    this.tail[i] = 0;
  }
  step(dt: number, o: Ride) {
    if (dt <= 0) return;
    this.time += dt;
    const front = this.kind === 'front',
      wind = AIR[this.kind] * o.speed * o.speed,
      // лобовое наклонено на 30° к дороге, боковое почти отвесно
      gy = front ? -4.9 + o.accel * 0.87 : -9,
      gx = front ? o.lateral : o.accel,
      grip = GRIP[this.kind],
      // сидячим хватает проверки раз в четыре шага
      late = dt * 4,
      q4 = this.tick++ & 3,
      dry = 6.4e-9 * (o.rain > 0.05 ? 0.1 : 0.7) * (1 + o.speed / 14) * late,
      t = this.time,
      { x, y, r, mode, age, seed } = this;
    if (o.rain > 0.004) this.hits(dt, o);
    if (front) this.wipe(o.wiper, dt);
    else this.lean = Math.atan2(gy, gx + wind * 0.7);
    if (front) this.lean = Math.atan2(gy + wind * 0.7, gx * 0.5 || 1e-6);
    let n = 0,
      top = 0;
    for (let i = 0; i < this.top; i++) {
      const m = mode[i];
      if (m === FREE) continue;
      top = i + 1;
      if (m === RUN) {
        this.runs[n++] = i;
        continue;
      }
      if (age[i] < 0.06) age[i] += dt;
      if ((i & 3) !== q4) continue;
      age[i] += late;
      const q = r[i],
        rr = q * q - 2 * dry;
      if (rr < SIZE.gone * SIZE.gone) {
        this.remove(i);
        continue;
      }
      r[i] = Math.sqrt(rr);
      if (this.rest[i] > 0) {
        this.rest[i] -= late;
        continue;
      }
      if (q < 0.0009) continue; // мелочь не сорвать
      // порывы у каждой капли свои
      const w = wind * (0.4 + (0.6 * q) / SIZE.sit) * (0.78 + 0.3 * Math.sin(t * (1.1 + 2.3 * seed[i]) + seed[i] * 40)),
        fx = gx + (front ? (w * x[i]) / 0.75 : w),
        fy = gy + (front ? w : -0.06 * w),
        hold = this.hold(i, grip);
      if (fx * fx + fy * fy > hold * hold || q >= SIZE.sit) this.release(i);
    }
    this.top = top;
    this.running = n;
    for (let k = 0; k < n; k++) if (mode[this.runs[k]] === RUN) this.run(this.runs[k], dt, wind, gx, gy, grip);
  }
  private run(i: number, dt: number, wind: number, gx: number, gy: number, grip: number) {
    const { x, y, r, vx, vy, seed } = this,
      front = this.kind === 'front',
      s0 = Math.hypot(vx[i], vy[i]),
      n = Math.min(8, Math.max(1, Math.ceil((Math.max(s0, 0.04) * dt) / 0.0026))),
      h = dt / n;
    this.age[i] += dt;
    for (let k = 0; k < n; k++) {
      const q = r[i],
        w = wind * (0.4 + (0.6 * q) / SIZE.sit) * (0.8 + 0.35 * noise(x[i] * 9 + this.time * 1.7, y[i] * 9 + seed[i] * 7)),
        fx = gx + (front ? (w * x[i]) / 0.75 : w),
        fy = gy + (front ? w : -0.06 * w),
        f = Math.hypot(fx, fy) || 1e-6,
        // грязь и сухие места: след петляет, капля то замирает, то бежит
        spot = noise(x[i] * 160 + seed[i] * 31, y[i] * 160),
        side = noise(x[i] * 70, y[i] * 70 + seed[i] * 19) * 0.62,
        // бегущую держит вдвое слабее, но на грязном месте она встаёт
        pull = Math.max(0, f - this.hold(i, grip) * Math.max(0, 0.36 + 0.85 * spot)) / f,
        ax = (fx - fy * side) * pull,
        ay = (fy + fx * side) * pull,
        slow = 1 / (1 + (VISC / (q * q)) * h);
      vx[i] = (vx[i] + ax * h) * slow;
      vy[i] = (vy[i] + ay * h) * slow;
      const dx = vx[i] * h,
        dy = vy[i] * h,
        d = Math.hypot(dx, dy);
      x[i] += dx;
      y[i] += dy;
      if (!this.inside(x[i], y[i])) return this.remove(i);
      this.unlink(i);
      this.link(i);
      this.tail[i] = Math.min(0.032, this.tail[i] * (1 - 2.2 * h) + d);
      for (let j = this.nearest(x[i], y[i], r[i], i); j >= 0; j = this.nearest(x[i], y[i], r[i], i)) this.eat(i, j);
      this.gap[i] -= d;
      if (this.gap[i] < 0) this.leave(i, d / h);
      if (d / h < 0.004 && pull < 0.12 && r[i] < SIZE.sit) {
        // застряла: постоит и попробует снова с другим порогом
        this.mode[i] = SIT;
        this.rest[i] = 0.12 + 0.9 * this.rand() ** 2;
        this.grip[i] = 0.62 + 0.72 * this.rand();
        vx[i] = vy[i] = this.tail[i] = 0;
        return;
      }
    }
  }
  /** i собирает j: объём складывается, импульс делится. */
  private eat(i: number, j: number) {
    const { x, y, r, vx, vy } = this,
      a = r[i] ** 3,
      b = r[j] ** 3,
      k = b / (a + b);
    x[i] += (x[j] - x[i]) * k * 0.7;
    y[i] += (y[j] - y[i]) * k * 0.7;
    vx[i] += (vx[j] - vx[i]) * k;
    vy[i] += (vy[j] - vy[i]) * k;
    r[i] = Math.min(SIZE.run, Math.cbrt(a + b));
    this.remove(j);
    this.unlink(i);
    this.link(i);
  }
  /** Дорожка: позади остаётся мелкая капля. */
  private leave(i: number, v: number) {
    const { x, y, r, vx, vy } = this,
      q = r[i],
      big = q > 0.0024 ? 1.25 : 1,
      b = Math.min(0.00078, Math.max(SIZE.born, q * (0.2 + 0.13 * this.rand()) * big));
    this.gap[i] = (0.0035 + 0.0075 * this.rand()) / big;
    if (v < 1e-4 || q < b * 1.3) return;
    const c = (q + b) * 1.35,
      px = x[i] - (vx[i] / v) * c + (this.rand() - 0.5) * q * 0.5,
      py = y[i] - (vy[i] / v) * c + (this.rand() - 0.5) * q * 0.5;
    r[i] = Math.cbrt(q * q * q - b * b * b);
    if (this.nearest(px, py, b, i) < 0) {
      const j = this.add(px, py, b);
      if (j >= 0) this.age[j] = 1;
    }
  }
  /** Щётки сгребают воду; на верхней точке часть её остаётся валиком капель. */
  private wipe(w: number, dt: number) {
    const was = this.wiper,
      go = Math.sign(w - was);
    this.wiper = w;
    if (Math.abs(w - was) < 1e-6) return;
    if (dt > 0 && go < 0 && this.dir > 0) for (const i of [0, 1]) this.ridge(i, was);
    if (go > 0 && this.dir <= 0) this.load[0] = this.load[1] = 0;
    this.dir = go;
    for (let k = 0; k < 2; k++) {
      const W = WIPERS[k],
        a = wiperAngle(k, Math.min(w, was)),
        b = wiperAngle(k, Math.max(w, was)),
        ca = Math.cos(a),
        sa = Math.sin(a),
        cb = Math.cos(b),
        sb = Math.sin(b);
      for (let i = 0; i < this.top; i++) {
        if (this.mode[i] === FREE) continue;
        const dx = this.x[i] - W.x,
          dy = this.y[i] - W.y,
          l = dx * dx + dy * dy,
          e = this.r[i] + 0.0015;
        if (l < BLADE.from * BLADE.from || l > REACH * REACH) continue;
        if (ca * dy - sa * dx < -e || cb * dy - sb * dx > e || cb * dx + sb * dy < 0) continue;
        this.load[k] += VOL * this.r[i] ** 3;
        this.remove(i);
      }
    }
  }
  private ridge(k: number, phase: number) {
    const a = wiperAngle(k, phase) + 0.012,
      n = Math.min(26, (this.load[k] / 2.4e-9) * 0.35);
    for (let i = 0; i < n; i++) {
      const l = BLADE.from + BLADE.len * this.rand(),
        x = WIPERS[k].x + l * Math.cos(a) - this.rand() * 0.004,
        y = WIPERS[k].y + l * Math.sin(a) + this.rand() * 0.004,
        r = 0.0007 + 0.0007 * this.rand();
      if (this.nearest(x, y, r) < 0) this.add(x, y, r);
    }
    this.load[k] = 0;
  }
}
