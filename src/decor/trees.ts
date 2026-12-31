// Деревья: круглая крона, хвойное, плакучее, голое. Ствол и листва — одна сетка и один материал: вид дерева стоит одного вызова на дальность.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Ctx } from '../core/types';
import { Pool } from '../core/pool';
import { rng } from '../core/anim';
import { leafUv, type Cell } from './leaves';
type V3 = THREE.Vector3;
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  UP = v(0, 1, 0);
/** v предмета → модель и рисунок листвы. */
export const TREES: { name: string; cell: Cell; tall: number }[] = [
  { name: 'treeBare', cell: 'bare', tall: 7 },
  { name: 'treeRound', cell: 'round', tall: 7.5 },
  { name: 'treePine', cell: 'pine', tall: 8 },
  { name: 'treeWillow', cell: 'willow', tall: 6.5 },
];
class Wood {
  p: number[] = [];
  n: number[] = [];
  uv: number[] = [];
  leaf: number[] = [];
  private tri(a: V3, b: V3, c: V3, na: V3, nb: V3, nc: V3) {
    for (const q of [a, b, c]) this.p.push(q.x, q.y, q.z);
    for (const q of [na, nb, nc]) this.n.push(q.x, q.y, q.z);
  }
  /** Сучок: усечённый конус из n граней. */
  limb(a: V3, b: V3, r0: number, r1: number, n: number) {
    const d = b.clone().sub(a).normalize(),
      s = v().crossVectors(d, Math.abs(d.y) > 0.9 ? v(1, 0, 0) : UP).normalize(),
      t = v().crossVectors(d, s);
    for (let i = 0; i < n; i++) {
      const dir = (k: number) => s.clone().multiplyScalar(Math.cos((k / n) * Math.PI * 2)).addScaledVector(t, Math.sin((k / n) * Math.PI * 2)),
        e = dir(i),
        f = dir(i + 1),
        A = a.clone().addScaledVector(e, r0),
        B = a.clone().addScaledVector(f, r0),
        C = b.clone().addScaledVector(f, r1),
        D = b.clone().addScaledVector(e, r1);
      this.tri(A, B, C, e, f, f);
      this.tri(A, C, D, e, f, e);
      for (let k = 0; k < 6; k++) this.uv.push(0, 0), this.leaf.push(0, 1, 0);
    }
  }
  /** Карточка ветки: растёт из at вдоль dir, ширина w поперёк; mid — середина кроны, от неё нормали. */
  card(cell: Cell, at: V3, dir: V3, side: V3, l: number, w: number, mid: V3, ao: number, sway: number) {
    const s = side.clone().addScaledVector(dir, -side.dot(dir)).normalize().multiplyScalar(w / 2),
      e = at.clone().addScaledVector(dir, l),
      q = [at.clone().sub(s), at.clone().add(s), e.clone().add(s), e.clone().sub(s)],
      n = q.map(k => k.clone().sub(mid).normalize()),
      t = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => leafUv(cell, a, b));
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) {
      this.tri(q[a], q[b], q[c], n[a], n[b], n[c]);
      for (const k of [a, b, c]) this.uv.push(...t[k]), this.leaf.push(1, k > 1 ? Math.min(1, ao * 1.25) : ao * 0.7, sway * (k > 1 ? 1 : 0.5));
    }
  }
  done() {
    const g = new THREE.BufferGeometry();
    for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.uv, 2], ['aLeaf', this.leaf, 3]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    return g;
  }
}
/** Дерево из кода. Работает, пока модели нет; lo — дальнее с тем же силуэтом. */
function grow(cell: Cell, lo: boolean) {
  const w = new Wood(),
    r = rng(40 + cell.length * 7),
    any = () => v(r() - 0.5, r() - 0.5, r() - 0.5).normalize(),
    ring = (i: number, n: number, y: number) => {
      const a = (i / n) * Math.PI * 2 + r() * 0.8;
      return v(Math.cos(a), y, Math.sin(a)).normalize();
    },
    k = lo ? 3 : 6;
  if (cell === 'pine') {
    w.limb(v(), v(0.1, 7.6, 0), 0.15, 0.03, k);
    const tiers = lo ? 5 : 11;
    for (let j = 0; j < tiers; j++) {
      const q = j / (tiers - 1),
        y = 2.4 + q * 4.6,
        R = 1.9 * (1 - q) + 0.45,
        n = lo ? 4 : 8 - Math.round(q * 4);
      for (let i = 0; i < n; i++) {
        const d = ring(i, n, -0.1 + 0.35 * q),
          at = v(0.013 * y, y + r() * 0.25, 0);
        w.card(cell, at, d, v(-d.z, 0.35 * (r() - 0.5), d.x), R * (0.85 + 0.3 * r()), R * (lo ? 1.5 : 0.95), v(0, y - 1.2, 0), 0.55 + 0.4 * q, 0.03);
      }
    }
    w.card(cell, v(0.09, 6.9, 0), UP, v(1, 0, 0), 1.3, 0.7, v(0, 5, 0), 1, 0.05);
    return w.done();
  }
  if (cell === 'willow') {
    const top = v(0.25, 2.9, 0.1);
    w.limb(v(), top, 0.22, 0.15, k);
    const n = lo ? 5 : 8;
    for (let i = 0; i < n; i++) {
      const d = ring(i, n, 1.1 + 0.8 * r()),
        a = top.clone().addScaledVector(d, 2.0 + 0.8 * r()),
        out = v(d.x, 0, d.z).normalize(),
        b = a.clone().addScaledVector(out, 1.1).add(v(0, 0.35, 0));
      if (!lo) w.limb(top, a, 0.09, 0.05, 3), w.limb(a, b, 0.05, 0.02, 3);
      const strands = lo ? 2 : 7;
      for (let j = 0; j < strands; j++) {
        const q = lo ? 0.35 + j * 0.6 : j / (strands - 1),
          at = a.clone().lerp(b, q * 1.15 - 0.15).add(v((r() - 0.5) * 1.2, 0.1, (r() - 0.5) * 1.2)),
          l = Math.min(at.y - 1.3, 2.3 + 1.6 * r());
        w.card(cell, at, v(out.x * 0.1 + (r() - 0.5) * 0.08, -1, out.z * 0.1).normalize(), any(), l, lo ? 2.1 : 1.15, v(0, 3.2, 0), 0.6 + 0.4 * q, 0.09);
      }
    }
    return w.done();
  }
  // круглая и голая: ствол, сучья, пучки веток на концах
  const bare = cell === 'bare',
    fork = v(0.05, 2.5, 0.03);
  w.limb(v(), fork, bare ? 0.15 : 0.13, 0.1, k);
  const mid = v(0, 4.9, 0),
    ends: V3[] = [],
    n = lo ? 4 : 6;
  for (let i = 0; i < n; i++) {
    const d = i ? ring(i, n - 1, 0.9 + 0.9 * r()) : v(0.05, 1, 0),
      a = fork.clone().addScaledVector(d, 1.5 + 0.6 * r());
    if (!lo || i < 3) w.limb(fork, a, 0.075, 0.045, 3);
    ends.push(a);
    const m = lo ? 1 : 3;
    for (let j = 0; j < m; j++) {
      const e = d.clone().addScaledVector(any(), 0.75).normalize();
      if (e.y < 0.05) e.y = 0.1;
      const b = a.clone().addScaledVector(e, 1.0 + 0.7 * r());
      if (!lo) w.limb(a, b, 0.04, 0.015, 3);
      ends.push(b);
    }
  }
  for (const e of ends) {
    const m = lo ? 2 : bare ? 3 : 5;
    for (let j = 0; j < m; j++) {
      const d = e.clone().sub(mid).normalize().multiplyScalar(0.8).add(any()).normalize();
      if (bare) d.y = Math.abs(d.y) + 0.2;
      d.normalize();
      const l = (lo ? 2.3 : 1.55) * (0.8 + 0.4 * r()),
        at = e.clone().addScaledVector(d, -l * 0.35),
        out = at.clone().addScaledVector(d, l * 0.6).sub(mid);
      w.card(cell, at, d, any(), l, l * 0.95, mid.clone().add(v(0, -0.5, 0)), Math.min(1, 0.4 + 0.24 * out.length()), 0.05);
    }
  }
  return w.done();
}
/** Модель из city.glb: кора и карточки листвы сводятся в одну сетку с теми же атрибутами. */
function carved(root: THREE.Object3D, cell: Cell) {
  const p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    leaf: number[] = [],
    q = v();
  root.updateMatrixWorld(true);
  let R = 0.1;
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry,
      is = /foliage/.test((m.material as THREE.Material).name),
      { position: P, normal: K, uv: T } = g.attributes,
      nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < P.count; i++) {
      q.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
      p.push(q.x, q.y, q.z);
      const y = q.y,
        far = Math.hypot(q.x, q.z);
      q.fromBufferAttribute(K, i).applyMatrix3(nm).normalize();
      n.push(q.x, q.y, q.z);
      if (is) {
        const tip = T.getY(i);
        R = Math.max(R, far);
        uv.push(...leafUv(cell, T.getX(i), tip));
        leaf.push(1, far + tip * 0.5 + y * 0.05, (cell === 'willow' ? 0.09 : 0.05) * (0.4 + tip * 0.6));
      } else uv.push(0, 0), leaf.push(0, 1, 0);
    }
  });
  for (let i = 0; i < leaf.length; i += 3) if (leaf[i] > 0.5) leaf[i + 1] = Math.min(1, 0.4 + (0.6 * leaf[i + 1]) / (R + 0.6));
  const g = new THREE.BufferGeometry();
  for (const [k, a, c] of [['position', p, 3], ['normal', n, 3], ['uv', uv, 2], ['aLeaf', leaf, 3]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(a, c));
  return g;
}
export class TreePool {
  pools: Pool[] = [];
  constructor(ctx: Ctx, mat: THREE.Material, t: (typeof TREES)[number], max: number, cut: number, range: number) {
    // свет считается в вершинах: одинаковые точки обязательно общие
    const geo = [false, true].map(lo => {
        const name = t.name + (lo ? 'Lo' : ''),
          g = mergeVertices(ctx.assets.has(name) ? carved(ctx.assets.model(name), t.cell) : grow(t.cell, lo), 1e-4);
        g.name = name;
        return g;
      }),
      put = (g: THREE.BufferGeometry, from: number, to: number, tag = '') => {
        const p = new Pool(g, mat, { max, range: to, from, attrs: { instanceColor: 3 } });
        p.mesh.instanceColor = p.mesh.geometry.getAttribute('instanceColor') as THREE.InstancedBufferAttribute;
        p.mesh.name = 'decor:' + g.name + tag;
        p.mesh.userData.noMirror = true;
        ctx.scene.add(p.mesh);
        this.pools.push(p);
        return p;
      };
    put(geo[0], 0, cut);
    put(geo[1], cut + 1e-3, range);
    // мокрая дорога на компьютере отражает кроны размытыми мазками: хватает простых и близких
    if (ctx.quality.rich) put(geo[1], 0, 45, ':road').mesh.layers.set(1);
  }
  add(key: string, m: THREE.Matrix4, c: THREE.Color) {
    for (const p of this.pools) p.add(key, m, c.r, c.g, c.b);
  }
}
