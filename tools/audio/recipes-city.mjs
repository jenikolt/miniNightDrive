// Город: ровный гул, улица рядом, голоса из баров и редкие далёкие события. Слов не разобрать.
import { sum, sw, thud } from './bricks.mjs';
import { bell, cut, env, fade, gate, hp, level, loop, lp, mix, norm, rate, round, spin, street } from './dsp.mjs';
import { read } from './sources.mjs';
/** Проезд машины по соседней улице: [запись, начало, длина]. */
const PASS = [
    ['pass1', 1.8, 7.4],
    ['pass2', 1.2, 7.6],
    ['pass3', 3.2, 8.4],
    ['pass4', 1.6, 6.2],
  ],
  swell = (d, a = 1.6, z = 2.2) => fade(d, a, z),
  /** Лай издалека: по фразам, через переулок. */
  BARKS = [
    [0.12, 0.85],
    [1.36, 1.35],
    [5.08, 1.65],
  ];
export const CITY = {
  pass: {
    n: 4,
    make: i => {
      const [n, at, sec] = PASS[i];
      return norm(swell(lp(hp(cut(read(n), at, sec), 70), 3800)));
    },
  },
  /** То же по мокрому: к проезду добавлено шипение луж. */
  passWet: {
    n: 3,
    make: i => {
      const [n, at, sec] = PASS[i],
        d = swell(lp(hp(cut(read(n), at, sec), 70), 3400)),
        // шипение повторяет громкость самой машины
        hiss = norm(lp(hp(cut(read(i % 2 ? 'wetRoad2' : 'wetRoad1'), 1 + i, sec), 900), 5600)),
        n0 = norm(d);
      let e = 0;
      const k = 1 - Math.exp(-1 / (0.12 * 44100));
      return norm(mix([n0, 0, 0.7], [hiss.map((x, j) => x * (e += (Math.abs(n0[j] ?? 0) - e) * k) * 3.2), 0, 0.8]));
    },
  },
  /** Далёкая сирена: вой слышен сквозь улицу. */
  siren: {
    n: 2,
    make: i => norm(street(fade(bell(lp(hp(hp(cut(read('wail'), [3.4, 14.5][i], [10.5, 12][i]), 620), 620), 2300), 1050, 5, 1.2), 3.2, 4), 1.6, 0.7, 1500)),
  },
  /** Состав по эстакаде за домами. */
  train: {
    n: 2,
    make: i => norm(i ? fade(lp(hp(cut(read('train2'), 0.4, 9.4), 90), 1300), 3, 4) : fade(lp(hp(cut(read('train1'), 3.2, 12.6), 60), 1500), 2.4, 4)),
  },
  /** Тепловоз гудит у реки. */
  horn: { n: 1, make: () => norm(street(fade(lp(hp(cut(read('horn'), 10.6, 4.6), 240), 1500), 0.7, 1.4), 2.2, 0.75, 1200)) },
  dog: {
    n: 3,
    make: i => norm(street(lp(hp(gate(cut(read('bark'), ...BARKS[i]), 0.05, 0.06), 260), 1900), 0.9, 0.42, 1500, 7 + i)),
  },
  /** Дверь подъезда, ставня, ящик — где-то в переулке. */
  doorFar: {
    n: 3,
    make: i => {
      const d = norm(rate(read(`rpg/doorClose_${[1, 3, 4][i]}`), 0.82));
      return norm(street(lp(hp(d, 110), 1500), 0.9, 0.65, 1300, 11 + i));
    },
  },
  /** Гром далеко за городом: только в сильный дождь. */
  thunder: { n: 2, make: i => norm(fade(lp(hp(cut(read(i ? 'roll' : 'thunder'), i ? 0.5 : 0.3, 9), 40), 700), 0.8, 4)) },
  /** Посуда и дверь закусочной: стоим у входа. */
  dishes: { n: 3, make: i => norm(street(lp(hp(gate(cut(read('kitchen'), [4.1, 13.1, 17.3][i], 1), 0.06, 0.05), 500), 3600), 0.5, 0.45, 2600, 3 + i)) },
  /** Магазинчик: двери разъезжаются. */
  sliding: { n: 1, make: () => sum([fade(norm(lp(hp(rate(cut(read('deck'), 2, 1.1), 1.1), 260), 3000)), 0.25, 0.4), 0, 0.35], [thud(6, 1.2, 500), 0.86, 0.7], [sw('ui/switch33', 0.7, 2200), 0.05, 0.25]) },
};
const TAU = Math.PI * 2;
export const CITY_BEDS = {
  /** Ночной город издалека: широкий гул. */
  hum: {
    pair: true,
    make: () => {
      const d = round(loop(level(read('manhattan'), 0.8, 0.8), 1, 14, 3), x => bell(lp(hp(x, 60), 2600), 220, 2)),
        b = round(loop(level(read('manhattan'), 0.8, 0.8), 9.5, 14, 3), x => bell(lp(hp(x, 60), 2600), 220, 2));
      return [d, b];
    },
  },
  /** Оживлённая улица рядом. */
  busy: {
    pair: true,
    make: () => {
      const one = (n, at) => round(loop(level(read(n), 0.9, 0.75), at, 13, 3), x => lp(hp(x, 80), 4200));
      return [one('times', 0.3), one('crossing', 0.6)];
    },
  },
  /** Гомон из открытых дверей: слои разных комнат, слов не разобрать. */
  voices: {
    pair: true,
    make: () => {
      const a = round(loop(level(read('diner'), 0.5, 0.7), 0.3, 12, 3), x => lp(hp(x, 180), 1900)),
        b = round(loop(level(read('murmur'), 0.5, 0.8), 2, 12, 3), x => lp(hp(x, 180), 1500)),
        nb = norm(b),
        c = norm(a).map((x, i) => x * 0.8 + nb[i] * 0.35);
      return [c, spin(c, 5.1)];
    },
  },
  /** Вывеска гудит: сеть 60 Гц и дрожь трубки. Синтез: чистой записи без лицензии нет. */
  neon: {
    make: () => {
      const n = 44100 * 4,
        o = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / 44100,
          k = 1 + 0.12 * Math.sin(TAU * 0.5 * t) + 0.06 * Math.sin(TAU * 1.25 * t + 1);
        o[i] = k * (0.5 * Math.sin(TAU * 120 * t) + 0.3 * Math.sin(TAU * 240 * t + 0.4) + 0.2 * Math.sin(TAU * 360 * t + 1) + 0.12 * Math.sin(TAU * 600 * t + 2) + 0.06 * Math.sin(TAU * 1080 * t));
      }
      return o;
    },
  },
};
