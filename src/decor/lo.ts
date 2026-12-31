// Дальние модели мелочи: 20–80 треугольников с тем же силуэтом и теми же материалами, что у подробных. Подмена с 30 м незаметна.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MatName } from '../core/types';
export type P3 = [number, number, number];
export type Shape = Partial<Record<MatName, THREE.BufferGeometry>>;
/** Грани по четыре точки, обход против часовой стрелки снаружи; нормаль плоская. */
export class Sketch {
  private bins = new Map<MatName, number[][]>();
  quad(m: MatName, a: P3, b: P3, c: P3, d: P3) {
    let l = this.bins.get(m);
    if (!l) this.bins.set(m, (l = []));
    l.push([...a, ...b, ...c, ...a, ...c, ...d]);
  }
  /** Коробка: середина низа, размеры; k — во сколько раз верх уже низа. */
  box(m: MatName, x: number, y: number, z: number, w: number, h: number, d: number, k = 1) {
    const p = (i: number, j: number, t: number): P3 => [x + (i * w * (t ? k : 1)) / 2, y + t * h, z + (j * d * (t ? k : 1)) / 2];
    this.quad(m, p(-1, 1, 0), p(1, 1, 0), p(1, 1, 1), p(-1, 1, 1));
    this.quad(m, p(1, -1, 0), p(-1, -1, 0), p(-1, -1, 1), p(1, -1, 1));
    this.quad(m, p(1, 1, 0), p(1, -1, 0), p(1, -1, 1), p(1, 1, 1));
    this.quad(m, p(-1, -1, 0), p(-1, 1, 0), p(-1, 1, 1), p(-1, -1, 1));
    this.quad(m, p(-1, 1, 1), p(1, 1, 1), p(1, -1, 1), p(-1, -1, 1));
  }
  /** Плоская рейка в плоскости x = const: видна с обеих сторон. */
  bar(m: MatName, x: number, z0: number, y0: number, z1: number, y1: number, w: number) {
    const l = Math.hypot(z1 - z0, y1 - y0) || 1,
      a = (((y1 - y0) / l) * w) / 2,
      b = (((z1 - z0) / l) * w) / 2;
    this.quad(m, [x, y0 - b, z0 + a], [x, y0 + b, z0 - a], [x, y1 + b, z1 - a], [x, y1 - b, z1 + a]);
  }
  ring(m: MatName, y: number, z: number, r: number, w: number, n: number) {
    for (let i = 0; i < n; i++) {
      const p = (k: number, q: number): P3 => [0, y + Math.sin((k / n) * Math.PI * 2) * q, z + Math.cos((k / n) * Math.PI * 2) * q];
      this.quad(m, p(i, r - w), p(i, r + w), p(i + 1, r + w), p(i + 1, r - w));
    }
  }
  /** Тело вращения вокруг вертикали: пары радиус, высота. sx, sz — сплющить. */
  turn(m: MatName, line: [number, number][], n: number, sx = 1, sz = 1, x = 0) {
    for (let j = 0; j + 1 < line.length; j++)
      for (let i = 0; i < n; i++) {
        const p = (k: number, q: [number, number]): P3 => [x + Math.cos((k / n) * Math.PI * 2) * q[0] * sx, q[1], -Math.sin((k / n) * Math.PI * 2) * q[0] * sz];
        this.quad(m, p(i, line[j]), p(i + 1, line[j]), p(i + 1, line[j + 1]), p(i, line[j + 1]));
      }
  }
  done(): Shape {
    const out: Shape = {};
    for (const [m, l] of this.bins) {
      const g = l.map(p => {
        const q = new THREE.BufferGeometry();
        q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        q.computeVertexNormals();
        // развёртка в метрах: сетке забора и коре она нужна
        const n = q.attributes.normal,
          side = Math.abs(n.getX(0)) > Math.abs(n.getZ(0)),
          uv: number[] = [];
        for (let i = 0; i < p.length; i += 3) uv.push(side ? p[i + 2] : p[i], Math.abs(n.getY(0)) > 0.7 ? p[i + 2] : p[i + 1]);
        q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        return q;
      });
      out[m] = mergeGeometries(g)!;
    }
    return out;
  }
}
export const LO: Record<'bike' | 'crates' | 'bin' | 'planter' | 'signal' | 'car', () => Shape> = {
  bike() {
    const s = new Sketch(),
      k: MatName = 'metalDark',
      m: MatName = 'metalPaint';
    for (const z of [-0.52, 0.52]) s.ring(k, 0.316, z, 0.3, 0.022, 9);
    s.bar(m, 0, -0.08, 0.28, -0.2, 0.76, 0.04);
    s.bar(m, 0, 0.1, 0.33, 0.39, 0.66, 0.04);
    s.bar(m, 0, -0.08, 0.28, 0.1, 0.33, 0.04);
    s.bar(m, 0, -0.52, 0.316, -0.2, 0.74, 0.04);
    s.bar(m, 0, -0.52, 0.316, -0.08, 0.28, 0.04);
    s.bar(k, 0, 0.52, 0.316, 0.345, 0.96, 0.05);
    s.box(k, 0, 0.84, -0.22, 0.17, 0.05, 0.26);
    s.box(k, 0, 0.96, 0.22, 0.54, 0.03, 0.04);
    s.box(k, 0, 0.7, 0.52, 0.28, 0.22, 0.26);
    return s.done();
  },
  crates() {
    const s = new Sketch(),
      one = (x: number, y: number, z: number) => {
        s.box('plasticCity', x, y, z, 0.42, 0.13, 0.32);
        s.box('metalDark', x, y + 0.13, z, 0.36, 0.11, 0.26);
        s.box('plasticCity', x, y + 0.24, z, 0.44, 0.06, 0.34);
      };
    one(-0.22, 0, 0);
    one(-0.21, 0.3, 0);
    one(-0.225, 0.6, 0);
    one(0.28, 0, 0.04);
    return s.done();
  },
  bin() {
    const s = new Sketch();
    s.turn('metalDark', [[0.21, 0.02], [0.3, 0.85], [0.001, 0.78]], 8);
    return s.done();
  },
  signal() {
    const s = new Sketch();
    s.turn('metalDark', [[0.16, 0], [0.09, 0.5], [0.08, 6.12], [0.001, 6.14]], 5);
    s.box('metalDark', -1.8, 5.84, 0, 3.6, 0.09, 0.09);
    s.box('metalDark', -3, 5.36, 0.1, 1.2, 0.4, 0.2);
    s.box('metalDark', -3, 5.74, 0.26, 1.2, 0.03, 0.24);
    return s.done();
  },
  planter() {
    const s = new Sketch();
    s.box('concrete', 0, 0, 0, 0.88, 0.39, 0.42, 1.06);
    s.box('concrete', 0, 0.39, 0, 0.98, 0.07, 0.5);
    s.turn('foliage', [[0.4, 0.42], [0.42, 0.6], [0.3, 0.78], [0.001, 0.86]], 7, 1, 0.55);
    return s.done();
  },
  car() {
    // перед к −Z; борт по длине, крыша трапецией, стёкла тёмные
    const s = new Sketch(),
      side: [number, number][] = [[-2.2, 0.3], [2.18, 0.3], [2.18, 0.8], [1.62, 0.87], [-0.97, 0.87], [-2.18, 0.7]],
      W = 0.84,
      at = (i: number, x: number): P3 => [x, side[i % 6][1], side[i % 6][0]];
    for (const x of [-1, 1]) {
      const p = (i: number) => at(i, x * W);
      x > 0 ? s.quad('carPaint', p(1), p(0), p(4), p(3)) : s.quad('carPaint', p(0), p(1), p(3), p(4));
      x > 0 ? s.quad('carPaint', p(0), p(0), p(5), p(4)) : s.quad('carPaint', p(0), p(4), p(5), p(5));
      x > 0 ? s.quad('carPaint', p(1), p(3), p(2), p(2)) : s.quad('carPaint', p(1), p(2), p(3), p(3));
      for (const z of [-1.33, 1.27]) for (const [w, h] of [[0.6, 0.36], [0.36, 0.6]]) {
        const q: P3[] = [[x * 0.853, 0.3 - h / 2, z + (x * w) / 2], [x * 0.853, 0.3 - h / 2, z - (x * w) / 2], [x * 0.853, 0.3 + h / 2, z - (x * w) / 2], [x * 0.853, 0.3 + h / 2, z + (x * w) / 2]];
        s.quad('rubber', q[0], q[1], q[2], q[3]);
      }
      s.quad('lampRed', [x * 0.6 - 0.15, 0.6, 2.2], [x * 0.6 + 0.15, 0.6, 2.2], [x * 0.6 + 0.15, 0.73, 2.2], [x * 0.6 - 0.15, 0.73, 2.2]);
      s.quad('cassette', [x * 0.6 + 0.15, 0.58, -2.215], [x * 0.6 - 0.15, 0.58, -2.215], [x * 0.6 - 0.15, 0.68, -2.215], [x * 0.6 + 0.15, 0.68, -2.215]);
    }
    for (const i of [1, 2, 3, 4, 5]) s.quad('carPaint', at(i, W), at(i + 1, W), at(i + 1, -W), at(i, -W));
    for (const z of [2.24, -2.24]) s.box('dashHard', 0, 0.36, z, 1.74, 0.12, 0.08);
    s.box('rubber', 0, 0.06, 0, 1.4, 0.24, 3.9);
    const b: P3[] = [[-0.74, 0.87, 1.55], [0.74, 0.87, 1.55], [0.74, 0.87, -0.97], [-0.74, 0.87, -0.97]],
      t: P3[] = [[-0.58, 1.36, 1.0], [0.58, 1.36, 1.0], [0.58, 1.36, -0.3], [-0.58, 1.36, -0.3]];
    for (let i = 0; i < 4; i++) s.quad('dashHard', b[i], b[(i + 1) % 4], t[(i + 1) % 4], t[i]);
    s.quad('carPaint', [-0.59, 1.4, 1.04], [0.59, 1.4, 1.04], [0.59, 1.4, -0.34], [-0.59, 1.4, -0.34]);
    return s.done();
  },
};
