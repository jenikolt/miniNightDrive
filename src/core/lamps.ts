// Запас ламп города. Лампа принадлежит кварталу и освобождается вместе с ним.
import * as THREE from 'three';
import { LAMPS, type Lamp } from './types';
export class Lamps {
  list: Lamp[] = Array.from({ length: LAMPS }, () => ({
    pos: new THREE.Vector3(), color: new THREE.Color(), power: 0, range: 0, hw: 0, hh: 0, nx: 0, nz: 1,
  }));
  misses = 0;
  private free = this.list.map((_, i) => LAMPS - 1 - i);
  private owned = new Map<string, number[]>();
  take(owner: string): Lamp | null {
    const i = this.free.pop();
    if (i === undefined) {
      this.misses++;
      return null;
    }
    let l = this.owned.get(owner);
    if (!l) this.owned.set(owner, (l = []));
    l.push(i);
    return this.list[i];
  }
  drop(owner: string) {
    for (const i of this.owned.get(owner) ?? []) {
      this.list[i].power = 0;
      this.free.push(i);
    }
    this.owned.delete(owner);
  }
  shift(dx: number, dz: number) {
    for (const l of this.owned.values())
      for (const i of l) {
        this.list[i].pos.x -= dx;
        this.list[i].pos.z -= dz;
      }
  }
}
