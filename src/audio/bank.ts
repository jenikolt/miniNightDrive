// Записи: наборы mp3 грузятся после старта по одному, декодирует браузер в своём потоке, на звуки набор режется между кадрами.
// Собирает их tools/audio.mjs, он же пишет clips.json: где в наборе лежит каждый звук и какой он громкости.
import index from '../../assets/audio/clips.json';
import lv from './levels.json';
export type PackName = keyof typeof index.packs;
export type ClipName = keyof typeof index.clips;
/** Громкость каждого звука на слух, дБ: удар — самое громкое окно 60 мс, петля — среднее. Баланс меняется здесь, без пересборки. */
export const LEVELS: Record<string, number> = lv;
/** [начало, длина, громкость в файле]: секунды и дБ. */
export const CLIPS = index.clips as unknown as Record<string, { pack: PackName; takes: [number, number, number][] }>;
export const PACKS = index.packs;
export interface Clip {
  buf: AudioBuffer;
  /** Множитель до громкости из levels.json. */
  gain: number;
}
/** Одни декодеры оставляют тишину, которую добавил mp3, другие убирают. Сдвиг узнаём по щелчку-метке в начале набора, с. */
export function shiftOf(p: AudioBuffer) {
  const d = p.getChannelData(0),
    n = Math.min(d.length, Math.round(0.14 * p.sampleRate));
  let at = 0;
  for (let i = 1; i < n; i++) if (Math.abs(d[i]) > Math.abs(d[at])) at = i;
  return at / p.sampleRate - index.mark;
}
export class Bank {
  private clips = new Map<string, Clip>();
  private last = new Map<string, number>();
  private packs = new Map<PackName, { p: AudioBuffer; shift: number }>();
  private queue: [name: string, i: number][] = [];
  private plan = Object.keys(PACKS) as PackName[];
  private busy = false;
  private retry = 0;
  constructor(
    private url: (path: string) => string,
    /** Не больше стольких вариантов одного звука: память телефона. */
    private few = 9,
  ) {}
  /** Всё скачано и нарезано. */
  get ready() {
    return !this.plan.length && !this.queue.length && !this.busy;
  }
  /** Каждый кадр: скачать следующий набор или отрезать один звук. Не вышло — попробуем снова через полминуты, пока этих звуков нет. */
  update(dt: number) {
    if (this.queue.length) return this.step();
    this.retry -= dt;
    if (!this.busy && this.plan.length && this.retry <= 0) void this.load();
  }
  private async load() {
    this.busy = true;
    const n = this.plan[0];
    try {
      const res = await fetch(this.url(`audio/${n}.mp3`));
      if (!res.ok) throw new Error(String(res.status));
      const p = await new OfflineAudioContext(1, 1, PACKS[n].sr).decodeAudioData(await res.arrayBuffer());
      this.put(n, p);
    } catch (e) {
      console.warn('Звуки недоступны:', n, (e as Error).message);
      this.plan.push(this.plan.shift()!);
      this.retry = 30;
    }
    this.busy = false;
  }
  /** Набор декодирован: его звуки встают в очередь, первые варианты — вперёд. */
  put(n: PackName, p: AudioBuffer) {
    this.plan = this.plan.filter(k => k !== n);
    this.packs.set(n, { p, shift: shiftOf(p) });
    for (let i = 0; i < this.few; i++) for (const c in CLIPS) if (CLIPS[c].pack === n && i < CLIPS[c].takes.length) this.queue.push([c, i]);
  }
  /** Отрезать один звук. Набор роздан — отпускаем его. */
  step() {
    const [name, i] = this.queue.shift()!,
      { pack, takes } = CLIPS[name],
      { p, shift } = this.packs.get(pack)!,
      [at, len, loud] = takes[i],
      from = Math.max(0, Math.round((at + shift) * p.sampleRate)),
      n = Math.min(p.length - from, Math.round(len * p.sampleRate)),
      buf = new AudioBuffer({ numberOfChannels: p.numberOfChannels, length: n, sampleRate: p.sampleRate });
    for (let c = 0; c < p.numberOfChannels; c++) buf.copyToChannel(p.getChannelData(c).subarray(from, from + n) as Float32Array<ArrayBuffer>, c);
    this.clips.set(`${name}:${i}`, { buf, gain: 10 ** ((LEVELS[name] - loud) / 20) });
    if (!this.queue.some(([c]) => CLIPS[c].pack === pack)) this.packs.delete(pack);
  }
  /** Петля; null — ещё не пришла. */
  one(name: string) {
    return this.clips.get(name + ':0') ?? null;
  }
  /** Случайный из готовых вариантов, не тот же, что в прошлый раз. */
  shot(name: string) {
    const n = CLIPS[name]?.takes.length ?? 0,
      prev = this.last.get(name) ?? -1,
      from = (Math.random() * n) | 0;
    let same: Clip | null = null;
    for (let q = 0; q < n; q++) {
      const i = (from + q) % n,
        c = this.clips.get(`${name}:${i}`);
      if (!c) continue;
      if (i === prev) {
        same = c;
        continue;
      }
      this.last.set(name, i);
      return c;
    }
    return same;
  }
}
