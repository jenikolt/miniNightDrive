// Звук игры: включение по касанию, громкости, руки в салоне, музыка из магнитолы. Мотор — car.ts, шины и лужи — tyres.ts, погода и город — city.ts.
import { clamp, damp } from '../core/anim';
import { CABIN } from '../core/layout';
import type { AudioApi, Beat, Bus, Ctx, SoundName, TapeId } from '../core/types';
import { createPlayer, type MusicPlayer } from '../music';
import { Bank } from './bank';
import { CarSound } from './car';
import { CitySound } from './city';
import { Engine, type Out } from './engine';
/** Эти звуки не в салоне: стекло и выход из машины их не глушат. */
const FREE = new Set<SoundName>(['doorOpen', 'doorClose', 'steps', 'click']),
  /** Реле и интерфейс держат высоту, остальное чуть плавает. */
  DRIFT: Partial<Record<SoundName, number>> = { signalTick: 0.006, signalTock: 0.006, click: 0.02, tapeStart: 0.01, keyOn: 0.01 };
export class Sound implements AudioApi {
  engine: Engine | null = null;
  readonly bank: Bank;
  private ac: AudioContext | null = null;
  private car: CarSound | null = null;
  private city: CitySound | null = null;
  private player: MusicPlayer | null = null;
  private vol: Record<Bus, number>;
  private cassette: TapeId | null;
  private radio = 1;
  private silent = 0;
  private age = 0;
  private none: Beat = { playing: false, beat: 0, bar: 0, bpm: 96, section: 'intro', title: '', tape: 'evening' };
  /** Для проверок: что просили сыграть. */
  readonly log: string[] = [];
  /** Проверки идут без звука, если его не попросили: ?qa&sound. */
  private mute: boolean;
  constructor(private ctx: Ctx) {
    const s = ctx.settings;
    this.vol = { all: s.volume, music: s.music, city: s.city };
    this.cassette = s.tape;
    this.mute = ctx.qa && !new URLSearchParams(globalThis.location?.search ?? '').has('sound');
    this.bank = new Bank(p => ctx.assets.url(p), ctx.quality.mobile ? 4 : 9);
  }
  // ——— контекст
  unlock() {
    if (this.mute) return;
    if (!this.ac) {
      const A = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!A) return;
      // «ambient»: не прерывает музыку игрока и слушается бокового выключателя телефона
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session)
        try {
          session.type = 'ambient';
        } catch {
          /* старый Safari */
        }
      try {
        const ac = new A({ latencyHint: 'interactive' });
        this.attach(ac);
        this.ac = ac;
        this.player = createPlayer(ac, this.engine!.tape, p => this.ctx.assets.url(p));
        this.player.onSong((title, tape) => this.ctx.events.emit('song', { title, tape }));
        this.player.tape(this.cassette);
        document.addEventListener('visibilitychange', () => this.sync());
        // звонок или другая программа прервали звук: следующее касание вернёт его
        for (const n of ['pointerup', 'keydown'] as const) addEventListener(n, () => this.sync(), { passive: true, capture: true });
      } catch (e) {
        console.warn('Звук недоступен', e);
        this.engine = null;
        return;
      }
    }
    this.sync();
  }
  /** Подключить контекст; для проверки — офлайновый. */
  attach(ac: BaseAudioContext) {
    const e = (this.engine = new Engine(ac, this.bank, this.ctx.quality.mobile ? 12 : 20));
    this.car = new CarSound(e, this.bank, this.ctx.sim?.seed ?? 1);
    this.city = new CitySound(e, this.bank);
    e.volume(this.vol.all, this.vol.music, this.vol.city);
  }
  private get muted() {
    return this.vol.all <= 0;
  }
  /** Контекст работает, только когда игра видна и звук включён. */
  private sync() {
    const ac = this.ac;
    if (!ac) return;
    const want = !document.hidden && this.silent < 0.5;
    if (want && ac.state !== 'running') ac.resume().catch(() => {});
    if (!want && ac.state === 'running') ac.suspend().catch(() => {});
  }
  get awake() {
    return !!this.engine && (!this.ac || this.ac.state === 'running');
  }
  // ——— договор
  setVolume(kind: Bus, v: number) {
    this.vol[kind] = clamp(v, 0, 1);
    this.engine?.volume(this.vol.all, this.vol.music, this.vol.city);
    if (!this.muted) {
      this.silent = 0;
      this.sync();
    }
  }
  play(n: SoundName, o: { pos?: readonly [number, number, number]; gain?: number; rate?: number } = {}) {
    if (this.ctx.qa) {
      this.log.push(n);
      if (this.log.length > 400) this.log.shift();
    }
    if (n === 'keyOn' || n === 'keyOff') this.car?.key(n === 'keyOn');
    if (!this.awake) return;
    const w = DRIFT[n] ?? 0.035,
      { pos } = o,
      eye = CABIN.eye;
    let pan = 0,
      near = 1;
    if (pos) {
      const x = pos[0] - eye[0],
        d = Math.hypot(x, pos[1] - eye[1], pos[2] - eye[2]);
      pan = clamp(x * 0.95, -0.65, 0.65);
      near = clamp(1.25 - 0.4 * d, 0.7, 1.15);
    }
    const out: Out = FREE.has(n) ? 'free' : 'near';
    this.engine!.shot(n, out, { gain: (o.gain ?? 1) * near, rate: (o.rate ?? 1) * (1 + w * (Math.random() * 2 - 1)), pan });
  }
  beat() {
    return this.player && this.awake ? this.player.beat() : this.none;
  }
  next() {
    if (this.cassette === null) return;
    this.play('tapeStart', { pos: CABIN.stereo.at });
    this.player?.next();
  }
  tape(t: TapeId | null) {
    if (t === this.cassette) return;
    this.cassette = t;
    if (t !== null) this.play('tapeStart', { pos: CABIN.stereo.at });
    this.player?.tape(t);
  }
  // ——— каждый кадр
  update(dt: number) {
    // записи — когда игра уже показана: загрузку они не задерживают
    this.age += dt;
    if (!this.mute && (this.ac || this.age > 1.5)) this.bank.update(dt);
    const e = this.engine;
    if (!e) return;
    this.silent = this.muted ? this.silent + dt : 0;
    if (this.ac && this.silent >= 0.5 && this.ac.state === 'running') this.sync();
    if (!this.awake) return;
    // проигрыватель объявляет песню, когда у него спрашивают место: не ждём, пока спросит кто-то ещё
    this.player?.beat();
    const { car, env, sim } = this.ctx;
    // стоим — музыка отступает, слышнее дождь
    this.radio = damp(this.radio, car.mode === 'parked' ? 0.66 : 1, 0.8, dt);
    e.place(clamp(env.outside, 0, 1), this.radio, clamp(env.cover, 0, 1));
    this.car!.update(dt, car, env, sim?.city ?? null);
    this.city!.update(dt, car, env, sim?.city ?? null);
  }
}
