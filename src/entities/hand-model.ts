// Модель руки: кисть и рукав из assets, а если их нет — простая рука из капсул с теми же костями.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { Arm } from './arm';
import { FINGERS, RADII, Skeleton, defaultJoints } from './skeleton';
import { ARM } from './wheel-grip';
import { vec, type V } from './maths';
/** Капсулы по суставам: сетка с весами «одна кость на точку». Точки кожи отдаются скелету. */
export function capsuleHand(s: Skeleton) {
  const pos: number[] = [],
    nor: number[] = [],
    idx: number[] = [],
    ski: number[] = [],
    names = ['wrist', ...FINGERS.flatMap(f => [1, 2, 3].map(i => f + i))],
    v = vec(),
    q = new THREE.Quaternion(),
    up = vec(0, 1, 0);
  const cap = (a: V, b: V, r: number, bone: number, flat = 1) => {
    const g = new THREE.CapsuleGeometry(r, a.distanceTo(b), 4, 10),
      p = g.attributes.position,
      n = g.attributes.normal,
      base = pos.length / 3,
      mid = a.clone().add(b).multiplyScalar(0.5),
      own: number[] = [];
    q.setFromUnitVectors(up, b.clone().sub(a).normalize());
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyQuaternion(q);
      v.y *= flat;
      v.add(mid);
      pos.push(v.x, v.y, v.z);
      own.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyQuaternion(q);
      nor.push(v.x, v.y, v.z);
      ski.push(bone, 0, 0, 0);
    }
    for (let i = 0; i < g.index!.count; i++) idx.push(base + g.index!.getX(i));
    return own;
  };
  const palm: number[] = [];
  s.joints.forEach((J, f) => {
    if (f) palm.push(...cap(vec(J[0].x * 0.45, -0.001, -0.006), J[0].clone().add(vec(0, -0.002, 0)), 0.0125, 0));
    else palm.push(...cap(J[0], J[0].clone().lerp(J[1], 0.4).add(vec(0.006, -0.003, 0)), 0.0135, 0));
    for (let i = 0; i < 3; i++) {
      const own = cap(J[i], J[i + 1].clone().lerp(J[i], i === 2 ? 0.3 : 0), RADII[f][i + 1] * 1.04, 1 + f * 3 + i);
      s.skin[f][i] = Float32Array.from(own);
    }
  });
  s.palm = Float32Array.from(palm);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(ski, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(ski.map((_, i) => (i % 4 ? 0 : 1)), 4));
  g.setIndex(idx);
  return { geometry: g, names };
}

interface Bone {
  bone: THREE.Bone;
  /** Мировая матрица кости в исходной позе (пространство кисти). */
  bind: THREE.Matrix4;
}
/** Кости разложены плоско под корнем руки: матрицы пишем сами, без иерархии. */
function flat(root: THREE.Object3D, model: THREE.Object3D) {
  const bones = new Map<string, Bone>(),
    meshes: THREE.SkinnedMesh[] = [];
  model.traverse(o => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh);
  });
  for (const m of meshes) {
    m.skeleton.bones.forEach((b, i) => {
      if (!bones.has(b.name)) bones.set(b.name, { bone: b, bind: m.skeleton.boneInverses[i].clone().invert() });
    });
    m.frustumCulled = false;
    m.position.set(0, 0, 0);
    m.quaternion.identity();
    m.scale.setScalar(1);
    root.add(m);
  }
  for (const { bone } of bones.values()) {
    root.add(bone);
    bone.matrixAutoUpdate = false;
  }
  return { bones, meshes };
}
const I = new THREE.Matrix4(),
  M = new THREE.Matrix4(),
  H = new THREE.Matrix4(),
  ONE = vec(1, 1, 1),
  FLIP = new THREE.Matrix4().makeScale(-1, 1, 1),
  Q = new THREE.Quaternion(),
  A = vec(),
  B = vec();
/** Скелет по модели: суставы — из костей, кончики — по длинам донора. */
export function readSkeleton(ctx: Ctx) {
  const J = defaultJoints();
  if (!ctx.assets.has('handR')) {
    const s = new Skeleton(J);
    return { skel: s, capsules: capsuleHand(s) };
  }
  const { bones, meshes } = flat(new THREE.Group(), ctx.assets.model('handR'));
  FINGERS.forEach((n, f) => {
    const tip = J[f][3].clone().sub(J[f][2]);
    for (let i = 0; i < 3; i++) {
      const b = bones.get(n + (i + 1));
      if (b) J[f][i].setFromMatrixPosition(b.bind);
    }
    J[f][3].copy(J[f][2]).add(tip);
  });
  const s = new Skeleton(J);
  for (const m of meshes) s.readSkin(m, I);
  return { skel: s, capsules: null };
}
export class HandModel {
  root = new THREE.Group();
  meshes: THREE.SkinnedMesh[] = [];
  private bones = new Map<string, Bone>();
  private digits: (Bone | undefined)[] = [];
  private watch: THREE.Object3D | null = null;
  constructor(
    ctx: Ctx,
    readonly side: 1 | -1,
    capsules: { geometry: THREE.BufferGeometry; names: string[] } | null,
    mid: number,
  ) {
    const { root } = this;
    root.name = side > 0 ? 'handRight' : 'handLeft';
    // левая рука — отражение: three сам меняет обход граней при отрицательном определителе
    if (side < 0) {
      root.scale.x = -1;
      root.position.x = mid;
    }
    const add = (m: THREE.Object3D) => {
      const f = flat(root, m);
      for (const [k, b] of f.bones) this.bones.set(k, b);
      this.meshes.push(...f.meshes);
    };
    if (capsules) {
      const bones = capsules.names.map(n => {
          const b = new THREE.Bone();
          b.name = n;
          return b;
        }),
        m = new THREE.SkinnedMesh(capsules.geometry, ctx.mats.get('skin')),
        g = new THREE.Group();
      g.add(m, ...bones);
      m.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), I);
      add(g);
    } else add(ctx.assets.model('handR'));
    if (ctx.assets.has('sleeve')) add(ctx.assets.model('sleeve'));
    else
      for (const [n, z0, len, r0, r1] of [
        ['fore', 0.04, ARM.fore, 0.043, 0.055],
        ['upper', 0, ARM.upper + 0.09, 0.056, 0.07],
      ] as [string, number, number, number, number][]) {
        const b = new THREE.Bone(),
          g = new THREE.CylinderGeometry(r1, r0, len - z0, 14).rotateX(Math.PI / 2).translate(0, 0, (len + z0) / 2 + (n === 'upper' ? ARM.fore : 0));
        b.name = n;
        b.matrixAutoUpdate = false;
        const m = new THREE.Mesh(g, ctx.mats.get('sleeve'));
        m.frustumCulled = false;
        b.userData.mover = true;
        b.add(m);
        root.add(b);
        this.bones.set(n, { bone: b, bind: new THREE.Matrix4() });
      }
    if (side < 0 && ctx.assets.has('watch')) {
      this.watch = ctx.assets.model('watch');
      this.watch.matrixAutoUpdate = false;
      this.watch.userData.mover = true;
      root.add(this.watch);
    }
    for (const n of FINGERS) for (let i = 1; i < 4; i++) this.digits.push(this.bones.get(n + i));
  }
  /** Сетки склеены с салоном, поэтому рука прячется сжатием костей. */
  show(on: boolean) {
    const k = on ? 1 : 1e-4;
    this.root.scale.set(this.side * k, k, k);
  }
  private put(b: Bone | undefined, m: THREE.Matrix4) {
    if (b) b.bone.matrix.multiplyMatrices(m, b.bind);
  }
  /** Перенести расчёт руки на кости. */
  apply(a: Arm) {
    const { bones, digits } = this;
    H.compose(a.cur.p, a.cur.q, ONE);
    this.put(bones.get('wrist'), H);
    for (let i = 0; i < 15; i++) this.put(digits[i], M.multiplyMatrices(H, a.skel.m[(i / 3) | 0][i % 3]));
    // предплечье: запястье в нуле, +z к локтю
    M.compose(a.cur.p, a.fore, ONE);
    this.put(bones.get('arm'), M);
    this.put(bones.get('fore'), M);
    if (this.watch) this.watch.matrix.multiplyMatrices(M, FLIP);
    // плечо: в исходной позе локоть стоит на z = длина предплечья
    A.set(0, 0, 1).applyQuaternion(a.fore);
    B.copy(a.shoulder).sub(a.elbow).normalize();
    Q.setFromUnitVectors(A, B).multiply(a.fore);
    A.set(0, 0, -ARM.fore).applyQuaternion(Q).add(a.elbow);
    M.compose(A, Q, ONE);
    this.put(bones.get('upper'), M);
  }
}
