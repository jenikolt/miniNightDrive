// Списки видимого без выделения памяти: записи живут всегда, меняется только длина.
import type { Seen } from '../core/pool';
export class SeenList {
  list: Seen[] = [];
  private pool: Seen[] = [];
  reset() {
    this.list.length = 0;
  }
  push(key: string, dist: number) {
    const n = this.list.length;
    let s = this.pool[n];
    if (!s) this.pool[n] = s = { key: '', dist: 0 };
    s.key = key;
    s.dist = dist;
    this.list[n] = s;
  }
}
