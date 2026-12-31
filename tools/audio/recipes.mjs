// Рецепты: из каких записей и слоёв собран каждый звук салона. Имена записей — sources.mjs, громкость — src/audio/levels.json.
// Все щелчки нарочно глуховаты: звучат рядом с ухом и часто, верх утомляет.
import { bit, grip, r, reseed, short, span, sum, sw, thud } from './bricks.mjs';
import { cut, env, fade, gate, hp, level, lp, mix, norm, rate, reverse, stack } from './dsp.mjs';
import { CITY, CITY_BEDS } from './recipes-city.mjs';
import { ROAD, ROAD_BEDS } from './recipes-road.mjs';
import { WET, WET_BEDS } from './recipes-wet.mjs';
import { read } from './sources.mjs';
// реле поворотника в настоящей машине: чётные щелчки — включение, нечётные — отпускание
const TICKS = [0.816, 1.506, 2.192, 2.882, 3.572, 4.26],
  TOCKS = [1.14, 1.828, 2.516, 3.206, 3.896, 4.584],
  relay = (at, i) =>
    norm(
      hp(
        stack(
          hp(read('blink'), 1300),
          at.filter((_, k) => k !== i),
          0.004,
          0.06,
        ),
        1300,
      ),
    ),
  /** Рукав: куски надевания куртки без молний и щелчков. */
  SLEEVE = [
    ['coat', 0.25, 0.42],
    ['bunda', 1.15, 0.8],
    ['bunda', 11.55, 0.75],
    ['coat', 1.35, 0.55],
    ['rpg/cloth3', 0.02, 0.42],
  ],
  /** Кожа трётся о кожу: одиночные движения. */
  RUB = [0.62, 1.3, 1.72, 2.36, 2.74, 3.18, 3.52, 3.8],
  sleeve = (i, k = 0.85, dark = 3600) => {
    const [n, at, sec] = SLEEVE[i % SLEEVE.length],
      d = lp(hp(rate(cut(read(n), at, sec), k), 160), dark);
    return fade(level(norm(d), 0.06, 0.5), Math.min(0.12, sec * 0.3), Math.min(0.25, sec * 0.45));
  },
  /** Мелкая защёлка ручки: заводная головка секундомера, глуше настоящей. */
  notch = (i, k = 0.62) => short(norm(lp(rate(cut(read('stopwatch'), [0.279, 0.347, 0.443, 0.517, 0.577, 0.639][i % 6], 0.03), k), 5200)), 0.03, 0.004),
  /** Мотор магнитолы: лентопротяжка студийного магнитофона. */
  deck = (from, sec, k) => fade(norm(lp(hp(rate(cut(read('deck'), from, sec * k), k), 180), 2600)), 0.08, 0.2);
export const RECIPES = {
  ...ROAD,
  ...WET,
  ...CITY,
  signalOn: {
    n: 3,
    make: i => sum([sw(['ui/switch18', 'ui/switch27', 'ui/switch36'][i], 0.8, 4200), 0, 0.9], [thud(i, 1.5), 0.004, 0.5], [grip(i, 1.2), 0, 0.12]),
  },
  // конец записи поворотника — рычажок сам вернулся
  signalOff: {
    n: 3,
    make: i => sum([short(norm(lp(hp(cut(read('blink'), 5.345, 0.11), 700), 4800)), 0.14, 0.03), 0, 0.7], [sw(['ui/switch21', 'ui/switch24', 'ui/switch30'][i], 0.78, 3600), 0.008, 0.6], [thud(i + 1, 1.7), 0.01, 0.35]),
  },
  signalTick: {
    n: 5,
    make: i => sum([lp(relay(TICKS, i), 6500), 0, 0.55], [short(sw('ui/switch27', 1.02 + 0.012 * i, 2600), 0.045, 0.004), 0.003, 0.65]),
  },
  signalTock: {
    n: 5,
    make: i => sum([lp(relay(TOCKS, i), 5200), 0, 0.45], [short(sw('ui/switch27', 0.8 + 0.01 * i, 1900), 0.05, 0.004), 0.003, 0.75]),
  },
  /** Из передачи: чехол, рычаг отходит, глухой стук тяг. */
  shiftOut: {
    n: 4,
    make: i =>
      sum(
        [grip(i, 0.9), 0, 0.3],
        [short(norm(lp(hp(cut(read('shiftA'), 3.655 + 0.03 * i, 0.1), 220), 2600)), 0.16, 0.03), 0.03, 0.35],
        [short(sw(['ui/switch15', 'ui/switch24', 'ui/switch33', 'ui/switch21'][i], 0.52, 1700), 0.12), 0.035, 0.75],
        [thud(i, 1.05, 520), 0.04, 0.6],
      ),
  },
  /** В передачу: короткое трение и плотный удар. */
  shiftIn: {
    n: 5,
    make: i =>
      sum(
        [short(norm(lp(hp(cut(read('shiftB'), 0.985, 0.12), 250), 2400)), 0.14, 0.05), 0, 0.22],
        [bit('brake1', [0.975, 1.485][i % 2], 0.13, 0.001, 0.08), 0.05, 0.12],
        [short(sw(['ui/switch18', 'ui/switch30', 'ui/switch36', 'ui/switch24', 'ui/switch15'][i], 0.46 + 0.015 * i, 1500), 0.14), 0.05, 0.8],
        [thud(5 + (i % 5), 1.1, 420), 0.054, 0.85],
      ),
  },
  handbrakeUp: {
    n: 3,
    make: i => {
      const d = [
        [['brake3', 0.05, 0.42], 0.86],
        [['brake2', 0.27, 0.62], 0.9],
        [['brake4', 0.66, 0.62], 0.95],
      ][i];
      return sum([fade(norm(lp(hp(rate(cut(read(d[0][0]), d[0][1], d[0][2]), d[1]), 160), 4200)), 0.004, 0.05), 0.05, 0.85], [grip(i, 0.8), 0, 0.2], [thud(5 + i, 1.2, 420), 0.05 + d[0][2] / d[1], 0.4]);
    },
  },
  handbrakeDown: {
    n: 3,
    make: i =>
      sum(
        [sw(['ui/switch21', 'ui/switch33', 'ui/switch24'][i], 0.8, 3600), 0, 0.4],
        [norm(lp(hp(bit('brake4', [2.93, 5.33, 5.13][i], 0.3, 0.002, 0.12), 90), 3000)), 0.09, 0.45],
        [thud(5 + i, 0.9, 380), 0.2, 0.9],
        [grip(i + 1, 0.8), 0.02, 0.2],
      ),
  },
  /** Ключ: связка звякнула, замок повернулся, стартёр, мотор схватил. Дальше играет сам мотор. */
  keyOn: {
    n: 2,
    make: i =>
      sum(
        [lp(bit('keys', [0.68, 1.45][i], 0.3, 0.004, 0.2), 6000), 0, 0.12],
        [lp(bit('volvo', 0.62, 0.24, 0.003, 0.08), 4500), 0.12, 0.45],
        [fade(norm(lp(cut(read('volvo'), 1.6 + 0.12 * i, 1.75 - 0.12 * i), 1600)), 0.05, 0.55), 0.42, 0.95],
      ),
  },
  keyOff: {
    n: 2,
    make: i => sum([lp(bit('volvo', 0.62, 0.22, 0.003, 0.08), 4200), 0, 0.6], [thud(i, 1.2), 0.01, 0.35], [lp(bit('keys', [1.45, 2.35][i], 0.5, 0.01, 0.35), 5600), 0.14, 0.14]),
  },
  wiperLever: {
    n: 3,
    make: i => sum([sw(['ui/switch24', 'ui/switch33', 'ui/switch18'][i], 0.9, 3800), 0, 0.85], [thud(i + 2, 1.7), 0.003, 0.35], [grip(i, 1.3), 0, 0.12]),
  },
  /** Ручка магнитолы: две-три мелкие защёлки под пальцами. */
  knob: {
    n: 5,
    make: i => {
      const n = 2 + (i % 2);
      return sum([grip(i, 1.4, 2600), 0, 0.12], ...Array.from({ length: n }, (_, k) => [notch(i + k), 0.03 + k * span(0.045, 0.075), 0.6 + 0.4 * r()]), [short(sw('ui/switch15', 1.1, 1800), 0.03), 0.032, 0.3]);
    },
  },
  /** Кнопка, пружина, кассета выезжает. */
  cassetteOut: {
    n: 3,
    make: i =>
      sum(
        [sw(['ui/switch30', 'ui/switch36', 'ui/switch18'][i], 0.72, 3200), 0, 0.85],
        [thud(i, 1.15, 600), 0.004, 0.55],
        [norm(lp(hp(bit('sun600', 0.93, 0.2, 0.004, 0.1), 200), 3600)), 0.09, 0.28],
        [fade(norm(lp(hp(cut(read('lock'), 1.07, 0.2), 260), 3000)), 0.02, 0.1), 0.12, 0.4],
        [sw('ui/switch24', 0.95, 3000), 0.32 + 0.02 * i, 0.4],
      ),
  },
  /** Кассета въехала, рамка защёлкнулась. */
  cassetteIn: {
    n: 3,
    make: i =>
      sum(
        [fade(norm(lp(hp(cut(read('lock'), 2.12, 0.19), 260), 2800)), 0.02, 0.08), 0, 0.35],
        [grip(i, 1.1), 0, 0.2],
        [sw(['ui/switch15', 'ui/switch24', 'ui/switch21'][i], 0.66, 2800), 0.24, 0.9],
        [thud(5 + i, 1.35, 480), 0.243, 0.8],
        [notch(i, 0.5), 0.36, 0.22],
      ),
  },
  /** Лента пошла: щелчок кнопки и мотор, который разгоняется и стихает под музыкой. */
  tapeStart: {
    n: 2,
    make: i =>
      sum(
        [sw(['ui/switch33', 'ui/switch27'][i], 0.75, 3000), 0, 0.8],
        [thud(i + 1, 1.3), 0.004, 0.45],
        [
          env(deck(1 + 3 * i, 1.5, 1.35), [
            [0, 0],
            [0.25, 1],
            [0.8, 0.55],
            [1.45, 0],
          ]),
          0.07,
          0.16,
        ],
      ),
  },
  wheelRub: {
    n: 5,
    make: i => {
      const d = lp(hp(rate(cut(read('shoe'), RUB[i], 0.24), 0.62 + 0.04 * (i % 3)), 170), 1900);
      return sum([fade(level(norm(d), 0.04, 0.6), 0.09, 0.16), 0, 0.5], [sleeve(i, 0.8, 2400).slice(0, 18000), 0.02, 0.35], [grip(i, 0.7, 1800), 0.03, 0.45]);
    },
  },
  cloth: { n: 5, make: i => norm(sleeve(i)) },
  /** Рукав по стеклу: четыре движения туда и обратно, чуть влажно. */
  glassWipe: {
    n: 3,
    make: i => {
      const one = k => {
        const s = lp(hp(sleeve(k + i, 1, 4200), 350), 4200),
          w = lp(hp(rate(cut(read('shoe'), RUB[(k + i) % 8], 0.22), 0.85), 500), 2600);
        return mix([fade(norm(s), 0.08, 0.16), 0, 0.8], [fade(norm(w), 0.07, 0.12), 0.05, 0.14]);
      };
      return sum(...[0, 1, 2, 3].map(k => [k % 2 ? reverse(one(k)) : one(k), k * 0.36 + span(-0.02, 0.02), 1 - 0.12 * k]));
    },
  },
  /** Шарнир зеркала: сухой короткий скрип и подвижка. */
  mirrorMove: {
    n: 3,
    make: i => sum([grip(i, 0.95, 2400), 0, 0.5], [lp(hp(bit('lock', [3.44, 4.1, 0.96][i], 0.16, 0.02, 0.08), 300), 2800), 0.03, 0.35], [short(sw('ui/switch21', 0.8, 2000), 0.06), 0.17, 0.4]),
  },
  /** Подушечка пальца по ободу: глухо, без ногтя. */
  tapRim: {
    n: 5,
    make: i =>
      sum(
        [short(norm(lp(hp(cut(gate(read('leg'), 0.08), [0.137, 0.577, 0.997, 1.437, 1.877][i], 0.07), 110), 1500)), 0.07, 0.008), 0, 0.5],
        [short(thud(i, 1.55 + 0.11 * ((i * 2) % 5), 800 + 90 * i), 0.09), 0.001, 0.62 + 0.04 * i],
        [short(norm(lp(hp(cut(read('finger'), 0.57, 0.05), 250), 1800)), 0.04, 0.004), 0.001, 0.22],
      ),
  },
  /** Дверь изнутри: ручка, замок, петли. */
  doorOpen: {
    n: 2,
    make: i =>
      i
        ? sum([lp(bit('handle', 0.02, 0.4, 0.004, 0.15), 3600), 0, 0.5], [lp(bit('doorShut', 1.74, 0.75, 0.004, 0.3), 3600), 0.16, 0.9])
        : sum([lp(bit('doorIn', 0.4, 0.9, 0.004, 0.4), 3800), 0, 1]),
  },
  doorClose: {
    n: 2,
    make: i => (i ? sum([lp(bit('doorShut', 4.43, 0.6, 0.002, 0.3), 3000), 0, 1]) : sum([lp(bit('doorIn', 4.24, 1, 0.002, 0.5), 3200), 0, 1])),
  },
  /** Четыре неспешных шага по мокрому тротуару. */
  steps: {
    n: 3,
    make: i => {
      const at = [0.482, 1.052, 1.602, 2.152, 2.712, 3.282],
        step = k => lp(gate(hp(cut(read('concrete'), at[(i + k) % 6] - 0.01, 0.3), 90), 0.06, 0.05), 3600),
        wet = k => fade(norm(lp(hp(cut(read('wetwalk'), [1.9, 2.46, 3.02, 3.56, 4.64][(i + k) % 5], 0.24), 500), 5200)), 0.04, 0.14);
      return sum(...[0, 1, 2, 3].flatMap(k => [[fade(norm(step(k)), 0.002, 0.08), k * 0.6 + span(-0.02, 0.02), [0.9, 1, 0.8, 0.62][k]], [wet(k), k * 0.6 - 0.01, [0.2, 0.22, 0.17, 0.13][k]]]));
    },
  },
  /** Интерфейс: мягкая кнопка, не из салона. */
  click: { n: 3, make: i => sum([short(sw('ui/switch15', 1.25 + 0.05 * i, 2600), 0.05), 0, 0.7], [short(thud(i, 2.2, 1200), 0.06), 0, 0.5]) },
};
export const BEDS = { ...ROAD_BEDS, ...WET_BEDS, ...CITY_BEDS };
/** Готовый вариант i звука n: петли отдают один или два канала. */
export function bake(n, i) {
  reseed(n, i);
  return (BEDS[n] ?? RECIPES[n]).make(i);
}
