// Навесное на фасад: первый этаж, лестница, кондиционеры, карнизы по стилю дома, крыша.
import type { BaseKind, Block, House } from '../sim/schema';
import { BASES, STYLES, wallTone, type Parts } from './parts';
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
export interface Glow {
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
export interface Face {
  /** До какой высоты одеваем и сколько этажей (у башни — до уступа). */
  top: number;
  floors: number;
  /** Утопленная витрина магазинчика уже стоит. */
  store: boolean;
  /** Число района для шейдера. */
  dis: number;
}
/** Одеть фасад +z дома h (или боковой стены угловой постройки). */
export function dress(p: Parts, b: Block, h: House, own: string, glow: Glow[], r: () => number, o: Face) {
  const { w, h0, hf } = h,
    F = h.d / 2,
    { top, floors: n, dis } = o,
    { trim, fine, kits } = p,
    s = h.style,
    si = STYLES.indexOf(s);
  const [part, hex, pow] = SHOP[h.base],
    lit = r() < part ? 1 : 0;
  if (!o.store) {
    const sw = w - 0.5,
      sh = Math.max(2.4, h0 - 0.55);
    p.shop.add(b.key, p.at(h, 0, 0, F + 0.05, sw, sh, 1), sw, sh, 0, h.seed % 997, BASES.indexOf(h.base), h.tint, lit, dis);
    // простенки по краям и пояс над витриной дают ей глубину
    for (const q of [-1, 1]) p.bar(trim, own, h, q * (w / 2 - 0.14), 0, F + 0.07, 0.28, h0 - 0.4, 0.16, 0.95);
    p.bar(trim, own, h, 0, h0 - 0.42, F + 0.07, w, 0.42, 0.16, 1.05);
  }
  const tone = (hue: number, k = 1) => p.c.setHSL(hue, 0.45, 0.2 * k);
  if (h.base === 'bar') kits.barDoor.add(own, p.at(h, (w - 0.5) * 0.26, 0.14, F + 0.06), tone([0.02, 0.6, 0.1, 0.45][h.seed % 4]));
  else if (h.base === 'hotel') kits.canopy.add(own, p.at(h, 0, 0.14, F + 0.06));
  else if ((h.base === 'shop' && !lit) || h.base === 'garage') {
    const q = Math.max(1, Math.floor((w - 0.7) / 2.66));
    for (let i = 0; i < q; i++)
      kits.shutter.add(
        own,
        p.at(h, (i - (q - 1) / 2) * 2.66, 0.14, F + 0.06, 1, Math.min(1, (h0 - 1.1) / 2.7), 1),
        tone(0.1 + 0.5 * h.tint, 1.4),
      );
  } else if (h.base === 'shop' && h0 > 3.3 && r() < 0.45) {
    const q = Math.max(1, Math.round((w - 1) / 3)),
      c = tone([0, 0.33, 0.6, 0.08, 0.95][h.seed % 5]);
    for (let i = 0; i < q; i++)
      kits.awning.add(own, p.at(h, -(w - 1) / 2 + ((i + 0.5) * (w - 1)) / q, h0 - 1.62, F + 0.05, (w - 1) / q / 3, 0.7, 1), c);
  }
  // глухая стена не пустая: цоколь, служебная дверь под лампой, трубы, щиток
  if (h.base === 'blank' || h.base === 'house') {
    p.bar(fine, own, h, 0, 0, F + 0.07, w - 0.56, 0.62, 0.1, 0.6);
    const x = (r() - 0.5) * (w - 3);
    if (h.base === 'blank') {
      p.bar(fine, own, h, x, 0.14, F + 0.08, 1.05, 2.12, 0.12, 0.45);
      p.bar(fine, own, h, x, 2.26, F + 0.09, 1.25, 0.12, 0.2, 0.9);
      p.bar(fine, own, h, x + (x > 0 ? -1.5 : 1.5), 1.1, F + 0.13, 0.5, 0.7, 0.2, 1.3);
      p.bar(fine, own, h, x + (x > 0 ? -1.5 : 1.5), 1.8, F + 0.09, 0.07, Math.max(0.5, h0 - 2.2), 0.07, 0.9);
      if (r() < 0.55) {
        kits.bulb.add(own, p.at(h, x, 2.55, F + 0.16));
        glow.push({
          x: h.x + Math.sin(h.yaw) * (F + 0.4),
          y: 2.5,
          z: h.z + Math.cos(h.yaw) * (F + 0.4),
          nx: Math.sin(h.yaw),
          nz: Math.cos(h.yaw),
          hw: 0.2,
          hh: 0.1,
          power: 0.45,
          hex: '#ffa95c',
        });
      }
    }
  }
  // водосток по краю фасада
  if (s !== 'glass' && r() < 0.4) p.bar(fine, own, h, (r() < 0.5 ? -1 : 1) * (w / 2 - 0.4), 0.14, F + 0.21, 0.1, top - 0.6, 0.1, 0.6);
  if (lit && pow > 0.25) {
    const nx = Math.sin(h.yaw),
      nz = Math.cos(h.yaw);
    glow.push({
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
      for (const k of [kits.stairs, kits.stairsLo]) k.add(own, p.at(h, sx, h0 + hf * (f - 1) + 0.3, F, 1, hf / 3.2, 1));
  const col = Math.max(1, Math.floor((w - 0.5) / STEP_W[si])),
    step = (w - 0.5) / col;
  if (s !== 'glass' && s !== 'flats') {
    const chance = [0.12, 0.3, 0, 0.16, 0, 0.12][si];
    for (let f = 1; f < Math.min(n, 9); f++)
      for (let c = 0; c < col; c++) {
        const x = -w / 2 + 0.25 + (c + 0.5) * step;
        if (r() < chance && !(stairs && Math.abs(x - sx) < 2.1) && !blades.some(q => Math.abs(q - x) < 1))
          kits.aircon.add(own, p.at(h, x, h0 + hf * (f - 1) + SILL[si] - 0.72, F));
      }
  }
  if (s === 'brick') {
    p.bar(trim, own, h, 0, top - 0.6, F + 0.1, w + 0.06, 0.4, 0.24, 1.35);
    p.bar(trim, own, h, 0, top - 0.1, F + 0.24, w + 0.1, 0.64, 0.5, 1.5);
    const q = Math.max(1, Math.round(w / 3)),
      tone = wallTone('brick', h.tint, 1.6, p.c);
    for (let i = 0; i < q; i++) kits.cornice.add(own, p.at(h, -w / 2 + ((i + 0.5) * w) / q, top - 0.42, F, w / q / 3, 1, 1), tone);
    if (n > 3) p.bar(trim, own, h, 0, h0 + hf - 0.1, F + 0.06, w, 0.22, 0.16, 1.4);
    for (let i = 0, k = Math.floor(w / 1.1); i < k; i++)
      p.bar(fine, own, h, -w / 2 + ((i + 0.5) * w) / k, top - 1.05, F + 0.2, 0.18, 0.32, 0.36, 1.4);
  } else if (s === 'pencil') {
    for (const q of [-1, 1]) p.bar(trim, own, h, q * (w / 2 - 0.13), h0, F + 0.1, 0.26, top - h0 + 0.5, 0.24, 1.15);
    p.bar(trim, own, h, 0, top - 0.1, F + 0.02, w, 0.68, 0.2, 1.05);
    for (let f = 1; f < n; f++) p.bar(fine, own, h, 0, h0 + hf * f - 0.12, F + 0.05, w - 0.5, 0.2, 0.14, 1.25);
  } else if (s === 'glass') {
    const k = Math.max(2, Math.round(w / 4.8));
    for (let i = 0; i <= k; i++) p.bar(trim, own, h, -w / 2 + 0.1 + ((w - 0.2) * i) / k, h0, F + 0.12, 0.2, top - h0, 0.28, 1.1);
    p.bar(trim, own, h, 0, h0 - 0.1, F + 0.9, Math.min(w, 9), 0.28, 1.9, 0.9);
    p.bar(trim, own, h, 0, top - 0.05, F, w + 0.1, 0.8, 0.3, 1.2);
  } else if (s === 'concrete') {
    for (let f = 1; f < n; f++) p.bar(fine, own, h, 0, h0 + hf * (f - 1) - 0.1, F + 0.1, w + 0.06, 0.24, 0.26, 1.15);
    p.bar(trim, own, h, 0, top - 0.15, F + 0.02, w + 0.1, 0.74, 0.24, 1.1);
  } else if (s === 'flats') {
    const bw = w - 0.5,
      q = Math.max(1, Math.round(bw / 3));
    for (let f = 1; f < n; f++)
      for (let i = 0; i < q; i++) {
        const x = -bw / 2 + ((i + 0.5) * bw) / q,
          y = h0 + hf * (f - 1) + 0.1;
        for (const k of [kits.balcony, kits.balconyLo]) k.add(own, p.at(h, x, y, F, bw / q / 3, 1, 1));
        if (r() < 0.45) kits.aircon.add(own, p.at(h, x + 0.7, y + 0.02, F));
      }
    p.bar(trim, own, h, 0, top - 0.1, F + 0.5, w, 0.25, 1.2, 1.05);
  } else {
    p.bar(trim, own, h, 0, h0 - 0.05, F + 0.3, w - 0.2, 0.14, 0.75, 0.8);
    if (h.roof !== 'pitched') p.bar(trim, own, h, 0, top - 0.2, F + 0.03, w + 0.12, 0.7, 0.24, 1.2);
  }
}
export function roof(p: Parts, b: Block, h: House, own: string, H: number, r: () => number) {
  const { trim, kits } = p,
    { w, d } = h,
    F = d / 2;
  if (h.roof === 'pitched') {
    const c = wallTone('concrete', h.tint, 0.55, p.c);
    p.pitched.add(b.key, p.at(h, 0, H - 0.02, 0, w + 0.5, 1.3 + d * 0.09, d + 1), c.r, c.g, c.b);
    return;
  }
  if (h.style !== 'glass' && h.floors > 3 && w > 6) p.bar(p.crown, b.key, h, (r() - 0.5) * (w - 4), H, -F + 3, 3, 2.5, 3.2, 0.9);
  if (h.roof === 'tank')
    for (const k of [kits.tank, kits.tankLo]) k.add(own, p.at(h, (r() < 0.5 ? -1 : 1) * Math.max(0, w / 2 - 2.2), H, F - 2.6, 1, 1, 1));
  else if (h.roof === 'aircon')
    for (let i = 0, k = 1 + Math.floor(r() * 3); i < k; i++) p.bar(p.crown, b.key, h, -w / 2 + 1.3 + i * 1.7, H, F - 1.8, 1.3, 1.5, 1, 1.1);
  else if (h.roof === 'antenna') kits.antenna.add(own, p.at(h, (r() - 0.5) * (w - 2.4), H, F - 1.6));
  else if (h.roof === 'billboard') {
    const q = h.signs.find(q => q.kind === 'roof');
    if (!q) return;
    if (kits.billboard.ready)
      for (const k of [kits.billboard, kits.billboardLo])
        k.add(b.key, p.at(h, q.at, q.y - (2.7 * q.h) / 2.9, F - 0.85, q.w / 5.9, q.h / 2.9, 1));
    else for (const k of [-0.4, 0, 0.4]) p.bar(p.crown, b.key, h, q.at + k * q.w, H, F - 1.05, 0.16, q.y + q.h / 2 - H, 0.16, 0.5);
  }
}
