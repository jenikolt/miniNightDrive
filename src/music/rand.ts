// Случай с зерном: одна и та же песня из одного числа в node и в браузере.
export type Rnd = () => number;
export function rng(seed: number): Rnd {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = <T>(r: Rnd, a: readonly T[]): T => a[Math.min(a.length - 1, (r() * a.length) | 0)];
export const chance = (r: Rnd, p: number) => r() < p;
export const span = (r: Rnd, a: number, b: number) => a + r() * (b - a);
/** Выбор по весам; веса ноль и ниже не выпадают. */
export function weigh<T>(r: Rnd, a: readonly T[], w: (x: T, i: number) => number): T {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.max(0, w(a[i], i));
  let q = r() * sum;
  for (let i = 0; i < a.length; i++) if ((q -= Math.max(0, w(a[i], i))) < 0) return a[i];
  return a[a.length - 1];
}
