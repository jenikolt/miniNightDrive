// Цепь погоды: ясно → морось → дождь → мокро → туман. Величины меняются плавно, за полминуты.
import type { Weather, WeatherId } from './schema';
import { STEP } from './schema';
import { WEATHER } from './tables';
import { mix, random, type Rand } from './random';
export class Sky implements Weather {
  id: WeatherId;
  rain: number;
  wet: number;
  haze: number;
  private left: number;
  private r: Rand;
  constructor(
    seed: number,
    private only?: WeatherId,
  ) {
    this.r = random(mix(seed, 23));
    this.id = only ?? this.r.weigh<WeatherId>({ rain: 5, drizzle: 3, wet: 2 })!;
    const w = WEATHER[this.id];
    this.rain = w.rain;
    this.wet = w.wet;
    this.haze = w.haze;
    this.left = this.r.range(...w.sec);
  }
  step() {
    if (!this.only && (this.left -= STEP) <= 0) {
      this.id = this.r.weigh(WEATHER[this.id].next)!;
      this.left = this.r.range(...WEATHER[this.id].sec);
    }
    const w = WEATHER[this.id],
      go = (a: number, b: number, sec: number) => a + Math.max(-STEP / sec, Math.min(STEP / sec, b - a));
    this.rain = go(this.rain, w.rain, 28);
    // мокнет быстрее, чем сохнет
    this.wet = go(this.wet, w.wet, w.wet > this.wet ? 25 : 90);
    this.haze = go(this.haze, w.haze, 45);
  }
}
