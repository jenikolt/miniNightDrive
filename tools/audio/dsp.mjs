// Обработка записей: чтение через ffmpeg, вырезка, высота, фильтры, слои, петли. Всё моно, 44.1 кГц, Float32Array.
import { execFileSync } from 'node:child_process';
export const SR = 44100;
const N = s => Math.round(s * SR),
  TAU = Math.PI * 2;
export const db = x => 10 ** (x / 20);
export const decode = (file, args = []) => {
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', file, ...args, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], {
    maxBuffer: 1 << 30,
  });
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
export const peak = d => d.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
export const scale = (d, g) => d.map(x => x * g);
/** Самый громкий отсчёт — к 1: слои рецепта складываются в понятных долях. */
export const norm = (d, to = 1) => scale(d, to / (peak(d) || 1));
export const cut = (d, from, dur = 1e9) => d.slice(N(from), Math.min(d.length, N(from + dur)));
/** Высота и скорость вместе; синк-окно 16 точек, при подъёме высоты верх заранее срезан. */
export function rate(d, k) {
  if (Math.abs(k - 1) < 1e-6) return d.slice();
  const src = k > 1 ? lp(lp(d, (0.45 * SR) / k), (0.45 * SR) / k) : d,
    out = new Float32Array(Math.floor(d.length / k));
  for (let i = 0; i < out.length; i++) {
    const p = i * k,
      q = Math.floor(p);
    let y = 0;
    for (let j = q - 7; j <= q + 8; j++) {
      if (j < 0 || j >= src.length) continue;
      const x = p - j,
        w = 0.5 + 0.5 * Math.cos((Math.PI * x) / 8.5);
      y += src[j] * (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w;
    }
    out[i] = y;
  }
  return out;
}
function biquad(d, b0, b1, b2, a0, a1, a2) {
  const o = new Float32Array(d.length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < d.length; i++) {
    const x = d[i],
      y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    o[i] = y;
  }
  return o;
}
const rbj = (f, q) => {
  const w = (TAU * Math.min(f, SR * 0.49)) / SR;
  return [Math.cos(w), Math.sin(w) / (2 * q)];
};
export const lp = (d, f, q = 0.707) => {
  const [c, a] = rbj(f, q);
  return biquad(d, (1 - c) / 2, 1 - c, (1 - c) / 2, 1 + a, -2 * c, 1 - a);
};
export const hp = (d, f, q = 0.707) => {
  const [c, a] = rbj(f, q);
  return biquad(d, (1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + a, -2 * c, 1 - a);
};
/** Подъём или спад полосы, дБ. */
export const bell = (d, f, gain, q = 0.9) => {
  const [c, a] = rbj(f, q),
    A = db(gain / 2);
  return biquad(d, 1 + a * A, -2 * c, 1 - a * A, 1 + a / A, -2 * c, 1 - a / A);
};
/** Нарастание и спад по косинусу, с. */
export function fade(d, a = 0.001, z = 0.02) {
  const o = d.slice(),
    na = N(a),
    nz = N(z);
  for (let i = 0; i < na && i < o.length; i++) o[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / na);
  for (let i = 0; i < nz && i < o.length; i++) o[o.length - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / nz);
  return o;
}
/** Экспоненциальный спад после hold: минус 60 дБ за t60. */
export const decay = (d, t60, hold = 0) => d.map((x, i) => x * Math.exp((-6.9 * Math.max(0, i / SR - hold)) / t60));
/** Огибающая по точкам [с, доля], между ними прямая. */
export const env = (d, pts) => {
  let q = 0;
  return d.map((x, i) => {
    const t = i / SR;
    while (q < pts.length - 2 && t > pts[q + 1][0]) q++;
    const [t0, a] = pts[q],
      [t1, b] = pts[q + 1];
    return x * (t <= t0 ? a : t >= t1 ? b : a + ((b - a) * (t - t0)) / (t1 - t0));
  });
};
export const reverse = d => d.slice().reverse();
/** Отрезать тишину и шум перед первым звуком: порог — доля пика, запас before секунд. */
export function onset(d, th = 0.03, before = 0.001) {
  const p = peak(d) * th;
  let i = 0;
  while (i < d.length && Math.abs(d[i]) < p) i++;
  return d.slice(Math.max(0, i - N(before)));
}
/** Слои [звук, начало с, сила]. */
export function mix(...layers) {
  const o = new Float32Array(Math.max(...layers.map(([d, at = 0]) => N(at) + d.length)));
  for (const [d, at = 0, g = 1] of layers) for (let i = 0, j = N(at); i < d.length; i++, j++) o[j] += d[i] * g;
  return o;
}
/** Мягкая перегрузка: плотнее и ровнее. */
export const drive = (d, k) => d.map(x => Math.tanh(x * k) / Math.tanh(k));
/** Выровнять медленные перепады громкости: окно w секунд, сила 0..1. */
export function level(d, w = 0.5, amount = 1) {
  const n = N(w),
    c = new Float64Array(d.length + 1);
  for (let i = 0; i < d.length; i++) c[i + 1] = c[i] + d[i] * d[i];
  const all = Math.sqrt(c[d.length] / d.length);
  return d.map((x, i) => {
    const a = Math.max(0, i - n),
      b = Math.min(d.length, i + n),
      r = Math.sqrt((c[b] - c[a]) / (b - a)) + all * 0.05;
    return x * (all / r) ** amount;
  });
}
/** Петля длиной dur: начало плавно вырастает из того, что шло после конца. */
export function loop(d, from, dur, x = 1) {
  const s = N(from),
    n = N(dur),
    m = N(x),
    o = d.slice(s, s + n);
  if (d.length < s + n + m) throw new Error(`петле не хватает записи: ${d.length / SR} < ${from + dur + x}`);
  for (let i = 0; i < m; i++) {
    const k = i / m;
    o[i] = d[s + i] * Math.sin((k * Math.PI) / 2) + d[s + n + i] * Math.cos((k * Math.PI) / 2);
  }
  return o;
}
/** Высота звонкого звука, Гц: самый сильный тон между lo и hi, точность — доли процента. */
export function pitch(d, lo, hi, from = 0.02, dur = 0.4) {
  const s = cut(d, from, dur),
    at = f => {
      const c = 2 * Math.cos((TAU * f) / SR);
      let a = 0,
        b = 0;
      for (let i = 0; i < s.length; i++) {
        const y = s[i] * (0.5 - 0.5 * Math.cos((TAU * i) / s.length)) + c * a - b;
        b = a;
        a = y;
      }
      return a * a + b * b - c * a * b;
    };
  let best = lo,
    e = 0;
  const step = 0.4 / dur;
  for (let f = lo; f <= hi; f += step) {
    const v = at(f);
    if (v > e) ((e = v), (best = f));
  }
  const l = Math.log(at(best - step)),
    c = Math.log(e),
    r = Math.log(at(best + step));
  return best + (step * 0.5 * (l - r)) / (l - 2 * c + r);
}
/** Высота плывёт: k(t) — скорость в каждый момент, отсчёты по кубической кривой. */
export function bend(d, sec, k) {
  const out = new Float32Array(N(sec));
  let p = 1;
  for (let i = 0; i < out.length; i++, p += k(i / SR)) {
    const q = Math.floor(p),
      x = p - q;
    if (q + 2 >= d.length) break;
    const [a, b, c, e] = [d[q - 1], d[q], d[q + 1], d[q + 2]];
    out[i] = b + 0.5 * x * (c - a + x * (2 * a - 5 * b + 4 * c - e + x * (3 * (b - c) + e - a)));
  }
  return out;
}
/** Обработать петлю f так, будто она уже звучала: фильтр разогрет её же концом, стык цел. */
export const round = (d, f, pre = 0.5) => f(new Float32Array([...d.slice(-N(pre)), ...d])).slice(N(pre));
/** Прокрутить петлю по кругу на sec: стык остаётся ровным, а правый канал перестаёт повторять левый. */
export const spin = (d, sec) => {
  const n = N(sec) % d.length,
    o = new Float32Array(d.length);
  for (let i = 0; i < o.length; i++) o[i] = d[(i + n) % d.length];
  return o;
};
/** Россыпь по кругу длиной sec: звуки, начатые у конца, договаривают в начале. */
export function scatter(sec, list) {
  const o = new Float32Array(N(sec));
  for (const [d, at, g] of list) for (let i = 0, j = N(at); i < d.length; i++, j++) o[j % o.length] += d[i] * g;
  return o;
}
/** Громкость на слух, дБ, — та же мера, что loud в src/audio/dsp.ts: удар — лучшее окно 60 мс, петля — среднее. */
export function loud(d, whole = false) {
  const h = Math.exp((-TAU * 130) / SR),
    l = 1 - Math.exp((-TAU * 1800) / SR),
    win = whole ? d.length : Math.min(d.length, N(0.06));
  let lo = 0,
    px = 0,
    y = 0,
    e = 0,
    best = 0;
  for (let i = 0; i < d.length; i++) {
    y = h * (y + d[i] - px);
    px = d[i];
    lo += (y - lo) * l;
    e += (y + 0.55 * (y - lo)) ** 2;
    if ((i + 1) % win === 0 || i === d.length - 1) ((best = Math.max(best, e / win)), (e = 0));
  }
  return 10 * Math.log10(best + 1e-12);
}
/** Убрать шум между звуками: ниже порога (доля пика) громкость падает быстрее самой записи. */
export function gate(d, th = 0.05, rel = 0.03) {
  const p = peak(d) * th,
    a = 1 - Math.exp(-1 / (0.0008 * SR)),
    z = 1 - Math.exp(-1 / (rel * SR)),
    e = new Float32Array(d.length);
  let y = 0;
  for (let i = 0; i < d.length; i++) {
    const x = Math.abs(d[i]);
    y += (x - y) * (x > y ? a : z);
    e[i] = y;
  }
  // смотрим чуть вперёд, чтобы не съесть удар
  const n = N(0.002);
  return d.map((x, i) => x * Math.min(1, (e[Math.min(d.length - 1, i + n)] / p) ** 1.6));
}
/** Сложить одинаковые щелчки at (секунды): шум записи разный и гаснет, щелчок остаётся. Точное место — по совпадению с первым. */
export function stack(d, at, before, dur) {
  const n = N(dur),
    get = t => d.slice(N(t - before), N(t - before) + n),
    ref = get(at[0]),
    o = ref.slice();
  for (const t of at.slice(1)) {
    let best = 0,
      top = -Infinity;
    for (let s = -N(0.012); s <= N(0.012); s++) {
      const b = N(t - before) + s;
      let c = 0;
      for (let i = 0; i < n; i++) c += ref[i] * (d[b + i] ?? 0);
      if (c > top) ((top = c), (best = b));
    }
    for (let i = 0; i < n; i++) o[i] += d[best + i] ?? 0;
  }
  return scale(o, 1 / at.length);
}
/** Высота гудящего звука во времени: каждые step секунд самый сильный тон рядом с прошлым. */
export function track(d, from, to, lo, hi, step = 0.05, win = 0.22) {
  const power = (t, f) => {
      const n = N(win),
        a0 = N(t) - (n >> 1),
        c = 2 * Math.cos((TAU * f) / SR);
      let a = 0,
        b = 0;
      for (let i = 0; i < n; i++) {
        const y = (d[a0 + i] ?? 0) * (0.5 - 0.5 * Math.cos((TAU * i) / n)) + c * a - b;
        b = a;
        a = y;
      }
      return a * a + b * b - c * a * b;
    },
    out = [];
  let f0 = 0;
  for (let t = from; t <= to + 1e-6; t += step) {
    const a = f0 ? f0 * 0.95 : lo,
      b = f0 ? f0 * 1.06 : hi;
    let best = a,
      e = 0;
    for (let f = a; f <= b; f += 0.4) {
      const v = power(t, f);
      if (v > e) ((e = v), (best = f));
    }
    f0 = best;
    out.push(best);
  }
  // сгладить дрожание
  return out.map((_, i) => {
    let s = 0,
      n = 0;
    for (let j = Math.max(0, i - 3); j <= Math.min(out.length - 1, i + 3); j++) ((s += out[j]), n++);
    return s / n;
  });
}
/** Разгон → ровные обороты: читаем запись быстрее там, где тон ниже, и тон всюду равен target. */
export function flatten(d, from, to, lo, hi, target) {
  const step = 0.05,
    f = track(d, from, to, lo, hi, step),
    o = [];
  let p = from;
  while (p < to - 0.01) {
    const x = (p - from) / step,
      i = Math.min(f.length - 2, Math.floor(x)),
      hz = f[i] + (f[i + 1] - f[i]) * (x - i),
      q = p * SR,
      j = Math.floor(q),
      u = q - j,
      [a, b, c, e] = [d[j - 1] ?? 0, d[j] ?? 0, d[j + 1] ?? 0, d[j + 2] ?? 0];
    o.push(b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - e + u * (3 * (b - c) + e - a))));
    p += target / hz / SR;
  }
  return new Float32Array(o);
}
/** Петля гудящего звука: длина подбирается так, чтобы конец совпал с началом по фазе. */
export function loopFit(d, from, dur, x = 0.25, slack = 0.04) {
  const s = N(from),
    m = N(x);
  let best = N(dur),
    top = -Infinity;
  for (let n = N(dur - slack); n <= N(dur + slack); n++) {
    if (s + n + m > d.length) break;
    let c = 0,
      e = 0;
    for (let i = 0; i < m; i += 3) {
      const v = d[s + n + i];
      c += d[s + i] * v;
      e += v * v;
    }
    c /= Math.sqrt(e + 1e-9);
    if (c > top) ((top = c), (best = n));
  }
  const o = d.slice(s, s + best);
  // похожие куски сводим по прямой: сумма не проваливается и не выпирает
  for (let i = 0; i < m; i++) o[i] = d[s + i] * (i / m) + d[s + best + i] * (1 - i / m);
  return o;
}
/** Отзвук улицы: шумовой хвост, посчитанный свёрткой по редким отражениям. */
export function street(d, sec, wet, dark = 1800, seed = 5) {
  const o = new Float32Array(d.length + N(sec)),
    src = lp(d, dark);
  let q = seed;
  const r = () => ((q = (q * 48271) % 2147483647) - 1) / 2147483646;
  for (let k = 0; k < 260; k++) {
    const t = 0.02 + (sec - 0.02) * r() ** 1.3,
      g = (r() < 0.5 ? -1 : 1) * Math.exp((-5 * t) / sec) * 0.16 * wet,
      j = N(t);
    for (let i = 0; i < src.length; i++) o[i + j] += src[i] * g;
  }
  for (let i = 0; i < d.length; i++) o[i] += d[i] * (1 - wet * 0.6);
  return o;
}
