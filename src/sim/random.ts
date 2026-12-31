// Случайность только от зерна. Каждая цепь берёт свой поток, чтобы правка одной не меняла остальные.
export interface Rand {
  (): number;
  /** Число в [a, b). */
  range(a: number, b: number): number;
  int(a: number, b: number): number;
  chance(p: number): boolean;
  pick<T>(l: readonly T[]): T;
  /** Ключ по весам; если всё по нулям — null. */
  weigh<K extends string>(w: Partial<Record<K, number>>): K | null;
}
export function random(seed: number): Rand {
  let a = seed >>> 0;
  const r = (() => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Rand;
  r.range = (x, y) => x + (y - x) * r();
  r.int = (x, y) => x + Math.floor(r() * (y - x + 1));
  r.chance = p => r() < p;
  r.pick = l => l[Math.floor(r() * l.length)];
  r.weigh = <K extends string>(w: Partial<Record<K, number>>) => {
    let sum = 0;
    for (const k in w) sum += w[k] ?? 0;
    let v = r() * sum;
    for (const k in w) if ((w[k] ?? 0) > 0 && (v -= w[k]!) <= 0) return k as K;
    return null;
  };
  return r;
}
export const mix = (seed: number, ...n: number[]) => {
  let h = seed | 0;
  for (const v of n) {
    h = Math.imul(h ^ v, 0x9e3779b1);
    h ^= h >>> 15;
  }
  h = Math.imul(h, 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
};
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
