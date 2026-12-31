// Куски квартала: четверти сторон и клетки нутра. Мелочь видна не по кварталам (сто метров), а по кускам: близкое — подробно, дальнее — просто.
import type { Block } from '../sim/schema';
import type { Seen } from '../core/pool';
import { streetAt } from '../sim/curve';
interface Side {
  key: string;
  /** Точки вдоль куска, абсолютные метры. */
  pts: Float64Array;
  /** Клетка нутра: до неё расстояние точное. */
  cell?: boolean;
}
/** Четвертей у квартала; дальше стольких метров от оси улицы — нутро, клетками. */
const SIDES = 16,
  INNER = 15,
  CELL = 16;
const road = { k: 0, d: 0 },
  at = { x: 0, z: 0, tx: 0, tz: 0 };
export class Chunks {
  private map = new Map<string, Side[]>();
  private rows: Seen[] = [];
  /** Видимые куски, ближние первыми. */
  list: Seen[] = [];
  add(b: Block) {
    this.map.set(
      b.key,
      b.streets.flatMap((s, k) =>
        [0, 0.25, 0.5, 0.75].map((t0, i) => {
          const pts = new Float64Array(8);
          for (let j = 0; j < 4; j++) {
            streetAt(s, t0 + j / 12, 0, at);
            pts[j * 2] = at.x;
            pts[j * 2 + 1] = at.z;
          }
          return { key: `${b.key}/${k * 4 + i}`, pts };
        }),
      ),
    );
  }
  drop(key: string) {
    this.map.delete(key);
  }
  keys(key: string): readonly Side[] {
    return this.map.get(key) ?? [];
  }
  /** Кусок, к которому ближе точка. Дальше от улицы — свои клетки: парк, стоянка, двор. */
  of(block: string, x: number, z: number) {
    if (this.near(block, x, z).d > INNER) {
      const u = Math.floor(x / CELL),
        v = Math.floor(z / CELL),
        key = `${block}/i${u},${v}`,
        l = this.map.get(block);
      if (l && !l.some(s => s.key === key)) {
        const pts = new Float64Array(8);
        [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([a, b], j) => ((pts[j * 2] = (u + a) * CELL), (pts[j * 2 + 1] = (v + b) * CELL)));
        l.push({ key, pts, cell: true });
      }
      return key;
    }
    let best = block,
      d = Infinity;
    for (const s of this.keys(block).slice(0, SIDES))
      for (let j = 0; j < 8; j += 2) {
        const q = (s.pts[j] - x) ** 2 + (s.pts[j + 1] - z) ** 2;
        if (q < d) (d = q), (best = s.key);
      }
    return best;
  }
  /** Ближайшая улица квартала: номер стороны и расстояние до её оси, м. Общий ответ, живёт до следующего вызова. */
  near(block: string, x: number, z: number) {
    let q = Infinity;
    road.k = 0;
    this.keys(block).forEach((s, i) => {
      if (i >= SIDES) return;
      for (let j = 0; j < 6; j += 2) {
        const p = s.pts,
          ex = p[j + 2] - p[j],
          ez = p[j + 3] - p[j + 1],
          t = Math.max(0, Math.min(1, ((x - p[j]) * ex + (z - p[j + 1]) * ez) / (ex * ex + ez * ez || 1))),
          d = Math.hypot(x - p[j] - ex * t, z - p[j + 1] - ez * t);
        if (d < q) (q = d), (road.k = i >> 2);
      }
    });
    road.d = q;
    return road;
  }
  /** Куски видимых кварталов и расстояния от машины. */
  see(blocks: readonly Seen[], x: number, z: number) {
    const { list, rows } = this;
    let n = 0;
    for (const b of blocks)
      for (const s of this.keys(b.key)) {
        let q = Infinity;
        if (s.cell) q = Math.hypot(Math.max(s.pts[0] - x, 0, x - s.pts[4]), Math.max(s.pts[1] - z, 0, z - s.pts[5])) + 7;
        else for (let j = 0; j < 8; j += 2) q = Math.min(q, Math.hypot(s.pts[j] - x, s.pts[j + 1] - z));
        const r = (rows[n] ??= { key: '', dist: 0 });
        r.key = s.key;
        r.dist = Math.max(0, q - 7);
        list[n++] = r;
      }
    list.length = n;
    list.sort((a, b) => a.dist - b.dist);
  }
}
