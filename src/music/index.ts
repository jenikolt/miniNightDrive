// Проигрыватель: поток src/music/worker.ts сочиняет и считает звук, здесь — очередь кусков и точное место в песне.
import type { Beat, TapeId } from './schema';
export interface MusicPlayer {
  /** null — тишина (плавный уход). Смена кассеты: быстрый уход, пауза, начало новой песни. */
  tape(t: TapeId | null): void;
  next(): void;
  /** Место в песне по часам ac.currentTime с учётом задержки вывода. Звать можно каждый кадр: объект один и тот же. */
  beat(): Beat;
  onSong(f: (title: string, tape: TapeId) => void): void;
}
/** out — узел магнитолы в звуковом движке. Плёнка и динамики уже в звуке. */
export function createPlayer(_ac: AudioContext, _out: AudioNode, _url: (path: string) => string): MusicPlayer {
  const b: Beat = { playing: false, beat: 0, bar: 0, bpm: 96, section: 'intro', title: '', tape: 'evening' };
  return { tape() {}, next() {}, beat: () => b, onSong() {} };
}
