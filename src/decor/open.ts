// Открытые места: деревья, заборы и перила, заправка, стоянка, парк, щит, ориентиры.
import * as THREE from 'three';
import type { Block, Prop, PropKind } from '../sim/schema';
import type { Ctx } from '../core/types';
import type { Pool } from '../core/pool';
import { chance, place, PropPool, type LampBook, type PropOptions } from './kit';
import type { Lampposts } from './lamps';
import type { SignLayer } from './sign-layer';
import { FENCES, MARKS, PLACES } from './stand';
import { leafMat } from './leaves';
import { TREES, TreePool } from './trees';
export type Put = (key: string, p: Prop, seed: number, b: Block, k: number) => void;
const col = (l: string[]) => l.map(c => new THREE.Color(c)),
  /** Листва по видам дерева; у круглых кроны своя краска на каждую линию улицы: зелёные и золотые гинкго. */
  LEAF = [col(['#6a5a4a', '#5c5248']), col(['#4c5c36', '#435434', '#565f38']), col(['#2e4234', '#28392f', '#344634']), col(['#5a683c', '#646c40'])],
  GOLD = col(['#a07c2c', '#94702c', '#a98838']);
const tilt = new THREE.Quaternion(),
  turn = new THREE.Quaternion(),
  axis = new THREE.Vector3(),
  pos = new THREE.Vector3(),
  size = new THREE.Vector3(),
  mat4 = new THREE.Matrix4(),
  UP = new THREE.Vector3(0, 1, 0);
export function openPlaces(
  ctx: Ctx,
  lamps: LampBook,
  posts: Lampposts,
  signs: SignLayer,
  near: (b: Block, p: Prop) => number,
  put: Partial<Record<PropKind, Put>>,
  pools: Pool[],
  Y: number,
) {
  const low = ctx.quality.level < 2,
    far = (phone: number, desk: number) => (low ? phone : desk),
    { assets } = ctx,
    kit = (name: string, o: PropOptions) => {
      const k = new PropPool(ctx, name, o);
      pools.push(...k.pools);
      return k;
    },
    duo = (name: string, o: PropOptions, cut: number) => {
      const lo = assets.has(name + 'Lo');
      return lo ? [kit(name, { ...o, range: cut }), kit(name + 'Lo', { ...o, from: cut + 1e-3 })] : [kit(name, o)];
    },
    spot = { x: 0, z: 0 },
    /** Точка предмета в абсолютных метрах. */
    at = (p: Prop, x: number, z: number) => {
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw);
      spot.x = p.x + c * x + s * z;
      spot.z = p.z - s * x + c * z;
      return spot;
    },
    blinking: Pool[] = [];
  // деревья
  const mat = leafMat(ctx),
    trees = TREES.map(t => new TreePool(ctx, mat, t, 1800, far(30, 40), far(150, 300)));
  for (const t of trees) pools.push(...t.pools);
  put.tree = (key, p, seed, b, k) => {
    const v = p.v % 4,
      s = b.streets[k],
      line = (s.axis ? s.a.i : s.a.j) * 31 + s.axis * 7,
      gold = v === 1 && b.plan !== 'park' && chance(line * 7919 + 5, 1) < 0.35,
      paint = gold ? GOLD : LEAF[v],
      // в ряду вдоль улицы: у кого-то пустая лунка, где-то подсадили молодое; в парке деревья крупнее и вольнее
      row = b.plan !== 'park' && b.streets[k].mood === 'trees',
      luck = chance(seed, 7);
    if (row && luck < 0.1) return;
    const h = (row && luck < 0.24 ? 0.5 + 0.15 * chance(seed, 4) : row ? 0.76 + 0.36 * chance(seed, 4) : 0.7 + 0.55 * chance(seed, 4) ** 1.5),
      w = h * (0.85 + 0.35 * chance(seed, 5)),
      lean = 0.07 * chance(seed, 8);
    tilt.setFromAxisAngle(axis.set(Math.cos(luck * 40), 0, Math.sin(luck * 40)), lean).multiply(turn.setFromAxisAngle(UP, chance(seed, 6) * 6.283));
    trees[v].add(key, mat4.compose(pos.set(p.x - ctx.origin.x, Y, p.z - ctx.origin.z), tilt, size.set(w, h, w * (0.88 + 0.24 * chance(seed, 9)))), paint[seed % paint.length]);
  };
  // заборы и перила: секция 2 м
  const names = ['fenceMesh', 'fenceWall', 'hedge', 'railQuay'],
    fences = names.map((n, i) => {
      const o: PropOptions = { max: i === 3 ? 6000 : 2600, range: i === 3 ? far(120, 330) : far(90, 170), flat: true },
        cut = far(30, 45),
        lo = assets.has(n + 'Lo');
      return [
        kit(n, { ...o, range: cut, apart: i === 3, stand: FENCES[n](false) }),
        kit(n + 'Lo', { ...o, from: cut + 1e-3, apart: i === 3, ...(lo ? {} : { stand: FENCES[n](true) }) }),
      ];
    });
  put.fence = (key, p) => {
    const m = place(ctx, p.x, Y, p.z, p.yaw);
    for (const f of fences[p.v % 4]) f.add(key, m);
  };
  // заправка: белая плита света под навесом, самое яркое место на тёмной дороге
  const pump = duo('pumpRoof', { max: 160, range: far(250, 420), stand: PLACES.pumpRoof() }, far(45, 80)),
    ps = pump[0].at.get('sign') ?? new THREE.Vector3(0, 4.76, 3.02);
  // её вывеска стоит отдельно, у самого тротуара: столб видно раньше, чем саму заправку
  const pylon = kit('pylon', { max: 160, range: far(200, 360), shape: PLACES.pylon().shape });
  put.pump = (key, p, seed, b, k) => {
    const s = b.streets[k],
      gap = near(b, p) - s.road / 2 - s.walk - 0.9;
    if (gap > 3.4 && gap < 30 && b.props.find(q => q.kind === 'pump') === p) {
      at(p, chance(seed, 2) < 0.5 ? 6.6 : -6.6, gap);
      const { x, z } = spot;
      pylon.add(key, place(ctx, x, Y, z, p.yaw + Math.PI / 2));
      signs.wide(key, 'blade', 'ともしび石油', x, 4.75 + Y, z, p.yaw + Math.PI / 2, 1.3, 4.1, 0.34);
    }
    for (const k of pump) k.add(key, place(ctx, p.x, Y, p.z, p.yaw));
    for (const x of [-3, 0, 3]) {
      at(p, x, 0);
      lamps.add(key, spot.x, 4.4 + Y, spot.z, 0.86, 1, 0.95, x ? 1.7 : 2.1, 24);
    }
    at(p, ps.x, ps.z + 0.05);
    signs.wide(key, 'fascia', '夜間給油', spot.x, ps.y + Y, spot.z, p.yaw, 6, 0.46);
  };
  // будка стоянки
  const booth = kit('booth', { max: 200, range: far(110, 200), stand: PLACES.booth() });
  put.booth = (key, p, seed) => {
    booth.add(key, place(ctx, p.x, Y, p.z, p.yaw));
    lamps.add(key, p.x, 1.7 + Y, p.z, 1, 0.68, 0.36, 1.2, 13);
    at(p, 0, 0.8);
    signs.wide(key, 'fascia', chance(seed, 1) < 0.6 ? '駐車場 空' : '駐車場 満', spot.x, 2.38 + Y, spot.z, p.yaw, 1.5, 0.36);
  };
  // светильники парка: тёплые лужицы света у дорожки
  const glow = kit('parkGlow', { max: 2400, range: far(70, 130), dark: true, flat: true, stand: PLACES.parkGlow() }),
    gb = glow.at.get('bulb') ?? new THREE.Vector3(0, 0.81, 0);
  put.glow = (key, p, seed) => {
    const c = [1, 0.62 + 0.08 * chance(seed, 1), 0.3];
    glow.add(key, place(ctx, p.x, Y, p.z, p.yaw));
    posts.bulb(key, p.x, gb.y + Y, p.z, p.yaw, [0.09, 0.07, 0.09], c);
    lamps.add(key, p.x, gb.y + Y, p.z, c[0], c[1], c[2], 0.3, 13);
  };
  // щит на ногах
  const board = duo('boardLegs', { max: 120, range: far(200, 360), stand: PLACES.boardLegs() }, far(45, 80)),
    bn = board[0].at.get('sign') ?? new THREE.Vector3(0, 4.95, 0.15);
  put.board = (key, p, seed) => {
    for (const k of board) k.add(key, place(ctx, p.x, Y, p.z, p.yaw));
    at(p, bn.x, bn.z + 0.06);
    signs.ad(key, seed, spot.x, bn.y + Y, spot.z, p.yaw, 5.9, 2.9);
  };
  // ориентиры: видны до края города, красные огни медленно мигают
  const reds = Array.from({ length: 9 }, (_, i) => 'red' + (i + 1)),
    marks = (Object.keys(MARKS) as (keyof typeof MARKS)[]).map(n => {
      const st = MARKS[n](),
        k = duo(n, { max: 40, skip: reds, stand: st }, far(90, 160)),
        own = reds.map(r => k[0].at.get(r)).filter((q): q is THREE.Vector3 => !!q);
      return { k, own };
    }),
    beacon = kit('beacon', { max: 400, shape: { glowRed: new THREE.IcosahedronGeometry(0.32, 1) as THREE.BufferGeometry } });
  blinking.push(...beacon.pools);
  put.mark = (key, p) => {
    const q = marks[p.v % 3];
    for (const k of q.k) k.add(key, place(ctx, p.x, Y, p.z, p.yaw));
    for (const r of q.own) {
      at(p, r.x, r.z);
      beacon.add(key, place(ctx, spot.x, r.y + Y, spot.z, 0));
    }
  };
  return blinking;
}
