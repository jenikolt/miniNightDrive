// Поток музыки: принимает записанные ноты, сочиняет и отдаёт стереокуски по запросу.
import { synthBank, unpack, type Bank } from './bank';
import type { Tune } from './compose';
import { Deck } from './deck';
import type { SetName } from './notes';
import type { SectionId, TapeId } from './schema';
export type ToWorker =
  | { k: 'notes'; name: SetName; rate: number; pcm: Float32Array }
  | { k: 'go'; run: number; tape: TapeId; seed: number; rate: number }
  | { k: 'next'; run: number }
  | { k: 'need'; run: number; frames: number };
/** Песня, начавшаяся в потоке звука на отсчёте at. */
export interface Mark {
  at: number;
  title: string;
  tape: TapeId;
  bpm: number;
  sec: number;
  parts: [number, SectionId][];
}
export interface FromWorker {
  k: 'chunk';
  run: number;
  l: Float32Array<ArrayBuffer>;
  r: Float32Array<ArrayBuffer>;
  marks: Mark[];
  /** Миллисекунд на расчёт куска: для замеров. */
  ms: number;
}
const self_ = globalThis as unknown as { onmessage: ((e: MessageEvent<ToWorker>) => void) | null; postMessage(m: FromWorker, t: Transferable[]): void };
let bank: Bank | null = null,
  deck: Deck | null = null,
  run = 0,
  shift = 0,
  sent = 0;
const markOf = (t: Tune, at: number): Mark => ({ at: Math.round(at) - shift, title: t.title, tape: t.tape, bpm: t.bpm, sec: t.sec, parts: t.sections.map(s => [s.bar, s.id]) });
self_.onmessage = e => {
  const m = e.data;
  bank ??= synthBank();
  if (m.k === 'notes') bank[m.name] = unpack(m.name, m.pcm, m.rate);
  else if (m.k === 'go') {
    deck = new Deck(bank, m.rate, m.seed, m.tape);
    run = m.run;
    sent = shift = 0;
  } else if (m.k === 'next') {
    deck?.skip();
    run = m.run;
    // у проигрывателя новый отсчёт с нуля
    shift = sent;
  } else if (deck && m.run === run) {
    const t0 = performance.now(),
      l = new Float32Array(m.frames),
      r = new Float32Array(m.frames),
      marks: Mark[] = [];
    deck.read(l, r, m.frames, (t, at) => marks.push(markOf(t, at)));
    sent += m.frames;
    const ms = performance.now() - t0;
    self_.postMessage({ k: 'chunk', run, l, r, marks, ms }, [l.buffer, r.buffer]);
    // следующая песня готовится заранее, между кусками
    deck.prepare();
  }
};
