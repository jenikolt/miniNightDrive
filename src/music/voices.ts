// Аналоговые синтезаторы в коде: генераторы без наложения частот, живая высота, фильтр с огибающей. Всё поблочно.
import type { Play } from './compose';
import { Ladder, sat } from './dsp';
import type { Sound } from './plan';
import type { Rnd } from './rand';
import { BLOCK, RATE } from './rate';
export const hz = (k: number) => 440 * 2 ** ((k - 69) / 12);
/** Доля пути за блок при постоянной времени t секунд. */
const rate = (t: number, n = BLOCK) => 1 - Math.exp(-n / (Math.max(0.0005, t) * RATE));
/** Генератор: фаза бежит всегда, высота медленно бродит вокруг своей расстройки. */
export class Osc {
  private p: number;
  private at = 0;
  private to = 0;
  private left = 0;
  constructor(
    private r: Rnd,
    /** Постоянная расстройка и размах блуждания, центы. */
    private det: number,
    private walk = 3.5,
  ) {
    this.p = r();
  }
  /** Множитель высоты на этот блок. */
  tick(): number {
    if (--this.left <= 0) {
      this.left = 60 + this.r() * 300;
      this.to = (this.r() * 2 - 1) * this.walk;
    }
    this.at += (this.to - this.at) * 0.012;
    return 2 ** ((this.det + this.at) / 1200);
  }
  saw(o: Float32Array, a: number, b: number, f: number, g: number) {
    const d = f / RATE;
    let { p } = this;
    for (let i = a; i < b; i++) {
      p += d;
      if (p >= 1) p -= 1;
      let y = 2 * p - 1;
      // скруглить скачок: иначе верх отражается вниз
      if (p < d) {
        const t = p / d;
        y -= t + t - t * t - 1;
      } else if (p > 1 - d) {
        const t = (p - 1) / d;
        y -= t * t + t + t + 1;
      }
      o[i] += y * g;
    }
    this.p = p;
  }
  /** Прямоугольник ширины w: разность двух пил. */
  pulse(o: Float32Array, a: number, b: number, f: number, g: number, w: number) {
    const d = f / RATE;
    let { p } = this;
    for (let i = a; i < b; i++) {
      p += d;
      if (p >= 1) p -= 1;
      let q = p + w;
      if (q >= 1) q -= 1;
      let y = 2 * (p - q);
      if (p < d) {
        const t = p / d;
        y -= t + t - t * t - 1;
      } else if (p > 1 - d) {
        const t = (p - 1) / d;
        y -= t * t + t + t + 1;
      }
      if (q < d) {
        const t = q / d;
        y += t + t - t * t - 1;
      } else if (q > 1 - d) {
        const t = (q - 1) / d;
        y += t * t + t + t + 1;
      }
      o[i] += y * g * 0.7;
    }
    this.p = p;
  }
  sine(o: Float32Array, a: number, b: number, f: number, g: number) {
    const d = f / RATE;
    let { p } = this;
    for (let i = a; i < b; i++) {
      p += d;
      if (p >= 1) p -= 1;
      // синус двумя параболами: ошибка около тысячной
      const x = 1 - 2 * p,
        y = 4 * x * (1 - Math.abs(x));
      o[i] += (y + 0.225 * (y * Math.abs(y) - y)) * g;
    }
    this.p = p;
  }
}
const T = new Float32Array(BLOCK),
  T2 = new Float32Array(BLOCK);
/** Общее для одноголосых: высота со скольжением, огибающие громкости и фильтра. */
class Mono {
  protected key = 40;
  protected goal = 40;
  protected amp = 0;
  protected env = 0;
  protected left = 0;
  protected age = 0;
  protected vel = 0.8;
  protected on = false;
  /** Случай этой ноты: доля среза и длины. */
  protected odd = 1;
  protected begin(n: Play, len: number, r: Rnd) {
    this.goal = n.key;
    if (!n.slide || this.amp < 0.02) this.key = n.key;
    this.left = len;
    this.vel = n.vel;
    this.odd = 1 + (r() - 0.5) * 0.16;
    this.on = true;
    if (!n.slide) this.age = 0;
  }
}
/** Бас: две пилы через октаву сквозь фильтр плюс чистый низ. Один голос, фазы не сбрасываются. */
export class Bass extends Mono {
  private a: Osc;
  private b: Osc;
  private c: Osc;
  private low: Osc;
  private f = new Ladder(RATE);
  constructor(
    private s: Sound['bass'],
    private long: boolean,
    private r: Rnd,
  ) {
    super();
    this.a = new Osc(r, -s.det * 0.5);
    this.b = new Osc(r, s.det * 0.5);
    this.c = new Osc(r, s.det);
    this.low = new Osc(r, 0, 1.5);
  }
  note(n: Play, len: number) {
    this.begin(n, len, this.r);
    this.env = n.slide ? Math.max(this.env, 0.55) : 1;
  }
  /** Отсчёты a..b в mono-буфер out; open — раскрытие части 0..1. */
  run(out: Float32Array, a: number, b: number, open: number) {
    const { s } = this,
      n = b - a;
    if (n <= 0 || (!this.on && this.amp < 1e-4)) return;
    this.key += (this.goal - this.key) * rate(this.long ? 0.045 : 0.022, n);
    const sec = this.age / RATE,
      // дрожание приходит на второй половине долгой ноты
      vib = this.long && sec > 0.7 ? Math.min(1, (sec - 0.7) * 0.8) * Math.sin(sec * 27) * 0.09 : 0,
      f = hz(this.key + vib),
      e0 = this.env,
      e1 = (this.env *= Math.exp(-n / (s.dec * this.odd * RATE))),
      base = s.cut * (0.8 + 1.7 * open) * this.odd * (1 + vib),
      span = s.env * (0.55 + 0.45 * this.vel) * (0.75 + 0.4 * open);
    T.fill(0, a, b);
    this.a.saw(T, a, b, f * this.a.tick(), 0.42);
    this.b.saw(T, a, b, f * this.b.tick(), 0.34);
    this.c.saw(T, a, b, 2 * f * this.c.tick(), s.up * 0.5);
    this.f.run(T, a, b, base * 2 ** (span * e0), base * 2 ** (span * e1), s.res, s.drive);
    this.low.sine(T, a, b, f * this.low.tick(), 0.4);
    const a0 = this.amp,
      hold = this.left > 0;
    this.amp += ((hold ? this.vel : 0) - this.amp) * rate(hold ? 0.003 : 0.022, n);
    const d = (this.amp - a0) / n;
    let g = a0;
    for (let i = a; i < b; i++) {
      g += d;
      out[i] += sat(T[i] * g * 1.5) * 0.72;
    }
    this.left -= n;
    this.age += n;
    if (!hold && this.amp < 1e-4) this.on = false;
  }
}
/** Соло: три расстроенных генератора, медленная атака, скольжение, позднее дрожание. */
export class Lead extends Mono {
  private o: Osc[];
  private f = new Ladder(RATE);
  constructor(
    private s: Sound['lead'],
    private r: Rnd,
  ) {
    super();
    this.o = [-s.det, s.det, 0].map(x => new Osc(r, x, 4));
  }
  note(n: Play, len: number) {
    this.begin(n, len, this.r);
    this.env = n.slide ? Math.max(0.5, this.env) : 0;
  }
  run(out: Float32Array, a: number, b: number, open: number) {
    const { s, o } = this,
      n = b - a;
    if (n <= 0 || (!this.on && this.amp < 1e-4)) return;
    this.key += (this.goal - this.key) * rate(s.glide, n);
    const sec = this.age / RATE,
      deep = Math.max(0, Math.min(1, (sec - 0.45) * 1.4)),
      f = hz(this.key + deep * 0.13 * Math.sin(sec * 30.5)),
      hold = this.left > 0,
      e0 = this.env;
    // фильтр наплывает и потом медленно садится
    this.env += ((hold ? 1 - Math.min(0.45, sec * 0.16) : 0.2) - this.env) * rate(0.16, n);
    const cut = s.cut * (0.7 + 0.8 * open) * this.odd * (0.6 + 0.5 * this.vel);
    T.fill(0, a, b);
    o[0].saw(T, a, b, f * o[0].tick(), 0.34);
    o[1].saw(T, a, b, f * o[1].tick(), 0.34);
    o[2].pulse(T, a, b, 0.5 * f * o[2].tick(), 0.2 + 0.24 * s.pulse, 0.36 + 0.1 * Math.sin(sec * 2.1));
    this.f.run(T, a, b, cut * 2 ** (1.5 * e0), cut * 2 ** (1.5 * this.env), 0.9, 1.4);
    const a0 = this.amp;
    this.amp += ((hold ? this.vel : 0) - this.amp) * rate(hold ? 0.045 : 0.11, n);
    const d = (this.amp - a0) / n;
    let g = a0;
    for (let i = a; i < b; i++) {
      g += d;
      out[i] += T[i] * g;
    }
    this.left -= n;
    this.age += n;
    if (!hold && this.amp < 1e-4) this.on = false;
  }
}
/** Звук многоголосого: для арпеджио, подклада и струнных. */
export interface Poly {
  /** Пил на канал; stereo — свои в каждом. */
  saws: number;
  stereo: boolean;
  det: number;
  pulse: number;
  sub: number;
  /** Срез закрытый и открытый, Гц. */
  lo: number;
  hi: number;
  /** Огибающая фильтра: октавы, подъём, спад, остаток. */
  env: number;
  rise: number;
  dec: number;
  hold: number;
  res: number;
  att: number;
  rel: number;
  gain: number;
  /** Разъезд нот по сторонам для одноканальных. */
  pan: number;
}
class Tone {
  private o: Osc[] = [];
  private s: Osc;
  private fl = new Ladder(RATE);
  private fr = new Ladder(RATE);
  private amp = 0;
  private env = 0;
  private age = 0;
  private f: number;
  private odd: number;
  private slow: number;
  private ph: number;
  constructor(
    private q: Poly,
    private n: Play,
    private wait: number,
    private left: number,
    private pan: number,
    r: Rnd,
  ) {
    const k = q.stereo ? q.saws * 2 : q.saws;
    for (let i = 0; i < k; i++) {
      const c = q.saws > 1 ? ((i % q.saws) / (q.saws - 1)) * 2 - 1 : 0;
      this.o.push(new Osc(r, c * q.det + (r() - 0.5) * 3, 3));
    }
    this.s = new Osc(r, 0, 2);
    this.f = hz(n.key);
    this.odd = 1 + (r() - 0.5) * 0.14;
    this.slow = 0.05 + r() * 0.09;
    this.ph = r() * 6.28;
  }
  /** false — отзвучал. */
  run(L: Float32Array, R: Float32Array, open: number): boolean {
    const { q, o, f, n: note } = this,
      a = this.wait,
      n = BLOCK - a;
    this.wait = 0;
    const sec = this.age / RATE,
      hold = this.left > 0,
      e0 = this.env,
      up = sec < q.rise,
      a0 = this.amp;
    this.env += up ? Math.min(1 - e0, n / (q.rise * RATE)) : (q.hold - e0) * rate(q.dec * this.odd, n);
    this.amp += ((hold ? note.vel : 0) - a0) * rate(hold ? q.att : q.rel, n);
    const sway = 1 + 0.1 * Math.sin(this.ph + sec * 6.283 * this.slow),
      base = q.lo * (q.hi / q.lo) ** open * this.odd * sway * (0.75 + 0.35 * note.vel) * (f / 220) ** 0.3,
      c0 = base * 2 ** (q.env * e0),
      c1 = base * 2 ** (q.env * this.env),
      g1 = q.gain / Math.sqrt(q.saws),
      d = (this.amp - a0) / n,
      w = 0.3 + 0.12 * Math.sin(sec * 1.7 + this.ph);
    for (let ch = 0; ch < (q.stereo ? 2 : 1); ch++) {
      T2.fill(0);
      for (let i = 0; i < q.saws; i++) {
        const x = o[ch * q.saws + i],
          y = f * x.tick();
        if (i === 0 && q.pulse > 0) {
          x.pulse(T2, a, BLOCK, y, g1 * q.pulse, w);
          if (q.pulse < 1) x.saw(T2, a, BLOCK, y, g1 * (1 - q.pulse));
        } else x.saw(T2, a, BLOCK, y, g1);
      }
      if (q.sub) this.s.sine(T2, a, BLOCK, (q.stereo ? 1 : 0.5) * f, q.sub * q.gain * (q.stereo ? 0.5 : 1));
      (ch ? this.fr : this.fl).run(T2, a, BLOCK, c0, c1, q.res, q.stereo ? 0 : 1);
      let g = a0;
      if (q.stereo) {
        const out = ch ? R : L;
        for (let i = a; i < BLOCK; i++) out[i] += T2[i] * (g += d);
      } else {
        const gl = Math.cos(((this.pan + 1) * Math.PI) / 4) * 1.414,
          gr = Math.sin(((this.pan + 1) * Math.PI) / 4) * 1.414;
        for (let i = a; i < BLOCK; i++) {
          const y = T2[i] * (g += d);
          L[i] += y * gl;
          R[i] += y * gr;
        }
      }
    }
    this.left -= n;
    this.age += n;
    return hold || this.amp > 2e-4;
  }
}
/** Многоголосый инструмент: каждая нота — свои генераторы, свой фильтр, своя случайность. */
export class Choir {
  live: Tone[] = [];
  private side = 1;
  constructor(
    private q: Poly,
    private r: Rnd,
  ) {}
  note(n: Play, wait: number, len: number) {
    this.side = -this.side;
    this.live.push(new Tone(this.q, n, wait, len, this.side * this.q.pan * (0.5 + this.r() * 0.5), this.r));
  }
  run(L: Float32Array, R: Float32Array, open: number) {
    const { live } = this;
    let k = 0;
    for (let i = 0; i < live.length; i++) if (live[i].run(L, R, open)) live[k++] = live[i];
    live.length = k;
  }
}
