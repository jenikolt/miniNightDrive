// Кирпичи звука потоком: фильтры, хорус, отзвук, ограничитель. Без Web Audio.
const TAU = Math.PI * 2;
/** Биквад на два канала. */
export class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private z = new Float64Array(4);
  constructor(
    private sr: number,
    kind: 'lp' | 'hp' | 'bell' | 'high' | 'low',
    f: number,
    q = 0.707,
    db = 0,
  ) {
    const w = (TAU * Math.min(f, this.sr * 0.47)) / this.sr,
      c = Math.cos(w),
      a = Math.sin(w) / (2 * q),
      A = 10 ** (db / 40),
      s = 2 * Math.sqrt(A) * a;
    let a0 = 1 + a;
    if (kind === 'lp') ((this.b0 = this.b2 = (1 - c) / 2), (this.b1 = 1 - c), (this.a1 = -2 * c), (this.a2 = 1 - a));
    else if (kind === 'hp') ((this.b0 = this.b2 = (1 + c) / 2), (this.b1 = -1 - c), (this.a1 = -2 * c), (this.a2 = 1 - a));
    else if (kind === 'bell') ((this.b0 = 1 + a * A), (this.b1 = this.a1 = -2 * c), (this.b2 = 1 - a * A), (a0 = 1 + a / A), (this.a2 = 1 - a / A));
    else {
      const h = kind === 'high' ? 1 : -1;
      this.b0 = A * (A + 1 + h * (A - 1) * c + s);
      this.b1 = -2 * h * A * (A - 1 + h * (A + 1) * c);
      this.b2 = A * (A + 1 + h * (A - 1) * c - s);
      a0 = A + 1 - h * (A - 1) * c + s;
      this.a1 = 2 * h * (A - 1 - h * (A + 1) * c);
      this.a2 = A + 1 - h * (A - 1) * c - s;
    }
    for (const k of ['b0', 'b1', 'b2', 'a1', 'a2'] as const) this[k] /= a0;
  }
  run(l: Float32Array, r: Float32Array, n: number) {
    const { b0, b1, b2, a1, a2, z } = this;
    let [p, q, u, v] = z;
    for (let i = 0; i < n; i++) {
      const x = l[i],
        y = b0 * x + p;
      p = b1 * x - a1 * y + q;
      q = b2 * x - a2 * y;
      l[i] = y;
      const X = r[i],
        Y = b0 * X + u;
      u = b1 * X - a1 * Y + v;
      v = b2 * X - a2 * Y;
      r[i] = Y;
    }
    // крошечные хвосты не должны тормозить процессор
    z[0] = Math.abs(p) < 1e-20 ? 0 : p;
    z[1] = Math.abs(q) < 1e-20 ? 0 : q;
    z[2] = Math.abs(u) < 1e-20 ? 0 : u;
    z[3] = Math.abs(v) < 1e-20 ? 0 : v;
  }
}
/** Хорус двух плавающих задержек: каналы в противофазе. */
export class Chorus {
  private d = new Float32Array(2048);
  private w = 0;
  private ph = 0;
  constructor(
    private sr: number,
    private hz: number,
    private depth: number,
    private mix: number,
  ) {}
  run(l: Float32Array, r: Float32Array, n: number) {
    const { d, sr } = this,
      base = 0.0085 * sr,
      dep = this.depth * sr;
    for (let i = 0; i < n; i++) {
      this.w = (this.w + 1) & 2047;
      d[this.w] = (l[i] + r[i]) * 0.5;
      this.ph += this.hz / sr;
      if (this.ph >= 1) this.ph -= 1;
      // треугольник: ход высоты ровный, без «пьяной» волны
      const tri = this.ph < 0.5 ? this.ph * 4 - 1 : 3 - this.ph * 4,
        a = this.w - base - dep * tri + 4096,
        b = this.w - base + dep * tri + 4096,
        ia = a | 0,
        ib = b | 0,
        xa = d[ia & 2047] + (d[(ia + 1) & 2047] - d[ia & 2047]) * (a - ia),
        xb = d[ib & 2047] + (d[(ib + 1) & 2047] - d[ib & 2047]) * (b - ib);
      l[i] += xa * this.mix;
      r[i] += xb * this.mix;
    }
  }
}
/** Отзвук: восемь связанных задержек с потерей верхов, вход размазан. */
export class Reverb {
  private lines: Float32Array[];
  private pos = new Int32Array(8);
  private low = new Float32Array(8);
  private g = new Float32Array(8);
  private pre: Float32Array;
  private pw = 0;
  private ap: Float32Array[];
  private aw = new Int32Array(3);
  private cut = 0;
  constructor(sr: number, t60: number, private damp = 0.35) {
    const ms = [31.7, 37.1, 41.9, 47.3, 53.9, 61.1, 67.3, 73.7];
    this.lines = ms.map(m => new Float32Array(Math.round((m / 1000) * sr)));
    this.lines.forEach((l, i) => (this.g[i] = 10 ** ((-3 * l.length) / sr / t60)));
    this.pre = new Float32Array(Math.round(0.022 * sr));
    this.ap = [4.7, 7.9, 12.7].map(m => new Float32Array(Math.round((m / 1000) * sr)));
  }
  /** Вход — моно x, выход прибавляется к l и r. */
  run(x: Float32Array, l: Float32Array, r: Float32Array, n: number) {
    const { lines, pos, low, g, ap, aw, pre, damp } = this,
      o = new Float32Array(8);
    for (let i = 0; i < n; i++) {
      let s = pre[this.pw];
      pre[this.pw] = x[i];
      if (++this.pw >= pre.length) this.pw = 0;
      // низ в отзвук не пускаем: каша
      this.cut += (s - this.cut) * 0.05;
      s -= this.cut;
      for (let k = 0; k < 3; k++) {
        const d = ap[k],
          w = aw[k],
          y = d[w] - 0.6 * s;
        d[w] = s + 0.6 * y;
        s = y;
        aw[k] = w + 1 >= d.length ? 0 : w + 1;
      }
      let sum = 0;
      for (let k = 0; k < 8; k++) {
        const v = lines[k][pos[k]];
        low[k] += (v - low[k]) * (1 - damp);
        o[k] = low[k] * g[k];
        sum += o[k];
      }
      sum *= 0.25;
      l[i] += (o[0] - o[2] + o[4] - o[6]) * 0.5;
      r[i] += (o[1] - o[3] + o[5] - o[7]) * 0.5;
      for (let k = 0; k < 8; k++) {
        lines[k][pos[k]] = o[k] - sum + s * (k & 1 ? 0.35 : -0.35) + 1e-18;
        if (++pos[k] >= lines[k].length) pos[k] = 0;
      }
    }
  }
}
/** Эхо в такт: одна задержка с возвратом, влево и вправо по очереди. */
export class Echo {
  private a: Float32Array;
  private b: Float32Array;
  private w = 0;
  private f = 0;
  constructor(sr: number, sec: number, private back: number) {
    this.a = new Float32Array(Math.max(1, Math.round(sec * sr)));
    this.b = new Float32Array(this.a.length);
  }
  run(x: Float32Array, l: Float32Array, r: Float32Array, n: number, mix: number) {
    const { a, b } = this;
    for (let i = 0; i < n; i++) {
      const p = a[this.w],
        q = b[this.w];
      this.f += (q - this.f) * 0.35;
      a[this.w] = x[i] + this.f * this.back;
      b[this.w] = p;
      if (++this.w >= a.length) this.w = 0;
      l[i] += p * mix;
      r[i] += q * mix;
    }
  }
}
/** Предвзгляд ограничителя, с: на столько смесь опаздывает. */
export const LOOK = 0.004;
/** Сжатие смеси и ограничитель с предвзглядом: пик не выше top. */
export class Master {
  private env = 0;
  private dl: Float32Array;
  private dr: Float32Array;
  private pk: Float32Array;
  private w = 0;
  private g = 1;
  readonly delay: number;
  constructor(private sr: number, private th: number, private ratio: number, private make: number, private top = 0.64) {
    this.delay = Math.round(LOOK * sr);
    this.dl = new Float32Array(this.delay);
    this.dr = new Float32Array(this.delay);
    this.pk = new Float32Array(this.delay);
  }
  run(l: Float32Array, r: Float32Array, n: number) {
    const at = 1 - Math.exp(-1 / (0.02 * this.sr)),
      re = 1 - Math.exp(-1 / (0.22 * this.sr)),
      up = 1 - Math.exp(-1 / (0.09 * this.sr)),
      dn = 1 - Math.exp(-5 / this.delay);
    for (let i = 0; i < n; i++) {
      const e = (l[i] * l[i] + r[i] * r[i]) * 0.5;
      this.env += (e - this.env) * (e > this.env ? at : re);
      const rms = Math.sqrt(this.env),
        c = (rms > this.th ? (this.th / rms) ** (1 - 1 / this.ratio) : 1) * this.make,
        x = l[i] * c,
        y = r[i] * c;
      const p = Math.max(Math.abs(x), Math.abs(y));
      this.pk[this.w] = p;
      let m = p;
      for (let k = 0; k < this.delay; k += 1) if (this.pk[k] > m) m = this.pk[k];
      const goal = m > this.top ? this.top / m : 1;
      this.g += (goal - this.g) * (goal < this.g ? dn : up);
      const a = this.dl[this.w],
        b = this.dr[this.w];
      this.dl[this.w] = x;
      this.dr[this.w] = y;
      if (++this.w >= this.delay) this.w = 0;
      // остаток выше потолка мягко скругляется
      l[i] = soft(a * this.g, this.top);
      r[i] = soft(b * this.g, this.top);
    }
  }
}
const soft = (x: number, top: number) => {
  const a = Math.abs(x);
  if (a <= top) return x;
  return Math.sign(x) * (top + (1 - top) * Math.tanh((a - top) / (1 - top)) * 0.9);
};
