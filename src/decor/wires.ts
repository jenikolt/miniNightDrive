// Провода: один изогнутый отрезок на всё, матрица тянет его от точки к точке и задаёт провис.
import * as THREE from 'three';
import type { Block, House, Prop } from '../sim/schema';
import type { Ctx } from '../core/types';
import { Pool } from '../core/pool';
import { chance, onHouse } from './kit';
import type { Chunks } from './chunks';
/** Трёхгранный шнур вдоль z 0..1; провис добавляет шейдер. */
function wireGeo(n: number) {
  const p: number[] = [],
    uv: number[] = [],
    ix: number[] = [];
  for (let i = 0; i <= n; i++)
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      p.push(Math.sin(a), Math.cos(a), i / n);
      uv.push(k / 3, i / n);
      if (i === n) continue;
      const u = i * 3 + k,
        v = i * 3 + ((k + 1) % 3);
      ix.push(u, u + 3, v, v, u + 3, v + 3);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((v, i) => (i % 3 === 2 ? 0 : v)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  return g;
}
interface End {
  x: number;
  z: number;
  yaw: number;
  block: string;
}
const m = new THREE.Matrix4(),
  A = new THREE.Vector3(),
  B = new THREE.Vector3(),
  spot = { x: 0, z: 0 },
  SIDE = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
export class Wires {
  pool: Pool;
  private ends: End[] = [];
  constructor(
    private ctx: Ctx,
    private chunks: Chunks,
    /** Изоляторы столба в его осях: четыре точки. */
    private nodes: THREE.Vector3[],
  ) {
    const low = ctx.quality.level < 2,
      src = ctx.mats.get('wire'),
      mat = src.clone(),
      old = src.onBeforeCompile;
    // Столбец y матрицы — глубина провиса. Вдали шнур не тоньше полуточки, иначе рябит.
    mat.onBeforeCompile = (sh, r) => {
      old.call(mat, sh, r);
      sh.vertexShader = sh.vertexShader.replace(
        '#include <begin_vertex>',
        `float sagK = length( instanceMatrix[ 1 ].xyz ), wireT = position.z;
        vec4 wireM = modelMatrix * ( instanceMatrix * vec4( 0.0, 0.0, wireT, 1.0 ) );
        float fat = max( 0.014, 0.0007 * distance( wireM.xyz, cameraPosition ) );
        vec3 transformed = vec3( position.x * fat, position.y * fat / sagK - 4.0 * wireT * ( 1.0 - wireT ), wireT );`,
      );
    };
    mat.customProgramCacheKey = () => 'decor-wire';
    this.pool = new Pool(wireGeo(low ? 5 : 8), mat, { max: 14000, range: low ? 100 : 190 });
    this.pool.mesh.name = 'decor:wire';
    this.pool.mesh.userData.noMirror = true;
    ctx.scene.add(this.pool.mesh);
  }
  /** От A до B, абсолютные метры. */
  private span(key: string, sag: number) {
    const o = this.ctx.origin,
      dx = B.x - A.x,
      dz = B.z - A.z,
      l = Math.hypot(dx, dz) || 1;
    m.set(-dz / l, 0, dx, A.x - o.x, 0, sag, B.y - A.y, A.y, dx / l, 0, dz, A.z - o.z, 0, 0, 0, 1);
    this.pool.add(key, m);
  }
  private node(p: { x: number; z: number; yaw: number }, i: number, out: THREE.Vector3) {
    const n = this.nodes[i],
      c = Math.cos(p.yaw),
      s = Math.sin(p.yaw);
    return out.set(p.x + c * n.x + s * n.z, n.y, p.z - s * n.x + c * n.z);
  }
  /** Четыре провода между столбами и тяжёлый телефонный пучок пониже. */
  private link(key: string, a: End | Prop, b: End | Prop, seed: number) {
    const flip = Math.cos(a.yaw - b.yaw) < 0,
      d = Math.hypot(b.x - a.x, b.z - a.z);
    for (let i = 0; i < 4; i++) {
      this.node(a, i, A);
      this.node(b, flip ? i ^ 1 : i, B);
      this.span(key, d * (0.016 + 0.012 * chance(seed, i)) + (i > 1 ? 0.15 : 0));
    }
    A.set(a.x, 6.1, a.z);
    B.set(b.x, 6.1, b.z);
    this.span(key, 0.5 + 0.4 * chance(seed, 9));
  }
  /** Отводы к ближайшим домам: под второй этаж или к карнизу низкого. */
  private taps(key: string, p: Prop, houses: readonly House[], seed: number, n: number, reach: number) {
    let past = -1;
    for (let i = 0; i < n; i++) {
      let h: House | null = null,
        d = reach;
      for (const q of houses) {
        onHouse(q, 0, 0, spot);
        const l = Math.hypot(spot.x - p.x, spot.z - p.z);
        if (l < d && l > past) (d = l), (h = q);
      }
      if (!h) return;
      past = d;
      const s = seed + i * 17,
        top = h.h0 + h.hf * (h.floors - 1);
      onHouse(h, (chance(s, 5) - 0.5) * h.w * 0.6, 0.12, spot);
      this.node(p, 2 + (s & 1), A);
      B.set(spot.x, Math.min(top - 0.3, 5.2 + 1.6 * chance(s, 6)), spot.z);
      this.span(key, 0.25 + 0.35 * chance(s, 7));
    }
  }
  *build(b: Block): Generator<void, void, void> {
    const rows: Prop[][] = [[], [], [], []];
    for (const p of b.props)
      if (p.kind === 'pole') {
        const key = this.chunks.of(b.key, p.x, p.z);
        rows[+key.slice(key.lastIndexOf('/') + 1) >> 1]?.push(p);
      }
    for (let k = 0; k < 4; k++) {
      const row = rows[k],
        s = b.streets[k],
        tx = s.b.x - s.a.x,
        tz = s.b.z - s.a.z,
        over = this.ctx.sim.city.blocks.get(`${b.i + SIDE[k][0]},${b.j + SIDE[k][1]}`);
      if (!row.length) continue;
      row.sort((p, q) => (p.x - q.x) * tx + (p.z - q.z) * tz);
      for (let i = 0; i < row.length; i++) {
        const p = row[i],
          q = row[i + 1],
          key = this.chunks.of(b.key, p.x, p.z),
          seed = (b.seed ^ (k * 977 + i * 131)) >>> 0;
        if (q && Math.hypot(q.x - p.x, q.z - p.z) < 48) this.link(key, p, q, seed);
        this.taps(key, p, b.houses, seed, 2, 13);
        // через улицу — к домам напротив: сеть над головой
        if (over) this.taps(key, p, over.houses, seed + 40, s.kind === 'lane' ? 2 : 1, s.road + s.walk * 2 + 5);
        yield;
      }
      // через перекрёсток — к ряду соседнего квартала, если он уже стоит
      const tips = row.length > 1 ? [row[0], row[row.length - 1]] : row;
      for (const p of tips)
        for (const e of this.ends) {
          const dx = e.x - p.x,
            dz = e.z - p.z,
            d = Math.hypot(dx, dz);
          // вдоль своей улицы, а не наискосок через неё
          if (d < 12 || d > 46 || Math.abs(Math.cos(e.yaw - p.yaw)) < 0.9 || Math.abs(dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) > 5) continue;
          this.link(this.chunks.of(b.key, p.x, p.z), p, e, b.seed);
          break;
        }
      for (const p of tips) this.ends.push({ x: p.x, z: p.z, yaw: p.yaw, block: b.key });
      yield;
    }
  }
  drop(block: string) {
    for (let i = this.ends.length - 1; i >= 0; i--) if (this.ends[i].block === block) this.ends.splice(i, 1);
  }
}
