// Кирпичики рецептов: случай с зерном, вырезка из записи, мягкий удар, ткань.
import { cut, decay, fade, hp, lp, mix, norm, onset, rate } from './dsp.mjs';
import { read } from './sources.mjs';
/** Случай с зерном: сборка повторяется до байта, правка одного звука не меняет остальные. */
let seed = 1;
export const reseed = (name, i) => {
  seed = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483646, 7) + i * 977 + 1;
  for (let k = 0; k < 5; k++) r();
};
export const r = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646,
  span = (a, b) => a + (b - a) * r();
/** Кусок записи с мягкими краями, самый громкий отсчёт — 1. */
export const bit = (n, from, dur, a = 0.002, z = 0.03) => fade(norm(cut(read(n), from, dur)), a, Math.min(z, dur * 0.5)),
  /** Щелчок переключателя из набора: начинается сразу. */
  sw = (n, k = 1, dark = 5200) => fade(norm(lp(rate(onset(norm(read(n)), 0.12, 0.0015), k), dark)), 0.0008, 0.03),
  /** Мягкий глухой удар: тело рычага, двери, рамки. Гулкий хвост записи снят, иначе выходит барабан. */
  thud = (i, k = 1, dark = 700) =>
    fade(norm(decay(lp(rate(norm(read(`impact/impactSoft_${i > 4 ? 'heavy' : 'medium'}_00${i % 5}`)), k), dark), 0.13, 0.012)), 0.001, 0.04),
  /** Кожа и пластик в руке. */
  grip = (i, k = 1, dark = 3000) => fade(norm(lp(hp(rate(norm(read(i % 2 ? 'rpg/handleSmallLeather2' : 'rpg/handleSmallLeather')), k), 120), dark)), 0.012, 0.08),
  /** Щелчок гаснет быстрее записи. */
  short = (d, t60, hold = 0.01) => fade(decay(d, t60, hold), 0.0005, 0.02),
  sum = (...l) => norm(mix(...l));
