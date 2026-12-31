// Магнитола: песни одна за другой, между ними пауза с шипением. Один и тот же код в потоке браузера и в node.
import type { TapeId } from './schema';
import { RATE, type Bank } from './bank';
import { compose, remember, type Past, type Tune } from './compose';
import { BLOCK, Mixer } from './render';
import { songSeed } from './seed';
import { LAG, Output } from './tape';
import { LOOK } from './dsp';
/** Тишина между песнями, с. */
export const GAP = 2.2;
export class Deck {
  private past: Past[] = [];
  private i = 0;
  private mix: Mixer | null = null;
  private gap = 0;
  private out: Output;
  private l = new Float32Array(BLOCK);
  private r = new Float32Array(BLOCK);
  /** Входных отсчётов всего: по ним считается начало песни. */
  private fed = 0;
  private next: Tune | null = null;
  private cut = false;
  constructor(
    private bank: Bank,
    private rate: number,
    private seed: number,
    private tape: TapeId,
    clean = false,
  ) {
    this.out = new Output(rate, !clean);
  }
  /** Сочинить следующую заранее, пока звучит эта. */
  prepare(): Tune {
    if (!this.next) {
      this.next = compose(songSeed(this.seed, this.i++), this.tape, this.past);
      this.past = remember(this.past, this.next);
    }
    return this.next;
  }
  /** Бросить песню и сразу начать следующую. */
  skip() {
    this.mix = null;
    this.gap = 0;
    this.cut = true;
  }
  /** Заполнить n отсчётов. started: песня начинается на отсчёте at всего потока (может быть чуть позже этого куска). */
  read(l: Float32Array, r: Float32Array, n: number, started: (t: Tune, at: number) => void) {
    let at = 0;
    // хвост брошенной песни в выходе не нужен
    if (this.cut) ((this.cut = false), this.out.wipe());
    while (at < n) {
      const have = Math.min(n - at, this.out.ready());
      if (have > 0) {
        this.out.pull(l, r, at, have);
        at += have;
        continue;
      }
      if (!this.mix && this.gap <= 0) {
        const t = this.prepare();
        this.next = null;
        this.mix = new Mixer(t, this.bank);
        started(t, (this.fed / RATE + LAG + LOOK) * this.rate);
      }
      if (this.mix && !this.mix.block(this.l, this.r)) {
        this.mix = null;
        this.gap = GAP * RATE;
      }
      if (!this.mix) {
        this.l.fill(0);
        this.r.fill(0);
        this.gap -= BLOCK;
      }
      this.out.push(this.l, this.r, BLOCK);
      this.fed += BLOCK;
    }
  }
}
