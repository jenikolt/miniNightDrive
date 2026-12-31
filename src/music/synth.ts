// Синтез: барабаны в духе драм-машин 1980-х и волны для пэда, струнных, меди, соло и колокольчика.
import { rng } from './rand';
import type { Bank, Smp } from './bank';
const TAU = Math.PI * 2;
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
/** Простейшие фильтры по месту. */
function lp(d: Float32Array, f: number, sr: number) {
  const k = 1 - Math.exp((-TAU * f) / sr);
  let y = 0;
  for (let i = 0; i < d.length; i++) d[i] = y += (d[i] - y) * k;
  return d;
}
function hp(d: Float32Array, f: number, sr: number) {
  const k = 1 - Math.exp((-TAU * f) / sr);
  let y = 0;
  for (let i = 0; i < d.length; i++) {
    y += (d[i] - y) * k;
    d[i] -= y;
  }
  return d;
}
function norm(d: Float32Array[], to: number) {
  let p = 0;
  for (const x of d) for (const v of x) p = Math.max(p, Math.abs(v));
  for (const x of d) for (let i = 0; i < x.length; i++) x[i] *= to / p;
}
const tail = (d: Float32Array, n = 160) => {
  for (let i = 0; i < n && i < d.length; i++) d[d.length - 1 - i] *= i / n;
  return d;
};
export function drums(sr: number): Bank {
  const r = rng(1984),
    N = (s: number) => Math.round(s * sr),
    noise = (s: number) => Float32Array.from({ length: N(s) }, () => r() * 2 - 1),
    make = (s: number, f: (t: number) => number) => tail(Float32Array.from({ length: N(s) }, (_, i) => f(i / sr))),
    one = (l: Float32Array, layer = 0, right?: Float32Array): Smp => (norm(right ? [l, right] : [l], 0.9), { key: 60, layer, l, r: right, loop: 0 }),
    // высота падает: фаза — интеграл
    drop = (f1: number, f0: number, k: number) => (t: number) => TAU * (f0 * t + ((f1 - f0) * (1 - Math.exp(-t * k))) / k);
  const kick = [0, 1].map(v => {
    const ph = drop(190 + v * 14, 51, 38),
      n = lp(noise(0.3), 3800, sr),
      d = make(0.3, t => {
        const body = Math.sin(ph(t)) * (t < 0.05 ? 1 : Math.exp(-(t - 0.05) * 15)) * Math.min(1, t * 900),
          click = n[Math.min(n.length - 1, (t * sr) | 0)] * Math.exp(-t * 260) * 0.75;
        return Math.tanh((body * 1.5 + click) * 1.15);
      });
    return one(d, v);
  });
  /** Гейт-реверберация: плотный шум держится ровно и обрывается. */
  const gate = (hold: number, bright: number, side: number) => {
    const n = noise(hold + 0.09);
    lp(lp(hp(n, 260, sr), bright, sr), bright * 1.6, sr);
    void side;
    for (let i = 0; i < n.length; i++) {
      const t = i / sr;
      n[i] *= Math.min(1, Math.max(0, (t - 0.006) * 130)) * (t < hold ? 1 - 0.45 * (t / hold) : 0.55 * Math.exp(-(t - hold) * 75));
    }
    return n;
  };
  const snare = [0, 1, 2].map(v => {
    const a = drop(260 + v * 6, 184, 60),
      n = hp(noise(0.34), 1100, sr),
      n2 = lp(noise(0.34), 7800, sr),
      dry = make(0.34, t => {
        const i = Math.min(n.length - 1, (t * sr) | 0);
        return Math.tanh(1.2 * (0.85 * Math.sin(a(t)) * Math.exp(-t * 24) + 0.32 * Math.sin(TAU * 331 * t) * Math.exp(-t * 34) + 0.6 * (n[i] + 0.4 * n2[i]) * Math.exp(-t * 21)) * Math.min(1, t * 1500));
      }),
      gl = gate(0.2, 4600, 0),
      gr = gate(0.2, 4600, 1),
      L = dry.slice(),
      R = dry.slice();
    for (let i = 0; i < L.length; i++) {
      L[i] += 0.5 * (gl[i] ?? 0);
      R[i] += 0.5 * (gr[i] ?? 0);
    }
    return one(tail(L), v, tail(R));
  });
  // железо: шесть нестройных меандров, как в тарелках тех машин
  const F = [205.3, 304.4, 369.6, 522.7, 540, 800].map(f => f * 1.9),
    metal = (s: number, d: (t: number) => number, cut: number, mix = 0.5) => {
      const n = noise(s),
        o = make(s, t => {
          let y = 0;
          for (const f of F) y += (t * f) % 1 < 0.5 ? 1 : -1;
          return (y / 6) * (1 - mix) + n[Math.min(n.length - 1, (t * sr) | 0)] * mix;
        });
      hp(hp(hp(o, cut, sr), cut, sr), cut * 0.8, sr);
      for (let i = 0; i < o.length; i++) o[i] *= d(i / sr) * Math.min(1, (i / sr) * 2500);
      return tail(o);
    };
  const hat = [0, 1, 2].map(v => one(metal(0.09, t => Math.exp(-t * (62 + v * 9)), 6200 + v * 300), v)),
    open = [0, 1].map(v => one(metal(0.42, t => Math.exp(-t * 8.5), 5600 + v * 250), v)),
    crash = [one(metal(2.3, t => 0.35 * Math.exp(-t * 14) + 0.65 * Math.exp(-t * 2.1), 3000, 0.75), 0, metal(2.3, t => 0.35 * Math.exp(-t * 14) + 0.65 * Math.exp(-t * 2.1), 3050, 0.75))],
    rim = [one(make(0.08, t => (Math.sin(TAU * 1720 * t) * Math.exp(-t * 95) + 0.7 * Math.sin(TAU * 478 * t) * Math.exp(-t * 70)) * Math.min(1, t * 3000)))],
    tom = [45, 47, 50].map((k, v) => {
      const f = [82, 112, 150][v],
        ph = drop(f * 1.75, f, 22),
        n = lp(noise(0.5), 2600, sr),
        d = make(0.5, t => (Math.sin(ph(t)) * Math.exp(-t * 8) + 0.22 * n[Math.min(n.length - 1, (t * sr) | 0)] * Math.exp(-t * 26)) * Math.min(1, t * 900)),
        g = [gate(0.24, 2200, 0), gate(0.24, 2200, 1)],
        L = d.slice(),
        R = d.slice();
      for (let i = 0; i < L.length; i++) {
        L[i] += 0.22 * (g[0][i] ?? 0);
        R[i] += 0.22 * (g[1][i] ?? 0);
      }
      return { ...one(tail(L), 0, tail(R)), key: k };
    });
  return { kick, snare, hat, open, crash, rim, tom };
}
/** Обратное преобразование Фурье по месту, длина — степень двойки. */
function ifft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1,
      cs = new Float64Array(h),
      sn = new Float64Array(h);
    for (let k = 0; k < h; k++) ((cs[k] = Math.cos((TAU * k) / len)), (sn[k] = Math.sin((TAU * k) / len)));
    for (let i = 0; i < n; i += len)
      for (let k = 0; k < h; k++) {
        const a = i + k,
          b = a + h,
          xr = re[b] * cs[k] - im[b] * sn[k],
          xi = re[b] * sn[k] + im[b] * cs[k];
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
  }
}
/**
 * Волна-ансамбль: каждая гармоника — не линия, а горка шириной cents, фазы случайные.
 * Получается готовый хорус, и петля сходится сама: в спектре только целые частоты петли.
 */
function ensemble(sr: number, note: number, bits: number, cents: number, amp: (h: number, f: number) => number, r: () => number): Float32Array {
  const n = 1 << bits,
    re = new Float64Array(n),
    im = new Float64Array(n),
    f0 = hz(note),
    bin = sr / n;
  for (let h = 1; h * f0 < sr * 0.45; h++) {
    const f = h * f0,
      a = amp(h, f);
    if (a < 1e-4) continue;
    const w = Math.max(bin * 0.6, f * (2 ** (cents / 1200) - 1)),
      c = f / bin,
      s = Math.max(1, Math.ceil((w / bin) * 2.5));
    let e = 0;
    const g: number[] = [];
    for (let k = -s; k <= s; k++) {
      const x = ((Math.round(c) + k - c) * bin) / w,
        v = Math.exp(-x * x);
      g.push(v);
      e += v * v;
    }
    for (let k = -s; k <= s; k++) {
      const q = Math.round(c) + k;
      if (q < 1 || q >= n / 2) continue;
      const v = (a * g[k + s]) / Math.sqrt(e),
        p = r() * TAU;
      re[q] += v * Math.cos(p);
      im[q] += v * Math.sin(p);
    }
  }
  ifft(re, im);
  const o = new Float32Array(n);
  let e = 0;
  for (let i = 0; i < n; i++) e += (o[i] = re[i]) ** 2;
  const g = 0.16 / Math.sqrt(e / n);
  for (let i = 0; i < n; i++) o[i] *= g;
  return o;
}
export function waves(sr: number): Bank {
  const r = rng(1983),
    set = (notes: number[], bits: number, cents: number, amp: (h: number, f: number) => number): Smp[] =>
      notes.map(key => {
        const l = ensemble(sr, key, bits, cents, amp, r);
        return { key, layer: 0, l, loop: l.length };
      }),
    roll = (f: number, at: number, k: number) => 1 / (1 + (f / at) ** k);
  const bell: Smp[] = [70, 76, 82, 88, 94, 100].map(key => {
    const f = hz(key),
      l = Float32Array.from({ length: Math.round(1.9 * sr) }, (_, i) => {
        const t = i / sr,
          m = Math.min(3.5, 13000 / f - 1);
        return (
          Math.min(1, t * 700) *
          (0.62 * Math.exp(-t * 2.6) * Math.sin(TAU * f * t + 0.85 * Math.exp(-t * 5) * Math.sin(TAU * f * m * t)) + 0.3 * Math.exp(-t * 3.4) * Math.sin(TAU * f * 1.003 * t) + 0.1 * Math.exp(-t * 9) * Math.sin(TAU * f * 2 * t))
        );
      });
    tail(l, 2400);
    norm([l], 0.55);
    return { key, layer: 0, l, loop: 0 };
  });
  return {
    pad: set([52, 58, 64, 70, 76], 16, 26, (h, f) => (1 / h) * roll(f, 1500, 2.4)),
    strings: set([62, 68, 74, 80, 86], 16, 34, (h, f) => (1 / h ** 0.85) * roll(f, 4200, 3)),
    brass: set([58, 64, 70, 76, 82], 15, 11, (h, f) => (1 / h ** 0.75) * roll(f, 5200, 3)),
    // меандр с мягким верхом: теплее пилы, рядом с флейтой и лириконом
    synth: set([60, 66, 72, 78, 84, 90], 14, 2.2, (h, f) => (h % 2 ? 1 / h : 0.38 / h) * roll(f, 3600, 2.6)),
    bell,
  };
}
