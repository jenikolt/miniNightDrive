// Земля: лента дороги, бордюр и тротуар (гнёт вершинный шейдер), перекрёстки, скругления углов и дворы (готовые точки).
// Лента идёт от скругления до скругления: её начало и конец — ровно у перекрёстка, там переход и стоп-линия.
import * as THREE from 'three';
import type { Block, CityNode, Street, StreetKind } from '../sim/schema';
import type { Ctx } from '../core/types';
import { Pool, type Seen } from '../core/pool';
import { ROAD } from '../core/layout';
import { cornerOf } from '../sim/shape';
import { Cut, cross, raw, roadMat, tAt, type P2 } from './bend';
import { Ground } from './ground';
import { Patch } from './patch';
import { SeenList } from './seen';
export const KERB = 0.16;
/** Кусочков в скруглении угла. */
const M = 6,
  KIND = { lane: 0, street: 1, avenue: 2 } as const;
interface Arm {
  s: Street | null;
  kind: StreetKind;
  road: number;
  walk: number;
}
interface Node {
  n: CityNode;
  /** По кругу против часовой: +i, +j, −i, −j. */
  arms: (Arm | null)[];
  live: number;
  trim: number[];
  sig: string;
  built: boolean;
}
/** Лента: n кусочков вдоль. profile — ломаная поперёк [x, y, nx, ny] парами точек. */
function strip(n: number, profile: number[][]) {
  const p: number[] = [],
    nr: number[] = [],
    uv: number[] = [],
    ix: number[] = [];
  for (let e = 0; e < profile.length; e += 2) {
    const base = p.length / 3;
    for (let i = 0; i <= n; i++)
      for (const q of [profile[e], profile[e + 1]]) {
        p.push(q[0], q[1], i / n);
        nr.push(q[2], q[3], 0);
        uv.push(q[0] + 0.5, i / n);
      }
    for (let i = 0; i < n; i++) {
      const a = base + i * 2;
      ix.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  return g;
}
const C = ROAD.curb,
  one = new THREE.Matrix4(),
  O = { x: 0, z: 0, dx: 0, dz: 0 };
export class Roads {
  private nodes = new Map<string, Node>();
  private refs = new Map<string, number>();
  private laid = new Set<string>();
  private blocks = new Map<string, Block>();
  private road: Pool;
  private walk: Pool;
  private curb: Pool;
  private cross: Patch;
  private corner: Patch;
  private edge: Patch;
  private land: Ground;
  private cut = new Cut();
  private streetsSeen = new SeenList();
  private nodesSeen = new SeenList();
  private near = new Map<string, number>();
  constructor(
    private ctx: Ctx,
    blocks: number,
  ) {
    const { mats, scene, quality } = ctx,
      attrs = { aEnds: 4, aTan: 4, aRoad: 4 },
      far = quality.level < 2 ? 130 : 260,
      n = quality.level < 2 ? 8 : 12,
      m = (name: 'road' | 'walk' | 'curb') => roadMat(mats.get(name)),
      road = m('road'),
      walk = m('walk'),
      curb = m('curb');
    this.road = new Pool(
      strip(n, [
        [-0.5, 0, 0, 1],
        [0.5, 0, 0, 1],
      ]),
      road,
      { max: blocks * 3, attrs, places: ['aEnds'] },
    );
    this.walk = new Pool(
      strip(n, [
        [-0.5, C, 0, 1],
        [0.5, C, 0, 1],
      ]),
      walk,
      { max: blocks * 4, attrs, places: ['aEnds'] },
    );
    this.curb = new Pool(
      strip(n, [
        [-0.5, 0, -1, 0],
        [-0.5, C, -1, 0],
        [-0.5, C, 0, 1],
        [0.5, C, 0, 1],
      ]),
      curb,
      {
        max: blocks * 4,
        range: far,
        attrs,
        places: ['aEnds'],
      },
    );
    this.cross = new Patch(road, blocks * 2, 1 + 4 * (M + 1), 3 * 4 * (M + 1));
    this.corner = new Patch(walk, blocks, 4 * 2 * (M + 1), 3 * 4 * 2 * M);
    this.edge = new Patch(curb, blocks, 4 * 4 * (M + 1), 3 * 4 * 4 * M, far);
    this.land = new Ground(ctx, blocks);
    for (const [name, q] of Object.entries(this.parts)) {
      q.mesh.name = 'world:' + name;
      q.mesh.userData.noMirror = true;
      scene.add(q.mesh);
    }
  }
  get parts(): Record<string, Pool | Patch> {
    return { road: this.road, walk: this.walk, curb: this.curb, cross: this.cross, corner: this.corner, edge: this.edge, ...this.land.parts };
  }
  /** Квартал стал известен правилам: запоминаем улицы у перекрёстков, строим позже. */
  know(b: Block) {
    for (const s of b.streets) {
      const n = this.refs.get(s.key) ?? 0;
      this.refs.set(s.key, n + 1);
      if (n) continue;
      this.arm(s.a, s.axis ? 1 : 0, s);
      this.arm(s.b, s.axis ? 3 : 2, s);
    }
  }
  private arm(n: CityNode, k: number, s: Street) {
    let q = this.nodes.get(n.key);
    if (!q) this.nodes.set(n.key, (q = { n, arms: [null, null, null, null], live: 0, trim: [0, 0, 0, 0], sig: '', built: false }));
    q.live++;
    q.arms[k] = { s, kind: s.kind, road: s.road, walk: s.walk };
  }
  forget(b: Block) {
    for (const s of b.streets) {
      const n = (this.refs.get(s.key) ?? 1) - 1;
      if (n > 0) {
        this.refs.set(s.key, n);
        continue;
      }
      this.refs.delete(s.key);
      for (const [c, k] of [
        [s.a, s.axis ? 1 : 0],
        [s.b, s.axis ? 3 : 2],
      ] as const) {
        const q = this.nodes.get(c.key);
        if (!q) continue;
        q.live--;
        if (q.arms[k]) q.arms[k]!.s = null; // ширину помним: соседний квартал ещё стоит
        if (q.live <= 0) this.nodes.delete(c.key);
      }
    }
  }
  /** Ветка перекрёстка; неизвестная повторяет противоположную. */
  private at(q: Node, k: number): Arm {
    return q.arms[k] ?? q.arms[(k + 2) % 4] ?? q.arms[(k + 1) % 4] ?? q.arms[(k + 3) % 4]!;
  }
  private dir(q: Node, k: number, o: P2) {
    const s = k < 2 ? 1 : -1;
    o.x = s * (k % 2 ? q.n.jx : q.n.ix);
    o.z = s * (k % 2 ? q.n.jz : q.n.iz);
    return o;
  }
  /** Где кончаются ленты у этого перекрёстка, м от узла. true — изменилось против построенного. */
  private measure(q: Node) {
    const t = [0, 0, 0, 0],
      u = { x: 0, z: 0 },
      v = { x: 0, z: 0 };
    let sig = '';
    for (let k = 0; k < 4; k++) {
      const l = (k + 1) % 4,
        a = this.at(q, k),
        b = this.at(q, l);
      this.dir(q, k, u);
      this.dir(q, l, v);
      const sin = Math.max(0.4, Math.abs(u.x * v.z - u.z * v.x)),
        cos = u.x * v.x + u.z * v.z,
        r = Math.min(cornerOf(a.kind, b.kind), 3.6 * Math.min(a.walk, b.walk));
      t[k] = Math.max(t[k], (b.road / 2 + (a.road / 2) * cos) / sin + r);
      t[l] = Math.max(t[l], (a.road / 2 + (b.road / 2) * cos) / sin + r);
      sig += a.road + ',' + a.walk + (q.arms[k]?.s ? '' : '?') + ';';
    }
    const was = q.sig;
    q.trim = t;
    q.sig = sig;
    return was !== sig;
  }
  /** Край ветки k у конца ленты: side > 0 — слева от хода прочь от перекрёстка. d — касательная прочь. */
  private end(q: Node, k: number, side: number, o: P2, d: P2) {
    const a = this.at(q, k),
      s = q.arms[k] === a ? a.s : null,
      { x: ox, z: oz } = this.ctx.origin;
    if (s) {
      const f = k < 2 ? 1 : -1;
      raw(s, tAt(s, k < 2 ? 0 : 1, q.trim[k]), O);
      const n = (Math.hypot(O.dx, O.dz) || 1) * f;
      d.x = O.dx / n;
      d.z = O.dz / n;
      o.x = O.x - ox;
      o.z = O.z - oz;
    } else {
      this.dir(q, k, d);
      o.x = q.n.x - ox + d.x * q.trim[k];
      o.z = q.n.z - oz + d.z * q.trim[k];
    }
    o.x += d.z * side;
    o.z -= d.x * side;
  }
  private d0 = { x: 0, z: 0 };
  private d2 = { x: 0, z: 0 };
  /** Угол c (между ветками c и c+1): край бордюра или задний край тротуара. out: начало, угловая точка, конец. */
  private bend(q: Node, c: number, back: boolean, out: P2[]) {
    const l = (c + 1) % 4,
      a = this.at(q, c),
      b = this.at(q, l),
      { d0, d2 } = this;
    this.end(q, c, a.road / 2 + (back ? a.walk : 0), out[0], d0);
    this.end(q, l, -(b.road / 2 + (back ? b.walk : 0)), out[2], d2);
    cross(out[0], d0.x, d0.z, out[2], d2.x, d2.z, out[1]);
  }
  private P = [0, 1, 2].map(() => ({ x: 0, z: 0 }));
  private Q = [0, 1, 2].map(() => ({ x: 0, z: 0 }));
  private curve(p: P2[], u: number, o: { x: number; z: number; dx: number; dz: number }) {
    const w = 1 - u;
    o.x = w * w * p[0].x + 2 * w * u * p[1].x + u * u * p[2].x;
    o.z = w * w * p[0].z + 2 * w * u * p[1].z + u * u * p[2].z;
    const dx = w * (p[1].x - p[0].x) + u * (p[2].x - p[1].x),
      dz = w * (p[1].z - p[0].z) + u * (p[2].z - p[1].z),
      n = Math.hypot(dx, dz) || 1;
    o.dx = dx / n;
    o.dz = dz / n;
    return o;
  }
  private junction(q: Node) {
    const g = this.cross,
      { x: ox, z: oz } = this.ctx.origin,
      o = { x: 0, z: 0, dx: 0, dz: 0 },
      n = 4 * (M + 1);
    g.open(q.n.key);
    g.v(q.n.x - ox, 0, q.n.z - oz);
    for (let c = 0; c < 4; c++) {
      this.bend(q, c, false, this.P);
      for (let i = 0; i <= M; i++) {
        this.curve(this.P, i / M, o);
        g.v(o.x, 0, o.z);
      }
    }
    for (let i = 0; i < n; i++) g.t(0, 1 + i, 1 + ((i + 1) % n));
    g.close();
    q.built = true;
  }
  private lane(s: Street) {
    const a = this.nodes.get(s.a.key)!,
      b = this.nodes.get(s.b.key)!;
    return this.cut.set(s, tAt(s, 0, a.trim[s.axis ? 1 : 0]), tAt(s, 1, b.trim[s.axis ? 3 : 2]));
  }
  private put(pool: Pool, key: string, c: Cut, w: number, shift: number, kind: number) {
    const { x, z } = this.ctx.origin;
    pool.add(key, one, c.ax - x, c.az - z, c.bx - x, c.bz - z, c.tax, c.taz, c.tbx, c.tbz, w, shift, kind, c.len);
  }
  private street(s: Street) {
    this.road.drop(s.key);
    this.put(this.road, s.key, this.lane(s), s.road, 0, KIND[s.kind]);
    this.laid.add(s.key);
  }
  private rev = new Cut();
  /** Тротуары, бордюры, углы и двор. */
  private ground(b: Block) {
    const { x: ox, z: oz } = this.ctx.origin,
      { corner, edge, rev, P, Q } = this,
      o = { x: 0, z: 0, dx: 0, dz: 0 },
      yard: P2[] = [],
      brink: P2[] = [];
    this.walk.drop(b.key);
    this.curb.drop(b.key);
    corner.open(b.key);
    edge.open(b.key);
    // обход квартала так, чтобы он был справа: стороны 0, 3, 2, 1; номер стороны = номер узла, где она кончается, и угла в нём
    for (const side of [0, 3, 2, 1]) {
      const s = b.streets[side],
        c = this.lane(s),
        run = side < 2 ? rev.set(s, c.t1, c.t0) : c,
        kind = KIND[s.kind];
      this.put(this.walk, b.key, run, Math.max(0.05, s.walk - KERB), s.road / 2 + KERB + (s.walk - KERB) / 2, kind);
      this.put(this.curb, b.key, run, KERB, s.road / 2 + KERB / 2, kind);
      for (let i = 0; i < 5; i++) {
        const p = run.at(i / 4, s.road / 2 + s.walk - 0.3, { x: 0, z: 0 });
        p.x -= ox;
        p.z -= oz;
        yard.push(p);
        const e = run.at(i / 4, s.road / 2 + s.walk + 0.02, { x: 0, z: 0 });
        e.x -= ox;
        e.z -= oz;
        brink.push(e);
      }
      const q = this.nodes.get(b.nodes[side].key)!;
      this.bend(q, side, false, P);
      this.bend(q, side, true, Q);
      yard.push({ x: Q[1].x, z: Q[1].z });
      brink.push({ x: Q[1].x, z: Q[1].z });
      let a0 = 0;
      for (let i = 0; i <= M; i++) {
        const u = i / M,
          h = u < 0.5 ? 0 : 1,
          k = u * 2 - h;
        this.curve(P, u, o);
        const kx = o.x - o.dz * KERB,
          kz = o.z + o.dx * KERB,
          a = corner.v(kx, C, kz);
        corner.v(Q[h].x + (Q[h + 1].x - Q[h].x) * k, C, Q[h].z + (Q[h + 1].z - Q[h].z) * k);
        const e = edge.v(o.x, 0, o.z, o.dz, 0, -o.dx);
        edge.v(o.x, C, o.z, o.dz, 0, -o.dx);
        edge.v(o.x, C, o.z);
        edge.v(kx, C, kz);
        if (i) {
          corner.t(a0, a0 + 1, a + 1);
          corner.t(a0, a + 1, a);
          edge.t(e - 4, e - 3, e + 1);
          edge.t(e - 4, e + 1, e);
          edge.t(e - 2, e - 1, e + 3);
          edge.t(e - 2, e + 3, e + 2);
        }
        a0 = a;
      }
    }
    corner.close();
    edge.close();
    this.land.build(b, yard, brink);
  }
  build(b: Block) {
    let again = false;
    for (const n of b.nodes) {
      const q = this.nodes.get(n.key);
      if (!q) return;
      const changed = this.measure(q);
      if (changed && q.built) again = true;
      if (changed || !q.built) this.junction(q);
    }
    this.blocks.set(b.key, b);
    for (const s of b.streets) if (again || !this.laid.has(s.key)) this.street(s);
    this.ground(b);
    // у перекрёстка появилась улица другой ширины: соседи подстраиваются
    if (again)
      for (const o of this.blocks.values())
        if (o !== b && o.nodes.some(n => b.nodes.includes(n)) && o.nodes.every(n => this.nodes.has(n.key))) {
          for (const s of o.streets) this.street(s);
          this.ground(o);
        }
  }
  drop(b: Block) {
    if (!this.blocks.delete(b.key)) return;
    this.walk.drop(b.key);
    this.curb.drop(b.key);
    this.corner.drop(b.key);
    this.edge.drop(b.key);
    this.land.drop(b.key);
    const left = [...this.blocks.values()];
    for (const s of b.streets)
      if (!left.some(o => o.streets.includes(s))) {
        this.road.drop(s.key);
        this.laid.delete(s.key);
      }
    for (const n of b.nodes)
      if (!left.some(o => o.nodes.includes(n))) {
        this.cross.drop(n.key);
        const q = this.nodes.get(n.key);
        if (q) q.built = false;
      }
  }
  /** seen отсортирован по расстоянию: первая встреча улицы и перекрёстка — ближайшая. */
  show(seen: readonly Seen[]) {
    const { near, streetsSeen, nodesSeen } = this;
    streetsSeen.reset();
    nodesSeen.reset();
    near.clear();
    for (const { key, dist } of seen) {
      const b = this.blocks.get(key);
      if (!b) continue;
      for (const s of b.streets)
        if (!near.has(s.key)) {
          near.set(s.key, dist);
          streetsSeen.push(s.key, dist);
        }
      for (const n of b.nodes)
        if (!near.has(n.key)) {
          near.set(n.key, dist);
          nodesSeen.push(n.key, dist);
        }
    }
    this.road.show(streetsSeen.list);
    this.cross.show(nodesSeen.list);
  }
  /** Тротуары — только в конусе взгляда: в зеркалах их нет. */
  showSides(seen: readonly Seen[]) {
    for (const p of [this.walk, this.curb, this.corner, this.edge]) p.show(seen);
    this.land.show(seen);
  }
  shift(dx: number, dz: number) {
    for (const p of Object.values(this.parts)) p.shift(dx, dz);
  }
}
