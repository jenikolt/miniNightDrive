// Дорога и погода: мотор, шины, дождь, дворники. Петли без заметных событий: их слушают час.
import { bit, short, sum, thud } from './bricks.mjs';
import { bell, cut, env, fade, flatten, hp, level, loop, loopFit, lp, norm, round, spin } from './dsp.mjs';
import { read } from './sources.mjs';
/** Удары перекладки щётки в записи: чётные вверх, нечётные вниз. */
const FLIPS = [8.1, 8.994, 9.86, 10.75, 11.62, 12.476],
  /** Салон съедает верх и подчёркивает низ панели. */
  inside = (d, f) => lp(lp(d, f), f * 1.6),
  /** Ровные обороты из разгона, записанного в салоне: [начало, конец, где искать тон, к какой ноте привести]. */
  hum = ([from, to, lo, hi, hz], sec, x) => {
    const d = flatten(read('rev'), from, to, lo, hi, hz);
    return loopFit(level(norm(d), 0.3, 0.8), 0.05, sec, x);
  },
  wiper = i => {
    const d = cut(read('wiper'), FLIPS[i] - 0.045, 0.86);
    return env(lp(hp(d, 90), 2600), [
      [0, 0],
      [0.02, 0.55],
      [0.09, 0.5],
      [0.16, 1],
      [0.62, 0.9],
      [0.85, 0],
    ]);
  };
export const ROAD = {
  wipeUp: { n: 3, make: i => norm(wiper(i * 2)) },
  wipeDown: { n: 3, make: i => norm(wiper(i * 2 + 1)) },
  /** Стык асфальта, крышка люка: передние колёса, следом задние — их ставит игра. */
  bump: { n: 4, make: i => sum([thud(5 + i, 0.8, 260), 0, 1], [short(lp(bit('doorBang', 2.05, 0.1), 300), 0.1), 0.002, 0.3]) },
  /** Капля с фонаря или провода: по крыше стоящей машины. */
  drip: { n: 5, make: i => fade(norm(lp(hp(cut(read('rainCabin'), [1.6, 2.38, 5.16, 8.2, 12.64][i], 0.12), 300), 4200)), 0.002, 0.07) },
};
export const ROAD_BEDS = {
  // тон второй гармоники оборотов: 37, 75 и 110 Гц — так их ждёт src/audio/car.ts
  engLow: { make: () => round(loopFit(read('idle'), 1, 5, 0.3), x => bell(lp(x, 900), 150, 4)) },
  engMid: { make: () => round(hum([2.3, 5.45, 55, 75, 75], 2.6, 0.3), x => bell(lp(x, 1100), 180, 3)) },
  engHigh: { make: () => round(hum([16.4, 20.3, 105, 125, 110], 3.4, 0.3), x => lp(x, 1300)) },
  /** Сухой асфальт из салона: ровный гул без тона. */
  tyreDry: {
    pair: true,
    make: () => {
      const d = round(loop(level(read('drive2'), 0.4, 0.9), 0.5, 10, 2), x => bell(lp(hp(x, 70), 1500), 110, -5));
      return [d, spin(d, 4.7)];
    },
  },
  /** Мокрый асфальт: шипение воды под колёсами. */
  tyreWet: {
    pair: true,
    make: () => {
      const one = n => round(loop(level(read(n), 0.4, 0.95), 0.3, 9, 2), x => bell(lp(hp(x, 420), 5200), 1500, -3));
      return [one('wetRoad1'), one('wetRoad2')];
    },
  },
  /** Ровный дождь по крыше. */
  rainRoof: {
    pair: true,
    make: () => {
      const d = round(loop(level(read('rainRoof'), 0.5, 0.9), 8, 13, 3), x => bell(lp(hp(x, 130), 5200), 420, 2));
      return [d, spin(d, 6.1)];
    },
  },
  /** Отдельные капли рядом: по крыше и стеклу. */
  rainDrops: {
    pair: true,
    make: () => {
      const d = round(loop(level(read('rainCabin'), 0.6, 0.5), 0.6, 12.5, 2), x => lp(hp(x, 160), 5600));
      return [d, spin(d, 5.3)];
    },
  },
  /** Дождь снаружи: улица, лужи, карнизы. */
  rainOut: {
    pair: true,
    make: () => {
      const a = round(loop(level(read('rainPaneB'), 0.5, 0.8), 0.5, 12, 2), x => lp(hp(x, 200), 7500));
      return [a, spin(a, 5.7)];
    },
  },
  /** Воздух салона: печка на первой скорости и тихая вибрация. */
  cabin: { make: () => round(loop(level(inside(read('drive1'), 520), 0.5, 0.95), 7, 6, 2), x => hp(x, 60)) },
};
