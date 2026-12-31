// Запасы домов: коробки с фасадом, витрины, простые детали, модели из city.glb. Матрица детали считается в осях дома.
import * as THREE from 'three';
import type { BaseKind, House, HouseStyle } from '../sim/schema';
import type { Ctx } from '../core/types';
import { Pool } from '../core/pool';
import palette from '../art/palette.json';
import { airconLo, box, boxes, front, gable, Kit, lowTank, tinted } from './kit';
export const STYLES: HouseStyle[] = ['brick', 'pencil', 'glass', 'concrete', 'flats', 'tile', 'wood', 'shed', 'deck', 'slab', 'deco'];
export const BASES: BaseKind[] = ['shop', 'konbini', 'bar', 'office', 'lobby', 'house', 'garage', 'hotel', 'blank'];
/** Парапет — часть коробки: силуэт крыши не меняется, когда вдали гаснет навесное. */
export const PAR = 0.55;
const wallOf = new Map<string, THREE.Color[]>();
export const wallTone = (style: HouseStyle, t: number, k: number, o: THREE.Color) => {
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
  | 'konbini'
  | 'porch'
  | 'porchLo'
  | 'gate'
  | 'gateLo'
  | 'rail'
  | 'railLo'
  | 'vent'
  | 'pipes';
export class Parts {
  facade: Pool;
  glass: Pool;
  /** Задние дома, середина квартала, верх башен: в луже не видны. */
  back: Pool;
  shop: Pool;
  trim: Pool;
  fine: Pool;
  pitched: Pool;
  /** То, что рисует силуэт крыш: видно на всю даль. */
  crown: Pool;
  /** Плиты открытых ярусов стоянки: у них нужна нижняя грань — освещённый потолок. */
  tier: Pool;
  kits: Record<KitName, Kit>;
  private m = new THREE.Matrix4();
  c = new THREE.Color();
  far: number;
  phone: boolean;
  constructor(
    private ctx: Ctx,
    blocks: number,
  ) {
    const { mats, scene, quality } = ctx,
      phone = (this.phone = quality.level < 2),
      shell = { aSize: 4, aLook: 4, aFloor: 4 },
      mid = (this.far = phone ? 120 : 230),
      close = phone ? 26 : 70,
      // телефон смотрит только с улицы: крыш сверху не видно, верхних граней нет
      wall = phone ? 'xXZz' : 'xXYZz';
    this.facade = new Pool(box(wall), mats.get('facade'), { max: blocks * 85, attrs: shell });
    this.glass = new Pool(box(wall), mats.get('facadeGlass'), { max: blocks * 16, attrs: shell });
    this.back = new Pool(box(wall), mats.get('facade'), { max: blocks * 60, attrs: shell });
    this.shop = new Pool(front(), mats.get('shopfront'), { max: blocks * 50, attrs: { aSize: 4, aLook: 4 } });
    // задней грани не видно никогда, она в стене
    this.trim = tinted(box('xXyYZ'), mats.get('concrete'), { max: blocks * 300, range: mid });
    this.fine = tinted(box('xXyYZ'), mats.get('concrete'), { max: blocks * 300, range: phone ? 40 : 130 });
    this.crown = tinted(box(wall), mats.get('concrete'), { max: blocks * 60 });
    this.tier = new Pool(box(phone ? 'xXyZz' : 'xXyYZz'), mats.get('facade'), { max: blocks * 8, attrs: shell });
    this.pitched = tinted(gable(), mats.get('roofTop'), { max: blocks * 24 });
    for (const [n, p] of Object.entries({
      facade: this.facade,
      back: this.back,
      glass: this.glass,
      shop: this.shop,
      trim: this.trim,
      fine: this.fine,
      pitched: this.pitched,
      crown: this.crown,
      tier: this.tier,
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
    const porch = {
        mat: 'metalPaint' as const,
        geo: () =>
          boxes([
            [0, 0, 0.7, 2.4, 0.18, 1.4],
            [0, 2.5, 0.75, 3, 0.1, 1.5],
            [-1.4, 0, 1.4, 0.1, 2.5, 0.1],
            [1.4, 0, 1.4, 0.1, 2.5, 0.1],
            [0, 0.18, 0.04, 0.95, 2.05, 0.06],
          ]),
      },
      gate = {
        mat: 'metalPaint' as const,
        geo: () =>
          boxes(
            [
              [0, 0, 0.06, 3.6, 3.5, 0.1],
              [0, 3.5, 0.16, 3.9, 0.35, 0.32],
            ],
            'xXyYZ',
          ),
      },
      rail = { mat: 'concrete' as const, geo: () => boxes([[0, 0.05, 1.26, 3, 0.98, 0.06]], 'YZz') };
    this.kits = {
      stairs: new Kit(ctx, 'fireStairs', near, steps),
      stairsLo: new Kit(ctx, 'fireStairsLo', phone ? { ...far, range: 90 } : far, steps),
      balcony: new Kit(ctx, phone ? 'balconyLo' : 'balcony', { ...near, max: blocks * 90 }, ledge),
      // телефону вдали хватает плиты с ограждением
      balconyLo: new Kit(ctx, phone ? 'ledge' : 'balconyLo', { ...far, max: blocks * 90 }, ledge),
      aircon: new Kit(
        ctx,
        phone ? '' : 'aircon',
        { max: blocks * 70, range: phone ? 60 : 90 },
        phone
          ? { mat: 'solid', geo: () => airconLo(ctx) }
          : { mat: 'plasticCity', geo: () => box().scale(0.8, 0.55, 0.32).translate(0, 0.08, 0.16) },
      ),
      cornice: new Kit(ctx, 'cornice', { max: blocks * 30, range: phone ? 60 : 140 }, undefined, ['metalPaint']),
      awning: new Kit(ctx, 'awning', { max: blocks * 30, range: phone ? 60 : 140 }, undefined, ['cloth']),
      barDoor: new Kit(ctx, 'barDoor', { max: blocks * 14, range: phone ? 45 : 110 }, undefined, ['metalPaint']),
      shutter: new Kit(ctx, 'shutter', { max: blocks * 24, range: phone ? 50 : 110 }, undefined, ['metalPaint']),
      canopy: new Kit(ctx, 'hotelCanopy', { max: blocks * 2, range: phone ? 80 : 180 }),
      tank: new Kit(ctx, phone ? '' : 'tank', { max: blocks * 10, range: phone ? -1 : 90 }, { mat: 'metalRust', geo: lowTank }),
      tankLo: new Kit(ctx, 'tankLo', { max: blocks * 10, from: phone ? 0 : 90 + 1e-3 }, { mat: 'metalRust', geo: lowTank }),
      antenna: new Kit(ctx, 'antenna', { max: blocks * 14, range: phone ? 70 : 200 }),
      billboard: new Kit(ctx, 'billboard', { max: blocks * 8, range: phone ? -1 : 150 }),
      billboardLo: new Kit(
        ctx,
        'billboardLo',
        { max: blocks * 8, from: phone ? 0 : 150 + 1e-3 },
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
        { max: blocks * 20, range: phone ? 70 : 140 },
        { mat: 'glowWarm', geo: () => boxes([[0, 0, 0, 0.16, 0.12, 0.3]]) },
      ),
      konbini: new Kit(ctx, 'konbiniFront', { max: blocks * 3, range: phone ? 110 : 260 }),
      porch: new Kit(ctx, 'porch', { ...near, max: blocks * 20 }, porch, ['metalPaint']),
      porchLo: new Kit(ctx, 'porchLo', { ...far, range: phone ? 90 : 200, max: blocks * 20 }, porch, ['metalPaint']),
      gate: new Kit(ctx, 'garageDoor', { ...near, max: blocks * 8 }, gate, ['metalPaint']),
      gateLo: new Kit(ctx, 'garageDoorLo', { ...far, max: blocks * 8 }, gate, ['metalPaint']),
      rail: new Kit(ctx, 'galleryRail', { ...near, max: blocks * 70 }, rail),
      railLo: new Kit(ctx, 'galleryRailLo', { ...far, max: blocks * 70 }, rail),
      // телефону хватает прямых стояков и коробов: минус два вызова
      pipes: new Kit(ctx, phone ? '' : 'pipeSet', { max: blocks * 60, range: 70 }),
      vent: new Kit(ctx, phone ? '' : 'ventBig', { max: blocks * 8, range: 200 }),
    };
    this.hush();
  }
  /** В луже не видно: не тратим на них отражение. */
  hush() {
    const { aircon, antenna, tank, tankLo, cornice, bulb, barDoor, shutter, billboardLo } = this.kits;
    for (const p of [
      this.fine,
      this.crown,
      ...(this.phone ? [this.back, this.pitched] : []),
      ...[aircon, antenna, tank, tankLo, cornice, bulb].flatMap(k => k.pools),
      // тёмное на тёмной стене: телефон отражает только светящееся
      ...(this.phone ? [barDoor, shutter, billboardLo].flatMap(k => k.pools.filter(p => !/glow/.test(p.mesh.name))) : []),
    ])
      p.mesh.userData.noMirror = true;
  }
  get parts(): Record<string, { misses: number; used: number }> {
    const o: Record<string, { misses: number; used: number }> = {
      facade: this.facade,
      back: this.back,
      glass: this.glass,
      shop: this.shop,
      trim: this.trim,
      fine: this.fine,
      pitched: this.pitched,
      crown: this.crown,
      tier: this.tier,
    };
    for (const [n, k] of Object.entries(this.kits)) if (k.pools[0]) o[n] = k.pools[0];
    return o;
  }
  get all() {
    return [this.facade, this.back, this.glass, this.shop, this.trim, this.fine, this.pitched, this.crown, this.tier, ...Object.values(this.kits)];
  }
  /** Матрица детали дома: сдвиг в осях дома (x вправо вдоль фасада, z к улице), размер. */
  at(h: House, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) {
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
  /** Наклонная плита: up — на сколько передний край выше заднего, y — высота нижней грани посередине. */
  slope(p: Pool, own: string, h: House, x: number, y: number, z: number, w: number, hh: number, d: number, up: number, k = 1) {
    const c = wallTone(h.style, h.tint, k * 4, this.c),
      m = this.at(h, x, y, z, w, hh, d);
    m.elements[9] = up;
    p.add(own, m, c.r, c.g, c.b);
  }
  /** То же вдоль фасада: up — на сколько правый край выше левого. */
  ramp(p: Pool, own: string, h: House, x: number, y: number, z: number, w: number, hh: number, d: number, up: number, k = 1) {
    const c = wallTone(h.style, h.tint, k * 4, this.c),
      m = this.at(h, x, y, z, w, hh, d);
    m.elements[1] = up;
    p.add(own, m, c.r, c.g, c.b);
  }
  /** Двускатная крыша: конёк вдоль x дома h, тон — от стиля. */
  gable(own: string, h: House, y: number, w: number, rise: number, d: number) {
    const mine = h.style === 'wood' || h.style === 'shed',
      c = wallTone(mine ? h.style : 'concrete', h.tint, mine ? 3.2 : 1.6, this.c);
    this.pitched.add(own, this.at(h, 0, y, 0, w, rise, d), c.r, c.g, c.b);
  }
  /** Плита яруса: борт снаружи, освещённый потолок снизу. */
  tierAt(own: string, h: House, x: number, y: number, z: number, w: number, hh: number, d: number, dis: number) {
    this.tier.add(own, this.at(h, x, y, z, w, hh, d), w, hh, d, h.seed % 997, STYLES.indexOf('deck'), h.tint, h.lit, dis, 0, h.hf, 0, 1);
  }
  bar(p: Pool, own: string, h: House, x: number, y: number, z: number, w: number, hh: number, d: number, k = 1.15) {
    // материал `concrete` сам серый: поднимаем, чтобы тон совпал со стеной
    const c = wallTone(h.style, h.tint, k * 4, this.c);
    p.add(own, this.at(h, x, y, z, w, hh, d), c.r, c.g, c.b);
  }
  /** Коробка дома или его части от высоты y. */
  shell(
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
    /** Не первый ряд: телефон не отражает. */
    back = false,
  ) {
    (this.phone && back ? this.back : style === 'glass' ? this.glass : this.facade).add(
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
}
