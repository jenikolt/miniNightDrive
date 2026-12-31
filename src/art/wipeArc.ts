// Лобовое стекло и щётки: чистый счёт без three.js. Отсюда берут дуги шейдер стекла, имитация капель, узлы машины и проверка.
// Координаты стекла g, м: x вправо от середины, y вверх по стеклу от нижнего края по середине машины.
// Формы повторяют wind() и wiperBlade из tools/blender/a_31_glass.py, a_40_controls.py: меняешь здесь — поменяй там.
const RAD = Math.PI / 180;
export const PANE = { half0: 0.68, half1: 0.56, len: 0.7616 } as const;
/** Резинка: длина и расстояние от оси до ближнего конца; прогиб по стеклу в середине. */
export const BLADE = { len: 0.56, from: 0.2, bow: 0.0093 } as const;
/** Щётки: ось, угол покоя, ход. Первая — у водителя, вторая — справа от середины. */
export const WIPERS = [
  { x: -0.656, y: 0.03, rest: 3 * RAD, sweep: 79 * RAD },
  { x: -0.093, y: -0.013, rest: 7 * RAD, sweep: 98 * RAD },
] as const;
export const REACH = BLADE.from + BLADE.len;
/** Нижний и верхний край выгнутого стекла в g на доле ширины u. */
export const rimLow = (u: number) => 0.069 * u * u;
export const rimHigh = (u: number) => PANE.len + 0.034 * u * u;
/** g → доли стекла: u −1..1 поперёк, v 0..1 вверх. */
export function gToUv(x: number, y: number, out: { u: number; v: number }) {
  let u = 0,
    v = y / PANE.len;
  for (let i = 0; i < 5; i++) {
    u = x / (PANE.half0 + (PANE.half1 - PANE.half0) * Math.min(1, Math.max(0, v)));
    const q = Math.min(1.3, Math.abs(u)),
      a = rimLow(q);
    v = (y - a) / (rimHigh(q) - a);
  }
  out.u = u;
  out.v = v;
  return out;
}
/** Точка поверхности в координатах машины. */
export function glassPoint<T extends { x: number; y: number; z: number }>(u: number, v: number, out: T): T {
  const s = Math.sin(v * Math.PI);
  out.x = u * (PANE.half0 + (PANE.half1 - PANE.half0) * v);
  out.y = 0.98 + 0.38 * v - 0.01 * u * u + 0.012 * s;
  out.z = -0.98 + 0.66 * v + u * u * (0.085 - 0.04 * v) - 0.01 * s;
  return out;
}
export const wiperAngle = (i: number, phase: number) => WIPERS[i].rest + WIPERS[i].sweep * phase;
