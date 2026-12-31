// Сетка окон дома: одна таблица для шейдера фасада и для навесного (балконы, кондиционеры, лестницы) в src/world.
// Вариант внутри стиля выбирает зерно дома: seed — то же число, что в aSize.w (целое 0..996), счёт целый, поэтому шейдер и код не расходятся.
import type { HouseStyle } from '../sim/schema';
export interface Grid {
  /** Окон в ряду, шаг, ширина, высота, подоконник от пола этажа, м. Окно i стоит в −W/2 + 0.25 + step·(i + 0.5). */
  n: number;
  step: number;
  w: number;
  h: number;
  sill: number;
}
/** [шаг, ширина, высота, подоконник]; ширина ≥ шага — сплошная лента; высота или подоконник ≤ 0 — считать от высоты этажа. */
type Row = readonly [number, number, number, number];
/** Порядок стилей — STYLES в src/world/parts.ts. */
export const GRID: Record<HouseStyle, readonly Row[]> = {
  brick: [[2.1, 1.05, 1.75, 0.75], [2.7, 1.1, 1.6, 0.8], [3.5, 2.3, 1.6, 0.8], [1.7, 0.8, 1.9, 0.6]],
  pencil: [[2.7, 2.15, 1.7, 0.85], [3, 3, 1.5, 0.95], [1.4, 0.7, 1.9, 0.6], [4, 1.5, 1.2, 1.05]],
  glass: [[1.6, 1.5, -0.55, 0.45], [3.2, 3.05, -0.3, 0.2], [2.4, 2.4, -1.5, 0.95]],
  concrete: [[3.1, 2.4, 1.55, 0.95], [2.4, 2.4, 1.35, 1], [1.8, 0.9, 1.9, 0.6], [4.4, 1.4, 1.4, 1]],
  flats: [[3.3, 2, 2.1, 0.25], [4.3, 2.8, 2.1, 0.15], [2.8, 1.3, 1.4, 0.9]],
  tile: [[2.4, 1.35, 1.5, 0.9], [3.6, 3, 1.6, 0.85], [1.9, 0.8, 1.1, 1.2]],
  wood: [[2.7, 1.3, 1.2, 0.85], [3.5, 1.7, 1.35, 0.75]],
  shed: [[4, 3, 0.7, -1]],
  deck: [[5, 0, 1, 1]],
  /** Повтор галереи: дверь слева, матовое окно справа. */
  slab: [[3.6, 1.2, 0.9, 1.1]],
  deco: [[2.2, 1.15, 1.7, 0.8], [2.9, 1.8, 1.8, 0.7]],
};
export const gridRow = (style: HouseStyle, seed: number) => GRID[style][(seed % 997) % GRID[style].length];
export function facadeGrid(style: HouseStyle, W: number, seed: number, hf: number): Grid {
  const [s, w, h, sill] = gridRow(style, seed),
    n = Math.max(1, Math.floor((W - 0.5) / s)),
    step = (W - 0.5) / n;
  return { n, step, w: w >= s ? step : w, h: h > 0 ? h : hf + h, sill: sill > 0 ? sill : hf + sill };
}
/** Та же функция для шейдера: g = (шаг таблицы, ширина, высота, подоконник). */
export const GRID_GLSL = `vec4 gridOf( float st, float seed, float hf ) { vec4 g = vec4( 3.0, 1.5, 1.5, 0.9 );
${Object.values(GRID)
  .map((v, i) => `  ${i ? 'else ' : ''}if ( st < ${i}.5 ) { float k = mod( seed, ${v.length}.0 ); ${v.map((r, j) => `${j ? 'else ' : ''}${j < v.length - 1 ? `if ( k < ${j}.5 ) ` : ''}g = vec4( ${r.map(x => x.toFixed(3)).join(', ')} );`).join(' ')} }`)
  .join('\n')}
  if ( g.z <= 0.0 ) g.z += hf; if ( g.w <= 0.0 ) g.w += hf; return g; }`;
