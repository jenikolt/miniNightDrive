// Дома: коробка с фасадным шейдером и навесное — карнизы, пояса, рёбра, балконы, лестницы, кондиционеры, баки.
// За первым рядом — задние дома (закрывают щели) и середина квартала, которая поднимается над крышами.
import * as THREE from 'three';
import type { BaseKind, Block, House, HouseStyle } from '../sim/schema';
import type { Ctx } from '../core/types';
import { Pool, type Seen } from '../core/pool';
import { streetAt } from '../sim/curve';
import { rng } from '../core/anim';
import palette from '../art/palette.json';
import { axisOf, INWARD } from '../sim/shape';
import { box, boxes, front, gable, Kit, lowTank, tinted } from './kit';
import { SeenList } from './seen';
export const STYLES: HouseStyle[] = ['brick', 'pencil', 'glass', 'concrete', 'flats', 'tile'];
export const BASES: BaseKind[] = ['shop', 'konbini', 'bar', 'office', 'lobby', 'house', 'garage', 'hotel', 'blank'];
const DISTRICT: Record<string, number> = { neon: 0, lanes: 1, downtown: 2, plain: 3 };
/** Шаг окон шейдера фасада (src/art/glsl/facade.ts): ставим кондиционеры под окна, а не поперёк. */
const STEP_W = [2.1, 2.7, 1.6, 3.1, 3.3, 2.4],
  SILL = [0.75, 0.85, 0.45, 0.95, 0.25, 0.9];
/** Свет первого этажа: доля горящих, цвет, сила. */
const SHOP: Record<BaseKind, readonly [number, string, number]> = {
  shop: [0.62, '#ffd9a0', 0.65],
  konbini: [1, '#e6f2ff', 0.8],
  bar: [0.85, '#ff9a5c', 0.5],
  office: [0.35, '#e6f0ff', 0.3],
  lobby: [0.8, '#ffd2a0', 0.5],
  house: [0.3, '#ffb566', 0.2],
  garage: [0.12, '#dfe8ff', 0.2],
  hotel: [1, '#ffc98a', 0.8],
  blank: [0, '#000000', 0],
};
/** Середина квартала: высота от и до, доля башен, высота башен. */
const CORE: Record<string, readonly [number, number, number, number]> = {
  neon: [16, 34, 0.22, 56],
  lanes: [7, 13, 0.06, 34],
  downtown: [24, 48, 0.4, 100],
  plain: [12, 24, 0.12, 45],
};
/** Парапет — часть коробки: силуэт крыши не меняется, когда вдали гаснет навесное. */
const PAR = 0.55;
const wallOf = new Map<string, THREE.Color[]>(),
  wallTone = (style: HouseStyle, t: number, k: number, o: THREE.Color) => {
    let w = wallOf.get(style);
    if (!w) wallOf.set(style, (w = palette.wall[style].map(c => new THREE.Color(c))));
    return o.lerpColors(w[0], w[1], t).multiplyScalar(k);
  };
type KitName =
  | 'stairs'
  | 'stairsLo'
  | 'balcony'
  | 'balconyLo'
  | 'aircon'
  | 'cornice'
  | 'awning'
  | 'barDoor'
  | 'shutter'
  | 'canopy'
  | 'tank'
  | 'tankLo'
  | 'antenna'
  | 'billboard'
  | 'billboardLo'
  | 'bulb'
  | 'konbini';
interface Glow {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  hw: number;
  hh: number;
  power: number;
  hex: string;
}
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
  private facade: Pool;
  private glass: Pool;
  private shop: Pool;
  private trim: Pool;
  private fine: Pool;
  private pitched: Pool;
  /** То, что рисует силуэт крыш: видно на всю даль. */
  private crown: Pool;
  private kits: Record<KitName, Kit>;
  private chunks = new Map<string, Chunk[]>();
  private near = new SeenList();
  private blocks = new SeenList();
  private seen: readonly Seen[] = [];
  private parted: { show(s: readonly Seen[]): void }[];
  private m = new THREE.Matrix4();
  private c = new THREE.Color();
  private far: number;
  constructor(
    private ctx: Ctx,
    blocks: number,
  ) {
    const { mats, scene, quality } = ctx,
      phone = quality.level < 2,
      shell = { aSize: 4, aLook: 4, aFloor: 4 },
      mid = (this.far = phone ? 120 : 230),
      close = phone ? 26 : 70;
    this.facade = new Pool(box('xXYZz'), mats.get('facade'), { max: blocks * 85, attrs: shell });
    this.glass = new Pool(box('xXYZz'), mats.get('facadeGlass'), { max: blocks * 16, attrs: shell });
    this.shop = new Pool(front(), mats.get('shopfront'), { max: blocks * 40, attrs: { aSize: 4, aLook: 4 } });
    this.trim = tinted(box(), mats.get('concrete'), { max: blocks * 300, range: mid });
    this.fine = tinted(box(), mats.get('concrete'), { max: blocks * 260, range: phone ? 60 : 130 });
    this.crown = tinted(box('xXyYZz'), mats.get('concrete'), { max: blocks * 60 });
    this.pitched = tinted(gable(), mats.get('roofTop'), { max: blocks * 24 });
    for (const [n, p] of Object.entries({
      facade: this.facade,
      glass: this.glass,
      shop: this.shop,
      trim: this.trim,
      fine: this.fine,
      pitched: this.pitched,
      crown: this.crown,
    })) {
      p.mesh.name = 'world:' + n;
      scene.add(p.mesh);
    }
    const near = { max: blocks * 60, range: close },
      far = { max: blocks * 60, from: close + 1e-3, range: phone ? 130 : 260 },
      steps = {
        mat: 'metalDark' as const,
        geo: () =>
          boxes([
            [0, 0, 0.5, 3, 0.06, 1],
            [0, 0.95, 1, 3, 0.05, 0.05],
            [0, 0.45, 1, 3, 0.04, 0.04],
          ]),
      },
      ledge = {
        mat: 'concrete' as const,
        geo: () =>
          boxes(
            [
              [0, -0.16, 0.55, 3, 0.16, 1.1],
              [0, 0, 1.06, 3, 0.98, 0.07],
            ],
            'xXyYZ',
          ),
      };
    this.kits = {
      stairs: new Kit(ctx, 'fireStairs', near, steps),
      stairsLo: new Kit(ctx, 'fireStairsLo', far, steps),
      balcony: new Kit(ctx, 'balcony', { ...near, max: blocks * 90 }, ledge),
      // телефону вдали хватает плиты с ограждением
      balconyLo: new Kit(ctx, phone ? 'ledge' : 'balconyLo', { ...far, max: blocks * 90 }, ledge),
      aircon: new Kit(
        ctx,
        'aircon',
        { max: blocks * 70, range: phone ? 32 : 90 },
        { mat: 'plasticCity', geo: () => box().scale(0.8, 0.55, 0.32).translate(0, 0.08, 0.16) },
      ),
      cornice: new Kit(ctx, 'cornice', { max: blocks * 30, range: phone ? 40 : 140 }, undefined, ['metalPaint']),
      awning: new Kit(ctx, 'awning', { max: blocks * 30, range: phone ? 60 : 140 }, undefined, ['cloth']),
      barDoor: new Kit(ctx, 'barDoor', { max: blocks * 14, range: phone ? 45 : 110 }, undefined, ['metalPaint']),
      shutter: new Kit(ctx, 'shutter', { max: blocks * 24, range: phone ? 45 : 110 }, undefined, ['metalPaint']),
      canopy: new Kit(ctx, 'hotelCanopy', { max: blocks * 2, range: phone ? 80 : 180 }),
      tank: new Kit(ctx, 'tank', { max: blocks * 10, range: phone ? 30 : 90 }, { mat: 'metalRust', geo: lowTank }),
      tankLo: new Kit(ctx, 'tankLo', { max: blocks * 10, from: (phone ? 30 : 90) + 1e-3 }, { mat: 'metalRust', geo: lowTank }),
      antenna: new Kit(ctx, 'antenna', { max: blocks * 14, range: phone ? 110 : 200 }),
      billboard: new Kit(ctx, 'billboard', { max: blocks * 8, range: phone ? 40 : 150 }),
      billboardLo: new Kit(
        ctx,
        'billboardLo',
        { max: blocks * 8, from: (phone ? 40 : 150) + 1e-3 },
        {
          mat: 'metalDark',
          geo: () =>
            boxes(
              [
                [0, 1.15, 0, 6.1, 3.1, 0.12],
                [-2.2, 0, -0.5, 0.14, 3.4, 0.14],
                [2.2, 0, -0.5, 0.14, 3.4, 0.14],
              ],
              'xXYZz',
            ),
        },
      ),
      bulb: new Kit(
        ctx,
        'alleyBulb',
        { max: blocks * 12, range: phone ? 70 : 140 },
        { mat: 'glowWarm', geo: () => boxes([[0, 0, 0, 0.16, 0.12, 0.3]]) },
      ),
      konbini: new Kit(ctx, 'konbiniFront', { max: blocks * 3, range: phone ? 110 : 260 }),
    };
    this.hush();
    const { billboard, billboardLo, ...kits } = this.kits;
    this.parted = [this.trim, this.fine, ...Object.values(kits)];
  }
  /** В луже не видно: не тратим на них отражение. */
  private hush() {
    const { aircon, antenna, tank, tankLo, cornice, bulb } = this.kits;
    for (const p of [this.fine, this.crown, ...[aircon, antenna, tank, tankLo, cornice, bulb].flatMap(k => k.pools)])
      p.mesh.userData.noMirror = true;
  }
  get parts(): Record<string, { misses: number; used: number }> {
    const o: Record<string, { misses: number; used: number }> = {
      facade: this.facade,
      glass: this.glass,
      shop: this.shop,
      trim: this.trim,
      fine: this.fine,
      pitched: this.pitched,
      crown: this.crown,
    };
    for (const [n, k] of Object.entries(this.kits)) if (k.pools[0]) o[n] = k.pools[0];
    return o;
  }
  private get all() {
    return [this.facade, this.glass, this.shop, this.trim, this.fine, this.pitched, this.crown, ...Object.values(this.kits)];
  }
  /** Матрица детали дома: сдвиг в осях дома (x вправо вдоль фасада, z к улице), размер. */
  private at(h: House, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) {
    const c = Math.cos(h.yaw),
      s = Math.sin(h.yaw),
      e = this.m.elements;
    e[0] = c * sx;
    e[2] = -s * sx;
    e[5] = sy;
    e[8] = s * sz;
    e[10] = c * sz;
    e[1] = e[3] = e[4] = e[6] = e[7] = e[9] = e[11] = 0;
    e[12] = h.x - this.ctx.origin.x + c * x + s * z;
    e[13] = y;
    e[14] = h.z - this.ctx.origin.z - s * x + c * z;
    e[15] = 1;
    return this.m;
  }
  private bar(p: Pool, own: string, h: House, x: number, y: number, z: number, w: number, hh: number, d: number, k = 1.15) {
    const c = wallTone(h.style, h.tint, k, this.c);
    p.add(own, this.at(h, x, y, z, w, hh, d), c.r, c.g, c.b);
  }
  /** Коробка дома или его части от высоты y. */
  private shell(
    own: string,
    h: House,
    x: number,
    y: number,
    z: number,
    w: number,
    hh: number,
    d: number,
    h0: number,
    floors: number,
    below: number,
    lit: number,
    dis: number,
    style = h.style,
  ) {
    (style === 'glass' ? this.glass : this.facade).add(
      own,
      this.at(h, x, y, z, w, hh, d),
      w,
      hh,
      d,
      h.seed % 997,
      STYLES.indexOf(style),
      h.tint,
      lit,
      dis,
      h0,
      h.hf,
      floors,
      below,
    );
  }
  private house(b: Block, h: House, own: string, chunk: Chunk) {
    const r = rng(h.seed ^ 0x51ed27),
      dis = DISTRICT[b.district] ?? 3,
      { w, d, h0, hf, floors: n } = h,
      F = d / 2,
      H = h0 + hf * (n - 1),
      { trim, fine, kits } = this,
      s = h.style,
      si = STYLES.indexOf(s);
    // первый этаж: у магазинчика он утоплен, остальное — стена с витриной
    const store = h.base === 'konbini' && kits.konbini.ready && w > 6.4,
      tall = s === 'glass' && n > 14,
      cut = tall ? Math.floor(n * (0.35 + 0.35 * r())) : n,
      low = h0 + hf * (cut - 1),
      inset = tall ? 1 + r() * 1.6 : 0;
    if (store) {
      const D = 1.12;
      this.shell(b.key, h, 0, 0, -D / 2, w, h0, d - D, h0, 1, 0, 0, dis);
      this.shell(b.key, h, 0, h0, 0, w, low - h0 + PAR, d, 0, cut - 1, 1, h.lit, dis);
      const k = (w - 0.6) / 7;
      kits.konbini.add(own, this.at(h, 0, 0.02, F - D, k, 1, 1));
      for (const q of [-1, 1]) this.bar(trim, b.key, h, q * (w / 2 - 0.15), 0, F - D / 2, 0.3, h0, D, 1);
      this.bar(trim, b.key, h, 0, 3.2, F - D / 2, w, h0 - 3.2 + 0.02, D, 1);
    } else this.shell(b.key, h, 0, 0, 0, w, low + PAR, d, h0, cut, 0, h.lit, dis);
    if (tall)
      this.shell(
        b.key,
        h,
        r() < 0.5 ? 0 : inset * 0.4,
        low,
        -inset / 2,
        w - inset * 2,
        H - low + PAR,
        d - inset,
        0,
        n - cut,
        cut,
        h.lit,
        dis,
      );
    const [part, hex, pow] = SHOP[h.base],
      lit = r() < part ? 1 : 0,
      top = tall ? low : H;
    if (!store) {
      const sw = w - 0.5,
        sh = Math.max(2.4, h0 - 0.55);
      this.shop.add(b.key, this.at(h, 0, 0, F + 0.05, sw, sh, 1), sw, sh, 0, h.seed % 997, BASES.indexOf(h.base), h.tint, lit, dis);
      // простенки по краям и пояс над витриной дают ей глубину
      for (const q of [-1, 1]) this.bar(trim, own, h, q * (w / 2 - 0.14), 0, F + 0.07, 0.28, h0 - 0.4, 0.16, 0.95);
      this.bar(trim, own, h, 0, h0 - 0.42, F + 0.07, w, 0.42, 0.16, 1.05);
    }
    const tone = (hue: number, k = 1) => this.c.setHSL(hue, 0.45, 0.2 * k);
    if (h.base === 'bar') kits.barDoor.add(own, this.at(h, (w - 0.5) * 0.26, 0.14, F + 0.06), tone([0.02, 0.6, 0.1, 0.45][h.seed % 4]));
    else if (h.base === 'hotel') kits.canopy.add(own, this.at(h, 0, 0.14, F + 0.06));
    else if ((h.base === 'shop' && !lit) || h.base === 'garage') {
      const q = Math.max(1, Math.floor((w - 0.7) / 2.66));
      for (let i = 0; i < q; i++)
        kits.shutter.add(
          own,
          this.at(h, (i - (q - 1) / 2) * 2.66, 0.14, F + 0.06, 1, Math.min(1, (h0 - 1.1) / 2.7), 1),
          tone(0.1 + 0.5 * h.tint, 1.4),
        );
    } else if (h.base === 'shop' && h0 > 3.3 && r() < 0.45) {
      const q = Math.max(1, Math.round((w - 1) / 3)),
        c = tone([0, 0.33, 0.6, 0.08, 0.95][h.seed % 5]);
      for (let i = 0; i < q; i++)
        kits.awning.add(own, this.at(h, -(w - 1) / 2 + ((i + 0.5) * (w - 1)) / q, h0 - 1.62, F + 0.05, (w - 1) / q / 3, 0.7, 1), c);
    }
    if (lit && pow > 0.25) {
      const nx = Math.sin(h.yaw),
        nz = Math.cos(h.yaw);
      chunk.glow.push({
        x: h.x + nx * (F + 0.4),
        y: h0 * 0.5,
        z: h.z + nz * (F + 0.4),
        nx,
        nz,
        hw: w * 0.42,
        hh: h0 * 0.34,
        power: pow,
        hex,
      });
    }
    // лестница — подальше от торцевых вывесок
    const blades = h.signs.filter(q => q.kind === 'blade').map(q => q.at),
      side = blades.length ? -Math.sign(blades[0] || 1) : r() < 0.5 ? -1 : 1,
      stairs = h.stairs && w > 5 && n > 2,
      sx = side * Math.max(0, w / 2 - 2);
    if (stairs)
      for (let f = 1; f < n; f++)
        for (const k of [kits.stairs, kits.stairsLo]) k.add(own, this.at(h, sx, h0 + hf * (f - 1) + 0.3, F, 1, hf / 3.2, 1));
    const col = Math.max(1, Math.floor((w - 0.5) / STEP_W[si])),
      step = (w - 0.5) / col;
    if (s !== 'glass' && s !== 'flats') {
      const chance = [0.12, 0.3, 0, 0.16, 0, 0.12][si];
      for (let f = 1; f < Math.min(n, 9); f++)
        for (let c = 0; c < col; c++) {
          const x = -w / 2 + 0.25 + (c + 0.5) * step;
          if (r() < chance && !(stairs && Math.abs(x - sx) < 2.1) && !blades.some(q => Math.abs(q - x) < 1))
            kits.aircon.add(own, this.at(h, x, h0 + hf * (f - 1) + SILL[si] - 0.72, F));
        }
    }
    if (s === 'brick') {
      this.bar(trim, own, h, 0, top - 0.6, F + 0.1, w + 0.06, 0.4, 0.24, 1.35);
      this.bar(trim, own, h, 0, top - 0.1, F + 0.24, w + 0.1, 0.64, 0.5, 1.5);
      const q = Math.max(1, Math.round(w / 3)),
        tone = wallTone('brick', h.tint, 1.6, this.c);
      for (let i = 0; i < q; i++) kits.cornice.add(own, this.at(h, -w / 2 + ((i + 0.5) * w) / q, top - 0.42, F, w / q / 3, 1, 1), tone);
      if (n > 3) this.bar(trim, own, h, 0, h0 + hf - 0.1, F + 0.06, w, 0.22, 0.16, 1.4);
      for (let i = 0, k = Math.floor(w / 1.1); i < k; i++)
        this.bar(fine, own, h, -w / 2 + ((i + 0.5) * w) / k, top - 1.05, F + 0.2, 0.18, 0.32, 0.36, 1.4);
    } else if (s === 'pencil') {
      for (const q of [-1, 1]) this.bar(trim, own, h, q * (w / 2 - 0.13), h0, F + 0.1, 0.26, top - h0 + 0.5, 0.24, 1.15);
      this.bar(trim, own, h, 0, top - 0.1, F + 0.02, w, 0.68, 0.2, 1.05);
      for (let f = 1; f < n; f++) this.bar(fine, own, h, 0, h0 + hf * f - 0.12, F + 0.05, w - 0.5, 0.2, 0.14, 1.25);
    } else if (s === 'glass') {
      const k = Math.max(2, Math.round(w / 4.8));
      for (let i = 0; i <= k; i++) this.bar(trim, own, h, -w / 2 + 0.1 + ((w - 0.2) * i) / k, h0, F + 0.12, 0.2, top - h0, 0.28, 1.1);
      this.bar(trim, own, h, 0, h0 - 0.1, F + 0.9, Math.min(w, 9), 0.28, 1.9, 0.9);
      this.bar(trim, own, h, 0, top - 0.05, F, w + 0.1, 0.8, 0.3, 1.2);
      this.bar(this.crown, b.key, h, 0, H, -1, (w - inset * 2) * 0.62, 3.4, d * 0.5, 0.8);
    } else if (s === 'concrete') {
      for (let f = 1; f < n; f++) this.bar(fine, own, h, 0, h0 + hf * (f - 1) - 0.1, F + 0.1, w + 0.06, 0.24, 0.26, 1.15);
      this.bar(trim, own, h, 0, top - 0.15, F + 0.02, w + 0.1, 0.74, 0.24, 1.1);
    } else if (s === 'flats') {
      const bw = w - 0.5,
        q = Math.max(1, Math.round(bw / 3));
      for (let f = 1; f < n; f++)
        for (let i = 0; i < q; i++) {
          const x = -bw / 2 + ((i + 0.5) * bw) / q,
            y = h0 + hf * (f - 1) + 0.1;
          for (const k of [kits.balcony, kits.balconyLo]) k.add(own, this.at(h, x, y, F, bw / q / 3, 1, 1));
          if (r() < 0.45) kits.aircon.add(own, this.at(h, x + 0.7, y + 0.02, F));
        }
      this.bar(trim, own, h, 0, top - 0.1, F + 0.5, w, 0.25, 1.2, 1.05);
    } else {
      this.bar(trim, own, h, 0, h0 - 0.05, F + 0.3, w - 0.2, 0.14, 0.75, 0.8);
      if (h.roof !== 'pitched') this.bar(trim, own, h, 0, top - 0.2, F + 0.03, w + 0.12, 0.7, 0.24, 1.2);
    }
    this.roof(b, h, own, H, r);
    this.rear(b, h, H, r, dis);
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
  /** Задний дом закрывает щели между соседями. У углов квартала — сколько помещается. */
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
    if (L <= 0 || R <= 0) return;
    this.shell(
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
      h.style === 'glass' ? 'concrete' : h.style,
    );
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
      this.bar(this.fine, own, h, x, 0, F - deep, gap + 0.1, 1.5 + r() * 0.9, 0.14, 0.8);
      this.bar(this.trim, own, h, x, 5.2 + r() * 3, F - deep - 1, gap + 0.1, 0.5, 0.6, 0.7);
      if (r() < 0.6) {
        const y = 2.7,
          z = F - Math.min(deep + 2, h.d - 1);
        this.kits.bulb.add(own, this.at(h, h.w / 2 + 0.12, y, z));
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
  private roof(b: Block, h: House, own: string, H: number, r: () => number) {
    const { trim, kits } = this,
      { w, d } = h,
      F = d / 2;
    if (h.roof === 'pitched') {
      const c = wallTone('concrete', h.tint, 0.55, this.c);
      this.pitched.add(b.key, this.at(h, 0, H - 0.02, 0, w + 0.5, 1.3 + d * 0.09, d + 1), c.r, c.g, c.b);
      return;
    }
    if (h.style !== 'glass' && h.floors > 3 && w > 6) this.bar(this.crown, b.key, h, (r() - 0.5) * (w - 4), H, -F + 3, 3, 2.5, 3.2, 0.9);
    if (h.roof === 'tank')
      for (const k of [kits.tank, kits.tankLo])
        k.add(own, this.at(h, (r() < 0.5 ? -1 : 1) * Math.max(0, w / 2 - 2.2), H, F - 2.6, 1, 1, 1));
    else if (h.roof === 'aircon')
      for (let i = 0, k = 1 + Math.floor(r() * 3); i < k; i++)
        this.bar(this.crown, b.key, h, -w / 2 + 1.3 + i * 1.7, H, F - 1.8, 1.3, 1.5, 1, 1.1);
    else if (h.roof === 'antenna') kits.antenna.add(own, this.at(h, (r() - 0.5) * (w - 2.4), H, F - 1.6));
    else if (h.roof === 'billboard') {
      const q = h.signs.find(q => q.kind === 'roof');
      if (!q) return;
      if (kits.billboard.ready)
        for (const k of [kits.billboard, kits.billboardLo])
          k.add(b.key, this.at(h, q.at, q.y - (2.7 * q.h) / 2.9, F - 0.85, q.w / 5.9, q.h / 2.9, 1));
      else for (const k of [-0.4, 0, 0.4]) this.bar(this.crown, b.key, h, q.at + k * q.w, H, F - 1.05, 0.16, q.y + q.h / 2 - H, 0.16, 0.5);
    }
  }
  /** Середина квартала: корпуса, которые видны над крышами первого ряда. */
  private core(b: Block) {
    const r = rng(b.seed ^ 0x2f6b),
      [h1, h2, chance, tower] = CORE[b.district] ?? CORE.plain,
      dis = DISTRICT[b.district] ?? 3,
      // углы середины: от узла внутрь на полдороги, тротуар и глубину домов
      q = b.nodes.map((n, i) => {
        const sj = b.streets[i === 0 || i === 1 ? 0 : 2],
          si = b.streets[i === 0 || i === 3 ? 3 : 1],
          a = (i === 0 || i === 3 ? 1 : -1) * (si.road / 2 + si.walk + 18),
          c = (i < 2 ? 1 : -1) * (sj.road / 2 + sj.walk + 18);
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
        if (r() < 0.12) continue;
        const c = p((i + 0.5) / nu, (j + 0.5) / nv),
          high = r() < chance,
          H = high ? tower * (0.6 + 0.4 * r()) : h1 + (h2 - h1) * r() * r(),
          k = high ? 0.55 + r() * 0.2 : 0.75 + r() * 0.3,
          style: HouseStyle = high && r() < 0.6 ? 'glass' : r() < 0.5 ? 'concrete' : b.district === 'lanes' ? 'flats' : 'brick',
          hf = 3.2,
          h = { x: c.x, z: c.z, yaw, tint: r(), seed: Math.floor(r() * 1e6), hf, style } as House;
        this.shell(b.key, h, 0, 0, 0, (W / nu) * k, H, (D / nv) * k, 0, Math.floor(H / hf), 0, 0.1 + r() * 0.2, dis);
        if (high) this.bar(this.crown, b.key, h, 0, H, 0, (W / nu) * k * 0.5, 3.5, (D / nv) * k * 0.5, 0.8);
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
        fx = h.x + Math.sin(h.yaw) * (h.d / 2 + 3),
        fz = h.z + Math.cos(h.yaw) * (h.d / 2 + 3);
      let best = list[0],
        bd = Infinity;
      for (const c of list)
        for (let j = 0; j < c.pts.length; j += 2) {
          const q = (c.pts[j] - fx) ** 2 + (c.pts[j + 1] - fz) ** 2;
          if (q < bd) ((bd = q), (best = c));
        }
      this.house(b, h, best.key, best);
      this.alley(b, h, best.key, best);
      if (i % 2) yield;
    }
  }
  drop(key: string) {
    for (const p of this.all) p.drop(key);
    for (const c of this.chunks.get(key) ?? []) {
      for (const p of this.all) p.drop(c.key);
      if (c.lit) this.ctx.world.lamps.drop(c.key);
    }
    this.chunks.delete(key);
  }
  /** Расстояния до половин сторон, свет витрин, коробки домов. */
  show(seen: readonly Seen[], x: number, z: number) {
    const { far, ctx } = this;
    this.seen = seen;
    for (const { key, dist } of seen) {
      const l = this.chunks.get(key);
      if (!l) continue;
      for (const c of l) {
        let q = Infinity;
        if (dist <= far) for (let j = 0; j < c.pts.length; j += 2) q = Math.min(q, Math.hypot(c.pts[j] - x, c.pts[j + 1] - z));
        c.dist = q = dist <= far ? Math.max(dist, q - 8) : dist;
        // свет витрин — только рядом: ламп на весь город не хватит
        if (!c.lit && q < 150 && c.glow.length) {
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
        } else if (c.lit && q > 175) {
          c.lit = false;
          ctx.world.lamps.drop(c.key);
        }
      }
    }
    for (const p of [this.facade, this.glass, this.shop, this.pitched]) p.show(seen);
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
    for (const p of [this.crown, ...this.kits.billboard.pools, ...this.kits.billboardLo.pools]) p.show(blocks.list);
  }
  shift(dx: number, dz: number) {
    for (const p of this.all) p.shift(dx, dz);
  }
}
