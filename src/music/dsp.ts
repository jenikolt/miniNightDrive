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
/** Хорус аналоговых клавиш: две плавающие задержки в противофазе, волна — треугольник. */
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
    const { d, sr, mix } = this,
      base = 0.0075 * sr,
      dep = this.depth * sr,
      inc = this.hz / sr;
    let { w, ph } = this;
    for (let i = 0; i < n; i++) {
      w = (w + 1) & 2047;
      d[w] = (l[i] + r[i]) * 0.5;
      ph += inc;
      if (ph >= 1) ph -= 1;
      const tri = ph < 0.5 ? ph * 4 - 1 : 3 - ph * 4,
        a = w - base - dep * tri + 4096,
        b = w - base + dep * tri + 4096,
        ia = a | 0,
        ib = b | 0;
      l[i] += (d[ia & 2047] + (d[(ia + 1) & 2047] - d[ia & 2047]) * (a - ia)) * mix;
      r[i] += (d[ib & 2047] + (d[(ib + 1) & 2047] - d[ib & 2047]) * (b - ib)) * mix;
    }
    this.w = w;
    this.ph = ph;
  }
}
/** Отзвук: восемь связанных задержек, вход размазан, длина задержек медленно дышит — хвост не звенит. */
export class Hall {
  private lines: Float32Array[];
  private pos = new Int32Array(8);
  private low = new Float32Array(8);
  private g = new Float32Array(8);
  private o = new Float32Array(8);
  private shift = new Float32Array(8);
  private pre: Float32Array;
  private pw = 0;
  private ap: Float32Array[];
  private aw = new Int32Array(4);
  private cut = 0;
  private ph = 0;
  private keep: number;
  /** size — размер зала (1 — большой), damp — потеря верха, pre — опоздание, с, breath — ход задержек, с. */
  constructor(
    private sr: number,
    t60: number,
    size: number,
    damp: number,
    pre: number,
    private breath: number,
  ) {
    const ms = [43.3, 51.7, 58.9, 67.1, 76.3, 85.7, 94.9, 107.3].map(m => m * size);
    this.lines = ms.map(m => new Float32Array(Math.round((m / 1000) * sr)));
    this.lines.forEach((l, i) => (this.g[i] = 10 ** ((-3 * l.length) / sr / t60)));
    this.pre = new Float32Array(Math.max(1, Math.round(pre * sr)));
    this.ap = [3.7, 5.9, 9.1, 14.3].map(m => new Float32Array(Math.round((m / 1000) * sr * (0.5 + size / 2))));
    this.keep = 1 - damp;
  }
  /** Забыть хвост. */
  wipe() {
    for (const d of [...this.lines, ...this.ap, this.pre, this.low]) d.fill(0);
    this.cut = 0;
  }
  /** Вход — моно x, выход прибавляется к l и r. */
  run(x: Float32Array, l: Float32Array, r: Float32Array, n: number) {
    const { lines, pos, low, g, ap, aw, pre, o, keep, shift } = this;
    this.ph += (0.31 * 6.283 * n) / this.sr;
    for (let k = 0; k < 8; k++) shift[k] = (1 + Math.sin(this.ph * (1 + k * 0.13) + k * 1.7)) * 0.5 * this.breath * this.sr;
    for (let i = 0; i < n; i++) {
      let s = pre[this.pw];
      pre[this.pw] = x[i];
      if (++this.pw >= pre.length) this.pw = 0;
      // низ в отзвук не пускаем: каша
      this.cut += (s - this.cut) * 0.035;
      s -= this.cut;
      for (let k = 0; k < 4; k++) {
        const d = ap[k],
          w = aw[k],
          y = d[w] - 0.62 * s;
        d[w] = s + 0.62 * y;
        s = y;
        aw[k] = w + 1 >= d.length ? 0 : w + 1;
      }
      let sum = 0;
      for (let k = 0; k < 8; k++) {
        const d = lines[k];
        let v = d[pos[k]];
        // дышит каждая вторая: этого хватает, чтобы хвост не звенел
        if (k & 1) {
          const p = pos[k] + shift[k],
            q = p | 0,
            a = q >= d.length ? q - d.length : q;
          v = d[a] + (d[a + 1 >= d.length ? 0 : a + 1] - d[a]) * (p - q);
        }
        low[k] += (v - low[k]) * keep;
        sum += o[k] = low[k] * g[k];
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
/** Быстрый гиперболический тангенс: мягкое насыщение. */
export const sat = (x: number) => (x > 3 ? 1 : x < -3 ? -1 : (x * (27 + x * x)) / (27 + 9 * x * x));
/** Фильтр аналогового синтезатора: четыре ступени, резонанс, насыщение на входе. Срез идёт плавно от f0 к f1. */
export class Ladder {
  private s1 = 0;
  private s2 = 0;
  private s3 = 0;
  private s4 = 0;
  constructor(private sr: number) {}
  /** k — резонанс 0..3.6, drive — перегрузка входа, 0 — без насыщения (дешевле). Работает по месту на отсчётах a..b. */
  run(d: Float32Array, a: number, b: number, f0: number, f1: number, k: number, drive: number) {
    const { sr } = this,
      G = (f: number) => {
        const g = Math.tan((Math.PI * Math.min(f, sr * 0.42)) / sr);
        return g / (1 + g);
      };
    let g = G(f0),
      { s1, s2, s3, s4 } = this;
    const n = Math.max(1, b - a),
      ge = G(f1),
      dg = (ge - g) / n,
      // резонанс съедает низ: возвращаем
      up = (drive || 1) * (1 + k * 0.35),
      back = 1 / (drive || 1);
    let c = 1 / (1 + k * g ** 4);
    const dc = (1 / (1 + k * ge ** 4) - c) / n;
    for (let i = a; i < b; i++) {
      let u = (d[i] * up - k * (((s1 * g + s2) * g + s3) * g + s4) * (1 - g)) * c;
      if (drive) u = sat(u);
      c += dc;
      let v = (u - s1) * g,
        y = v + s1;
      s1 = y + v;
      v = (y - s2) * g;
      y = v + s2;
      s2 = y + v;
      v = (y - s3) * g;
      y = v + s3;
      s3 = y + v;
      v = (y - s4) * g;
      y = v + s4;
      s4 = y + v;
      d[i] = y * back;
      g += dg;
    }
    const z = (x: number) => (Math.abs(x) < 1e-15 ? 0 : x);
    this.s1 = z(s1);
    this.s2 = z(s2);
    this.s3 = z(s3);
    this.s4 = z(s4);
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
  /** Пики по шестнадцать отсчётов: искать наибольший дёшево. */
  private pk: Float32Array;
  private pw = 0;
  private m = 0;
  private w = 0;
  private g = 1;
  readonly delay: number;
  constructor(private sr: number, private th: number, private ratio: number, private make: number, private top = 0.64) {
    this.delay = Math.round(LOOK * sr);
    this.dl = new Float32Array(this.delay);
    this.dr = new Float32Array(this.delay);
    this.pk = new Float32Array(Math.ceil(this.delay / 16) + 1);
  }
  run(l: Float32Array, r: Float32Array, n: number) {
    const at = 1 - Math.exp(-1 / (0.02 * this.sr)),
      re = 1 - Math.exp(-1 / (0.22 * this.sr)),
      up = 1 - Math.exp(-1 / (0.09 * this.sr)),
      dn = 1 - Math.exp(-7 / this.delay);
    for (let i = 0; i < n; i++) {
      const e = (l[i] * l[i] + r[i] * r[i]) * 0.5;
      this.env += (e - this.env) * (e > this.env ? at : re);
      const rms = Math.sqrt(this.env),
        c = (rms > this.th ? (this.th / rms) ** (1 - 1 / this.ratio) : 1) * this.make,
        x = l[i] * c,
        y = r[i] * c;
      const p = Math.max(Math.abs(x), Math.abs(y));
      if (!(this.w & 15)) {
        this.pw = (this.pw + 1) % this.pk.length;
        this.pk[this.pw] = this.m = 0;
        for (const q of this.pk) if (q > this.m) this.m = q;
      }
      if (p > this.pk[this.pw]) this.pk[this.pw] = p;
      if (p > this.m) this.m = p;
      const goal = this.m > this.top ? this.top / this.m : 1;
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
