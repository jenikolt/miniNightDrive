// Исполнение: ноты песни → стерео на внутренней частоте RATE, блоками. Здесь же сведение: громкости, хорус, эхо, отзвуки, сжатие от бочки.
import { DR, type Moves, type Play, type Tune } from './compose';
import { Hit } from './drums';
import { Biquad, Chorus, Echo, Hall, Master, sat } from './dsp';
import { rng } from './rand';
import { BLOCK, RATE } from './rate';
import { Robot } from './robot';
import { Bass, Choir, Lead } from './voices';
export const BUS = { drums: 0, gate: 1, bass: 2, arp: 3, pad: 4, str: 5, voice: 6, lead: 7 } as const;
export type BusName = keyof typeof BUS;
const NAMES = Object.keys(BUS) as BusName[],
  NB = NAMES.length;
/** Сведение: громкость, доля в большой отзвук, доля бокового сжатия от бочки, срез низа, Гц. */
export const MIX: Record<BusName, { level: number; hall: number; duck: number; hp: number }> = {
  drums: { level: 0.62, hall: 0, duck: 0, hp: 28 },
  gate: { level: 0.9, hall: 0, duck: 0, hp: 170 },
  bass: { level: 0.52, hall: 0, duck: 0.8, hp: 30 },
  arp: { level: 0.4, hall: 0.22, duck: 0.6, hp: 120 },
  pad: { level: 0.25, hall: 0.4, duck: 1, hp: 105 },
  str: { level: 0.22, hall: 0.5, duck: 0.9, hp: 260 },
  voice: { level: 1.3, hall: 0.3, duck: 0.35, hp: 110 },
  lead: { level: 0.34, hall: 0.42, duck: 0.35, hp: 200 },
};
/** Обрезанный отзвук малого: сила. */
const GATE = 3.4;
export class Mixer {
  private ev: { at: number; n: Play }[];
  private q = 0;
  /** Отсчёт начала следующего блока. */
  t = 0;
  readonly length: number;
  private bl: Float32Array[] = [];
  private br: Float32Array[] = [];
  private hp: Biquad[];
  private send = new Float32Array(BLOCK);
  private gateIn = new Float32Array(BLOCK);
  private echoIn = new Float32Array(BLOCK);
  private mono = new Float32Array(BLOCK);
  private hits: Hit[] = [];
  private bass: Bass;
  private lead: Lead;
  private robot: Robot;
  private arp: Choir;
  private pad: Choir;
  private str: Choir;
  private hall: Hall;
  private room: Hall;
  private gateOpen = 0;
  private gateG = 0;
  private echo: Echo;
  private chPad: Chorus;
  private chArp: Chorus;
  private chVoice: Chorus;
  private duck = 0;
  private duckG = 1;
  private lid = 1;
  private lz = new Float64Array(4);
  private tone = [new Biquad(RATE, 'bell', 300, 0.8, -1.5), new Biquad(RATE, 'high', 2600, 0.6, 2)];
  private master = new Master(RATE, 0.16, 2.2, 1.5);
  private sec16: number;
  private bar: number;
  /** Наибольшее число голосов сразу: для замеров. */
  peak = 0;
  /** Для замеров: сюда кладётся каждая шина этого блока, моно, с громкостью и сжатием от бочки. */
  stems: Record<BusName, Float32Array> | null = null;
  private fade: [number, number] | null;
  constructor(private tune: Tune) {
    const s = tune.plan.sound,
      sec16 = 15 / tune.bpm,
      r = rng(tune.seed ^ 0x51f0);
    this.sec16 = sec16 * RATE;
    this.bar = this.sec16 * 16;
    this.ev = tune.notes.map(n => ({ at: Math.max(0, Math.round((n.at * sec16 + n.late) * RATE)), n })).sort((a, b) => a.at - b.at);
    this.length = Math.round(tune.sec * RATE);
    this.fade = tune.fade && [tune.fade[0] * RATE, tune.fade[1] * RATE];
    this.bass = new Bass(s.bass, tune.plan.bass.mode === 'long', r);
    this.lead = new Lead(s.lead, r);
    this.robot = new Robot(s.voice, r);
    this.arp = new Choir({ saws: 2, stereo: false, det: 5, pulse: s.arp.pulse, sub: s.arp.sub, lo: s.arp.lo, hi: s.arp.hi, env: s.arp.env, rise: 0.002, dec: s.arp.dec, hold: 0.1, res: s.arp.res, att: 0.002, rel: 0.07, gain: 1, pan: 0.35 }, r);
    this.pad = new Choir({ saws: 3, stereo: true, det: s.pad.det, pulse: s.pad.pulse, sub: 0.25, lo: s.pad.lo, hi: s.pad.hi, env: 0.7, rise: 1.6, dec: 2.5, hold: 0.25, res: 0.35, att: s.pad.att, rel: 0.55, gain: 1, pan: 0 }, r);
    this.str = new Choir({ saws: 2, stereo: true, det: s.pad.det * 0.8, pulse: 1, sub: 0, lo: s.pad.lo * 1.6, hi: s.pad.hi * 1.25, env: 1.1, rise: 0.5, dec: 1.4, hold: 0.2, res: 0.7, att: 0.25, rel: 0.6, gain: 1, pan: 0 }, r);
    this.hall = new Hall(RATE, s.hall, 1, 0.42, 0.03, 0.0006);
    this.room = new Hall(RATE, 1.9, 0.42, 0.22, 0.004, 0.0001);
    this.echo = new Echo(RATE, sec16 * 3, 0.42);
    this.chPad = new Chorus(RATE, s.chorus, 0.0021, 0.7);
    this.chArp = new Chorus(RATE, 0.52, 0.0018, 0.6);
    this.chVoice = new Chorus(RATE, 0.83, 0.0012, 0.45);
    this.hp = NAMES.map(b => new Biquad(RATE, 'hp', MIX[b].hp));
    for (let i = 0; i < NB; i++) ((this.bl[i] = new Float32Array(BLOCK)), (this.br[i] = new Float32Array(BLOCK)));
  }
  /** Где сейчас медленное движение k. */
  private move(k: keyof Moves): number {
    const m = this.tune.moves[k],
      b = this.t / this.bar;
    if (!m.length || b <= m[0][0]) return m[0]?.[1] ?? 1;
    for (let i = 1; i < m.length; i++)
      if (b < m[i][0]) {
        const [x0, y0] = m[i - 1],
          [x1, y1] = m[i];
        return y0 + ((y1 - y0) * (b - x0)) / (x1 - x0);
      }
    return m[m.length - 1][1];
  }
  /** Одноголосым нужны точные начала внутри блока: делим его по нотам. */
  private line(ns: { at: number; n: Play }[], go: (a: number, b: number) => void, on: (n: Play) => void) {
    let a = 0;
    for (const e of ns) {
      const w = Math.max(a, Math.min(BLOCK, e.at - this.t));
      go(a, w);
      on(e.n);
      a = w;
    }
    go(a, BLOCK);
  }
  private mine = { bass: [] as { at: number; n: Play }[], lead: [] as { at: number; n: Play }[], voice: [] as { at: number; n: Play }[] };
  /** Следующие BLOCK отсчётов. false — песня кончилась, в буферах тишина. */
  block(L: Float32Array, R: Float32Array): boolean {
    const { bl, br, send, mine, tune } = this,
      n = BLOCK;
    L.fill(0);
    R.fill(0);
    if (this.t >= this.length) return false;
    for (let b = 0; b < NB; b++) {
      bl[b].fill(0);
      br[b].fill(0);
    }
    send.fill(0);
    this.gateIn.fill(0);
    this.echoIn.fill(0);
    mine.bass.length = mine.lead.length = mine.voice.length = 0;
    const s = tune.plan.sound;
    while (this.q < this.ev.length && this.ev[this.q].at < this.t + n) {
      const e = this.ev[this.q++],
        w = Math.max(0, e.at - this.t),
        len = e.n.len * this.sec16;
      if (e.n.inst === 'bass' || e.n.inst === 'lead' || e.n.inst === 'voice') mine[e.n.inst].push(e);
      else if (e.n.inst === 'drum') {
        this.hits.push(new Hit(e.n.key, e.n.vel, w, s.drum, rng((e.at * 31 + e.n.key) | 0), len));
        if (e.n.key === DR.kick) this.duck = Math.max(this.duck, e.n.vel);
        if (e.n.key === DR.snare || (e.n.key < 51 && e.n.key > 44 && e.n.key !== DR.open && e.n.key !== DR.crash)) this.gateOpen = w + (e.n.key === DR.snare ? s.drum.gate : 0.14) * RATE;
      } else this[e.n.inst].note(e.n, w, len);
    }
    const arp = this.move('arp'),
      pad = this.move('pad'),
      low = this.move('bass');
    this.line(mine.bass, (a, b) => this.bass.run(bl[BUS.bass], a, b, low), x => this.bass.note(x, x.len * this.sec16));
    br[BUS.bass].set(bl[BUS.bass]);
    this.line(mine.lead, (a, b) => this.lead.run(bl[BUS.lead], a, b, pad), x => this.lead.note(x, x.len * this.sec16));
    br[BUS.lead].set(bl[BUS.lead]);
    this.line(mine.voice, (a, b) => this.robot.run(bl[BUS.voice], br[BUS.voice], a, b), x => this.robot.note(x, x.len * this.sec16 * 0.94));
    this.arp.run(bl[BUS.arp], br[BUS.arp], arp);
    this.pad.run(bl[BUS.pad], br[BUS.pad], pad);
    this.str.run(bl[BUS.str], br[BUS.str], pad);
    let keep = 0;
    for (const h of this.hits) if (h.run(bl[BUS.drums], br[BUS.drums], this.gateIn, send)) this.hits[keep++] = h;
    this.hits.length = keep;
    this.peak = Math.max(this.peak, this.arp.live.length + this.pad.live.length + this.str.live.length + this.hits.length);
    this.gate();
    for (let b = 0; b < NB; b++) this.hp[b].run(bl[b], br[b], n);
    this.chPad.run(bl[BUS.pad], br[BUS.pad], n);
    this.chPad2.run(bl[BUS.str], br[BUS.str], n);
    this.chArp.run(bl[BUS.arp], br[BUS.arp], n);
    this.chVoice.run(bl[BUS.voice], br[BUS.voice], n);
    // бочка приседает всё, что тянется
    const d0 = this.duckG;
    this.duckG += (this.duck - this.duckG) * 0.4;
    this.duck *= Math.exp(-n / (0.15 * RATE));
    const d1 = this.duckG;
    for (let b = 0; b < NB; b++) {
      const x = bl[b],
        y = br[b],
        { level, hall, duck } = MIX[NAMES[b]],
        k = duck * s.duck,
        st = this.stems?.[NAMES[b]],
        e = b === BUS.arp ? s.arp.echo : b === BUS.lead ? 0.3 : b === BUS.voice ? 0.2 : 0;
      for (let i = 0; i < n; i++) {
        const g = level * (1 - k * (d0 + ((d1 - d0) * i) / n)),
          l = x[i] * g,
          r = y[i] * g;
        L[i] += l;
        R[i] += r;
        const m = (l + r) * 0.5;
        if (st) st[i] = m;
        if (hall) send[i] += m * hall;
        if (e) this.echoIn[i] += m * e;
      }
    }
    this.echo.run(this.echoIn, L, R, n, 1);
    this.hall.run(send, L, R, n);
    this.cover(L, R, this.move('lid'));
    for (const f of this.tone) f.run(L, R, n);
    this.master.run(L, R, n);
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
  /** Хвост малого тёмный: удар большой, но не шипит. */
  private dark = new Biquad(RATE, 'lp', 4000, 0.6);
  private chPad2 = new Chorus(RATE, 0.71, 0.0024, 0.7);
  /** Большой плотный отзвук, который обрывают: открыт, пока идёт удержание, и захлопывается за 20 мс. */
  private gate() {
    const l = this.bl[BUS.gate],
      r = this.br[BUS.gate];
    let { gateG: g, gateOpen: o } = this;
    if (!o && g < 1e-4) {
      if (g) this.room.wipe();
      this.gateG = 0;
      return;
    }
    this.room.run(this.gateIn, l, r, BLOCK);
    this.dark.run(l, r, BLOCK);
    for (let i = 0; i < BLOCK; i++) {
      g += ((o > 0 ? 1 : 0) - g) * (o > 0 ? 0.02 : 0.0022);
      o--;
      l[i] = sat(l[i] * g * GATE * 1.6) * 0.62;
      r[i] = sat(r[i] * g * GATE * 1.6) * 0.62;
    }
    this.gateG = g;
    this.gateOpen = Math.max(0, o);
  }
  /** Крышка над смесью: двойной срез верха, 0 — глухо (~260 Гц), 1 — снята. */
  private cover(L: Float32Array, R: Float32Array, open: number) {
    this.lid += (open - this.lid) * 0.02;
    if (this.lid > 0.985) return;
    const k = 1 - Math.exp((-6.283 * 320 * 50 ** this.lid) / RATE),
      z = this.lz;
    for (let i = 0; i < BLOCK; i++) {
      z[0] += (L[i] - z[0]) * k;
      L[i] = z[1] += (z[0] - z[1]) * k;
      z[2] += (R[i] - z[2]) * k;
      R[i] = z[3] += (z[2] - z[3]) * k;
    }
  }
}
export { RATE, BLOCK };
