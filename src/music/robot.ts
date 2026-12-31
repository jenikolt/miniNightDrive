// Голос робота: вокодер без певца. Несущая — пилы, а громкостью шестнадцати полос правят форманты придуманных слогов.
import type { Play } from './compose';
import type { Sound } from './plan';
import type { Rnd } from './rand';
import { BLOCK, RATE } from './rate';
import { hz, Osc } from './voices';
const BANDS = 16,
  FC = Array.from({ length: BANDS }, (_, i) => 135 * 1.272 ** i),
  Q = 1 / 4.4;
/** Гласные низкого мужского голоса: три форманты, Гц, и их сила. */
const VOWEL = {
  a: [730, 1090, 2440, 1, 0.6, 0.22],
  o: [570, 840, 2410, 1, 0.55, 0.12],
  u: [310, 870, 2240, 1, 0.3, 0.07],
  e: [530, 1840, 2480, 1, 0.42, 0.3],
  i: [280, 2250, 2950, 1, 0.34, 0.26],
  y: [500, 1450, 2450, 1, 0.45, 0.2],
} as const;
type V = keyof typeof VOWEL;
/** Слог скользит от одной гласной к другой. */
const GLIDE: [V, V][] = [['a', 'i'], ['o', 'u'], ['u', 'a'], ['y', 'o'], ['e', 'y'], ['i', 'a'], ['u', 'i'], ['a', 'y'], ['o', 'y'], ['y', 'u']];
const CONS = ['', '', 'n', 'n', 'w', 's'] as const,
  B = new Float32Array(BLOCK);
export class Robot {
  private o: Osc[];
  private keys: number[] = [];
  private st = new Float64Array(BANDS * 4);
  private c = new Float64Array(BANDS * 3);
  private g = new Float32Array(BANDS);
  private to = new Float32Array(BANDS);
  private tilt: number[];
  private left = 0;
  private len = 1;
  private age = 0;
  private vel = 0;
  private amp = 0;
  private from: V = 'u';
  private till: V = 'a';
  private cons: (typeof CONS)[number] = '';
  private hiss = 0;
  private quiet = true;
  private seed = 1;
  constructor(
    private s: Sound['voice'],
    private r: Rnd,
  ) {
    this.o = [-6, 7, -4, 5, -8, 8].map(x => new Osc(r, x, 4));
    FC.forEach((f, i) => {
      const g = Math.tan((Math.PI * f) / RATE),
        a = 1 / (1 + g * (g + Q));
      this.c.set([a, g * a, g * g * a], i * 3);
    });
    // пила слабеет кверху: выровнять, но не до яркости
    this.tilt = FC.map(f => Math.min(2.6, (f / 420) ** 0.55));
  }
  note(n: Play, len: number) {
    const { r } = this;
    this.keys = [n.key, ...(n.under ?? [])];
    this.left = this.len = len;
    this.age = 0;
    this.vel = n.vel;
    const [a, b] = GLIDE[(r() * GLIDE.length) | 0];
    // слог продолжает прежний: рот не прыгает
    this.from = this.quiet ? a : r() < 0.5 ? this.till : a;
    this.till = this.from === b ? a : b;
    this.cons = CONS[(r() * CONS.length) | 0];
    this.quiet = false;
  }
  private mouth(sec: number) {
    const a = VOWEL[this.from],
      b = VOWEL[this.till],
      x = Math.min(1, sec / Math.min(0.55, (this.len / RATE) * 0.7)),
      m = x * x * (3 - 2 * x),
      { size } = this.s,
      nose = this.cons === 'n' ? Math.max(0, 1 - sec / 0.07) : this.cons === 'w' ? Math.max(0, 0.7 - sec / 0.14) : 0;
    for (let i = 0; i < BANDS; i++) {
      let y = i < 3 ? 0.55 : 0.035;
      for (let k = 0; k < 3; k++) {
        const f = (a[k] + (b[k] - a[k]) * m) * size,
          d = Math.log(FC[i] / f) / 0.19;
        y += (a[k + 3] + (b[k + 3] - a[k + 3]) * m) * Math.exp(-d * d);
      }
      this.to[i] = y * this.tilt[i] * (i > 3 ? 1 - nose * 0.92 : 1 - nose * 0.3);
    }
    this.hiss = this.cons === 's' && sec < 0.075 ? 0.5 : 0.022;
  }
  /** Отсчёты a..b, стерео: соседние полосы чуть разведены. */
  run(L: Float32Array, R: Float32Array, a: number, b: number) {
    const n = b - a;
    if (n <= 0 || this.quiet) return;
    const { o, keys, st, c, g, to } = this,
      hold = this.left > 0,
      a0 = this.amp;
    this.mouth(this.age / RATE);
    this.amp += ((hold ? this.vel : 0) - a0) * (1 - Math.exp(-n / ((hold ? 0.02 : 0.075) * RATE)));
    B.fill(0, a, b);
    keys.forEach((k, i) => {
      const f = hz(k),
        v = [0.34, 0.4, 0.2][i];
      o[i * 2].saw(B, a, b, f * o[i * 2].tick(), v);
      o[i * 2 + 1].saw(B, a, b, f * o[i * 2 + 1].tick(), v);
    });
    let z = this.seed;
    const h = this.hiss,
      da = (this.amp - a0) / n;
    let e = a0;
    for (let i = a; i < b; i++) {
      z = (Math.imul(z, 1664525) + 1013904223) | 0;
      B[i] = (B[i] + z * 4.656e-10 * h) * (e += da);
    }
    this.seed = z;
    const k = 1 - Math.exp(-n / (0.013 * RATE));
    for (let q = 0; q < BANDS; q++) {
      const g0 = g[q],
        dg = ((to[q] - g0) * k) / n,
        a1 = c[q * 3],
        a2 = c[q * 3 + 1],
        a3 = c[q * 3 + 2],
        side = q < 4 ? 0 : q & 1 ? 0.28 : -0.28;
      let s1 = st[q * 4],
        s2 = st[q * 4 + 1],
        s3 = st[q * 4 + 2],
        s4 = st[q * 4 + 3],
        y = g0;
      for (let i = a; i < b; i++) {
        let v3 = B[i] - s2,
          v1 = a1 * s1 + a2 * v3,
          v2 = s2 + a2 * s1 + a3 * v3;
        s1 = 2 * v1 - s1;
        s2 = 2 * v2 - s2;
        v3 = v1 * Q - s4;
        v1 = a1 * s3 + a2 * v3;
        v2 = s4 + a2 * s3 + a3 * v3;
        s3 = 2 * v1 - s3;
        s4 = 2 * v2 - s4;
        const x = v1 * Q * (y += dg);
        L[i] += x * (1 - side);
        R[i] += x * (1 + side);
      }
      g[q] = y;
      st[q * 4] = s1;
      st[q * 4 + 1] = s2;
      st[q * 4 + 2] = s3;
      st[q * 4 + 3] = s4;
    }
    this.left -= n;
    this.age += n;
    if (!hold && this.amp < 1e-4) {
      this.quiet = true;
      st.fill(0);
    }
  }
}
