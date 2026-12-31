// Куски квартала: восемь половин сторон. Мелочь видна не по кварталам (сто метров), а по кускам: близкое — подробно, дальнее — просто.
import type { Block } from '../sim/schema';
import type { Seen } from '../core/pool';
import { streetAt } from '../sim/curve';
interface Side {
  key: string;
  /** Точки вдоль куска, абсолютные метры. */
  pts: Float64Array;
}
const at = { x: 0, z: 0, tx: 0, tz: 0 };
export class Chunks {
  private map = new Map<string, Side[]>();
  private rows: Seen[] = [];
  /** Видимые куски, ближние первыми. */
  list: Seen[] = [];
  add(b: Block) {
    this.map.set(
      b.key,
      b.streets.flatMap((s, k) =>
        [0, 0.5].map((t0, i) => {
          const pts = new Float64Array(8);
          for (let j = 0; j < 4; j++) {
            streetAt(s, t0 + j / 6, 0, at);
            pts[j * 2] = at.x;
            pts[j * 2 + 1] = at.z;
          }
          return { key: `${b.key}/${k * 2 + i}`, pts };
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
  /** Кусок, к которому ближе точка. */
  of(block: string, x: number, z: number) {
    let best = block,
      d = Infinity;
    for (const s of this.keys(block))
      for (let j = 0; j < 8; j += 2) {
        const q = (s.pts[j] - x) ** 2 + (s.pts[j + 1] - z) ** 2;
        if (q < d) (d = q), (best = s.key);
      }
    return best;
  }
  /** Куски видимых кварталов и расстояния от машины. */
  see(blocks: readonly Seen[], x: number, z: number) {
    const { list, rows } = this;
    let n = 0;
    for (const b of blocks)
      for (const s of this.keys(b.key)) {
        let q = Infinity;
        for (let j = 0; j < 8; j += 2) q = Math.min(q, Math.hypot(s.pts[j] - x, s.pts[j + 1] - z));
        const r = (rows[n] ??= { key: '', dist: 0 });
        r.key = s.key;
        r.dist = Math.max(0, q - 9);
        list[n++] = r;
      }
    list.length = n;
    list.sort((a, b) => a.dist - b.dist);
  }
}
