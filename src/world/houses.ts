// Дома: коробка с фасадным шейдером и навесное — карнизы, пояса, рёбра, балконы, лестницы, кондиционеры, баки.
// За первым рядом — задние дома (закрывают щели) и середина квартала, которая поднимается над крышами.
import type { BaseKind, Block, House, HouseStyle } from '../sim/schema';
import type { Ctx } from '../core/types';
import type { Seen } from '../core/pool';
import { streetAt } from '../sim/curve';
import { rng } from '../core/anim';
import { axisOf, INWARD, overlap, type Box } from '../sim/shape';
import { skin, street, type Glow } from './dress';
import { moved, roof, stairBlock, volumes } from './forms';
import { within } from './ground';
import { deck, deco, shed, slab, wood } from './styles';
import { wall } from './walls';
import { PAR, Parts, STYLES } from './parts';
import { SeenList } from './seen';
const DISTRICT: Record<string, number> = { neon: 0, lanes: 1, downtown: 2, plain: 3 };
/** Середина квартала: высота от и до, доля башен, высота башен. */
const CORE: Record<string, readonly [number, number, number, number]> = {
  neon: [16, 34, 0.22, 56],
  lanes: [7, 13, 0.06, 34],
  downtown: [24, 48, 0.4, 100],
  plain: [12, 24, 0.12, 45],
};
/** То же для просторных кварталов: не выше трёх этажей. */
const LOW = [4, 9, 0, 0] as const;
interface Chunk {
  key: string;
  /** Точки вдоль половины стороны квартала, абсолютные. */
  pts: number[];
  glow: Glow[];
  lit: boolean;
  dist: number;
}
/** Куда смотрит камера: место в городе, направление, полуугол с запасом, дальний конус зеркала. */
export interface View {
  x: number;
  z: number;
  fx: number;
  fz: number;
  half: number;
  /** Направление назад в зеркале; 0, 0 — зеркало мелочь не показывает. */
  bx: number;
  bz: number;
}
function inView(v: View, x: number, z: number, r: number) {
  const dx = x - v.x,
    dz = z - v.z,
    d = Math.hypot(dx, dz);
  if (d < r + 4) return true;
  const w = Math.asin(r / d);
  if (Math.acos(Math.max(-1, Math.min(1, (dx * v.fx + dz * v.fz) / d))) < v.half + w) return true;
  return (v.bx !== 0 || v.bz !== 0) && Math.acos(Math.max(-1, Math.min(1, (dx * v.bx + dz * v.bz) / d))) < 0.4 + w;
}
export class Houses {
  private p: Parts;
  private chunks = new Map<string, Chunk[]>();
  private near = new SeenList();
  private blocks = new SeenList();
  private seen: readonly Seen[] = [];
  private parted: { show(s: readonly Seen[]): void }[];
  constructor(
    private ctx: Ctx,
    blocks: number,
  ) {
    this.p = new Parts(ctx, blocks);
    const { billboard, billboardLo, ...kits } = this.p.kits;
    this.parted = [this.p.trim, this.p.fine, ...Object.values(kits)];
  }
  private get shells() {
    const { facade, back, glass, pitched, tier } = this.p;
    return [facade, back, glass, pitched, tier];
  }
  /** Кварталы в конусе взгляда. */
  get ahead(): readonly Seen[] {
    return this.blocks.list;
  }
  get parts() {
    return this.p.parts;
  }
  private house(b: Block, h: House, own: string, chunk: Chunk, facing: number, list: Chunk[]) {
    const { p } = this,
      { glow } = chunk,
      r = rng(h.seed ^ 0x51ed27),
      dis = DISTRICT[b.district] ?? 3,
      { w, d, h0 } = h,
      F = d / 2,
      { kits, trim } = p,
      s = h.style,
      parts = volumes(h, r),
      first = parts[0],
      last = parts[parts.length - 1],
      low = first.y1;
    if (s === 'wood') wood(p, b.key, h, own, glow, r, dis, this.clear(b, h, facing));
    else if (s === 'shed') shed(p, b.key, h, own, glow, r, dis);
    else if (s === 'deck') deck(p, b.key, h, own, glow, r, dis);
    else if (s === 'slab') slab(p, b.key, h, own, glow, r, dis);
    else {
      // первый этаж: у магазинчика он утоплен, остальное — стена с витриной
      const store = h.base === 'konbini' && kits.konbini.ready && w > 6.4;
      if (store) {
        const D = 1.12,
          k = (w - 0.6) / 7;
        p.shell(b.key, h, 0, 0, -D / 2, w, h0, d - D, h0, 1, 0, 0, dis);
        p.shell(b.key, h, 0, h0, 0, w, low - h0 + PAR, d, 0, first.floors - 1, 1, h.lit, dis);
        kits.konbini.add(own, p.at(h, 0, 0.02, F - D, k, 1, 1));
        for (const q of [-1, 1]) p.bar(trim, own, h, q * (w / 2 - 0.15), 0, F - D / 2, 0.3, h0, D, 1);
        p.bar(trim, own, h, 0, 3.2, F - D / 2, w, h0 - 3.2 + 0.02, D, 1);
      } else p.shell(b.key, h, 0, 0, 0, w, low + PAR, d, h0, first.floors, 0, h.lit, dis);
      for (const v of parts)
        if (v.below) p.shell(b.key, v.h, 0, v.y0, 0, v.h.w, v.y1 - v.y0 + PAR, v.h.d, 0, v.floors, v.below, h.lit, dis, s, true);
      street(p, b.key, h, own, glow, r, { top: low, floors: first.floors, store, dis });
      for (const v of parts) {
        if (s === 'deco') deco(p, b.key, v, own, r, v === last);
        else skin(p, v.h, own, r, v.y0, v.y1, v.floors);
      }
      // лестничный блок делит фасад и поднимается над крышей
      if ((s === 'concrete' || s === 'flats') && !h.scene && !store && !h.signs.length && h.floors > 3 && w > 11 && r() < 0.5)
        stairBlock(p, b.key, last.h, last.y1, r() < 0.5 ? -1 : 1, dis);
      roof(p, b.key, last.h, own, last.y1, r);
    }
    // угловой дом: стена на вторую улицу — тоже фасад; остальные открытые стены — с трубами и лестницами
    for (const q of [-1, 1] as const) {
      if (s !== 'wood' && s !== 'shed' && s !== 'deck' && s !== 'slab' && this.flank(b, h, q, facing, low, first.floors, dis, r, list)) continue;
      if (this.open(b, h, q)) for (const v of parts) wall(p, own, v, q > 0 ? 1 : 3, glow, r);
    }
    if (b.plan === 'row' && this.rear(b, h, last.y1, r, dis)) return;
    this.yard(b, h, r, dis);
    for (const v of parts) wall(p, own, v, 2, glow, r);
  }
  /** Свободно перед фасадом до задней линии тротуара, м. */
  private clear(b: Block, h: House, k: number) {
    const s = b.streets[k],
      ax = axisOf(s),
      F = h.d / 2,
      at = ax.project(h.x + Math.sin(h.yaw) * F, h.z + Math.cos(h.yaw) * F);
    return at.side * INWARD[k] - s.road / 2 - s.walk;
  }
  /** Сбоку (q: 1 справа, −1 слева) шире 3.4 м ничего не стоит: стену видно. */
  private open(b: Block, h: House, q: number) {
    const v = moved(h, q * (h.w / 2 + 1.8), 0, 3.4, h.d * 0.7);
    for (const o of b.houses) if (o !== h && Math.abs(o.x - v.x) + Math.abs(o.z - v.z) < 70 && overlap(o, v) > 0) return false;
    return true;
  }
  /** Прямоугольник не задевает домов (кроме своего) и открытых участков. */
  private vacant(b: Block, q: Box, own: House | null, m = 0.3) {
    const c = Math.cos(q.yaw),
      s = Math.sin(q.yaw);
    for (const o of b.houses) if (o !== own && Math.abs(o.x - q.x) + Math.abs(o.z - q.z) < 90 && overlap(o, q) > m) return false;
    for (const a of b.areas) {
      if (within(a.pts, q.x, q.z)) return false;
      for (const u of [-0.5, 0, 0.5])
        for (const v of [-0.5, 0, 0.5]) if (within(a.pts, q.x + c * u * q.w + s * v * q.d, q.z - s * u * q.w + c * v * q.d, 0.4)) return false;
      const t = Math.max(q.w, q.d) / 2 + 1;
      for (const p of a.pts) {
        const dx = p.x - q.x,
          dz = p.z - q.z;
        if (Math.abs(dx) + Math.abs(dz) > t * 3) continue;
        if (Math.abs(dx * c - dz * s) < q.w / 2 && Math.abs(dx * s + dz * c) < q.d / 2) return false;
      }
    }
    return true;
  }
  private flank(b: Block, h: House, q: number, facing: number, low: number, floors: number, dis: number, r: () => number, list: Chunk[]) {
    const nx = q * Math.cos(h.yaw),
      nz = -q * Math.sin(h.yaw),
      x = h.x + (nx * h.w) / 2,
      z = h.z + (nz * h.w) / 2,
      { p } = this;
    for (let k = 0; k < 4; k++) {
      if (k === facing) continue;
      const s = b.streets[k],
        ax = axisOf(s);
      // на изгибе середина стены отходит от линии фасадов больше чем на метр
      if (ax.project(x, z, ax.len / 2).side * INWARD[k] - s.road / 2 - s.walk > 2.2) continue;
      const trade = r(),
        base: BaseKind =
          h.base === 'shop' || h.base === 'konbini'
            ? trade < 0.7
              ? 'shop'
              : 'blank'
            : h.base === 'hotel' || h.base === 'lobby' || h.base === 'office'
              ? 'lobby'
              : h.base === 'bar' && trade < 0.5
                ? 'bar'
                : 'blank',
        // тонкая коробка в боковой стене: окна и витрина смотрят на вторую улицу
        v: House = {
          ...h,
          x: x - nx * 0.95,
          z: z - nz * 0.95,
          yaw: h.yaw + (q * Math.PI) / 2,
          w: h.d - 0.16,
          d: 2,
          base,
          signs: [],
          stairs: false,
          seed: h.seed + 311,
        },
        c = this.nearest(list, v);
      p.shell(b.key, v, 0, 0, 0, v.w, low + PAR - 0.04, 2, h.h0, floors, 0, h.lit, dis);
      street(p, b.key, v, c.key, c.glow, r, { top: low, floors, store: false, dis });
      skin(p, v, c.key, r, 0, low, floors);
      return true;
    }
    return false;
  }
  private nearest(list: Chunk[], h: House) {
    const x = h.x + Math.sin(h.yaw) * (h.d / 2 + 3),
      z = h.z + Math.cos(h.yaw) * (h.d / 2 + 3);
    let best = list[0],
      bd = Infinity;
    for (const c of list)
      for (let j = 0; j < c.pts.length; j += 2) {
        const q = (c.pts[j] - x) ** 2 + (c.pts[j + 1] - z) ** 2;
        if (q < bd) ((bd = q), (best = c));
      }
    return best;
  }
  /** Точка (координаты города) внутри квартала, за линией фасадов всех четырёх улиц. */
  private inside(b: Block, x: number, z: number) {
    for (let k = 0; k < 4; k++) {
      const s = b.streets[k],
        ax = axisOf(s);
      if (ax.project(x, z, ax.len / 2).side * INWARD[k] < s.road / 2 + s.walk + 0.3) return false;
    }
    return true;
  }
  /** В плотном ряду задний дом закрывает щели между соседями. У углов квартала — сколько помещается. */
  private rear(b: Block, h: House, H: number, r: () => number, dis: number) {
    const c = Math.cos(h.yaw),
      s = Math.sin(h.yaw),
      z1 = -h.d / 2 - 5.2,
      ok = (x: number) =>
        this.inside(b, h.x + c * x + s * z1, h.z - s * x + c * z1) &&
        this.inside(b, h.x + c * x + s * (z1 + 5), h.z - s * x + c * (z1 + 5)),
      reach = (q: number) => {
        for (const m of [2.2, 0, -2.5]) if (ok(q * (h.w / 2 + m))) return h.w / 2 + m;
        return 0;
      },
      L = reach(-1),
      R = reach(1),
      hh = Math.max(5, H * (0.55 + r() * 0.35)),
      lit = h.lit * 0.5;
    if (L <= 0 || R <= 0) return false;
    if (b.areas.length && !this.vacant(b, moved(h, (R - L) / 2, -h.d / 2 - 2.6, L + R, 5), h, 6)) return false;
    this.p.shell(
      b.key,
      h,
      (R - L) / 2,
      0,
      -h.d / 2 - 2.6,
      L + R,
      hh,
      5,
      h.h0,
      Math.max(2, Math.floor((hh - h.h0) / h.hf) + 1),
      0,
      lit,
      dis,
      h.style === 'glass' || STYLES.indexOf(h.style) > 5 ? 'concrete' : h.style,
      true,
    );
    return true;
  }
  /** Щель справа от дома: стенка или калитка в глубине и лампа над чёрным ходом. */
  private alley(b: Block, h: House, own: string, chunk: Chunk) {
    const c = Math.cos(h.yaw),
      s = Math.sin(h.yaw),
      rx = h.x + (c * h.w + s * h.d) / 2,
      rz = h.z + (-s * h.w + c * h.d) / 2;
    for (const o of b.houses) {
      if (o === h || Math.abs(o.x - h.x) + Math.abs(o.z - h.z) > 45) continue;
      const oc = Math.cos(o.yaw),
        os = Math.sin(o.yaw);
      if (c * oc + s * os < 0.9) continue;
      const lx = o.x + (-oc * o.w + os * o.d) / 2 - rx,
        lz = o.z + (os * o.w + oc * o.d) / 2 - rz,
        gap = lx * c - lz * s;
      if (gap < 0.45 || gap > 3.4 || Math.abs(lx * s + lz * c) > 1.6) continue;
      const x = h.w / 2 + gap / 2,
        F = h.d / 2,
        r = rng(h.seed ^ 0x77a1),
        deep = 1.6 + r() * 3;
      this.p.bar(this.p.fine, own, h, x, 0, F - deep, gap + 0.1, 1.5 + r() * 0.9, 0.14, 0.8);
      this.p.bar(this.p.trim, own, h, x, 5.2 + r() * 3, F - deep - 1, gap + 0.1, 0.5, 0.6, 0.7);
      if (r() < 0.6) {
        const y = 2.7,
          z = F - Math.min(deep + 2, h.d - 1);
        this.p.kits.bulb.add(own, this.p.at(h, h.w / 2 + 0.12, y, z));
        chunk.glow.push({
          x: h.x + c * x + s * z,
          y,
          z: h.z - s * x + c * z,
          nx: c,
          nz: -s,
          hw: 0.15,
          hh: 0.1,
          power: 0.5,
          hex: '#ffa95c',
        });
      }
      return;
    }
  }
  /** Двор за домом: сарай или гараж и глухая стенка, чтобы в просвете была не пустая земля. */
  private yard(b: Block, h: House, r: () => number, dis: number) {
    const { p } = this,
      B = -h.d / 2;
    if (r() < 0.5) {
      const w = 3 + r() * 3.5,
        d = 2.8 + r() * 2.2,
        hh = 2.3 + r() * 0.6,
        v = { ...moved(h, (r() - 0.5) * h.w, B - d / 2 - 2.2 - r() * 6, w, d), style: r() < 0.5 ? ('shed' as const) : ('wood' as const), seed: h.seed + 77, tint: r() };
      if (this.vacant(b, v, h) && this.inside(b, v.x, v.z)) {
        p.shell(b.key, v, 0, 0, 0, w, hh, d, 0, 0, 0, 0, dis, v.style, true);
        p.slope(p.crown, b.key, v, 0, hh + 0.02, 0, w + 0.4, 0.12, d + 0.5, r() < 0.5 ? 0.45 : -0.45, 0.8);
      }
    }
    if (r() < 0.55) {
      const w = h.w + 1 + r() * 5,
        z = B - 3 - r() * 9,
        v = moved(h, (r() - 0.5) * 3, z, w, 0.4);
      if (this.vacant(b, v, h) && this.inside(b, v.x, v.z)) p.bar(p.trim, b.key, { ...v, style: 'concrete' }, 0, 0, 0, w, 1.5 + r() * 0.5, 0.16, 0.8);
    }
  }
  /** Середина квартала: корпуса, которые видны над крышами первого ряда. */
  private core(b: Block) {
    // просторный квартал: только редкие низкие корпуса в глубине; у площадей, стоянок, парка и воды середина пустая
    if (b.plan !== 'row' && b.plan !== 'loose') return;
    const r = rng(b.seed ^ 0x2f6b),
      loose = b.plan === 'loose',
      back = loose ? 25 : 18,
      [h1, h2, chance, tower] = loose ? LOW : (CORE[b.district] ?? CORE.plain),
      dis = DISTRICT[b.district] ?? 3,
      // углы середины: от узла внутрь на полдороги, тротуар и глубину домов
      q = b.nodes.map((n, i) => {
        const sj = b.streets[i === 0 || i === 1 ? 0 : 2],
          si = b.streets[i === 0 || i === 3 ? 3 : 1],
          a = (i === 0 || i === 3 ? 1 : -1) * (si.road / 2 + si.walk + back),
          c = (i < 2 ? 1 : -1) * (sj.road / 2 + sj.walk + back);
        return { x: n.x + n.ix * a + n.jx * c, z: n.z + n.iz * a + n.jz * c };
      }),
      p = (u: number, v: number) => ({
        x: (q[0].x * (1 - u) + q[1].x * u) * (1 - v) + (q[3].x * (1 - u) + q[2].x * u) * v,
        z: (q[0].z * (1 - u) + q[1].z * u) * (1 - v) + (q[3].z * (1 - u) + q[2].z * u) * v,
      }),
      e0 = p(0, 0.5),
      e1 = p(1, 0.5),
      g0 = p(0.5, 0),
      g1 = p(0.5, 1),
      W = Math.hypot(e1.x - e0.x, e1.z - e0.z),
      D = Math.hypot(g1.x - g0.x, g1.z - g0.z);
    // узкий квартал: внутри нет места
    if (
      (e1.x - e0.x) * b.nodes[0].ix + (e1.z - e0.z) * b.nodes[0].iz < 7 ||
      (g1.x - g0.x) * b.nodes[0].jx + (g1.z - g0.z) * b.nodes[0].jz < 7
    )
      return;
    const nu = Math.max(1, Math.round(W / 24)),
      nv = Math.max(1, Math.round(D / 26)),
      yaw = Math.atan2(-(e1.z - e0.z), e1.x - e0.x);
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        if (r() < (loose ? 0.45 : 0.12)) continue;
        const c = p((i + 0.5) / nu, (j + 0.5) / nv),
          high = r() < chance,
          H = high ? tower * (0.6 + 0.4 * r()) : h1 + (h2 - h1) * r() * r(),
          k = high ? 0.55 + r() * 0.2 : 0.75 + r() * 0.3,
          style: HouseStyle = high && r() < 0.6 ? 'glass' : r() < 0.5 ? 'concrete' : b.district === 'lanes' ? 'flats' : 'brick',
          hf = 3.2,
          h = { x: c.x, z: c.z, yaw, w: (W / nu) * k, d: (D / nv) * k, tint: r(), seed: Math.floor(r() * 1e6), hf, style } as House;
        if (!this.vacant(b, h, null)) continue;
        this.p.shell(b.key, h, 0, 0, 0, (W / nu) * k, H, (D / nv) * k, 0, Math.floor(H / hf), 0, 0.1 + r() * 0.2, dis, style, true);
        if (high) this.p.bar(this.p.crown, b.key, h, 0, H, 0, (W / nu) * k * 0.5, 3.5, (D / nv) * k * 0.5, 0.8);
        else if (loose && r() < 0.6) this.p.gable(b.key, h, H + PAR - 0.6, h.w + 0.6, 1.2 + h.d * 0.1, h.d + 0.8);
      }
  }
  *build(b: Block): Generator<void, void, void> {
    const at = { x: 0, z: 0, tx: 0, tz: 0 },
      list: Chunk[] = b.streets.flatMap((s, k) =>
        [0, 0.5].map((t0, i) => {
          const pts: number[] = [];
          for (let j = 0; j < 4; j++) {
            streetAt(s, t0 + (j / 3) * 0.5, 0, at);
            pts.push(at.x, at.z);
          }
          return { key: `${b.key}/${k * 2 + i}`, pts, glow: [], lit: false, dist: Infinity };
        }),
      );
    this.chunks.set(b.key, list);
    this.core(b);
    yield;
    for (let i = 0; i < b.houses.length; i++) {
      const h = b.houses[i],
        c = this.nearest(list, h);
      this.house(b, h, c.key, c, list.indexOf(c) >> 1, list);
      this.alley(b, h, c.key, c);
      if (i % 2) yield;
    }
  }
  drop(key: string) {
    for (const p of this.p.all) p.drop(key);
    for (const c of this.chunks.get(key) ?? []) {
      for (const p of this.p.all) p.drop(c.key);
      if (c.lit) this.ctx.world.lamps.drop(c.key);
    }
    this.chunks.delete(key);
  }
  /** Расстояния до половин сторон, свет витрин, коробки домов. */
  show(seen: readonly Seen[], x: number, z: number) {
    const { ctx } = this,
      { far } = this.p;
    this.seen = seen;
    for (const { key, dist } of seen) {
      const l = this.chunks.get(key);
      if (!l) continue;
      for (const c of l) {
        let q = Infinity;
        if (dist <= far) for (let j = 0; j < c.pts.length; j += 2) q = Math.min(q, Math.hypot(c.pts[j] - x, c.pts[j + 1] - z));
        c.dist = q = dist <= far ? Math.max(dist, q - 8) : dist;
        // свет витрин — только рядом: ламп на весь город не хватит
        if (!c.lit && q < 135 && c.glow.length) {
          c.lit = true;
          for (const g of c.glow) {
            const a = ctx.world.lamps.take(c.key);
            if (!a) break;
            a.pos.set(g.x - ctx.origin.x, g.y, g.z - ctx.origin.z);
            a.color.set(g.hex);
            a.power = g.power;
            a.range = 13;
            a.hw = g.hw;
            a.hh = g.hh;
            a.nx = g.nx;
            a.nz = g.nz;
          }
        } else if (c.lit && q > 160) {
          c.lit = false;
          ctx.world.lamps.drop(c.key);
        }
      }
    }
    // телефон рисует и коробки только в конусе взгляда; в его зеркале их нет
    this.p.shop.show(seen);
    if (!this.p.phone) for (const p of this.shells) p.show(seen);
  }
  /** Навесное — только там, куда смотрит камера, с запасом по углу. Вид: точка в координатах города, курс и полуугол. */
  showParts(v: View) {
    const { near, blocks } = this;
    near.reset();
    blocks.reset();
    for (const { key, dist } of this.seen) {
      const l = this.chunks.get(key);
      if (!l) continue;
      let any = false;
      for (const c of l) {
        let on = false;
        for (let j = 0; j < c.pts.length && !on; j += 2) on = inView(v, c.pts[j], c.pts[j + 1], 26);
        if (!on) continue;
        any = true;
        near.push(c.key, c.dist);
      }
      if (any) blocks.push(key, dist);
    }
    near.list.sort((a, b) => a.dist - b.dist);
    for (const p of this.parted) p.show(near.list);
    if (this.p.phone) for (const p of this.shells) p.show(blocks.list);
    for (const p of [this.p.crown, ...this.p.kits.billboard.pools, ...this.p.kits.billboardLo.pools]) p.show(blocks.list);
  }
  shift(dx: number, dz: number) {
    for (const p of this.p.all) p.shift(dx, dz);
  }
}
