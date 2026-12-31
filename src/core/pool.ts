// Постоянный запас одинаковых предметов города: один вызов отрисовки, во время езды память не выделяется.
// Предметы принадлежат кварталу. На видеокарту уходят только видимые кварталы: мир зовёт show(), когда их набор изменился.
import * as THREE from 'three';
export interface Seen {
  key: string;
  /** Расстояние от машины до ближайшего края квартала, м. */
  dist: number;
}
export interface PoolOptions {
  max: number;
  /** Дальше этого расстояния до квартала предмет не рисуется: он меньше двух точек или уже в дымке. */
  range?: number;
  /** Ближе этого не рисуется: там стоит подробная модель. */
  from?: number;
  /** Свои величины на предмет: имя атрибута → сколько чисел (1..4). */
  attrs?: Record<string, number>;
  /** Атрибуты с координатами сцены: пары (x, z) подряд. Сдвигаются вместе с миром. */
  places?: string[];
}
interface Attr {
  name: string;
  n: number;
  all: Float32Array;
  gpu: THREE.InstancedBufferAttribute;
  place: boolean;
}
export class Pool {
  mesh: THREE.InstancedMesh;
  /** Сколько раз не хватило места: должно оставаться 0. */
  misses = 0;
  private all: Float32Array;
  private attrs: Attr[] = [];
  private free: number[] = [];
  private owned = new Map<string, number[]>();
  private spare: number[][] = [];
  private seen: readonly Seen[] = [];
  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
    private o: PoolOptions,
  ) {
    const g = geometry.clone();
    for (const [name, n] of Object.entries(o.attrs ?? {})) {
      const gpu = new THREE.InstancedBufferAttribute(new Float32Array(o.max * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      g.setAttribute(name, gpu);
      this.attrs.push({ name, n, gpu, all: new Float32Array(o.max * n), place: !!o.places?.includes(name) });
    }
    this.mesh = new THREE.InstancedMesh(g, material, o.max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.all = new Float32Array(o.max * 16);
    for (let i = o.max - 1; i >= 0; i--) this.free.push(i);
  }
  get used() {
    return this.o.max - this.free.length;
  }
  /** values — подряд числа всех attrs в порядке объявления. Номер места или −1, если запас кончился. */
  add(owner: string, m: THREE.Matrix4, ...values: number[]): number {
    const i = this.free.pop();
    if (i === undefined) {
      this.misses++;
      return -1;
    }
    let l = this.owned.get(owner);
    if (!l) this.owned.set(owner, (l = this.spare.pop() ?? []));
    l.push(i);
    m.toArray(this.all, i * 16);
    let k = 0;
    for (const a of this.attrs) for (let j = 0; j < a.n; j++) a.all[i * a.n + j] = values[k++] ?? 0;
    return i;
  }
  /** Изменить величину на ходу (погасло окно, мигает вывеска): попадёт на экран со следующим show или refresh. */
  set(i: number, name: string, j: number, v: number) {
    const a = this.attrs.find(q => q.name === name);
    if (a) a.all[i * a.n + j] = v;
  }
  drop(owner: string) {
    const l = this.owned.get(owner);
    if (!l) return;
    for (const i of l) this.free.push(i);
    l.length = 0;
    this.spare.push(l);
    this.owned.delete(owner);
  }
  shift(dx: number, dz: number) {
    for (const l of this.owned.values())
      for (const i of l) {
        this.all[i * 16 + 12] -= dx;
        this.all[i * 16 + 14] -= dz;
        for (const a of this.attrs)
          if (a.place)
            for (let j = 0; j < a.n; j += 2) {
              a.all[i * a.n + j] -= dx;
              a.all[i * a.n + j + 1] -= dz;
            }
      }
    this.refresh();
  }
  show(seen: readonly Seen[]) {
    this.seen = seen;
    this.refresh();
  }
  refresh() {
    const { range = Infinity, from = 0 } = this.o,
      out = this.mesh.instanceMatrix.array as Float32Array;
    let n = 0;
    for (const { key, dist } of this.seen) {
      if (dist > range || dist < from) continue;
      const l = this.owned.get(key);
      if (!l) continue;
      for (const i of l) {
        for (let j = 0, p = i * 16, q = n * 16; j < 16; j++) out[q + j] = this.all[p + j];
        for (const a of this.attrs) {
          const t = a.gpu.array as Float32Array;
          for (let j = 0; j < a.n; j++) t[n * a.n + j] = a.all[i * a.n + j];
        }
        n++;
      }
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    const up = (b: THREE.InstancedBufferAttribute, k: number) => {
      b.clearUpdateRanges();
      b.addUpdateRange(0, n * k);
      b.needsUpdate = true;
    };
    up(this.mesh.instanceMatrix, 16);
    for (const a of this.attrs) up(a.gpu, a.n);
  }
}
