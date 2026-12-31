// Музыка: сочинение и звук — чистый код, одинаковый в node и в Web Worker. Три шага: план песни → ноты → отсчёты.
export type TapeId = 'evening' | 'rain' | 'late';
export type SectionId = 'intro' | 'verse' | 'pre' | 'chorus' | 'solo' | 'break' | 'outro';
export type Track = 'keys' | 'pad' | 'bass' | 'guitar' | 'lead' | 'drums' | 'bell';
export interface Note {
  track: Track;
  /** Начало и длина в шестнадцатых от начала песни (дробные — для опозданий исполнителя не нужны: см. late). */
  at: number;
  len: number;
  /** MIDI; у ударных — номер барабана. */
  key: number;
  vel: number;
  /** Опоздание исполнителя, секунды (+ позже). */
  late: number;
}
export interface Section {
  id: SectionId;
  /** Такты от начала и длина. */
  bar: number;
  bars: number;
  /** Сдвиг тональности (подъём в последнем припеве), полутонов. */
  lift: number;
  /** Аккорды: на каждые полтакта. root 0..11, tones — полутоны от основы. */
  chords: { root: number; tones: number[]; name: string }[];
}
export interface Song {
  seed: number;
  tape: TapeId;
  /** Имя для магнитолы: вымышленное. */
  title: string;
  key: number;
  bpm: number;
  bars: number;
  sections: Section[];
  notes: Note[];
  /** Длина звучания вместе с хвостом, с. */
  sec: number;
}
/** Место в песне сейчас. Доли точные: по ним руки отбивают ритм. */
export interface Beat {
  playing: boolean;
  /** Доля с начала песни, дробная; доля в такте 0..4. */
  beat: number;
  bar: number;
  bpm: number;
  section: SectionId;
  title: string;
  tape: TapeId;
}
