// Общая куча предметов: модели разных видов рисуются одним вызовом. В буфере лежат только видимые: вошёл в видимость — вершины записаны, вышел — страницы свободны.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Seen } from '../core/pool';
/** Вершин на странице; предмет занимает целое число страниц. */
const P = 48;
interface Model {
  pos: Float32Array;
  nor: Float32Array;
  col: Float32Array;
  ix: Uint32Array;
  pages: number;
  from: number;
  range: number;
}
interface Item {
  g: Model;
  m: Float32Array;
  r: number;
  gr: number;
  b: number;
  at: number[];
  stamp: number;
}
export class Heap {
  mesh: THREE.Mesh;
  misses = 0;
  private owned = new Map<string, Item[]>();
  private live: Item[] = [];
  private next: Item[] = [];
  private spare: Item[] = [];
  private free: number[] = [];
  private seen: readonly Seen[] = [];
  private stamp = 0;
  /** Сетка стоит со сдвигом: при сдвиге мира вершины не переписываются. */
  private ox = 0;
  private oz = 0;
  private pos: THREE.BufferAttribute;
  private nor: THREE.BufferAttribute;
  private col: THREE.BufferAttribute;
  private idx: THREE.BufferAttribute;
  constructor(
    material: THREE.Material,
    private pages: number,
  ) {
    const n = pages * P,
      buf = (a: THREE.TypedArray, k: number) => new THREE.BufferAttribute(a, k).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute,
      g = new THREE.BufferGeometry();
    g.setAttribute('position', (this.pos = buf(new Float32Array(n * 3), 3)));
    g.setAttribute('normal', (this.nor = buf(new Float32Array(n * 3), 3)));
    g.setAttribute('color', (this.col = buf(new Float32Array(n * 3), 3)));
    g.setIndex((this.idx = buf(new Uint32Array(Math.ceil(n * 1.7)), 1)));
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'decor:heap';
    for (let i = pages - 1; i >= 0; i--) this.free.push(i);
  }
  /** Занято страниц. */
  get used() {
    return this.pages - this.free.length;
  }
  /** Завести вид предмета: геометрия с цветом в вершинах. */
  model(geo: THREE.BufferGeometry, from: number, range: number): Model {
    const g = geo.clone();
    for (const k of Object.keys(g.attributes)) if (!/^(position|normal|color)$/.test(k)) g.deleteAttribute(k);
    const q = mergeVertices(g, 1e-4),
      f = (k: string) => new Float32Array(q.attributes[k].array);
    return { pos: f('position'), nor: f('normal'), col: f('color'), ix: new Uint32Array(q.index!.array), pages: Math.ceil(q.attributes.position.count / P), from, range };
  }
  put(owner: string, g: Model, m: THREE.Matrix4, r: number, gr: number, b: number) {
    const o = this.spare.pop() ?? { g, m: new Float32Array(16), r, gr, b, at: [], stamp: 0 };
    o.g = g;
    m.toArray(o.m);
    o.r = r;
    o.gr = gr;
    o.b = b;
    o.stamp = 0;
    let l = this.owned.get(owner);
    if (!l) this.owned.set(owner, (l = []));
    l.push(o);
  }
  private leave(o: Item) {
    for (const p of o.at) this.free.push(p);
    o.at.length = 0;
  }
  drop(owner: string) {
    const l = this.owned.get(owner);
    if (!l) return;
    for (const o of l) {
      if (o.at.length) {
        this.leave(o);
        const i = this.live.indexOf(o);
        if (i >= 0) this.live.splice(i, 1);
      }
      this.spare.push(o);
    }
    this.owned.delete(owner);
  }
  shift(dx: number, dz: number) {
    for (const l of this.owned.values())
      for (const o of l) {
        o.m[12] -= dx;
        o.m[14] -= dz;
      }
    this.ox += dx;
    this.oz += dz;
    // далеко уехали: у float кончается точность, переписываем всё от нуля
    if (Math.abs(this.ox) + Math.abs(this.oz) > 6000) {
      this.ox = this.oz = 0;
      for (const o of this.live) this.leave(o);
      this.live.length = 0;
    }
    this.mesh.position.set(-this.ox, 0, -this.oz);
    this.refresh();
  }
  show(seen: readonly Seen[]) {
    this.seen = seen;
    this.refresh();
  }
  private write(o: Item) {
    const { g, m, at } = o,
      A = this.pos.array as Float32Array,
      B = this.nor.array as Float32Array,
      C = this.col.array as Float32Array,
      n = g.pos.length / 3;
    for (let p = 0; p < g.pages; p++) {
      const page = this.free.pop()!;
      at.push(page);
      const e = Math.min(n, (p + 1) * P);
      for (let i = p * P, k = page * P * 3; i < e; i++, k += 3) {
        const x = g.pos[i * 3],
          y = g.pos[i * 3 + 1],
          z = g.pos[i * 3 + 2],
          u = g.nor[i * 3],
          v = g.nor[i * 3 + 1],
          w = g.nor[i * 3 + 2];
        A[k] = m[0] * x + m[4] * y + m[8] * z + m[12] + this.ox;
        A[k + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        A[k + 2] = m[2] * x + m[6] * y + m[10] * z + m[14] + this.oz;
        B[k] = m[0] * u + m[4] * v + m[8] * w;
        B[k + 1] = m[1] * u + m[5] * v + m[9] * w;
        B[k + 2] = m[2] * u + m[6] * v + m[10] * w;
        C[k] = g.col[i * 3] * o.r;
        C[k + 1] = g.col[i * 3 + 1] * o.gr;
        C[k + 2] = g.col[i * 3 + 2] * o.b;
      }
      for (const a of [this.pos, this.nor, this.col]) a.addUpdateRange(page * P * 3, P * 3);
    }
  }
  refresh() {
    const { live, next } = this,
      s = ++this.stamp;
    next.length = 0;
    for (const { key, dist } of this.seen) {
      const l = this.owned.get(key);
      if (!l) continue;
      for (const o of l) if (dist >= o.g.from && dist <= o.g.range) (o.stamp = s), next.push(o);
    }
    for (const o of live) if (o.stamp !== s) this.leave(o);
    // участки не чистим: за один кадр бывает две сборки, их чистит сама отправка
    let fresh = false,
      k = 0;
    const I = this.idx.array as Uint32Array;
    for (const o of next) {
      if (!o.at.length) {
        if (this.free.length < o.g.pages) {
          this.misses++;
          continue;
        }
        this.write(o);
        fresh = true;
      }
      const { ix } = o.g,
        { at } = o;
      if (k + ix.length > I.length) {
        this.misses++;
        continue;
      }
      for (let i = 0; i < ix.length; i++) {
        const v = ix[i],
          p = (v / P) | 0;
        I[k++] = at[p] * P + v - p * P;
      }
    }
    this.live = next;
    this.next = live;
    if (fresh) for (const a of [this.pos, this.nor, this.col]) a.needsUpdate = true;
    this.idx.clearUpdateRanges();
    this.idx.addUpdateRange(0, k);
    this.idx.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, k);
    this.mesh.visible = k > 0;
  }
}
export type HeapModel = Model;
