// Вещи хозяина машины: оберег «за безопасность в пути» на зеркале, две кассеты и талон стоянки на панели, банка кофе у рычага.
// Дорогу и руки не закрывают: на панели только плоское и правее руля, банка стоит под магнитолой.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CABIN } from '../core/layout';
import type { Ctx } from '../core/types';
/** Места в signs_cabin.webp, точки 512: x, y, ширина, высота. Рисует tools/textures/signs_cabin.py. */
type R = readonly [number, number, number, number];
const FACE: R = [0, 0, 128, 208],
  BACK: R = [128, 0, 128, 208],
  TAPE_A: R = [256, 0, 256, 128],
  TAPE_B: R = [256, 128, 256, 128],
  TICKET: R = [0, 208, 144, 304],
  CAN: R = [144, 256, 368, 256],
  paint = (i: number): R => [150 + i * 28, 216, 16, 32],
  [BLACK, METAL, CORD, SMOKE] = [0, 1, 2, 3].map(paint),
  RED: R = [6, 6, 24, 20];
/** Перенести развёртку 0..1 в место атласа. */
function cut(g: THREE.BufferGeometry, r: R) {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (r[0] + uv.getX(i) * r[2]) / 512, 1 - (r[1] + (1 - uv.getY(i)) * r[3]) / 512);
  return g;
}
/** Коробка: у каждой грани своё место. Порядок граней three: +x −x +y −y +z −z. */
function box(w: number, h: number, d: number, faces: R[]) {
  const g = new THREE.BoxGeometry(w, h, d),
    uv = g.attributes.uv as THREE.BufferAttribute;
  for (let f = 0; f < 6; f++) {
    const r = faces[f];
    for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, (r[0] + uv.getX(i) * r[2]) / 512, 1 - (r[1] + (1 - uv.getY(i)) * r[3]) / 512);
  }
  g.clearGroups();
  return g;
}
const join = (l: THREE.BufferGeometry[]) => mergeGeometries(l.map(g => (g.index ? g.toNonIndexed() : g)))!;
/** Кассета плашмя: наклейка сверху. */
function tape(label: R) {
  return join([
    box(0.1, 0.009, 0.064, [SMOKE, SMOKE, SMOKE, SMOKE, SMOKE, SMOKE]),
    box(0.09, 0.0006, 0.045, [SMOKE, SMOKE, label, SMOKE, SMOKE, SMOKE]).translate(0, 0.0048, -0.004),
    box(0.062, 0.003, 0.012, [BLACK, BLACK, BLACK, BLACK, BLACK, BLACK]).translate(0, 0.0055, 0.026),
  ]).translate(0, 0.0045, 0);
}
function can() {
  const r = 0.0262,
    h = 0.104;
  return join([
    cut(new THREE.CylinderGeometry(r, r, h - 0.008, 28, 1, true), CAN).translate(0, h / 2, 0),
    cut(new THREE.CylinderGeometry(r * 0.9, r, 0.004, 28, 1, true), METAL).translate(0, h - 0.002, 0),
    cut(new THREE.CylinderGeometry(r, r * 0.92, 0.004, 28, 1, true), METAL).translate(0, 0.002, 0),
    cut(new THREE.CircleGeometry(r * 0.9, 28), METAL).rotateX(-Math.PI / 2).translate(0, h - 0.0015, 0),
    cut(new THREE.CircleGeometry(0.007, 12), BLACK).rotateX(-Math.PI / 2).translate(0, h - 0.0008, -0.012), // открыта
    cut(new THREE.TorusGeometry(0.0055, 0.0011, 5, 12), METAL).rotateX(-Math.PI / 2).translate(0, h, 0.004),
  ]);
}
/** Талон чуть загнулся от солнца. */
function ticket() {
  const g = cut(new THREE.PlaneGeometry(0.052, 0.11, 1, 8), TICKET),
    p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.09 * p.getY(i) ** 2 * 10 * (p.getY(i) > 0 ? 1 : 0.35));
  g.rotateX(-Math.PI / 2);
  g.computeVertexNormals();
  return g.toNonIndexed();
}
/** Оберег: плоский мешочек, начало — на петле. */
function charm() {
  const drop = 0.036,
    w = 0.034,
    h = 0.055,
    t = 0.009,
    top = -drop,
    l: THREE.BufferGeometry[] = [];
  // мешочек: скошенные плечи и пухлая середина
  const body = new THREE.BoxGeometry(w, h, t, 4, 5, 1),
    p = body.attributes.position as THREE.BufferAttribute,
    uv = body.attributes.uv as THREE.BufferAttribute,
    n = body.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / w + 0.5,
      v = p.getY(i) / h + 0.5,
      r = n.getZ(i) > 0.5 ? FACE : n.getZ(i) < -0.5 ? BACK : RED,
      q = r === RED ? 0.5 : n.getZ(i) < 0 ? 1 - u : u,
      puff = 0.35 + 0.65 * Math.sqrt(Math.max(0, Math.sin(Math.PI * u) * Math.sin(Math.PI * v)));
    uv.setXY(i, (r[0] + q * r[2]) / 512, 1 - (r[1] + (1 - v) * r[3]) / 512);
    p.setX(i, p.getX(i) * (v > 0.99 ? 0.6 : 1));
    p.setZ(i, p.getZ(i) * puff);
  }
  body.computeVertexNormals();
  l.push(body.translate(0, top - h / 2, 0));
  const cord = (a: THREE.Vector3Tuple, b: THREE.Vector3Tuple, r: number) => {
    const A = new THREE.Vector3(...a),
      B = new THREE.Vector3(...b),
      g = cut(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 5, 1, true), CORD);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
    return g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  };
  l.push(cord([0, 0, 0], [-0.0025, top, 0], 0.0008), cord([0, 0, 0], [0.0025, top, 0], 0.0008));
  // узел с двумя петлями и кончики шнура
  for (const s of [-1, 1]) {
    l.push(cut(new THREE.TorusGeometry(0.0042, 0.0011, 5, 10), CORD).translate(s * 0.0045, top - 0.004, t * 0.32));
    l.push(cord([s * 0.001, top - 0.005, t * 0.36], [s * 0.004, top - 0.019, t * 0.52], 0.0009));
  }
  l.push(cut(new THREE.SphereGeometry(0.0024, 7, 5), CORD).translate(0, top - 0.004, t * 0.36));
  return join(l);
}
export function createThings(ctx: Ctx) {
  const map = ctx.assets.texture('signs_cabin');
  if (!map) return { update() {} };
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;
  const mat = ctx.mats.get('paperTag').clone() as THREE.MeshStandardMaterial;
  mat.map = map;
  mat.color?.set(0xffffff);
  mat.roughness = 0.6;
  // полка панели y 0.97 (cabinShell), консоль 0.35
  const put = (g: THREE.BufferGeometry, x: number, y: number, z: number, yaw: number) => g.rotateY(yaw).translate(x, y, z),
    DASH = 0.973,
    still = new THREE.Mesh(
      join([
        put(tape(TAPE_A), 0.2, DASH, -0.665, -0.28),
        put(tape(TAPE_B).rotateZ(-0.05), 0.262, DASH + 0.0075, -0.7, 0.22),
        put(ticket(), 0.405, DASH + 0.001, -0.75, -0.42),
        put(can(), 0.055, 0.355, -0.365, 0.9),
      ]),
      mat,
    ),
    hang = new THREE.Group(),
    amulet = new THREE.Mesh(charm(), mat);
  still.name = 'decor:things';
  amulet.name = 'decor:charm';
  hang.position.set(CABIN.mirror.at[0], CABIN.mirror.at[1] - 0.034, CABIN.mirror.at[2] - 0.012);
  hang.add(amulet);
  ctx.cabin.add(still, hang);
  // маятник: вбок и вперёд-назад, вокруг шнура крутится медленно
  let a = 0,
    va = 0,
    b = 0,
    vb = 0,
    tw = 0,
    vt = 0;
  const K = 9.8 / 0.13;
  return {
    update(dt: number, t: number) {
      const { car, settings, env } = ctx,
        k = settings.steady ? 0.35 : 1,
        road = Math.min(1, car.speed / 12) * k,
        n = Math.max(1, Math.ceil(dt / 0.017)),
        h = dt / n;
      if (env.outside > 0.5) return;
      for (let i = 0; i < n; i++) {
        // ускорение влево отбрасывает оберег вправо, газ — назад
        va += (-K * Math.sin(a) + (car.lateral * 0.6 * k + road * 0.5 * Math.sin(t * 5.3) * Math.sin(t * 1.7)) / 0.13 - 1.5 * va) * h;
        vb += (-K * Math.sin(b) + (car.accel * 0.7 * k + road * 0.4 * Math.sin(t * 6.1 + 1) * Math.sin(t * 1.1)) / 0.13 - 1.5 * vb) * h;
        a = Math.max(-0.9, Math.min(0.9, a + va * h));
        b = Math.max(-0.7, Math.min(0.5, b + vb * h));
        vt += (-5 * (tw - 0.5 * Math.sin(t * 0.23)) + va * 0.8 - 0.7 * vt) * h;
        tw += vt * h;
      }
      hang.rotation.set(-b, 0, a);
      // лицом к водителю
      amulet.rotation.y = -0.45 + tw * 0.5;
    },
  };
}
