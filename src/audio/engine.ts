// Тракт: шины, отзвук салона, предел громкости, одиночные звуки с лимитом, петли.
import { clamp, rng } from '../core/anim';
import type { Bank } from './bank';
/** near — руки и салон; car — мотор; road — шины и вода, через пол и немного через стёкла; air — вода и листва у самого окна; roof — дождь по машине; city — улица за стеклом; free — мимо стекла: дверь, шаги, интерфейс. */
export type Out = 'near' | 'car' | 'road' | 'air' | 'roof' | 'city' | 'free';
/** Одинаковых звуков одновременно — не больше. */
const SAME = 3;
/** Плавно вести параметр; повтор того же значения ничего не стоит. */
export class Glide {
  private v = NaN;
  constructor(private p: AudioParam) {}
  to(v: number, now: number, tau: number) {
    if (Math.abs(v - this.v) <= Math.abs(this.v) * 0.01 + 1e-5) return;
    if (Number.isNaN(this.v) || tau <= 0) this.p.setValueAtTime(v, now);
    else this.p.setTargetAtTime(v, now, tau);
    this.v = v;
  }
}
/** Отзвук салона: близкие стёкла и мягкая обивка, 0.16 с, верх гаснет первым. */
function room(ac: BaseAudioContext) {
  const sr = ac.sampleRate,
    n = Math.round(0.16 * sr),
    b = ac.createBuffer(2, n, sr);
  for (const c of [0, 1]) {
    const d = b.getChannelData(c),
      r = rng(17 + c * 5);
    let lp = 0,
      e = 0;
    for (let i = 0; i < n; i++) {
      const k = i / n,
        t = i / sr;
      lp += (r() * 2 - 1 - lp) * (0.4 * (1 - k) + 0.06);
      d[i] = t < 0.0025 ? 0 : lp * Math.exp(-5 * k) * (1 - k);
      e += d[i] * d[i];
    }
    // первые отражения: лобовое, боковое, крыша
    for (const [t, g] of [
      [0.0031 + c * 0.0012, 0.5],
      [0.0052 - c * 0.0009, -0.35],
      [0.0078 + c * 0.0007, 0.25],
    ])
      d[Math.round(t * sr)] += g * Math.sqrt(e) * 0.6;
    const g = 0.8 / Math.sqrt(e * 1.2);
    for (let i = 0; i < n; i++) d[i] *= g;
  }
  return b;
}
interface Voice {
  name: string;
  src: AudioBufferSourceNode;
  g: GainNode;
  nodes: AudioNode[];
  level: number;
  end: number;
}
export interface Shot {
  gain?: number;
  rate?: number;
  pan?: number;
  /** Срез верха, Гц. */
  lp?: number;
  /** Через сколько секунд начать. */
  delay?: number;
}
export class Engine {
  readonly out: Record<Out, GainNode>;
  /** Сюда играет магнитола. */
  readonly tape: GainNode;
  readonly voices = new Set<Voice>();
  private live = new Map<string, number>();
  private g: Record<'all' | 'music' | 'city' | 'glass' | 'near' | 'car' | 'road' | 'air' | 'roof' | 'radio' | 'rev', Glide>;
  private f: Record<'glass' | 'near' | 'car' | 'road' | 'air' | 'radio', Glide>;
  constructor(
    readonly ac: BaseAudioContext,
    private bank: Bank,
    private max: number,
  ) {
    const G = (v: number, ...to: AudioNode[]) => {
        const g = ac.createGain();
        g.gain.value = v;
        for (const t of to) g.connect(t);
        return g;
      },
      F = (hz: number, to: AudioNode) => {
        const f = ac.createBiquadFilter();
        f.type = 'lowpass';
        f.Q.value = 0.1;
        f.frequency.value = hz;
        f.connect(to);
        return f;
      },
      clip = ac.createWaveShaper(),
      curve = new Float32Array(1025);
    // предел: компрессор мягко ловит подъём, кривая срезает остаток; выше 0.94 не бывает
    for (let i = 0; i < 1025; i++) {
      const x = (i / 512 - 1) * 2,
        a = Math.abs(x);
      curve[i] = Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.24 * Math.tanh((a - 0.7) / 0.24));
    }
    clip.curve = curve;
    clip.connect(ac.destination);
    const lim = ac.createDynamicsCompressor();
    lim.threshold.value = -10;
    lim.knee.value = 8;
    lim.ratio.value = 8;
    lim.attack.value = 0.004;
    lim.release.value = 0.25;
    // 0.5 — под кривую ±2; остальное снимает встроенную прибавку компрессора
    lim.connect(G(0.5 * MAKEUP, clip));
    const all = G(0, lim),
      music = G(0),
      city = G(0, all),
      rev = ac.createConvolver();
    rev.normalize = false;
    rev.buffer = room(ac);
    rev.connect(all);
    // магнитола: громкость → снаружи глухо → прямо и через отзвук салона
    const radioRev = G(0.3, rev),
      radioG = G(1, all, radioRev),
      radioF = F(18000, radioG);
    music.connect(radioF);
    const nearG = G(1, all, G(0.16, rev)),
      nearF = F(18000, nearG),
      carG = G(1, all),
      carF = F(18000, carG),
      carLow = ac.createBiquadFilter(),
      roadG = G(1, all, G(0.22, rev)),
      roadF = F(6500, roadG),
      airG = G(1, city),
      airF = F(2400, airG),
      roofG = G(1, city),
      glassG = G(1, city),
      glassF = F(700, glassG);
    // низ отдан басу песни: мотор слышен рокотом выше 100 Гц
    carLow.type = 'highpass';
    carLow.Q.value = -3;
    carLow.frequency.value = 95;
    carLow.connect(carF);
    this.out = {
      near: G(1, nearF),
      car: G(1, carLow),
      road: G(1, roadF),
      air: G(1, airF),
      roof: G(1, roofG),
      city: G(1, glassF),
      free: G(1, all),
    };
    this.tape = G(1, music);
    this.g = {
      all: new Glide(all.gain),
      music: new Glide(music.gain),
      city: new Glide(city.gain),
      glass: new Glide(glassG.gain),
      near: new Glide(nearG.gain),
      car: new Glide(carG.gain),
      road: new Glide(roadG.gain),
      air: new Glide(airG.gain),
      roof: new Glide(roofG.gain),
      radio: new Glide(radioG.gain),
      rev: new Glide(radioRev.gain),
    };
    this.f = {
      glass: new Glide(glassF.frequency),
      near: new Glide(nearF.frequency),
      car: new Glide(carF.frequency),
      road: new Glide(roadF.frequency),
      air: new Glide(airF.frequency),
      radio: new Glide(radioF.frequency),
    };
    this.volume(0, 0, 0);
    this.place(0, 1, 0);
  }
  volume(all: number, music: number, city: number) {
    const now = this.ac.currentTime,
      c = (v: number) => clamp(v, 0, 1) ** 1.6;
    this.g.all.to(c(all), now, 0.05);
    this.g.music.to(c(music), now, 0.06);
    this.g.city.to(c(city), now, 0.06);
  }
  /** Где слушаем: out 0 — в салоне, 1 — на улице. radio — сила магнитолы, cover — машина под крышей. */
  place(out: number, radio: number, cover: number) {
    const now = this.ac.currentTime,
      { g, f } = this,
      // частоты — по октавам, иначе стекло «открывается» рывком в самом начале
      hz = (a: number, b: number) => a * (b / a) ** out,
      t = 0.12;
    f.glass.to(hz(760, 15000), now, t);
    g.glass.to(0.72 + 0.48 * out + 0.12 * cover, now, t);
    f.near.to(hz(18000, 500), now, t);
    g.near.to(1 - 0.8 * out, now, t);
    f.car.to(hz(18000, 1400), now, t);
    g.car.to(1 - 0.45 * out, now, t);
    // шины: в салоне верх мягче, снаружи открыты
    f.road.to(hz(6500, 15000), now, t);
    g.road.to(1 - 0.25 * out, now, t);
    f.air.to(hz(2400, 15000), now, t);
    g.air.to(0.8 + 0.4 * out, now, t);
    g.roof.to((1 - 0.88 * out) * (1 - cover), now, t);
    f.radio.to(hz(18000, 420), now, t);
    g.radio.to(radio * (1 - 0.62 * out), now, 0.5);
    g.rev.to(0.3 * (1 - 0.7 * out), now, t);
  }
  count(name: string) {
    return this.live.get(name) ?? 0;
  }
  /** Звук один раз. Возвращает, сыграл ли. */
  shot(name: string, out: Out, o: Shot = {}) {
    const n = this.count(name),
      level = o.gain ?? 1;
    if (level < 0.02 || n >= SAME) return false;
    const c = this.bank.shot(name);
    if (!c || (this.voices.size >= this.max && !this.steal(level, out))) return false;
    const { ac } = this,
      at = ac.currentTime + (o.delay ?? 0),
      src = ac.createBufferSource(),
      g = ac.createGain(),
      nodes: AudioNode[] = [src, g];
    src.buffer = c.buf;
    src.playbackRate.value = o.rate ?? 1;
    g.gain.value = level * c.gain;
    let tail: AudioNode = src;
    if (o.lp && o.lp < 15000) {
      const f = ac.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 0.1;
      f.frequency.value = o.lp;
      tail = tail.connect(f);
      nodes.push(f);
    }
    if (o.pan) {
      const p = ac.createStereoPanner();
      p.pan.value = o.pan;
      tail = tail.connect(p);
      nodes.push(p);
    }
    tail.connect(g).connect(this.out[out]);
    const v: Voice = { name, src, g, nodes, level, end: at + c.buf.duration / (o.rate ?? 1) };
    this.voices.add(v);
    this.live.set(name, n + 1);
    src.onended = () => {
      this.drop(v);
      for (const q of nodes) q.disconnect();
    };
    src.start(at);
    return true;
  }
  private drop(v: Voice) {
    if (this.voices.delete(v)) this.live.set(v.name, this.count(v.name) - 1);
  }
  /** Место рукам уступает самый тихий и почти доигравший; далёкий город ни у кого места не отнимает. */
  private steal(level: number, out: Out) {
    if (out === 'city') return false;
    const now = this.ac.currentTime;
    let worst: Voice | null = null,
      min = Infinity;
    for (const v of this.voices) {
      const s = v.level * clamp(v.end - now, 0.02, 1);
      if (s < min) ((min = s), (worst = v));
    }
    if (!worst || min > level * 4) return false;
    this.hush(worst, 0.008);
    return true;
  }
  /** Оборвать без щелчка. */
  private hush(v: Voice, tau: number) {
    const now = this.ac.currentTime;
    this.drop(v);
    v.g.gain.setTargetAtTime(0, now, tau);
    v.src.stop(now + tau * 7.5);
  }
  stop(name: string, tau = 0.2) {
    for (const v of this.voices) if (v.name === name) this.hush(v, tau);
  }
}
/** Снимает прибавку, которую браузер сам добавляет к компрессору; измерено qa/audio-mix.mjs: тихий сигнал проходит 1:1. */
export const MAKEUP = 0.7;
/** Петля: запускается, когда нужна, и отпускает узлы, когда стихла. Широкая — одна запись слева и справа с разных мест: шире и вдвое легче стерео. */
export class Loop {
  private src: AudioBufferSourceNode[] = [];
  private nodes: AudioNode[] = [];
  private gain: Glide | null = null;
  private speed: Glide[] = [];
  private cut: Glide | null = null;
  private ears: Glide[] = [];
  private base = 1;
  private off = 0;
  constructor(
    private e: Engine,
    private bank: Bank,
    private name: string,
    private out: Out,
    /** Нужен ли свой срез верха. */
    private filter = false,
    private wide = false,
  ) {}
  get on() {
    return this.src.length > 0;
  }
  /** tilt −1..1: широкая петля громче справа (+) или слева. */
  set(level: number, tau: number, rate = 1, hz = 18000, tilt = 0) {
    const now = this.e.ac.currentTime;
    if (level < 0.004) {
      if (!this.on) return;
      this.gain!.to(0, now, tau);
      if (!this.off) this.off = now + tau * 7;
      else if (now > this.off) this.free();
      return;
    }
    this.off = 0;
    if (!this.on && !this.start(now, rate, hz)) return;
    this.gain!.to(level * this.base, now, tau);
    for (const s of this.speed) s.to(rate, now, tau);
    this.cut?.to(hz, now, tau);
    if (this.ears.length) {
      this.ears[0].to(1 - tilt, now, tau);
      this.ears[1].to(1 + tilt, now, tau);
    }
  }
  private start(now: number, rate: number, hz: number) {
    const c = this.bank.one(this.name),
      { ac } = this.e;
    if (!c) return false;
    this.base = c.gain;
    const g = ac.createGain(),
      at = Math.random() * c.buf.duration;
    this.nodes.push(g);
    this.gain = new Glide(g.gain);
    this.gain.to(0, now, 0);
    g.connect(this.e.out[this.out]);
    let into: AudioNode = g;
    if (this.filter) {
      const f = ac.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 0.1;
      this.cut = new Glide(f.frequency);
      this.cut.to(hz, now, 0);
      f.connect(g);
      this.nodes.push((into = f));
    }
    const merge = this.wide ? ac.createChannelMerger(2) : null;
    if (merge) {
      merge.connect(into);
      this.nodes.push(merge);
    }
    for (const c1 of merge ? [0, 1] : [0]) {
      const s = ac.createBufferSource(),
        v = new Glide(s.playbackRate);
      s.buffer = c.buf;
      s.loop = true;
      v.to(rate, now, 0);
      if (merge) {
        const ear = ac.createGain();
        s.connect(ear).connect(merge, 0, c1);
        this.nodes.push(ear);
        this.ears.push(new Glide(ear.gain));
      } else s.connect(into);
      s.start(now, (at + c1 * c.buf.duration * 0.43) % c.buf.duration);
      this.src.push(s);
      this.speed.push(v);
    }
    return true;
  }
  private free() {
    for (const s of this.src) {
      s.stop();
      s.disconnect();
    }
    for (const n of this.nodes) n.disconnect();
    this.src.length = this.nodes.length = this.speed.length = this.ears.length = 0;
    this.gain = this.cut = null;
    this.off = 0;
  }
}
