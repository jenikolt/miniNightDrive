// Салон — по одному вызову отрисовки на материал. Неподвижное склеено; материалы, у которых есть и подвижные детали,
// собраны в сетку с костями: кость — сам узел модели (рычаг, стрелка, ручка), вес у точки один. Руки входят сюда же со своими костями.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
/** movers — узлы, которые двигает код. keep — эти сетки остаются как есть (зеркало). */
export function weld(root: THREE.Group, movers: THREE.Object3D[], keep: (m: THREE.Mesh) => boolean) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(),
    index = new Map<THREE.Object3D, number>([[root, 0]]),
    inverse = [new THREE.Matrix4()],
    bone = (o: THREE.Object3D, i: THREE.Matrix4) => {
      if (!index.has(o)) {
        index.set(o, index.size);
        inverse.push(i);
      }
      return index.get(o)!;
    },
    bins = new Map<THREE.Material, { geo: THREE.BufferGeometry[]; moves: boolean }>(),
    dead: THREE.Mesh[] = [];
  for (const o of movers) bone(o, new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld).invert());
  root.traverse(o => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh || Array.isArray(m.material) || m.material.transparent || keep(m)) return;
    const src = m.geometry,
      n = src.attributes.position.count,
      g = new THREE.BufferGeometry(),
      ix = new Uint16Array(n * 4),
      w = new Float32Array(n * 4);
    for (const [k, size] of [
      ['position', 3],
      ['normal', 3],
      ['uv', 2],
    ] as const) {
      const a = src.attributes[k],
        f = new Float32Array(n * size);
      if (a) for (let i = 0; i < n; i++) for (let j = 0; j < size; j++) f[i * size + j] = a.getComponent(i, j);
      g.setAttribute(k, new THREE.BufferAttribute(f, size));
    }
    const order = src.index ? Array.from(src.index.array) : Array.from({ length: n }, (_, i) => i);
    let moves = true;
    if (m.isSkinnedMesh) {
      const { bones, boneInverses } = m.skeleton,
        to = bones.map((b, i) => bone(b, boneInverses[i])),
        { skinIndex: si, skinWeight: sw } = src.attributes;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < 4; j++) {
          ix[i * 4 + j] = to[si.getComponent(i, j)];
          w[i * 4 + j] = sw.getComponent(i, j);
        }
      // левая рука — отражение: обход граней обратный
      if (m.matrixWorld.determinant() < 0)
        for (let i = 0; i < order.length; i += 3) {
          const q = order[i];
          order[i] = order[i + 1];
          order[i + 1] = q;
        }
    } else {
      let own: THREE.Object3D = m;
      while (!index.has(own)) own = own.parent!;
      const k = index.get(own)!;
      moves = k > 0;
      for (let i = 0; i < n; i++) {
        ix[i * 4] = k;
        w[i * 4] = 1;
      }
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(ix, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4));
    g.setIndex(order);
    const b = bins.get(m.material) ?? { geo: [], moves: false };
    b.geo.push(g);
    b.moves ||= moves;
    bins.set(m.material, b);
    dead.push(m);
  });
  sides(root);
  const skeleton = new THREE.Skeleton([...index.keys()] as THREE.Bone[], inverse);
  for (const m of dead) {
    // сетка-узел остаётся костью, но сама не рисуется
    if (index.has(m) || m.children.length) m.layers.disableAll();
    else m.removeFromParent();
  }
  for (const [mat, b] of bins) {
    if (!b.moves) for (const g of b.geo) g.deleteAttribute('skinIndex').deleteAttribute('skinWeight');
    const g = mergeGeometries(b.geo);
    if (!g) throw new Error('Не склеилось: ' + mat.name);
    let m: THREE.Mesh;
    if (b.moves) {
      const s = new THREE.SkinnedMesh(g, mat);
      s.bind(skeleton, new THREE.Matrix4());
      s.frustumCulled = false;
      m = s;
    } else m = new THREE.Mesh(g, mat);
    m.name = 'cabin:' + mat.name;
    root.add(m);
  }
}
/** Боковые стёкла неподвижны и никогда не перекрывают друг друга: одна сетка. Лобовое отдельно, у него свой порядок. */
function sides(root: THREE.Group) {
  const l = pane(root, 'glassLeft'),
    r = pane(root, 'glassRight');
  if (!l || !r || l.material !== r.material) return;
  const g = mergeGeometries([l, r].map(m => m.geometry.clone().applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(m.matrixWorld))));
  if (!g) return;
  const m = new THREE.Mesh(g, l.material);
  m.name = 'cabin:glassSides';
  m.renderOrder = l.renderOrder;
  l.removeFromParent();
  r.removeFromParent();
  root.add(m);
}
function pane(root: THREE.Object3D, name: string) {
  let out: THREE.Mesh | null = null;
  root.getObjectByName(name)?.traverse(o => {
    if ((o as THREE.Mesh).isMesh) out = o as THREE.Mesh;
  });
  return out as THREE.Mesh | null;
}
