// Замеры звука: громкость на слух, полосы, центр тяжести спектра. Вход — моно Float32Array, 44.1 кГц.
export const SR = 44100;
const TAU = Math.PI * 2;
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
/** Быстрое преобразование Фурье по месту. */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) (([re[i], re[j]] = [re[j], re[i]]), ([im[i], im[j]] = [im[j], im[i]]));
  }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1;
    for (let k = 0; k < h; k++) {
      const c = Math.cos((TAU * k) / len),
        s = -Math.sin((TAU * k) / len);
      for (let a = k; a < n; a += len) {
        const b = a + h,
          x = re[b] * c - im[b] * s,
          y = re[b] * s + im[b] * c;
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
}
/** Средний спектр мощности: окна по 4096 отсчётов, не больше count штук (редкие окна попадают в такт с малым и врут). */
export function power(d, count = 1500) {
  const n = 4096,
    w = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((TAU * i) / n)),
    e = new Float64Array(n / 2),
    hop = Math.max(n / 2, Math.floor((d.length - n) / count));
  for (let s = 0; s + n <= d.length; s += hop) {
    const re = new Float64Array(n),
      im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = d[s + i] * w[i];
    fft(re, im);
    for (let k = 1; k < n / 2; k++) e[k] += re[k] ** 2 + im[k] ** 2;
  }
  return e;
}
export const EDGES = [30, 60, 120, 200, 400, 800, 1600, 4000, 8000, 16000];
/** Доля энергии по полосам EDGES, дБ от всей. */
export function bands(d, sr = SR) {
  const p = power(d),
    e = new Float64Array(EDGES.length - 1);
  p.forEach((x, k) => {
    const f = (k * sr) / (p.length * 2),
      b = EDGES.findIndex((v, i) => f >= v && f < EDGES[i + 1]);
    if (b >= 0) e[b] += x;
  });
  const all = e.reduce((a, b) => a + b, 0);
  return [...e].map(x => 10 * Math.log10(x / all + 1e-9));
}
/** Центр тяжести спектра по амплитуде, Гц; доли энергии ниже 200 Гц и выше 4 кГц. */
export function centre(d, sr = SR) {
  const p = power(d);
  let a = 0,
    b = 0,
    all = 0,
    low = 0,
    high = 0;
  p.forEach((x, k) => {
    const f = (k * sr) / (p.length * 2),
      m = Math.sqrt(x);
    a += f * m;
    b += m;
    all += x;
    if (f < 200) low += x;
    if (f > 4000) high += x;
  });
  return { hz: a / b, low: low / all, high: high / all };
}
