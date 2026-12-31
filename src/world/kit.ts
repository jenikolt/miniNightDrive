// Детали домов: коробки, двускатная крыша, модели из city.glb как запасы (по одному на материал), простые замены на случай, если модели нет.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Ctx, MatName } from '../core/types';
import { Pool, type PoolOptions, type Seen } from '../core/pool';
/** Коробка: низ y=0, без задней грани (она у стены). */
export function box(faces = 'xXyYZ') {
  const F: Record<string, [number[], number[][]]> = {
      Z: [
        [0, 0, 1],
        [
          [-0.5, 0, 0.5],
          [0.5, 0, 0.5],
          [0.5, 1, 0.5],
          [-0.5, 1, 0.5],
        ],
      ],
      z: [
        [0, 0, -1],
        [
          [0.5, 0, -0.5],
          [-0.5, 0, -0.5],
          [-0.5, 1, -0.5],
          [0.5, 1, -0.5],
        ],
      ],
      X: [
        [1, 0, 0],
        [
          [0.5, 0, 0.5],
          [0.5, 0, -0.5],
          [0.5, 1, -0.5],
          [0.5, 1, 0.5],
        ],
      ],
      x: [
        [-1, 0, 0],
        [
          [-0.5, 0, -0.5],
          [-0.5, 0, 0.5],
          [-0.5, 1, 0.5],
          [-0.5, 1, -0.5],
        ],
      ],
      Y: [
        [0, 1, 0],
        [
          [-0.5, 1, 0.5],
          [0.5, 1, 0.5],
          [0.5, 1, -0.5],
          [-0.5, 1, -0.5],
        ],
      ],
      y: [
        [0, -1, 0],
        [
          [-0.5, 0, -0.5],
          [0.5, 0, -0.5],
          [0.5, 0, 0.5],
          [-0.5, 0, 0.5],
        ],
      ],
    },
    p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    ix: number[] = [];
  for (const f of faces) {
    const b = p.length / 3;
    for (const q of F[f][1]) {
      p.push(...q);
      n.push(...F[f][0]);
    }
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return geo(p, n, uv, ix);
}
function geo(p: number[], n: number[], uv: number[], ix: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  return g;
}
/** Плоскость фасада: низ y=0, лицом +z. */
export const front = () => box('Z').translate(0, 0, -0.5);
/** Двускатная крыша: конёк вдоль x на высоте 1, скаты к улице и во двор, фронтоны по бокам. */
export function gable() {
  const s = Math.SQRT1_2;
  return geo(
    [
      -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0, -0.5, 1, 0, 0.5, 0, -0.5, -0.5, 0, -0.5, -0.5, 1, 0, 0.5, 1, 0, 0.5, 0, 0.5, 0.5, 0, -0.5, 0.5,
      1, 0, -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, 0, -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5,
    ],
    [
      0,
      s,
      s,
      0,
      s,
      s,
      0,
      s,
      s,
      0,
      s,
      s,
      0,
      s,
      -s,
      0,
      s,
      -s,
      0,
      s,
      -s,
      0,
      s,
      -s,
      1,
      0,
      0,
      1,
      0,
      0,
      1,
      0,
      0,
      -1,
      0,
      0,
      -1,
      0,
      0,
      -1,
      0,
      0,
      0,
      -1,
      0,
      0,
      -1,
      0,
      0,
      -1,
      0,
      0,
      -1,
      0,
    ],
    [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 0.5, 1, 0, 0, 1, 0, 0.5, 1, 0, 0, 1, 0, 1, 1, 0, 1],
    [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 14, 16, 17],
  );
}
/** Коробки [x, y, z, w, h, d] одной сеткой: простые дальние замены моделей. */
export function boxes(list: number[][], faces = 'xXyYZz') {
  return mergeGeometries(list.map(([x, y, z, w, h, d]) => box(faces).scale(w, h, d).translate(x, y, z)))!;
}
export function lowTank() {
  const c = new THREE.CylinderGeometry(1.45, 1.45, 3, 10, 1, true).translate(0, 3.3, 0),
    r = new THREE.ConeGeometry(1.53, 1.2, 10, 1, true).translate(0, 5.4, 0),
    legs = boxes(
      [
        [-1, 0, -1, 0.14, 1.9, 0.14],
        [1, 0, -1, 0.14, 1.9, 0.14],
        [-1, 0, 1, 0.14, 1.9, 0.14],
        [1, 0, 1, 0.14, 1.9, 0.14],
        [0, 1.75, 0, 2.6, 0.1, 2.6],
      ],
      'xXZz',
    );
  return mergeGeometries([c, r, legs])!;
}
/** Повторы с цветом экземпляра: атрибут instanceColor подключается к InstancedMesh. */
export function tinted(g: THREE.BufferGeometry, m: THREE.Material, o: PoolOptions) {
  const p = new Pool(g, m, { ...o, attrs: { ...o.attrs, instanceColor: 3 } });
  p.mesh.instanceColor = p.mesh.geometry.getAttribute('instanceColor') as THREE.InstancedBufferAttribute;
  return p;
}
/** Модель целиком: по запасу на каждый материал. */
export class Kit {
  pools: Pool[] = [];
  ready: boolean;
  private colored: Pool[] = [];
  constructor(
    ctx: Ctx,
    name: string,
    o: PoolOptions,
    fallback?: { mat: MatName; geo: () => THREE.BufferGeometry },
    private tint: MatName[] = [],
  ) {
    this.ready = ctx.assets.has(name);
    const bins = new Map<THREE.Material, THREE.BufferGeometry[]>();
    if (this.ready) {
      const root = ctx.assets.model(name);
      root.updateMatrixWorld(true);
      root.traverse(q => {
        const m = q as THREE.Mesh;
        if (!m.isMesh) return;
        const g = new THREE.BufferGeometry();
        for (const [k, n] of [
          ['position', 3],
          ['normal', 3],
          ['uv', 2],
        ] as const) {
          const a = m.geometry.getAttribute(k),
            f = new Float32Array(m.geometry.getAttribute('position').count * n);
          if (a) for (let i = 0; i < a.count; i++) for (let j = 0; j < n; j++) f[i * n + j] = a.getComponent(i, j);
          g.setAttribute(k, new THREE.BufferAttribute(f, n));
        }
        g.setIndex(
          m.geometry.index ? Array.from(m.geometry.index.array) : Array.from({ length: g.getAttribute('position').count }, (_, i) => i),
        );
        g.applyMatrix4(m.matrixWorld);
        const mat = m.material as THREE.Material,
          l = bins.get(mat);
        l ? l.push(g) : bins.set(mat, [g]);
      });
    } else if (fallback) bins.set(ctx.mats.get(fallback.mat), [fallback.geo()]);
    for (const [mat, l] of bins) {
      const g = l.length > 1 ? mergeGeometries(l)! : l[0],
        c = this.tint.includes(mat.name as MatName),
        p = c ? tinted(g, mat, o) : new Pool(g, mat, o);
      if (c) this.colored.push(p);
      p.mesh.name = `world:${name}:${mat.name}`;
      this.pools.push(p);
      ctx.scene.add(p.mesh);
    }
  }
  get tris() {
    return this.pools.reduce((s, p) => s + p.mesh.geometry.index!.count / 3, 0);
  }
  get misses() {
    return this.pools.reduce((s, p) => s + p.misses, 0);
  }
  add(owner: string, m: THREE.Matrix4, c?: THREE.Color) {
    for (const p of this.pools) c && this.colored.includes(p) ? p.add(owner, m, c.r, c.g, c.b) : p.add(owner, m, 1, 1, 1);
  }
  drop(owner: string) {
    for (const p of this.pools) p.drop(owner);
  }
  show(seen: readonly Seen[]) {
    for (const p of this.pools) p.show(seen);
  }
  shift(dx: number, dz: number) {
    for (const p of this.pools) p.shift(dx, dz);
  }
}
