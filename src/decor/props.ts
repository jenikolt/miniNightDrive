// Мелочь улицы: фонари, столбы, автоматы, припаркованные машины. Кусок квартала — хозяин предмета, дальность у каждого своя.
import * as THREE from 'three';
import type { Block, Prop, PropKind } from '../sim/schema';
import type { Ctx, MatName } from '../core/types';
import type { Pool } from '../core/pool';
import { chance, place, PropPool, type LampBook, type PropOptions } from './kit';
import type { Chunks } from './chunks';
import type { SignLayer } from './sign-layer';
import { LO } from './lo';
import { steamPool } from './steam';
import { Wires } from './wires';
/** Краска: машины и автоматы. Тёмные и выцветшие, белый — редкость. */
const col = (l: string[]) => l.map(c => new THREE.Color(c)),
  CARS = col(['#5a1f1c', '#22344a', '#8a8a86', '#3a3f38', '#6b5a3c', '#1b1c20', '#a39a84', '#35505a']),
  VEND = col(['#9c2420', '#c9ccd0', '#1f4a86', '#c4c0b0', '#1f6b5c']),
  BIKES = col(['#3a4a6a', '#7a2f2a', '#8a8d92', '#2f5a48']),
  CRATES = col(['#a8801e', '#8a2a1e', '#a8801e', '#2a4a78']),
  POSTS = col(['#9a2a22', '#9a2a22', '#24466a', '#9a2a22']),
  HYDR = col(['#8a2a20', '#a8862a', '#8a2a20', '#7a7c80']);
type Put = (key: string, p: Prop, seed: number) => void;
export class PropLayer {
  pools: Pool[] = [];
  private kits: PropPool[] = [];
  private put: Partial<Record<PropKind, Put>> = {};
  private wires: Wires;
  private amber: Pool[] = [];
  constructor(
    private ctx: Ctx,
    private lamps: LampBook,
    private chunks: Chunks,
    signs: SignLayer,
  ) {
    const low = ctx.quality.level < 2,
      far = (phone: number, desk: number) => (low ? phone : desk),
      { assets } = ctx,
      kit = (name: string, o: PropOptions) => {
        const k = new PropPool(ctx, name, o);
        this.kits.push(k);
        this.pools.push(...k.pools);
        return k;
      },
      /** Подробная вблизи, простая вдали; простой модели нет — подробная на всю даль. */
      pair = (name: string, o: PropOptions, cut: number) => {
        const lo = assets.has(name + 'Lo'),
          a = kit(name, { ...o, range: lo ? cut : o.range });
        return lo ? [a, kit(name + 'Lo', { ...o, from: cut + 1e-3 })] : [a];
      },
      at = (p: Prop, y = 0) => place(ctx, p.x, y, p.z, p.yaw),
      node = (k: PropPool, n: string, x: number, y: number, z: number) => k.at.get(n) ?? new THREE.Vector3(x, y, z),
      Y = 0.14;
    // фонари
    const post = pair('lampPost', { max: 3200, range: far(200, 280), box: ['metalDark', 0.14, 7.5, 0.14] }, far(32, 45)),
      lane = kit('lampLane', { max: 1600, range: far(140, 230), box: ['metalDark', 0.12, 4.5, 0.12] }),
      bulbPost = node(post[0], 'bulb', 0, 7.36, 2.2),
      bulbLane = node(lane, 'bulb', 0, 4.1, 0.6);
    this.put.lamp = (key, p, seed) => {
      const small = p.v === 1,
        b = small ? bulbLane : bulbPost,
        m = at(p, Y);
      if (small) lane.add(key, m);
      else for (const k of post) k.add(key, m);
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw),
        // лампы разного возраста: старые желтее и слабее
        age = chance(seed, 3);
      lamps.add(key, p.x + c * b.x + s * b.z, b.y + Y, p.z - s * b.x + c * b.z, 1, 0.43 + 0.1 * age, 0.133 + 0.1 * age, (small ? 0.75 : 1) * (0.85 + 0.3 * age), small ? 15 : 22);
    };
    // столбы с проводами
    const pole = pair('pole', { max: 2000, range: far(130, 260), box: ['concrete', 0.3, 9, 0.3] }, far(32, 45));
    this.put.pole = (key, p) => {
      for (const k of pole) k.add(key, at(p, Y));
    };
    this.wires = new Wires(ctx, chunks, [
      node(pole[0], 'wire1', -0.13, 8.65, -0.7), node(pole[0], 'wire2', -0.13, 8.65, 0.7), node(pole[0], 'wire3', -0.13, 7.95, -0.53), node(pole[0], 'wire4', -0.13, 7.95, 0.53),
    ]);
    this.pools.push(this.wires.pool);
    // автоматы: холодный свет в тёмном переулке
    const vend = kit('vending', { max: 2200, split: true, range: far(110, 200), tint: 'plasticCity', box: ['vendingFace', 1, 1.83, 0.8] });
    this.put.vending = (key, p, seed) => {
      vend.add(key, at(p, Y), VEND[(p.v + (seed % 3)) % VEND.length]);
      const s = Math.sin(p.yaw),
        c = Math.cos(p.yaw);
      lamps.add(key, p.x + s * 0.42, Y + 1.1, p.z + c * 0.42, 0.8, 0.92, 1, 0.6, 9, 0.44, 0.7, s, c);
    };
    // машины у бордюра
    const model = assets.has('carParked') ? 'carParked' : assets.has('carBody') ? 'carBody' : '',
      cars: PropOptions = { max: 1300, range: far(30, 60), tint: 'carPaint', split: true, recolor: { cassette: '#5e6066', lampRed: '#6a1410', chrome: '#7c7e84', rubber: '#101012' }, box: ['metalDark', 1.66, 1.32, 4.4] },
      car = [kit(model || 'carParked', cars), kit('carLo', { ...cars, shape: LO.car(), from: cars.range! + 1e-3, range: far(110, 200) })];
    this.put.car = (key, p, seed) => {
      for (const k of car) k.add(key, at(p), CARS[(p.v + seed) % CARS.length]);
    };
    // светофоры ночью мигают жёлтым: ждать никого не заставляют
    const signal = kit('signal', { max: 700, range: far(80, 150), skip: ['red', 'amber', 'green'], box: ['metalDark', 0.16, 6, 0.16] });
    let blink: PropPool | null = null;
    if (assets.has('signal')) {
      blink = kit('signal', { max: 700, range: far(130, 300), only: ['amber'] });
      this.amber = blink.pools;
    }
    this.put.signal = (key, p) => {
      signal.add(key, at(p, Y));
      blink?.add(key, at(p, Y));
    };
    // будка телефона светится сама
    const phone = kit('phone', { max: 420, range: far(80, 110), box: ['glowCold', 0.9, 2.3, 0.9] });
    this.put.phone = (key, p) => {
      phone.add(key, at(p, Y));
      signs.plate(key, '公衆電話', p.x + Math.sin(p.yaw) * 0.43, Y + 2.195, p.z + Math.cos(p.yaw) * 0.43, p.yaw, 0.8, 0.15);
      lamps.add(key, p.x, 1.9, p.z, 0.85, 0.95, 1, 0.45, 8, 0.42, 0.9, Math.sin(p.yaw), Math.cos(p.yaw));
    };
    // мелочь под ногами
    const small: [PropKind, number, number, number, [MatName, number, number, number], MatName?, THREE.Color[]?][] = [
      ['hydrant', 700, 65, 90, ['metalPaint', 0.4, 0.75, 0.4], 'metalPaint', HYDR],
      ['bin', 2000, 65, 100, ['metalDark', 0.6, 0.87, 0.6]],
      ['crates', 1600, 65, 100, ['plasticCity', 1, 0.95, 0.45], 'plasticCity', CRATES],
      ['bike', 2600, 65, 100, ['metalPaint', 0.15, 1, 1.7], 'metalPaint', BIKES],
      ['planter', 4000, 70, 110, ['foliage', 0.98, 0.87, 0.5]],
      ['mailbox', 600, 65, 100, ['metalPaint', 0.58, 1.2, 0.57], 'metalPaint', POSTS],
      ['cone', 900, 60, 90, ['plasticCity', 0.36, 0.7, 0.36]],
      ['bench', 500, 60, 90, ['metalRust', 1.56, 0.45, 0.5]],
      ['manhole', 2000, 22, 70, ['metalDark', 0.7, 0.01, 0.7]],
    ];
    for (const [kind, max, phone, desk, box, tint, paint] of small) {
      const o: PropOptions = { max, range: far(phone, desk), box, tint, flat: true },
        lo = LO[kind as keyof typeof LO],
        cut = far(30, 45),
        k = lo ? [kit(kind, { ...o, range: cut }), kit(kind + 'Lo', { ...o, shape: lo(), from: cut + 1e-3 })] : [kit(kind, o)],
        y = kind === 'manhole' ? 0.004 : Y;
      this.put[kind] = (key, p) => {
        for (const q of k) q.add(key, at(p, y), paint?.[p.v % paint.length]);
      };
    }
    const steam = steamPool(ctx);
    ctx.scene.add(steam.mesh);
    this.pools.push(steam);
    this.put.steam = (key, p, seed) => {
      const h = 3.2 + 2.2 * chance(seed, 2);
      steam.add(key, at(p, 0.03), chance(seed, 1), h * 0.95, h, 0);
    };
  }
  *build(b: Block): Generator<void, void, void> {
    for (let i = 0; i < b.props.length; i++) {
      const p = b.props[i];
      this.put[p.kind]?.(this.chunks.of(b.key, p.x, p.z), p, Math.floor(chance(b.seed, i) * 1e9));
      if (i % 12 === 11) yield;
    }
    yield;
    yield* this.wires.build(b);
  }
  forget(block: string) {
    this.wires.drop(block);
  }
  update(t: number) {
    const on = this.ctx.settings.calm || t % 1.2 < 0.65;
    for (const p of this.amber) p.mesh.visible = on && p.mesh.count > 0;
  }
}
