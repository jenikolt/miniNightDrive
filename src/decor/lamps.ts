// Фонари трёх видов света. Цвет и вид — свойство улицы: по ним улицы и различаются. Светящиеся лампы всех фонарей — один вызов, их видно до края города.
import * as THREE from 'three';
import type { Block, Prop, Street } from '../sim/schema';
import type { Ctx } from '../core/types';
import { Pool } from '../core/pool';
import { chance, place, PropPool, type LampBook } from './kit';
import { LAMPS } from './stand';
type Model = keyof typeof LAMPS | 'lampLane';
/** Натриевый янтарный, ртутный зеленоватый, холодный белый: линейный цвет и сила. */
export const LIGHT = [
  { c: [1, 0.45, 0.15], k: 1 },
  { c: [0.56, 1, 0.74], k: 0.8 },
  { c: [0.7, 0.86, 1], k: 0.95 },
] as const;
/** Полуразмеры светящейся части. */
const BULB: Record<Model, [number, number, number]> = {
  lampPost: [0.13, 0.07, 0.3],
  lampPost1: [0.24, 0.08, 0.24],
  lampPost2: [0.14, 0.03, 0.46],
  lampCobra: [0.15, 0.08, 0.32],
  lampGlobe: [0.2, 0.2, 0.2],
  lampLane: [0.1, 0.09, 0.1],
};
/** Сила и дальность по высоте плафона: под любым фонарём на асфальте одинаково светло. */
const POWER: Record<Model, [number, number]> = {
  lampPost: [2.9, 26],
  lampPost1: [2.9, 25],
  lampPost2: [2.9, 26],
  lampCobra: [5, 34],
  lampGlobe: [1.05, 18],
  lampLane: [1.2, 18],
};
export class Lampposts {
  pools: Pool[] = [];
  /** Лампы: сплюснутый шар, цвет — у экземпляра. */
  private bulbs: Pool[];
  private posts = new Map<Model, PropPool[]>();
  private c = new THREE.Color();
  constructor(
    private ctx: Ctx,
    private book: LampBook,
    private y: number,
  ) {
    const low = ctx.quality.level < 2,
      cut = low ? 32 : 45,
      range = low ? 200 : 300,
      kit = (name: string, max: number, from: number, to: number, stand?: ReturnType<(typeof LAMPS)['lampPost']>) => {
        const k = new PropPool(ctx, name, { max, from, range: to, stand, dark: true });
        this.pools.push(...k.pools);
        return k;
      };
    for (const n of Object.keys(LAMPS) as (keyof typeof LAMPS)[]) {
      const st = LAMPS[n](),
        max = n === 'lampPost' ? 2600 : 1500,
        lo = ctx.assets.has(n + 'Lo');
      this.posts.set(n, lo ? [kit(n, max, 0, cut), kit(n + 'Lo', max, cut + 1e-3, range)] : [kit(n, max, 0, range, st)]);
    }
    this.posts.set('lampLane', [kit('lampLane', 1600, 0, cut), kit('lampLaneLo', 1600, cut + 1e-3, low ? 140 : 230, LAMPS.lampPost(4.3, 0.6, 0.3))]);
    const mat = ctx.mats.get('glowCold').clone() as THREE.MeshStandardMaterial;
    mat.name = 'glowCold';
    mat.color.set(0xffffff);
    // вблизи круглые, вдали — искра в восемь граней
    this.bulbs = [0, 1].map(lo => {
      const p = new Pool(lo ? new THREE.OctahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, low ? 1 : 2), mat, { max: 6000, attrs: { instanceColor: 3 }, ...(lo ? { from: cut + 1e-3 } : { range: cut }) });
      p.mesh.instanceColor = p.mesh.geometry.getAttribute('instanceColor') as THREE.InstancedBufferAttribute;
      p.mesh.name = 'decor:bulb' + (lo ? 'Lo' : '');
      ctx.scene.add(p.mesh);
      this.pools.push(p);
      return p;
    });
  }
  private model(b: Block, s: Street, p: Prop): Model {
    if (p.v === 1) return 'lampLane';
    if (s.bridge || b.plan === 'park' || b.plan === 'water') return 'lampGlobe';
    if (s.lamp === 0) return s.kind === 'avenue' ? 'lampCobra' : 'lampPost';
    return s.lamp === 1 ? 'lampPost1' : 'lampPost2';
  }
  /** Светящаяся лампа в абсолютной точке: видна издали, свет на землю — отдельно, через книгу ламп. */
  bulb(key: string, x: number, y: number, z: number, yaw: number, size: readonly [number, number, number], c: readonly number[], k = 1) {
    const m = place(this.ctx, x, y, z, yaw, ...size);
    for (const p of this.bulbs) p.add(key, m, c[0] * k, c[1] * k, c[2] * k);
  }
  put(key: string, b: Block, s: Street, p: Prop, seed: number) {
    const name = this.model(b, s, p),
      kits = this.posts.get(name)!,
      q = kits[0].at.get('bulb') ?? new THREE.Vector3(0, 4.1, 0.6),
      m = place(this.ctx, p.x, this.y, p.z, p.yaw);
    for (const k of kits) k.add(key, m);
    const cos = Math.cos(p.yaw),
      sin = Math.sin(p.yaw),
      x = p.x + cos * q.x + sin * q.z,
      z = p.z - sin * q.x + cos * q.z,
      y = q.y + this.y,
      // лампы разного возраста: старые желтее и слабее
      age = chance(seed, 3),
      L = LIGHT[s.lamp] ?? LIGHT[0],
      c = [L.c[0], L.c[1] * (0.94 + 0.12 * age), L.c[2] * (0.85 + 0.3 * age)],
      [k, range] = POWER[name],
      // на тёмной улице фонарь один на полсотни метров: остров света должен быть полным
      power = L.k * k * (0.85 + 0.3 * age) * (s.mood === 'dark' ? 1.25 : 1);
    this.bulb(key, x, y, z, p.yaw, BULB[name], c, 1.1);
    this.book.add(key, x, y - 0.12, z, c[0], c[1], c[2], power, range);
  }
}
