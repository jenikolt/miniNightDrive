// Ударные считаются заново на каждый удар: высота, шум и спад чуть разные, двух одинаковых нет.
import { DR } from './compose';
import type { Sound } from './plan';
import type { Rnd } from './rand';
import { BLOCK, RATE } from './rate';
import { sat } from './dsp';
/** Железо: шесть нестройных меандров. */
const METAL = [389.9, 578.4, 702.2, 993.1, 1026, 1520];
export class Hit {
  private t = 0;
  private p1 = 0;
  private p2 = 0;
  private z: number;
  private f1 = 0;
  private f2 = 0;
  private f3 = 0;
  private sq = new Float64Array(6);
  private k: number;
  private dec: number;
  private end: number;
  constructor(
    readonly key: number,
    private vel: number,
    private wait: number,
    private s: Sound['drum'],
    r: Rnd,
    /** Для подъёма шума: сколько отсчётов растёт. */
    private span = 0,
  ) {
    this.z = (r() * 2 ** 31) | 0;
    this.k = 1 + (r() - 0.5) * 0.03;
    this.dec = 1 + (r() - 0.5) * 0.22;
    for (let i = 0; i < 6; i++) this.sq[i] = r();
    this.end = ({ [DR.kick]: 0.42, [DR.snare]: 0.42, [DR.clap]: 0.32, [DR.hat]: 0.12, [DR.open]: 0.45, [DR.crash]: 3.2 }[key] ?? 0.8) * RATE;
    if (key === DR.rise) this.end = span;
  }
  /** Сухой звук в L и R, вход обрезанного отзвука — gate, большого — hall. */
  run(L: Float32Array, R: Float32Array, gate: Float32Array, hall: Float32Array): boolean {
    const { key, vel, s, k, dec } = this,
      from = this.wait,
      dt = 1 / RATE;
    this.wait = 0;
    let { t, z, f1, f2, f3, p1, p2 } = this;
    const v = vel ** 1.3;
    for (let i = from; i < BLOCK; i++) {
      z = (Math.imul(z, 1664525) + 1013904223) | 0;
      const n = z * 4.656e-10,
        x = t * dt;
      if (key === DR.kick) {
        p1 += (s.kick * k * (1 + 2.6 * Math.exp(-x * 42) + 1.6 * Math.exp(-x * 190))) * dt;
        f1 += (n - f1) * 0.35;
        const e = x < 0.055 ? 1 : Math.exp((0.055 - x) * 17 * dec),
          y = sat((Math.sin(p1 * 6.2832) * e * 1.25 * Math.min(1, x * 1500) + f1 * Math.exp(-x * 330) * 0.7) * 1.25) * v * 0.92;
        L[i] += y;
        R[i] += y;
      } else if (key === DR.snare) {
        p1 += s.snare * k * (1 + 0.5 * Math.exp(-x * 75)) * dt;
        p2 += s.snare * 1.78 * k * dt;
        // шум между 900 и 3500 Гц: широкий, но без свиста
        f1 += (n - f1) * 0.47;
        f2 += (f1 - f2) * 0.16;
        const body = Math.sin(p1 * 6.2832) * Math.exp(-x * 19 * dec) * 0.75 + Math.sin(p2 * 6.2832) * Math.exp(-x * 33) * 0.3,
          y = sat((body + (f1 - f2) * s.noise * (0.9 * Math.exp(-x * 15 * dec) + 0.5 * Math.exp(-x * 90))) * 1.5) * Math.min(1, x * 2200) * v * 0.62;
        L[i] += y;
        R[i] += y;
        gate[i] += y;
        hall[i] += y * 0.16;
      } else if (key === DR.clap) {
        f1 += (n - f1) * 0.42;
        f2 += (f1 - f2) * 0.13;
        const w = x < 0.027 ? Math.exp(-(x % 0.009) * 260) : Math.exp((0.027 - x) * 26 * dec),
          y = (f1 - f2) * w * v * 0.55;
        L[i] += y * 0.8;
        R[i] += y * 1.15;
        gate[i] += y * 0.5;
      } else if (key === DR.hat || key === DR.open || key === DR.crash) {
        let m = 0;
        const { sq } = this;
        for (let j = 0; j < 6; j++) {
          sq[j] += METAL[j] * 2.1 * k * dt;
          if (sq[j] >= 1) sq[j] -= 1;
          m += sq[j] < 0.5 ? 1 : -1;
        }
        const a = m * 0.11 + n * (key === DR.crash ? 0.8 : 0.45);
        // срез снизу дважды, потом верх пригашен: тарелки старой записи
        f1 += (a - f1) * 0.62;
        const b = a - f1;
        f2 += (b - f2) * (key === DR.crash ? 0.32 : 0.62);
        f3 += ((key === DR.crash ? b * 0.6 + f2 * 0.4 : b - f2) - f3) * (key === DR.crash ? 0.5 : 0.8);
        const e = key === DR.hat ? Math.exp(-x * 62 * dec) : key === DR.open ? Math.exp(-x * 11) : 0.4 * Math.exp(-x * 9) + 0.6 * Math.exp(-x * 1.7),
          y = f3 * e * Math.min(1, x * 1800) * v * (key === DR.crash ? 0.5 : 0.75);
        L[i] += y * 0.75;
        R[i] += y;
        hall[i] += y * (key === DR.crash ? 0.3 : 0.08);
      } else if (key === DR.rise) {
        // шум поднимается из-под дороги
        const q = t / this.span,
          c = 0.03 + 0.22 * q * q;
        f1 += (n - f1) * c;
        f2 += (f1 - f2) * c;
        const y = f2 * q * q * v * Math.min(1, (this.span - t) / 300) * 0.8;
        L[i] += y * (1 - q * 0.3);
        R[i] += y * (0.7 + q * 0.3);
        hall[i] += y * 0.35;
      } else {
        const f = key === DR.high ? 128 : key === DR.mid ? 96 : 71;
        p1 += f * k * (1 + 0.75 * Math.exp(-x * 24)) * dt;
        f1 += (n - f1) * 0.3;
        const y = sat((Math.sin(p1 * 6.2832) * Math.exp(-x * 8.5 * dec) + f1 * 0.35 * Math.exp(-x * 40)) * 1.3) * Math.min(1, x * 1200) * v * 0.62,
          pan = key === DR.high ? -0.35 : key === DR.mid ? 0 : 0.35;
        L[i] += y * (1 - pan);
        R[i] += y * (1 + pan);
        gate[i] += y * 0.7;
        hall[i] += y * 0.1;
      }
      t++;
    }
    this.t = t;
    this.z = z;
    this.f1 = f1;
    this.f2 = f2;
    this.f3 = f3;
    this.p1 = p1 % 1;
    this.p2 = p2 % 1;
    if (this.t < this.end) return true;
    return false;
  }
}
