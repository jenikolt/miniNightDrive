// Плоские куски неправильной формы (перекрёстки, углы тротуара, дворы): одна сетка с постоянным запасом одинаковых мест.
// Место принадлежит владельцу (узлу или кварталу); рисуются только видимые — для этого собирается список треугольников.
import * as THREE from 'three';
import type { Seen } from '../core/pool';
export class Patch {
  mesh: THREE.Mesh;
  misses = 0;
  /** Сколько вершин и индексов уже положено в открытое место. */
  private nv = 0;
  private ni = 0;
  private slot = -1;
  private pos: THREE.BufferAttribute;
  private nor: THREE.BufferAttribute;
  private uv: THREE.BufferAttribute;
  private road: THREE.BufferAttribute;
  private idx: THREE.BufferAttribute;
  /** Вид и размеры участка для шейдера земли: aRoad.x, y, w следующих вершин. */
  private kind = 0;
  private wide = 0;
  private deep = 0;
  private tris: Uint32Array;
  private count: Uint16Array;
  private owned = new Map<string, number>();
  private free: number[] = [];
  private seen: readonly Seen[] = [];
  constructor(
    material: THREE.Material,
    private max: number,
    private V: number,
    private I: number,
    private range = Infinity,
  ) {
    const g = new THREE.BufferGeometry(),
      n = max * V;
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    this.uv = new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    this.idx = new THREE.BufferAttribute(new Uint32Array(max * I), 1).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    this.tris = new Uint32Array(max * I);
    this.count = new Uint16Array(max);
    const road = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) road[i * 4 + 2] = 3;
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nor);
    g.setAttribute('uv', this.uv);
    this.road = new THREE.BufferAttribute(road, 4).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    g.setAttribute('aRoad', this.road);
    g.setAttribute('aEnds', new THREE.BufferAttribute(new Int8Array(n * 4), 4));
    g.setAttribute('aTan', new THREE.BufferAttribute(new Int8Array(n * 4), 4));
    g.setIndex(this.idx);
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    for (let i = max - 1; i >= 0; i--) this.free.push(i);
  }
  get used() {
    return this.max - this.free.length;
  }
  has(owner: string) {
    return this.owned.has(owner);
  }
  tag(kind: number, wide = 0, deep = 0) {
    this.kind = kind;
    this.wide = wide;
    this.deep = deep;
  }
  open(owner: string) {
    this.drop(owner);
    this.tag(0);
    const s = this.free.pop();
    this.nv = this.ni = 0;
    this.slot = s ?? -1;
    if (s === undefined) this.misses++;
    else this.owned.set(owner, s);
  }
  /** Вершина открытого места; номер внутри места. */
  v(x: number, y: number, z: number, nx = 0, ny = 1, nz = 0, u = x / 4, v = z / 4) {
    const i = this.slot * this.V + this.nv;
    if (this.slot < 0 || this.nv >= this.V) return this.slot < 0 ? 0 : (this.misses++, 0);
    this.pos.setXYZ(i, x, y, z);
    this.nor.setXYZ(i, nx, ny, nz);
    this.uv.setXY(i, u, v);
    this.road.setXYZW(i, this.kind, this.wide, 3, this.deep);
    return this.nv++;
  }
  t(a: number, b: number, c: number) {
    if (this.slot < 0) return;
    if (this.ni + 3 > this.I) {
      this.misses++;
      return;
    }
    const o = this.slot * this.V,
      i = this.slot * this.I + this.ni;
    this.tris[i] = o + a;
    this.tris[i + 1] = o + b;
    this.tris[i + 2] = o + c;
    this.ni += 3;
  }
  /** Четырёхугольник a → b → c → d против часовой, если смотреть на лицо; нормаль считается сама. */
  quad(a: number[], b: number[], c: number[], d: number[]) {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = d[0] - a[0],
      vy = d[1] - a[1],
      vz = d[2] - a[2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-6) return;
    nx /= l;
    ny /= l;
    nz /= l;
    const i = this.v(a[0], a[1], a[2], nx, ny, nz);
    this.v(b[0], b[1], b[2], nx, ny, nz);
    this.v(c[0], c[1], c[2], nx, ny, nz);
    this.v(d[0], d[1], d[2], nx, ny, nz);
    this.t(i, i + 1, i + 2);
    this.t(i, i + 2, i + 3);
  }
  close() {
    if (this.slot < 0) return;
    this.count[this.slot] = this.ni;
    for (const a of [this.pos, this.nor, this.uv, this.road]) {
      a.addUpdateRange(this.slot * this.V * a.itemSize, this.V * a.itemSize);
      a.needsUpdate = true;
    }
    this.slot = -1;
  }
  drop(owner: string) {
    const s = this.owned.get(owner);
    if (s === undefined) return;
    this.owned.delete(owner);
    this.free.push(s);
  }
  shift(dx: number, dz: number) {
    const p = this.pos.array as Float32Array;
    for (const s of this.owned.values())
      for (let i = s * this.V * 3, e = i + this.V * 3; i < e; i += 3) {
        p[i] -= dx;
        p[i + 2] -= dz;
      }
    this.pos.clearUpdateRanges();
    this.pos.addUpdateRange(0, p.length); // всё: новые куски этого же кадра добавят свои диапазоны
    this.pos.needsUpdate = true;
  }
  show(seen: readonly Seen[]) {
    this.seen = seen;
    let n = 0;
    const out = this.idx.array as Uint32Array;
    for (const { key, dist } of this.seen) {
      if (dist > this.range) continue;
      const s = this.owned.get(key);
      if (s === undefined) continue;
      for (let i = s * this.I, e = i + this.count[s]; i < e; i++) out[n++] = this.tris[i];
    }
    this.idx.clearUpdateRanges();
    this.idx.addUpdateRange(0, n);
    this.idx.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, n);
    this.mesh.visible = n > 0;
  }
}
