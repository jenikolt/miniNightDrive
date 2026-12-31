// Общее для слоёв декоратора: предмет из модели как набор запасов, книга ламп, точка на доме.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { House } from '../sim/schema';
import type { Ctx, MatName } from '../core/types';
import { Pool, type PoolOptions, type Seen } from '../core/pool';
import type { Shape } from './lo';
import { Heap, type HeapModel } from './heap';
const KEEP = ['position', 'normal', 'uv', 'color'];
/** Геометрия модели по материалам, в координатах модели. Узлы из skip не входят. */
export function parts(root: THREE.Object3D, skip: readonly string[] = []) {
  const bins = new Map<THREE.Material, THREE.BufferGeometry[]>();
  root.updateMatrixWorld(true);
  const walk = (o: THREE.Object3D) => {
    if (skip.includes(o.name)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!KEEP.includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      for (const k of Object.keys(g.attributes)) {
        const a = g.attributes[k],
          f = new Float32Array(a.count * a.itemSize);
        for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) f[i * a.itemSize + j] = a.getComponent(i, j);
        g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
      }
      g.applyMatrix4(m.matrixWorld);
      const mat = m.material as THREE.Material,
        l = bins.get(mat);
      l ? l.push(g) : bins.set(mat, [g]);
    }
    o.children.forEach(walk);
  };
  walk(root);
  return [...bins].map(([mat, l]) => ({ mat, geo: l.length > 1 ? (mergeGeometries(l) ?? l[0]) : l[0] }));
}
/** Эти материалы светятся или прозрачны и рисуются отдельно; остальное склеивается в одну сетку с цветом в вершинах. */
const APART = /glow|glass|vendingFace|^sign$|^mesh$|^foliage$|^water$/;
const solids = new WeakMap<Ctx, THREE.Material>();
/** Общий материал склеенных предметов: цвет — в вершинах, поверх него краска экземпляра. */
function solid(ctx: Ctx) {
  let m = solids.get(ctx);
  if (!m) {
    const q = ctx.mats.get('metalPaint').clone() as THREE.MeshStandardMaterial;
    q.vertexColors = true;
    q.side = THREE.DoubleSide;
    q.color?.set(0xffffff);
    q.name = 'metalPaint';
    solids.set(ctx, (m = q));
  }
  return m;
}
const heaps = new WeakMap<Ctx, Heap>();
/** Общая куча предметов из обычных материалов. */
export function heapOf(ctx: Ctx) {
  let h = heaps.get(ctx);
  if (!h) {
    const m = solid(ctx).clone();
    m.name = 'metalPaint';
    heaps.set(ctx, (h = new Heap(m, ctx.quality.level < 2 ? 2800 : 7000)));
    h.mesh.userData.noMirror = true;
    ctx.scene.add(h.mesh);
  }
  return h;
}
/** Вписать цвет материала в вершины. */
function dye(g: THREE.BufferGeometry, c: THREE.Color, k = 1) {
  const n = g.attributes.position.count,
    a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r * k, c.g * k, c.b * k], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
export interface PropOptions extends PoolOptions {
  skip?: string[];
  /** Замена, пока модели нет: материал и размеры коробки. */
  box?: [MatName, number, number, number];
  /** Не рисовать в отражении дороги. */
  flat?: boolean;
  /** Своим вызовом, не в общей куче: тяжёлая или таких сотни. */
  apart?: boolean;
  /** Только эти узлы модели. */
  only?: string[];
  /** Своя геометрия вместо модели. */
  shape?: Shape;
  /** Замена из кода, пока модели нет: геометрия и точки узлов. */
  stand?: { shape: Shape; at?: Record<string, [number, number, number]> };
  /** Без светящихся частей: лампу рисует общий запас. */
  dark?: boolean;
  /** Материал, который красит цвет экземпляра. */
  tint?: MatName;
  /** Другой цвет материала внутри склейки: имя → цвет. */
  recolor?: Partial<Record<MatName, string>>;
  /** Краска экземпляра — отдельной сеткой: хром и стёкла рядом не красятся. Иначе красится вся склейка. */
  split?: boolean;
}
/** Предмет из модели: по запасу на материал. */
export class PropPool {
  pools: Pool[] = [];
  private tinted: boolean[] = [];
  private pile: HeapModel[] = [];
  private piled: boolean[] = [];
  /** Узлы модели: точки ламп, проводов. */
  at = new Map<string, THREE.Vector3>();
  constructor(
    private ctx: Ctx,
    name: string,
    o: PropOptions,
  ) {
    let list: { mat: THREE.Material; geo: THREE.BufferGeometry }[];
    if (o.shape) list = Object.entries(o.shape).map(([m, geo]) => ({ mat: ctx.mats.get(m as MatName), geo }));
    else if (ctx.assets.has(name)) {
      const g = ctx.assets.model(name);
      if (o.only) {
        g.updateMatrixWorld(true);
        const some = new THREE.Group();
        for (const n of o.only) {
          const q = g.getObjectByName(n);
          if (q) q.matrixWorld.decompose(q.position, q.quaternion, q.scale), some.add(q);
        }
        list = parts(some);
      } else list = parts(g, o.skip);
      g.traverse(n => this.at.set(n.name, n.getWorldPosition(new THREE.Vector3())));
    } else if (o.stand) {
      list = Object.entries(o.stand.shape).map(([m, geo]) => ({ mat: ctx.mats.get(m as MatName), geo }));
      for (const [n, q] of Object.entries(o.stand.at ?? {})) this.at.set(n, new THREE.Vector3(...q));
    } else {
      const [mat, w, h, d] = o.box ?? ['metalDark', 0.5, 0.5, 0.5];
      list = [{ mat: ctx.mats.get(mat), geo: new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0) }];
    }
    if (o.dark) list = list.filter(q => !/^glow/.test(q.mat.name));
    const white = new THREE.Color(1, 1, 1),
      paint = o.tint && ctx.mats.get(o.tint),
      lump: THREE.BufferGeometry[] = [],
      coat: THREE.BufferGeometry[] = [],
      out: { mat: THREE.Material; geo: THREE.BufferGeometry; tint: boolean }[] = [];
    for (const { mat, geo } of list) {
      const own = o.recolor?.[mat.name as MatName],
        c = own ? new THREE.Color(own) : ((mat as THREE.MeshStandardMaterial).color ?? white);
      if (APART.test(mat.name)) out.push({ mat, geo, tint: false });
      else if (mat === paint) (o.split ? coat : lump).push(dye(geo, white));
      // вся склейка красится: некрашеное заранее светлее на среднюю краску
      else lump.push(dye(geo, c, paint && !o.split ? 4 : 1));
    }
    if (coat.length) out.push({ mat: solid(ctx), geo: mergeGeometries(coat)!, tint: true });
    if (lump.length) out.push({ mat: solid(ctx), geo: mergeGeometries(lump)!, tint: !!paint && !o.split });
    for (const { mat, geo, tint } of out) {
      // всё из обычных материалов — в общую кучу: один вызов на все виды
      if (mat === solids.get(ctx) && !o.apart) {
        this.pile.push(heapOf(ctx).model(geo, o.from ?? 0, o.range ?? Infinity));
        this.piled.push(tint);
        continue;
      }
      const p = new Pool(geo, mat, { ...o, attrs: tint ? { instanceColor: 3 } : undefined });
      if (tint) p.mesh.instanceColor = p.mesh.geometry.getAttribute('instanceColor') as THREE.InstancedBufferAttribute;
      p.mesh.name = 'decor:' + name + ':' + mat.name;
      p.mesh.userData.noMirror = !!o.flat;
      ctx.scene.add(p.mesh);
      this.pools.push(p);
      this.tinted.push(tint);
    }
  }
  add(key: string, m: THREE.Matrix4, c?: THREE.Color) {
    this.pile.forEach((g, i) => {
      const t = this.piled[i] ? c : undefined;
      heapOf(this.ctx).put(key, g, m, t?.r ?? 1, t?.g ?? 1, t?.b ?? 1);
    });
    for (let i = 0; i < this.pools.length; i++) this.tinted[i] ? this.pools[i].add(key, m, c?.r ?? 1, c?.g ?? 1, c?.b ?? 1) : this.pools[i].add(key, m);
  }
}
// ——— лампы ———
const F = 12,
  CAP = 48;
interface Page {
  d: Float64Array;
  n: number;
  lit: boolean;
  stamp: number;
}
/** Книга ламп: у построенного куска квартала лампы записаны, а место в общем запасе занимают только ближние куски — там всего 1024.
 Записи в абсолютных метрах; занятые лампы при сдвиге мира двигает мир. */
export class LampBook {
  private pages = new Map<string, Page>();
  private spare: Page[] = [];
  private stamp = 0;
  private order: number[] = [];
  constructor(
    private ctx: Ctx,
    private near: number,
    /** Не больше стольких на кусок: сильные раньше слабых. */
    private each: number,
  ) {}
  /** Координаты абсолютные. nx, nz — нормаль; hw = 0 — точка. */
  add(key: string, x: number, y: number, z: number, r: number, g: number, b: number, power: number, range: number, hw = 0, hh = 0, nx = 0, nz = 1) {
    let p = this.pages.get(key);
    if (!p) this.pages.set(key, (p = this.spare.pop() ?? { d: new Float64Array(CAP * F), n: 0, lit: false, stamp: 0 }));
    let i = p.n;
    if (i < CAP) p.n++;
    else {
      // книга полна: вытесняем самую слабую
      i = 0;
      for (let k = 1; k < CAP; k++) if (p.d[k * F + 6] < p.d[i * F + 6]) i = k;
      if (p.d[i * F + 6] >= power) return;
    }
    const d = p.d,
      o = i * F;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = r;
    d[o + 4] = g;
    d[o + 5] = b;
    d[o + 6] = power;
    d[o + 7] = range;
    d[o + 8] = hw;
    d[o + 9] = hh;
    d[o + 10] = nx;
    d[o + 11] = nz;
  }
  private light(key: string, p: Page) {
    if (p.lit) return;
    p.lit = true;
    const { order } = this,
      { d } = p,
      { lamps } = this.ctx.world,
      { origin } = this.ctx,
      own = 'decor:' + key;
    order.length = 0;
    for (let i = 0; i < p.n; i++) order.push(i);
    if (p.n > this.each) order.sort((a, b) => d[b * F + 6] - d[a * F + 6]);
    for (let k = 0; k < Math.min(p.n, this.each); k++) {
      const l = lamps.take(own);
      if (!l) return;
      const o = order[k] * F;
      l.pos.set(d[o] - origin.x, d[o + 1], d[o + 2] - origin.z);
      l.color.setRGB(d[o + 3], d[o + 4], d[o + 5]);
      l.power = d[o + 6];
      l.range = d[o + 7];
      l.hw = d[o + 8];
      l.hh = d[o + 9];
      l.nx = d[o + 10];
      l.nz = d[o + 11];
    }
  }
  private dark(key: string, p: Page) {
    if (!p.lit) return;
    p.lit = false;
    this.ctx.world.lamps.drop('decor:' + key);
  }
  drop(key: string) {
    const p = this.pages.get(key);
    if (!p) return;
    this.dark(key, p);
    p.n = 0;
    this.pages.delete(key);
    this.spare.push(p);
  }
  show(seen: readonly Seen[]) {
    this.stamp++;
    for (const s of seen) {
      const p = this.pages.get(s.key);
      if (p && s.dist < this.near + (p.lit ? 15 : 0)) p.stamp = this.stamp;
    }
    for (const [k, p] of this.pages) if (p.stamp !== this.stamp) this.dark(k, p);
    for (const [k, p] of this.pages) if (p.stamp === this.stamp) this.light(k, p);
  }
}
// ——— места ———
const m4 = new THREE.Matrix4(),
  q4 = new THREE.Quaternion(),
  p3 = new THREE.Vector3(),
  s3 = new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0);
/** Матрица по абсолютной точке: стоячий предмет, поворот вокруг вертикали. Общая, живёт до следующего вызова. */
export function place(ctx: Ctx, x: number, y: number, z: number, yaw: number, sx = 1, sy = 1, sz = 1) {
  return m4.compose(p3.set(x - ctx.origin.x, y, z - ctx.origin.z), q4.setFromAxisAngle(UP, yaw), s3.set(sx, sy, sz));
}
/** Точка на доме: x вдоль фасада, z вперёд от фасада. Абсолютные метры. */
export function onHouse(h: House, x: number, z: number, out: { x: number; z: number }) {
  const s = Math.sin(h.yaw),
    c = Math.cos(h.yaw),
    f = h.d / 2 + z;
  out.x = h.x + c * x + s * f;
  out.z = h.z - s * x + c * f;
  return out;
}
/** Своё случайное число 0..1 от зерна. */
export function chance(seed: number, n: number) {
  let t = Math.imul(seed ^ (n * 0x9e3779b1), 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  return ((t ^ (t >>> 13)) >>> 0) / 4294967296;
}
