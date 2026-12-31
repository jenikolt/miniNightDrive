// Исполнение: ноты песни → стерео на внутренней частоте RATE. Кусками, без Web Audio.
import type { Play } from './arrange';
import { RATE, type Bank, type Smp } from './bank';
import type { Tune } from './compose';
import { Biquad, Chorus, Echo, Master, Reverb } from './dsp';
import { BUS, KIT, LEVEL, patches, type BusName, type Patch } from './patches';
import { rng } from './rand';
/** Отсчётов в блоке: огибающие и высота меняются раз в блок. */
export const BLOCK = 64;
const NAMES = Object.keys(BUS) as BusName[],
  NB = NAMES.length;
interface Voice {
  s: Smp;
  bus: number;
  pos: number;
  inc: number;
  /** Отсчётов до начала внутри текущего блока. */
  wait: number;
  gl: number;
  gr: number;
  rev: number;
  /** Огибающая сейчас, доля подъёма за блок, сколько держать, множитель спада за блок. */
  env: number;
  up: number;
  left: number;
  fall: number;
  age: number;
  /** Срез в покое, раскрытие, спад раскрытия за блок, память фильтра. */
  cut: number;
  open: number;
  shut: number;
  f1: number;
  f2: number;
  f3: number;
  f4: number;
  bend: number;
  vib: [number, number, number] | undefined;
  hat: boolean;
  bass: boolean;
}
type Part = Omit<Patch, 'set' | 'gain'>;
export class Mixer {
  private ev: { at: number; n: Play }[];
  private q = 0;
  private live: Voice[] = [];
  /** Отсчёт начала следующего блока. */
  t = 0;
  readonly length: number;
  private bl: Float32Array[] = [];
  private br: Float32Array[] = [];
  private send = new Float32Array(BLOCK);
  private echoIn = new Float32Array(BLOCK);
  private rev = new Reverb(RATE, 1.7);
  private echo: Echo;
  private chKeys = new Chorus(RATE, 0.62, 0.0014, 0.55);
  private chGtr = new Chorus(RATE, 0.48, 0.0019, 0.5);
  private eq: { b: number; f: Biquad }[];
  private master = new Master(RATE, 0.14, 1.8, 1.3);
  /** Общий тон: меньше гнусавой середины, больше воздуха. */
  private tone = [new Biquad(RATE, 'bell', 650, 0.8, -3), new Biquad(RATE, 'high', 3200, 0.7, 3.5), new Biquad(RATE, 'hp', 32)];
  private patch: ReturnType<typeof patches>;
  private pitched: Record<string, Smp[]> = {};
  private r = rng(7);
  private turn = 0;
  private fade: [number, number] | null;
  private sec16: number;
  /** Наибольшее число голосов сразу: для замеров. */
  peak = 0;
  /** Слышна только эта шина, без общей обработки: замеры сведения. */
  only: BusName | null = null;
  constructor(
    tune: Tune,
    private bank: Bank,
    keys = 'ep',
  ) {
    const sec16 = 15 / tune.bpm;
    this.patch = patches(keys);
    for (const [k, set] of Object.entries(bank)) this.pitched[k] = set.filter(s => s.key > 12);
    this.ev = tune.notes.map(n => ({ at: Math.max(0, Math.round((n.at * sec16 + n.late) * RATE)), n })).sort((a, b) => a.at - b.at);
    this.sec16 = sec16 * RATE;
    this.length = Math.round(tune.sec * RATE);
    this.fade = tune.fade && [tune.fade[0] * RATE, tune.fade[1] * RATE];
    this.echo = new Echo(RATE, sec16 * 3, 0.32);
    for (let i = 0; i < NB; i++) ((this.bl[i] = new Float32Array(BLOCK)), (this.br[i] = new Float32Array(BLOCK)));
    this.eq = [
      { b: BUS.keys, f: new Biquad(RATE, 'hp', 150) },
      { b: BUS.keys, f: new Biquad(RATE, 'bell', 420, 0.8, -3) },
      { b: BUS.guitar, f: new Biquad(RATE, 'hp', 230) },
      { b: BUS.pad, f: new Biquad(RATE, 'hp', 220) },
      { b: BUS.bass, f: new Biquad(RATE, 'bell', 900, 0.9, 3) },
      { b: BUS.bell, f: new Biquad(RATE, 'hp', 260) },
      { b: BUS.lead, f: new Biquad(RATE, 'hp', 180) },
      { b: BUS.lead, f: new Biquad(RATE, 'bell', 2800, 0.8, 3) },
    ];
  }
  private near(set: Smp[], key: number, layer: number): Smp {
    let b = set[0],
      d = 1e9;
    for (const s of set) {
      const x = Math.abs(s.key - key) + (s.layer === layer ? 0 : 100);
      if (x < d) ((d = x), (b = s));
    }
    return b;
  }
  private start(n: Play, wait: number) {
    const { bank, r } = this;
    if (n.inst === 'drum') {
      const k = KIT[n.key],
        set = k && bank[k.set];
      if (!set?.length) return;
      const ls = k.layers ?? [0],
        s = set[ls[this.turn++ % ls.length] % set.length];
      // закрытая тарелка глушит открытую
      if (n.key === 42) for (const v of this.live) if (v.hat && v.left > 0) ((v.left = wait), (v.fall = 0.6));
      this.voice(s, { bus: 'drums', att: 0, rel: 0.05, pan: k.pan, rev: k.rev, cut: n.key === 38 ? [3000, 16000] : [15000, 16000] }, k.gain * n.vel ** 1.4, k.pan, s.key + (n.key === 38 || n.key === 36 ? 0 : (r() - 0.5) * 0.4), 1e9, n, wait, !!k.choke);
      return;
    }
    if (n.inst === 'ghost' || n.inst === 'scratch') {
      const bass = n.inst === 'ghost',
        // у глухих ударов «высота» — номер 0..3
        s = (bass ? bank.bass : bank.guitar)?.find(x => x.key < 12 && x.key === n.key % 4);
      if (s) this.voice(s, { bus: bass ? 'bass' : 'guitar', att: 0, rel: 0.03, pan: 0, rev: 0.05, cut: [6000, 12000] }, (bass ? 0.7 : 0.55) * n.vel ** 1.2, bass ? 0 : 0.42, s.key + (r() - 0.5) * 0.6, 1e9, n, wait, false);
      return;
    }
    const q: Patch = this.patch[n.inst],
      set = this.pitched[q.set];
    if (!set?.length) return;
    const layer = q.layer ?? (q.set === 'guitar' ? this.turn++ % 2 : q.split !== undefined && n.vel > q.split ? 1 : 0),
      pan = q.pan + (q.wide ? (((n.key * 5) % 7) / 6 - 0.5) * 2 * q.wide : 0);
    this.voice(this.near(set, n.key, layer), q, q.gain * n.vel ** 1.5, Math.max(-0.95, Math.min(0.95, pan)), n.key, n.len * this.sec16, n, wait, false);
  }
  private voice(s: Smp, p: Part, gain: number, pan: number, key: number, len: number, n: Play, wait: number, hat: boolean) {
    const a = ((pan + 1) * Math.PI) / 4,
      quick = p.att < 0.002,
      v: Voice = {
        s,
        bus: BUS[p.bus],
        pos: s.loop ? Math.floor(this.r() * s.loop) : 0,
        inc: 2 ** ((key - s.key) / 12),
        wait,
        gl: Math.cos(a) * gain * 1.414,
        gr: Math.sin(a) * gain * 1.414,
        rev: p.rev,
        env: quick ? 1 : 0,
        up: quick ? 1 : Math.min(1, BLOCK / (p.att * RATE)),
        left: len,
        fall: Math.exp(-BLOCK / (Math.max(0.004, p.rel) * RATE * 0.5)),
        age: 0,
        cut: p.cut[0] * (p.cut[1] / p.cut[0]) ** n.vel,
        open: p.env ? p.env[0] : 1,
        shut: p.env ? Math.exp(-BLOCK / (p.env[1] * RATE)) : 1,
        f1: 0,
        f2: 0,
        f3: 0,
        f4: 0,
        bend: n.slide !== undefined ? n.slide - n.key : 0,
        vib: p.vib,
        hat,
        bass: p.bus === 'bass',
      };
    // бас — один голос: новая нота глушит прежнюю
    if (v.bass) for (const x of this.live) if (x.bass && x.left > 0) x.left = Math.min(x.left, wait);
    this.live.push(v);
    if (this.live.length > this.peak) this.peak = this.live.length;
  }
  /** Следующие BLOCK отсчётов. false — песня кончилась, в буферах тишина. */
  block(L: Float32Array, R: Float32Array): boolean {
    const { bl, br, send, live } = this,
      n = BLOCK;
    L.fill(0);
    R.fill(0);
    if (this.t >= this.length) return false;
    for (let b = 0; b < NB; b++) {
      bl[b].fill(0);
      br[b].fill(0);
    }
    send.fill(0);
    while (this.q < this.ev.length && this.ev[this.q].at < this.t + n) {
      const e = this.ev[this.q++];
      this.start(e.n, Math.max(0, e.at - this.t));
    }
    let keep = 0;
    for (let i = 0; i < live.length; i++) if (this.sound(live[i])) live[keep++] = live[i];
    live.length = keep;
    for (const { b, f } of this.eq) f.run(bl[b], br[b], n);
    this.chKeys.run(bl[BUS.keys], br[BUS.keys], n);
    this.chGtr.run(bl[BUS.guitar], br[BUS.guitar], n);
    for (let b = 0; b < NB; b++) {
      if (this.only && this.only !== NAMES[b]) continue;
      const x = bl[b],
        y = br[b],
        g = LEVEL[NAMES[b]];
      for (let i = 0; i < n; i++) {
        L[i] += x[i] * g;
        R[i] += y[i] * g;
      }
    }
    if (!this.only) {
      const x = bl[BUS.lead],
        y = br[BUS.lead],
        z = this.echoIn;
      for (let i = 0; i < n; i++) z[i] = (x[i] + y[i]) * 0.5 * LEVEL.lead;
      this.echo.run(z, L, R, n, 0.17);
      this.rev.run(send, L, R, n);
      for (const f of this.tone) f.run(L, R, n);
      this.master.run(L, R, n);
    }
    const f = this.fade,
      end = this.length - this.t;
    if ((f && this.t + n > f[0]) || end < RATE * 0.25 + n)
      for (let i = 0; i < n; i++) {
        // последние четверть секунды — к нулю в любом случае
        let g = Math.max(0, Math.min(1, (end - i) / (RATE * 0.25)));
        if (f) g *= Math.max(0, Math.cos((Math.max(0, Math.min(1, (this.t + i - f[0]) / (f[1] - f[0]))) * Math.PI) / 2)) ** 1.6;
        L[i] *= g;
        R[i] *= g;
      }
    this.t += n;
    return true;
  }
  /** Один голос в свою шину. false — отзвучал. */
  private sound(v: Voice): boolean {
    const n = BLOCK,
      { s } = v,
      d = s.l,
      e = s.r ?? d,
      loop = s.loop,
      far = loop ? (loop * 0.37) | 0 : 0,
      L = this.bl[v.bus],
      R = this.br[v.bus],
      send = this.send,
      from = v.wait;
    v.wait = 0;
    let inc = v.inc;
    const sec = v.age / RATE;
    if (v.bend) {
      inc *= 2 ** (v.bend / 12);
      v.bend *= 0.955;
      if (Math.abs(v.bend) < 0.01) v.bend = 0;
    }
    if (v.vib && sec > v.vib[2]) inc *= 2 ** ((v.vib[0] * Math.min(1, (sec - v.vib[2]) * 3) * Math.sin(sec * v.vib[1] * 6.283)) / 1200);
    const e0 = v.env;
    let e1 = e0;
    if (v.left <= from) e1 = e0 * v.fall;
    else if (v.up < 1) e1 = Math.min(1, e0 + (1.05 - e0) * v.up * 1.8);
    v.left -= n - from;
    v.env = e1;
    v.age += n - from;
    const fc = Math.min(15800, v.cut * v.open);
    v.open = 1 + (v.open - 1) * v.shut;
    const thru = fc > 13500,
      k = 1 - Math.exp((-6.283 * fc) / RATE),
      gl = v.gl,
      gr = v.gr,
      stereo = !!s.r || loop > 0,
      sg = v.rev * 0.5 * LEVEL[NAMES[v.bus]],
      last = d.length - 3,
      m = loop - 1,
      de = (e1 - e0) / (n - from || 1);
    let { pos, f1, f2, f3, f4 } = v,
      dead = false,
      g = e0;
    for (let i = from; i < n; i++) {
      const p = pos | 0,
        x = pos - p;
      let a: number, b: number;
      if (loop) {
        const y0 = d[p],
          y1 = d[(p + 1) & m],
          ym = d[(p - 1) & m],
          y2 = d[(p + 2) & m],
          z0 = d[(p + far) & m],
          z1 = d[(p + far + 1) & m];
        a = y0 + 0.5 * x * (y1 - ym + x * (2 * ym - 5 * y0 + 4 * y1 - y2 + x * (3 * (y0 - y1) + y2 - ym)));
        b = z0 + (z1 - z0) * x;
        pos += inc;
        if (pos >= loop) pos -= loop;
      } else {
        if (p >= last) {
          dead = true;
          break;
        }
        const y0 = d[p],
          y1 = d[p + 1],
          ym = p ? d[p - 1] : 0,
          y2 = d[p + 2];
        a = y0 + 0.5 * x * (y1 - ym + x * (2 * ym - 5 * y0 + 4 * y1 - y2 + x * (3 * (y0 - y1) + y2 - ym)));
        b = stereo ? e[p] + (e[p + 1] - e[p]) * x : a;
        pos += inc;
      }
      if (!thru) {
        f1 += (a - f1) * k;
        f2 += (f1 - f2) * k;
        a = f2;
        if (stereo) {
          f3 += (b - f3) * k;
          f4 += (f3 - f4) * k;
          b = f4;
        } else b = a;
      }
      g += de;
      a *= g * gl;
      b *= g * gr;
      L[i] += a;
      R[i] += b;
      send[i] += (a + b) * sg;
    }
    v.pos = pos;
    v.f1 = f1;
    v.f2 = f2;
    v.f3 = f3;
    v.f4 = f4;
    return !dead && !(v.left <= 0 && e1 < 0.0008);
  }
}
