// Чем играет каждый инструмент и на каком месте стоит в смеси. Второй набор электропиано добавляется строкой в KEYS.
import type { Inst } from './arrange';
export const BUS = { drums: 0, bass: 1, keys: 2, guitar: 3, pad: 4, lead: 5, bell: 6 } as const;
export type BusName = keyof typeof BUS;
export interface Patch {
  /** Набор в запасе. */
  set: string;
  bus: BusName;
  gain: number;
  /** Нарастание и спад после снятия, с. */
  att: number;
  rel: number;
  /** −1 лево … 1 право; wide — насколько разъезжаются голоса аккорда. */
  pan: number;
  wide?: number;
  /** Срез, Гц: тихая нота и громкая. env — во сколько раз открыт в начале и за сколько закрывается, с. */
  cut: [number, number];
  env?: [number, number];
  /** Сила, с которой берётся следующий слой записи. */
  split?: number;
  layer?: number;
  /** Дрожание высоты: центы, Гц, задержка с. */
  vib?: [number, number, number];
  /** Доля в отзвук. */
  rev: number;
}
/** Наборы электропиано: ключ — имя mp3-набора. */
export const KEYS: Record<string, Pick<Patch, 'set' | 'gain' | 'cut' | 'split'>> = {
  ep: { set: 'ep', gain: 0.62, cut: [3200, 11000], split: 0.62 },
};
export function patches(keys = 'ep'): Record<Exclude<Inst, 'drum' | 'ghost' | 'scratch'>, Patch> {
  const k = KEYS[keys] ?? KEYS.ep;
  return {
    ep: { ...k, bus: 'keys', att: 0.001, rel: 0.09, pan: 0, wide: 0.3, rev: 0.16 },
    epLead: { ...k, gain: k.gain * 1.75, split: 0.5, bus: 'lead', att: 0.001, rel: 0.14, pan: 0.05, rev: 0.26 },
    pad: { set: 'pad', bus: 'pad', gain: 0.5, att: 0.35, rel: 0.4, pan: 0, wide: 0.7, cut: [1800, 5000], rev: 0.35 },
    strings: { set: 'strings', bus: 'pad', gain: 0.42, att: 0.22, rel: 0.35, pan: 0, wide: 0.6, cut: [5000, 12000], rev: 0.4 },
    brass: { set: 'brass', bus: 'bell', gain: 0.92, att: 0.018, rel: 0.09, pan: 0, wide: 0.6, cut: [900, 3400], env: [2.6, 0.16], rev: 0.24 },
    poly: { set: 'brass', bus: 'bell', gain: 0.85, att: 0.003, rel: 0.12, pan: 0, wide: 0.7, cut: [500, 1500], env: [5, 0.12], rev: 0.28 },
    bass: { set: 'bass', bus: 'bass', gain: 1.15, att: 0.001, rel: 0.035, pan: 0, cut: [1500, 5200], split: 0.74, rev: 0.01 },
    gtr: { set: 'guitar', bus: 'guitar', gain: 0.62, att: 0.001, rel: 0.03, pan: 0.42, cut: [6000, 14000], rev: 0.1 },
    gtrLong: { set: 'guitar', bus: 'guitar', gain: 0.55, att: 0.001, rel: 0.12, pan: -0.38, cut: [3500, 9000], layer: 2, rev: 0.22 },
    gtrLead: { set: 'guitar', bus: 'lead', gain: 1.15, att: 0.001, rel: 0.09, pan: -0.06, cut: [3000, 7500], layer: 2, vib: [9, 5.1, 0.28], rev: 0.28 },
    vibes: { set: 'vibes', bus: 'lead', gain: 0.95, att: 0.001, rel: 0.3, pan: 0.08, cut: [5000, 12000], rev: 0.3 },
    synth: { set: 'synth', bus: 'lead', gain: 1.05, att: 0.02, rel: 0.09, pan: 0, cut: [1900, 5200], env: [1.6, 0.25], vib: [16, 5.4, 0.3], rev: 0.28 },
    bell: { set: 'bell', bus: 'bell', gain: 1.15, att: 0.001, rel: 0.4, pan: 0.2, cut: [6000, 13000], rev: 0.34 },
  };
}
/** Барабаны: номер → набор, слои по кругу, громкость, место, доля в отзвук. */
export const KIT: Record<number, { set: string; layers?: number[]; gain: number; pan: number; rev: number; tune?: number; choke?: boolean }> = {
  36: { set: 'kick', layers: [0, 1], gain: 0.95, pan: 0, rev: 0 },
  37: { set: 'rim', gain: 0.42, pan: 0.05, rev: 0.22 },
  38: { set: 'snare', layers: [0, 1, 2], gain: 0.72, pan: 0, rev: 0.07 },
  39: { set: 'perc', layers: [2, 3], gain: 0.42, pan: -0.06, rev: 0.16 },
  42: { set: 'hat', layers: [0, 1, 2], gain: 0.62, pan: 0.22, rev: 0.02 },
  46: { set: 'open', layers: [0, 1], gain: 0.46, pan: 0.22, rev: 0.03, choke: true },
  49: { set: 'crash', gain: 0.42, pan: -0.1, rev: 0.12 },
  51: { set: 'open', layers: [0], gain: 0.12, pan: -0.25, rev: 0.05 },
  45: { set: 'tom', layers: [0], gain: 0.75, pan: 0.35, rev: 0.1 },
  47: { set: 'tom', layers: [1], gain: 0.72, pan: 0, rev: 0.1 },
  50: { set: 'tom', layers: [2], gain: 0.7, pan: -0.35, rev: 0.1 },
  70: { set: 'perc', layers: [0, 1], gain: 0.6, pan: -0.32, rev: 0.05 },
  61: { set: 'perc', layers: [4, 5], gain: 0.4, pan: -0.4, rev: 0.12 },
  64: { set: 'perc', layers: [6, 7], gain: 0.38, pan: -0.25, rev: 0.12 },
  63: { set: 'perc', layers: [8, 9], gain: 0.34, pan: 0.3, rev: 0.12 },
  62: { set: 'perc', layers: [10], gain: 0.3, pan: 0.3, rev: 0.1 },
};
/** Громкость шин. */
export const LEVEL: Record<BusName, number> = { drums: 0.5, bass: 0.6, keys: 1, guitar: 1.7, pad: 1.15, lead: 0.8, bell: 0.95 };
