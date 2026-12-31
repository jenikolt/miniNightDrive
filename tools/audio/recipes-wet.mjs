// Вода под колёсами и места: плёнка, шипение, брызги, лужи, мост, листва, набережная. Рисунок — от настоящих плесков, а не от ровного шума.
import { short, span, sum, thud } from './bricks.mjs';
import { bell, cut, decay, env, fade, gate, hp, level, loop, lp, mix, norm, rate, round, scale, street } from './dsp.mjs';
import { read } from './sources.mjs';
/** Кусок записи одной громкости: слои складываются в понятных долях. */
const even = (d, w = 0.5, k = 0.85) => {
    const o = level(d, w, k);
    return scale(o, 0.1 / Math.sqrt(o.reduce((s, x) => s + x * x, 0) / o.length));
  },
  take = (n, from, sec, w, k) => even(cut(read(n), from, sec), w, k),
  /** Кусок покороче, прокрученный туда и обратно по кругу с длинными стыками: петле хватает длины. */
  long = (d, sec, x = 0.8) => {
    const n = Math.round(44100 * x),
      o = new Float32Array(Math.round(44100 * sec));
    for (let at = 0; at < o.length; at += d.length - n)
      for (let i = 0; i < d.length && at + i < o.length; i++) {
        const a = at && i < n ? Math.sin((i / n) * Math.PI * 0.5) : 1,
          z = i > d.length - n ? Math.cos(((i - d.length + n) / n) * Math.PI * 0.5) : 1;
        o[at + i] += d[i] * a * z;
      }
    return o;
  };
/** Удар воды: крутой фронт, плотное тело, рваный хвост из капель. */
const burst = (n, from, sec, a, hold, t60) => fade(decay(cut(read(n), from, sec), t60, hold), a, 0.12),
  /** Плеск воды об асфальт, растянутый вниз: лист воды шире, чем от ведра. */
  slap = (i, k) => fade(norm(rate(read(['waterA', 'waterB', 'waterC'][i % 3]), k)), 0.002, 0.06),
  SHEET = [
    ['bathHeavy', 18.6],
    ['bathHeavy', 31.4],
    ['wetRoadA', 6.35],
    ['bathHeavy', 21.2],
    ['bathHeavy', 62.6],
    ['wetRoadA', 7.4],
  ],
  DRIPS = [18.4, 21.2, 51.3, 23.9, 54.8, 24.9],
  THUMP = [5.6, 15.98, 1.12, 21.52, 7.98],
  WAVE = [27.4, 35.4, 72.4, 104.7, 173.9];
export const WET = {
  /** Колесо въехало в лужу: лист воды в арку, следом капли. */
  puddle: {
    n: 6,
    make: i => {
      const [n, at] = SHEET[i];
      return sum(
        [norm(lp(hp(burst(n, at, 1, 0.014, 0.1 + 0.02 * i, 0.75), 350), 6500)), 0, 0.85],
        [lp(hp(slap(i, 0.62 + 0.05 * (i % 4)), 300), 7000), 0.004, 0.7],
        [lp(hp(slap(i + 1, 0.85), 700), 7500), 0.09 + 0.02 * (i % 3), 0.3],
        [norm(env(lp(hp(cut(read('splosh'), DRIPS[i], 1.15), 500), 6500), [[0, 0], [0.2, 1], [0.6, 0.6], [1.15, 0]])), 0.16, 0.3],
      );
    },
  },
  /** Та же вода снизу: глухой удар по днищу и барабанная дробь брызг. */
  arch: {
    n: 5,
    make: i =>
      sum(
        [norm(bell(lp(hp(burst('bathHeavy', [19.7, 32.5, 22.8, 63.9, 35.2][i], 0.7, 0.008, 0.05, 0.42), 130), 850), 330, 5)), 0, 0.8],
        [short(thud(5 + (i % 5), 0.72 + 0.05 * i, 300), 0.12), 0.003, 0.5],
        [norm(bell(lp(hp(gate(rate(cut(read('splosh'), DRIPS[(i + 2) % 6], 0.55), 0.7), 0.2), 160), 1300), 420, 5)), 0.05, 0.4],
      ),
  },
  /** Стык плит моста: двойной глухой удар и пустота под ним. */
  joint: {
    n: 5,
    make: i => {
      const t = sum([short(norm(lp(hp(cut(read('slabs'), THUMP[i], 0.2), 70), 620)), 0.16, 0.03), 0, 0.7], [short(thud(5 + i, 0.86, 340), 0.13), 0.002, 0.75]);
      return norm(bell(street(t, 0.45, 0.5, 520, 11 + i), 190, 4, 1.4));
    },
  },
  /** Волна лизнула стенку набережной. */
  lap: { n: 5, make: i => norm(fade(lp(hp(cut(read('pierLap'), WAVE[i], 2.7), 170), 2800), 0.7, 1.3)) },
};
export const WET_BEDS = {
  /** Мокрый асфальт: плотное шипение двух проездов и живой плеск внутри него. */
  tyreWet: {
    make: () =>
      round(
        loop(
          mix(
            [take('wetRoad1', 0.3, 11.6, 0.4, 0.95), 0, 0.55],
            [take('wetRoad2', 0.6, 11.6, 0.4, 0.95), 0, 0.3],
            [rate(take('slosh', 14.6, 16.4, 0.35, 0.6), 1.4), 0, 1],
          ),
          0.2, 9.6, 1.6,
        ),
        // голос и мелодия живут около 0.5–1.5 кГц: здесь впадина, сила — выше
        x => bell(bell(lp(hp(x, 560), 6600), 950, -8, 0.5), 3300, 4, 0.7),
      ),
  },
  /** Тонкая плёнка воды: мелкий липкий треск, морось и малый ход. */
  tyreFilm: {
    make: () =>
      round(
        loop(
          mix(
            [rate(take('splosh', 18, 6.2, 0.3, 0.9).map(x => Math.tanh(x * 4) / 4), 0.62), 0, 1],
            [take('rainPuddle', 1, 9.9, 0.4, 0.9), 0, 0.34],
            [take('wetRoad2', 1, 9.9, 0.4, 0.95), 0, 0.42],
          ),
          0.1, 8, 1.6,
        ),
        x => bell(lp(hp(x, 1100), 7200), 1300, -3, 0.8),
      ),
  },
  /** Вода летит в арки: рваный тяжёлый плеск, дождь и скорость. */
  tyreSpray: {
    make: () =>
      round(
        loop(
          mix(
            [long(take('wetRoadA', 6.4, 6.4, 0.3, 0.9), 10.6), 0, 0.8],
            [rate(take('slosh', 36, 13.6, 0.35, 0.75), 1.25), 0, 0.75],
            [long(take('bathHeavy', 18.3, 6.4, 0.4, 0.9), 10.6), 0, 0.35],
          ),
          0.1, 8.6, 1.6,
        ),
        x => bell(bell(lp(hp(x, 300), 5600), 1000, -8, 0.5), 2800, 4, 0.7),
      ),
  },
  /** Под мостом: плеск между опорами, гулко. */
  under: {
    make: () => round(loop(street(lp(hp(mix([take('pierLap', 28, 14, 0.5, 0.9), 0, 0.8], [take('slosh', 2, 14, 0.5, 0.8), 0, 0.5]), 180), 1700), 1.5, 0.85, 1100, 9), 1.6, 7.5, 2), x => bell(x, 420, 5, 1.2)),
  },
  /** Дождь в листве: крупно, мягко, вразнобой. */
  leaves: {
    make: () => round(loop(level(cut(read('woods'), 1, 24).map(x => Math.tanh(x * 9) / 9), 0.6, 0.7), 1, 9.5, 2.5), x => bell(lp(hp(x, 420), 6800), 2600, 3, 0.7)),
  },
};
