// Проигрыватель: поток src/music/worker.ts сочиняет и считает звук, здесь — очередь кусков и точное место в песне.
import { NOTES, type SetName } from './notes';
import type { Beat, TapeId } from './schema';
import type { FromWorker, Mark, ToWorker } from './worker';
declare const __WORKER__: string;
export interface MusicPlayer {
  /** null — тишина (плавный уход). Смена кассеты: быстрый уход, пауза, начало новой песни. */
  tape(t: TapeId | null): void;
  next(): void;
  /** Место в песне по часам ac.currentTime с учётом задержки вывода. Звать можно каждый кадр: объект один и тот же. */
  beat(): Beat;
  onSong(f: (title: string, tape: TapeId) => void): void;
  /** Для замеров: запас звука в секундах, живых узлов, худший расчёт секунды звука, мс. */
  state(): { ahead: number; nodes: number; worst: number; ready: boolean };
}
/** Кусок и запас вперёд, с. Просим не больше двух кусков разом. */
const CHUNK = 1,
  AHEAD = 6,
  /** Пауза между кассетами: вынули, вставили. */
  SWAP = 1.1;
interface Run {
  id: number;
  gain: GainNode;
  /** Время контекста, на которое приходится нулевой отсчёт потока; NaN — ещё не начали. */
  base: number;
  /** Не раньше этого времени. */
  from: number;
  /** Отсчётов поставлено в очередь. */
  put: number;
  asked: number;
  marks: Mark[];
  told: number;
  nodes: Set<AudioBufferSourceNode>;
}
/** out — узел магнитолы в звуковом движке. Плёнка и динамики уже в звуке. */
export function createPlayer(ac: AudioContext, out: AudioNode, url: (path: string) => string): MusicPlayer {
  const b: Beat = { playing: false, beat: 0, bar: 0, bpm: 96, section: 'intro', title: '', tape: 'evening' },
    heard: ((title: string, tape: TapeId) => void)[] = [],
    rate = ac.sampleRate,
    frames = Math.round(CHUNK * rate);
  let worker: Worker | null = null,
    ready = false,
    want: TapeId | null = null,
    run: Run | null = null,
    ids = 0,
    worst = 0;
  const post = (m: ToWorker, t: Transferable[] = []) => worker?.postMessage(m, t);
  function load() {
    if (worker || !__WORKER__) return;
    const u = URL.createObjectURL(new Blob([__WORKER__], { type: 'text/javascript' }));
    worker = new Worker(u);
    worker.onmessage = (e: MessageEvent<FromWorker>) => chunk(e.data);
    void (async () => {
      // по одному набору: раскодированное сразу уходит в поток
      for (const name of Object.keys(NOTES) as SetName[])
        try {
          const r = await fetch(url(`audio/notes/${name}.mp3`));
          if (!r.ok) throw new Error(String(r.status));
          const d = await ac.decodeAudioData(await r.arrayBuffer()),
            pcm = d.getChannelData(0).slice();
          post({ k: 'notes', name, rate: d.sampleRate, pcm }, [pcm.buffer]);
        } catch (e) {
          console.warn(`музыка: нет набора ${name}`, e);
        }
      ready = true;
      if (want) begin(want, 0);
    })();
  }
  const open = (from: number): Run => {
    const gain = ac.createGain();
    gain.connect(out);
    return { id: ++ids, gain, base: NaN, from, put: 0, asked: 0, marks: [], told: 0, nodes: new Set() };
  };
  /** Увести звук за sec секунд и отпустить узлы. */
  function close(sec: number) {
    const x = run;
    run = null;
    b.playing = false;
    if (!x) return;
    const now = ac.currentTime;
    x.gain.gain.setValueAtTime(1, now);
    x.gain.gain.linearRampToValueAtTime(0, now + sec);
    if (!x.nodes.size) x.gain.disconnect();
    for (const s of x.nodes) s.stop(now + sec + 0.02);
  }
  function begin(t: TapeId, pause: number) {
    run = open(ac.currentTime + pause);
    post({ k: 'go', run: run.id, tape: t, seed: (Math.random() * 2 ** 31) | 0, rate });
    pump();
  }
  /** Попросить кусок, если запас тает. */
  function pump() {
    if (!run || !ready) return;
    const ahead = Number.isNaN(run.base) ? 0 : run.base + run.put / rate - ac.currentTime;
    while (run.asked < 2 && ahead + run.asked * CHUNK < AHEAD) {
      run.asked++;
      post({ k: 'need', run: run.id, frames });
    }
  }
  function chunk(m: FromWorker) {
    const x = run;
    if (!x || m.run !== x.id) return;
    x.asked--;
    worst = Math.max(worst, m.ms);
    const now = ac.currentTime,
      // начало — на целый отсчёт: куски сходятся без шва
      grid = (t: number) => Math.ceil(t * rate) / rate;
    if (Number.isNaN(x.base)) x.base = grid(Math.max(now + 0.12, x.from));
    // поток не успел: сдвинуть продолжение, а место в песне пойдёт следом
    if (x.base + x.put / rate < now + 0.01) x.base = grid(now + 0.06) - x.put / rate;
    const buf = ac.createBuffer(2, m.l.length, rate),
      s = ac.createBufferSource();
    buf.copyToChannel(m.l, 0);
    buf.copyToChannel(m.r, 1);
    s.buffer = buf;
    s.connect(x.gain);
    s.start(x.base + x.put / rate);
    x.put += m.l.length;
    x.marks.push(...m.marks);
    x.nodes.add(s);
    s.onended = () => {
      s.disconnect();
      x.nodes.delete(s);
      if (x === run) pump();
      else if (!x.nodes.size) x.gain.disconnect();
    };
    pump();
  }
  function place() {
    const x = run;
    b.playing = false;
    if (!x || Number.isNaN(x.base)) return;
    pump();
    const t = ac.currentTime - (ac.outputLatency || ac.baseLatency || 0) - x.base;
    let i = x.marks.length - 1;
    while (i >= 0 && x.marks[i].at / rate > t) i--;
    if (i < 0) return;
    const m = x.marks[i],
      sec = t - m.at / rate;
    if (i > 8) ((x.marks = x.marks.slice(i)), (x.told -= i));
    if (sec > m.sec) return;
    b.playing = true;
    b.bpm = m.bpm;
    b.beat = (sec * m.bpm) / 60;
    b.bar = Math.floor(b.beat / 4);
    b.title = m.title;
    b.tape = m.tape;
    for (const [bar, id] of m.parts) if (bar <= b.bar) b.section = id;
    if (x.told <= x.marks.indexOf(m)) {
      x.told = x.marks.indexOf(m) + 1;
      for (const f of heard) f(m.title, m.tape);
    }
  }
  return {
    tape(t) {
      if (t === want) return;
      const had = !!run;
      want = t;
      close(t ? 0.12 : 1.8);
      if (!t) return;
      load();
      if (ready) begin(t, had ? SWAP : 0);
    },
    next() {
      if (!want || !ready || !run) return;
      close(0.25);
      run = open(ac.currentTime + 0.7);
      post({ k: 'next', run: run.id });
      pump();
    },
    beat() {
      place();
      return b;
    },
    onSong: f => void heard.push(f),
    state: () => ({ ahead: run && !Number.isNaN(run.base) ? run.base + run.put / rate - ac.currentTime : 0, nodes: run?.nodes.size ?? 0, worst, ready }),
  };
}
