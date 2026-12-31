// Выход: кассета в машинных колонках (или чистый звук) и перевод на частоту устройства.
import { Biquad } from './dsp';
import { rng } from './rand';
import { RATE } from './rate';
/** Сила каждого признака плёнки. Крутить здесь. */
export const TAPE = {
  /** Плавание высоты: доля и частота, Гц. Медленное, среднее, дрожь. */
  wow: [
    [0.0015, 0.55],
    [0.0005, 1.27],
    [0.00028, 7.3],
  ],
  /** Перегрузка плёнки: больше — гуще. */
  drive: 1.35,
  /** Шипение, среднеквадратичная доля полной шкалы. */
  hiss: 0.0009,
  /** Верх, Гц. */
  top: 7200,
  /** Ширина стерео. */
  width: 0.82,
  /** Отзвук салона: только в файлах, в игре его делает src/audio. */
  cabin: 0.16,
};
/** Постоянная задержка выхода, с: плёнка читается позже, чем пишется. */
export const LAG = 0.012;
const TAPS = 16,
  PH = 256,
  SIZE = 4096,
  TAU = Math.PI * 2,
  SINC = new Float32Array((PH + 1) * TAPS);
for (let p = 0; p <= PH; p++) {
  let sum = 0;
  for (let i = 0; i < TAPS; i++) {
    const x = i - TAPS / 2 + 1 - p / PH,
      w = 0.42 + 0.5 * Math.cos((TAU * x) / TAPS) + 0.08 * Math.cos((2 * TAU * x) / TAPS);
    sum += SINC[p * TAPS + i] = (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * Math.max(0, w);
  }
  for (let i = 0; i < TAPS; i++) SINC[p * TAPS + i] /= sum;
}
/** Динамик не ходит дальше упора: выше 0.52 звук скругляется, предел 0.7 (−3 дБ). */
const cone = (x: number) => (x > 0.52 ? 0.52 + 0.17 * Math.tanh((x - 0.52) / 0.17) : x < -0.52 ? -0.52 + 0.17 * Math.tanh((x + 0.52) / 0.17) : x);
export class Output {
  private bl = new Float32Array(SIZE);
  private br = new Float32Array(SIZE);
  /** Записано входных отсчётов, прочитано выходных. */
  private w = 0;
  private o = 0;
  private r = rng(90);
  private f: Biquad[];
  private room = new Float32Array(1024);
  private rw = 0;
  private rl = 0;
  private el = 0;
  private er = 0;
  private hl = 0;
  private hr = 0;
  private dip = 1;
  private dipTo = 1;
  private dipLeft = RATE * 12;
  constructor(
    private rate: number,
    readonly tape: boolean,
    private cabin = false,
  ) {
    this.f = tape
      ? [
          new Biquad(RATE, 'hp', 40),
          new Biquad(RATE, 'low', 105, 0.8, 0.8),
          new Biquad(RATE, 'bell', 340, 0.8, -1.5),
          new Biquad(RATE, 'bell', 2300, 0.7, 1),
          new Biquad(RATE, 'high', 6000, 0.7, -2.5),
          new Biquad(RATE, 'lp', TAPE.top, 0.62),
        ]
      : [];
  }
  /** Записать n отсчётов (l и r портятся). */
  push(l: Float32Array, r: Float32Array, n: number) {
    if (this.tape) this.colour(l, r, n);
    for (const f of this.f) f.run(l, r, n);
    if (this.tape && this.cabin) this.walls(l, r, n);
    if (this.tape)
      for (let i = 0; i < n; i++) {
        l[i] = cone(l[i]);
        r[i] = cone(r[i]);
      }
    for (let i = 0; i < n; i++) {
      const q = this.w++ & (SIZE - 1);
      this.bl[q] = l[i];
      this.br[q] = r[i];
    }
  }
  private colour(l: Float32Array, r: Float32Array, n: number) {
    const k = TAPE.drive,
      m = 0.98 / k,
      h = TAPE.hiss * 3.6;
    this.dipLeft -= n;
    if (this.dipLeft <= 0) {
      // лёгкие провалы громкости: старая плёнка
      this.dipTo = this.dipTo < 1 ? 1 : 0.84;
      this.dipLeft = (this.dipTo < 1 ? 0.05 + this.r() * 0.08 : 9 + this.r() * 26) * RATE;
    }
    for (let i = 0; i < n; i++) {
      const a = l[i],
        b = r[i];
      // верх перед перегрузкой поднят: тарелки сжимаются первыми
      this.el += (a - this.el) * 0.45;
      this.er += (b - this.er) * 0.45;
      const x = Math.tanh((a + (a - this.el) * 0.6) * k) * m,
        y = Math.tanh((b + (b - this.er) * 0.6) * k) * m,
        mid = (x + y) * 0.5,
        side = (x - y) * 0.5 * TAPE.width,
        h1 = this.r() - 0.5,
        h2 = this.r() - 0.5;
      this.dip += (this.dipTo - this.dip) * 0.001;
      // шипение: шум без низа
      this.hl += (h1 - this.hl) * 0.25;
      this.hr += (h2 - this.hr) * 0.25;
      l[i] = (mid + side) * this.dip + (h1 - this.hl * 0.8) * h;
      r[i] = (mid - side) * this.dip + (h2 - this.hr * 0.8) * h;
    }
  }
  private walls(l: Float32Array, r: Float32Array, n: number) {
    const d = this.room,
      g = TAPE.cabin;
    for (let i = 0; i < n; i++) {
      const w = (this.rw = (this.rw + 1) & 1023);
      d[w] = this.rl += ((l[i] + r[i]) * 0.5 - this.rl) * 0.42;
      l[i] += g * (d[(w - 131) & 1023] - 0.7 * d[(w - 317) & 1023] + 0.4 * d[(w - 563) & 1023]);
      r[i] += g * (d[(w - 187) & 1023] - 0.7 * d[(w - 271) & 1023] + 0.4 * d[(w - 631) & 1023]);
    }
  }
  /** Стереть записанное, но не прочитанное. */
  wipe() {
    this.bl.fill(0);
    this.br.fill(0);
  }
  /** Сколько выходных отсчётов уже можно прочитать. */
  ready = () => Math.max(0, Math.floor(((this.w - TAPS) / RATE) * this.rate - this.o));
  /** Прочитать n отсчётов на частоте устройства. */
  pull(l: Float32Array, r: Float32Array, at: number, n: number) {
    const { bl, br, rate, tape } = this,
      ph = TAPE.wow.map(([, f]) => (TAU * f) / rate),
      am = TAPE.wow.map(([d, f]) => (RATE * d) / (TAU * f));
    for (let i = 0; i < n; i++) {
      const o = this.o++;
      let p = (o / rate - LAG) * RATE;
      // задержка дышит; скорость её изменения и есть плавание высоты
      if (tape) p += am[0] * Math.sin(ph[0] * o) + am[1] * Math.sin(ph[1] * o + 1.3) + am[2] * Math.sin(ph[2] * o);
      const q = Math.floor(p),
        s = (((p - q) * PH + 0.5) | 0) * TAPS,
        b = q - TAPS / 2 + 1 + SIZE * 4;
      let x = 0,
        y = 0;
      for (let j = 0; j < TAPS; j++) {
        const c = SINC[s + j],
          z = (b + j) & (SIZE - 1);
        x += bl[z] * c;
        y += br[z] * c;
      }
      l[at + i] = x;
      r[at + i] = y;
    }
  }
}
