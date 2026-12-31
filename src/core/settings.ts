import type { Settings } from './types';
export const KEY = 'nightdrive:';
/** Хранилище с приставкой игры: адрес общий у всех миниатюр. Приватный режим не роняет игру. */
export const save = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem(KEY + k);
      return v === null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(KEY + k, JSON.stringify(v));
    } catch {
      /* приватный режим */
    }
  },
};
export function loadSettings(): Settings {
  const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    ...{ film: 'vhs', filmK: 0.6, calm: quiet, steady: quiet, volume: 0.85, music: 0.7, city: 0.8, tape: 'evening', gfx: null },
    ...save.get<Partial<Settings>>('settings', {}),
  } as Settings;
}
