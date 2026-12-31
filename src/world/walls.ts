// Боковые и задние стены: видны через просветы и со стоянок. Трубы, вытяжки, кондиционеры, лестницы, чёрный ход.
import type { Glow } from './dress';
import { faced, type Volume } from './forms';
import type { Parts } from './parts';
/** q: 1 — правая стена, 2 — задняя, 3 — левая. */
export function wall(p: Parts, own: string, v: Volume, q: 1 | 2 | 3, glow: Glow[], r: () => number) {
  const h = faced(v.h, q),
    { fine, trim, kits } = p,
    { w, hf } = h,
    F = h.d / 2,
    rear = q === 2,
    ground = v.below === 0,
    s = h.style,
    low = v.y0,
    top = v.y1;
  if (s === 'deck' || s === 'glass') return;
  const pipe = (x: number, size: number, k: number) => p.bar(fine, own, h, x, low + 0.1, F + size / 2 + 0.03, size, top - low - 0.1, size, k);
  // водостоки по углам, стояк с отводами
  pipe(w / 2 - 0.35, 0.12, 0.55);
  if (w > 7) pipe(-w / 2 + 0.35, 0.12, 0.55);
  if (r() < 0.5 && w > 5) {
    const x = (r() - 0.5) * (w - 3);
    pipe(x, 0.16, 0.8);
    for (let f = 0; f < Math.min(v.floors, 6); f++) kits.pipes.add(own, p.at(h, x + 0.3, low + (ground && f ? h.h0 - hf : 0) + hf * f, F, 1, hf / 3.2, 1));
  }
  if (s === 'wood') return;
  // толстый короб вытяжки, выше крыши: виден силуэтом
  if (ground && s !== 'shed' && s !== 'slab' && v.floors > 2 && r() < (rear ? 0.4 : 0.3)) {
    const x = (r() < 0.5 ? -1 : 1) * (w / 2 - 1.3);
    p.bar(trim, own, h, x, 2.6, F + 0.32, 0.55, top - 1.2, 0.58, 1.25);
    p.bar(trim, own, h, x, 2.2, F + 0.5, 0.9, 0.6, 0.95, 0.9);
  }
  // заплата другой кладки: след снесённого соседа
  if (!rear && ground && v.floors > 2 && r() < 0.45) {
    const ph = Math.max(3, (top - low) * (0.35 + 0.35 * r())),
      x = (r() - 0.5) * w * 0.2;
    p.bar(fine, own, h, x, 0, F + 0.03, w * 0.72, ph, 0.05, 0.82);
    p.bar(fine, own, h, x, ph, F + 0.05, w * 0.74, 0.12, 0.1, 1.2);
  }
  if (!rear) return;
  const stairs = ground && v.floors > 2 && v.floors < 11 && w > 5.5 && (s === 'brick' || s === 'tile' || s === 'concrete') && r() < 0.5,
    sx = (r() < 0.5 ? -1 : 1) * (w / 2 - 2.1);
  if (stairs)
    for (let f = 1; f < v.floors; f++)
      for (const k of [kits.stairs, kits.stairsLo]) k.add(own, p.at(h, sx, h.h0 + hf * (f - 1) + 0.3, F, 1, hf / 3.2, 1));
  for (let f = 1; f < Math.min(v.floors, 6); f++)
    if (r() < 0.5) {
      const x = (r() - 0.5) * (w - 2);
      if (!(stairs && Math.abs(x - sx) < 2.1)) kits.aircon.add(own, p.at(h, x, low + (ground ? h.h0 - hf : 0) + hf * f + 0.2, F));
    }
  if (!ground) return;
  const x = (r() - 0.5) * (w - 3);
  p.bar(fine, own, h, x, 0.14, F + 0.05, 1.05, 2.1, 0.1, 0.4);
  p.bar(fine, own, h, x, 2.3, F + 0.35, 1.5, 0.1, 0.7, 0.8);
  if (r() < 0.5) {
    const nx = Math.sin(h.yaw),
      nz = Math.cos(h.yaw);
    kits.bulb.add(own, p.at(h, x + 0.9, 2.5, F + 0.14));
    glow.push({ x: h.x + nx * (F + 0.4) + nz * x, y: 2.5, z: h.z + nz * (F + 0.4) - nx * x, nx, nz, hw: 0.18, hh: 0.1, power: 0.4, hex: '#ffa95c' });
  }
}
