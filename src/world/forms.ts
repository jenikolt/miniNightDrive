// Форма дома: на какие коробки он делится по уступам, что стоит на крышах. Объём — тот же House с другими размерами,
// поэтому навесное (dress, styles, walls) одевает его так же, как целый дом.
import type { House } from '../sim/schema';
import { PAR, type Parts } from './parts';
export interface Volume {
  /** Коробка: середина и размеры уже с уступом. */
  h: House;
  /** Низ и верх, м (верх без парапета); этажей в коробке и под ней. */
  y0: number;
  y1: number;
  floors: number;
  below: number;
}
export const heightOf = (h: House) => h.h0 + h.hf * (h.floors - 1);
/** Дом со сдвигом в своих осях и новыми размерами. */
export function moved(h: House, x: number, z: number, w: number, d: number): House {
  const c = Math.cos(h.yaw),
    s = Math.sin(h.yaw);
  return { ...h, x: h.x + c * x + s * z, z: h.z - s * x + c * z, w, d };
}
/** Дом, повёрнутый так, что к +z смотрит другая его стена: 1 — правая, 2 — задняя, 3 — левая (если смотреть с улицы). */
export const faced = (h: House, q: 1 | 2 | 3): House => ({
  ...h,
  yaw: h.yaw + (q * Math.PI) / 2,
  w: q === 2 ? h.w : h.d,
  d: q === 2 ? h.d : h.w,
});
export function volumes(h: House, r: () => number): Volume[] {
  let steps = h.steps;
  const n = h.floors;
  // стеклянная башня без уступов от правил: один свой, у самой макушки
  if (!steps.length && h.style === 'glass' && n > 14) {
    const k = 1 + r() * 1.6;
    steps = [{ from: Math.floor(n * (0.35 + 0.35 * r())), left: k, right: k, front: k, back: 0 }];
  }
  const out: Volume[] = [],
    top = (f: number) => h.h0 + h.hf * (f - 1);
  let below = 0,
    v = h;
  for (let i = 0; i <= steps.length; i++) {
    const s = steps[i],
      f = s ? Math.max(1, Math.min(n, s.from)) : n;
    if (f > below) out.push({ h: v, y0: below ? top(below) : 0, y1: top(f), floors: f - below, below });
    if (!s || f >= n) break;
    below = Math.max(below, f);
    const w = h.w - s.left - s.right,
      d = h.d - s.front - s.back;
    if (w < 3 || d < 3) break;
    v = moved(h, (s.left - s.right) / 2, (s.back - s.front) / 2, w, d);
  }
  const last = out[out.length - 1];
  // уступ не поместился: доводим последнюю коробку до верха
  if (last.below + last.floors < n) {
    last.floors = n - last.below;
    last.y1 = top(n);
  }
  return out;
}
/** Крыша верхнего объёма и надстройки: по ним дом узнаётся на фоне неба. */
export function roof(p: Parts, key: string, h: House, own: string, H: number, r: () => number) {
  const { kits, crown } = p,
    { w, d } = h,
    F = d / 2,
    s = h.style;
  if (s === 'wood' || s === 'shed' || s === 'deck') return;
  if (h.roof === 'pitched') {
    p.gable(key, h, H - 0.02, w + 0.5, 1.3 + d * 0.09, d + 1);
    return;
  }
  // техэтаж: ниже и уже дома, со своим козырьком
  if (h.floors > 6 && w > 8 && d > 8 && s !== 'deco' && r() < 0.6) {
    const tw = w * (0.45 + 0.25 * r()),
      td = d * 0.5,
      x = (r() - 0.5) * (w - tw - 1),
      th = s === 'glass' ? 3.4 : 2.7;
    p.bar(crown, key, h, x, H, -F + td / 2 + 1.2, tw, th, td, 0.8);
    p.bar(crown, key, h, x, H + th, -F + td / 2 + 1.2, tw + 0.5, 0.22, td + 0.5, 1.05);
    if (r() < 0.5) p.bar(crown, key, h, x + tw * 0.2, H + th, -F + td / 2, 0.18, 4 + r() * 5, 0.18, 0.5);
  } else if (s === 'glass' && h.floors > 6) p.bar(crown, key, h, 0, H, -1, w * 0.62, 3.4, d * 0.5, 0.8);
  else if (s !== 'glass' && s !== 'deco' && h.floors > 3 && w > 6)
    // выход на крышу
    p.bar(crown, key, h, (r() - 0.5) * (w - 4), H, -F + 3, 3, 2.5, 3.2, 0.9);
  if (h.roof === 'tank')
    for (const k of [kits.tank, kits.tankLo]) k.add(own, p.at(h, (r() < 0.5 ? -1 : 1) * Math.max(0, w / 2 - 2.2), H, F - 2.6, 1, 1, 1));
  else if (h.roof === 'aircon') {
    if (kits.vent.ready && d > 7) kits.vent.add(own, p.at(h, (r() - 0.5) * (w - 3), H, F - 2.6));
    for (let i = 0, k = 1 + Math.floor(r() * 3); i < k && i * 1.7 < w - 2; i++)
      p.bar(crown, key, h, -w / 2 + 1.3 + i * 1.7, H, F - 1.8, 1.3, 1.5, 1, 1.1);
  } else if (h.roof === 'antenna') kits.antenna.add(own, p.at(h, (r() - 0.5) * (w - 2.4), H, F - 1.6));
  else if (h.roof === 'billboard') {
    const q = h.signs.find(q => q.kind === 'roof');
    if (!q) return;
    if (kits.billboard.ready)
      for (const k of [kits.billboard, kits.billboardLo])
        k.add(key, p.at(h, q.at, q.y - (2.7 * q.h) / 2.9, F - 0.85, q.w / 5.9, q.h / 2.9, 1));
    else for (const k of [-0.4, 0, 0.4]) p.bar(crown, key, h, q.at + k * q.w, H, F - 1.05, 0.16, q.y + q.h / 2 - H, 0.16, 0.5);
  }
}
/** Лестничный блок: узкая вертикаль у края фасада, выше крыши. */
export function stairBlock(p: Parts, key: string, h: House, H: number, side: number, dis: number) {
  const w = 2.8,
    d = Math.min(h.d - 0.5, 5);
  p.shell(key, h, side * (h.w / 2 - w / 2 - 0.02), 0, h.d / 2 - d / 2 + 0.42, w, H + 2.6 + PAR, d, 0, Math.floor((H + 2) / h.hf), 0, 0.85, dis, 'concrete');
}
