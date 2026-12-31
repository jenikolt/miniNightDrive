// Новые стили: деревянный дом, склад, многоярусная стоянка, корпус с галереями, каменный дом с уступами.
// Отличаются прежде всего силуэтом: скаты, пилы, полосы света насквозь, длинная плита с башней лестницы, ступени к шпилю.
import type { House } from '../sim/schema';
import { street, type Glow } from './dress';
import { faced, heightOf, moved, type Volume } from './forms';
import { PAR, wallTone, type Parts } from './parts';
const lamp = (h: House, x: number, y: number, z: number, hw: number, hh: number, power: number, hex: string): Glow => {
  const nx = Math.sin(h.yaw),
    nz = Math.cos(h.yaw);
  return { x: h.x + nz * x + nx * z, y, z: h.z - nx * x + nz * z, nx, nz, hw, hh, power, hex };
};
/** Два этажа, скат к улице или щипец, пояс-навес над первым этажом, крыльцо. clear — свободно перед фасадом до тротуара, м. */
export function wood(p: Parts, key: string, h: House, own: string, glow: Glow[], r: () => number, dis: number, clear: number) {
  const { fine, trim, crown, kits } = p,
    { w, d, h0 } = h,
    F = d / 2,
    H = heightOf(h),
    side = r() < 0.45 && w < d * 1.25,
    rise = 1 + Math.min(w, d) * (0.24 + 0.14 * r());
  p.shell(key, h, 0, 0, 0, w, H, d, h0, h.floors, 0, h.lit, dis);
  if (side) p.gable(key, faced(h, 1), H - 0.03, d + 1.1, rise, w + 1);
  else p.gable(key, h, H - 0.03, w + 0.9, rise, d + 1.2);
  // доска по свесу: светлая кромка держит силуэт скатов
  if (!side) p.bar(trim, own, h, 0, H - 0.16, F + 0.56, w + 0.8, 0.14, 0.08, 1.7);
  const x = (r() < 0.5 ? -1 : 1) * Math.max(0, w / 2 - 2.1);
  // пристройка с односкатной крышей — с другой стороны от крыльца
  if (r() < 0.55 && w > 6) {
    const q = x > 0 ? -1 : 1,
      aw = w * (0.3 + 0.15 * r()),
      out = Math.min(1.4, clear - 0.3);
    if (out > 0.7) {
      const v = moved(h, q * (w / 2 - aw / 2), F + out / 2, aw, out);
      p.shell(key, v, 0, 0, 0, aw, h0 - 0.35, out, h0, 1, 0, h.lit, dis);
      p.slope(crown, key, v, 0, h0 - 0.3, 0.12, aw + 0.4, 0.14, out + 0.35, -0.32, 0.75);
    }
  }
  p.slope(crown, key, h, 0, h0 - 0.05, F + 0.32, w + 0.3, 0.1, 0.72, -0.4, 0.7);
  for (const k of [kits.porch, kits.porchLo]) k.add(own, p.at(h, x, 0.14, F, 1, 1, clear > 1.6 ? 1 : 0.45), wallTone('wood', h.tint, 2.6, p.c));
  if (r() < 0.6) glow.push(lamp(h, x + 0.8, 2.3, F + 0.4, 0.14, 0.12, 0.45, '#ffb566'));
  // дымоход, счётчик, кондиционер у земли, угловые доски
  if (r() < 0.4) p.bar(crown, key, h, (r() - 0.5) * (w - 2), H + rise * 0.35, -d * 0.18, 0.6, rise * 0.65 + 0.9, 0.6, 0.9);
  if (r() < 0.5) p.bar(fine, own, h, -x, 0.9, F + 0.12, 0.45, 0.6, 0.2, 1.4);
  if (r() < 0.6) kits.aircon.add(own, p.at(h, -x * 0.6, 0.2, F));
  for (const q of [-1, 1]) p.bar(fine, own, h, q * (w / 2 - 0.08), 0.1, F + 0.03, 0.16, H - 0.2, 0.08, 1.5);
}
/** Длинный низкий: профлист, ворота, одна пологая крыша или «пила» из щипцов. */
export function shed(p: Parts, key: string, h: House, own: string, glow: Glow[], r: () => number, dis: number) {
  const { fine, trim, crown, kits } = p,
    { w, d, h0 } = h,
    F = d / 2,
    H = heightOf(h),
    kind = r();
  p.shell(key, h, 0, 0, 0, w, H, d, h0, h.floors, 0, h.lit, dis);
  if (kind < 0.4 && w > 16) {
    // щипцы к улице
    const n = Math.max(2, Math.round(w / 9)),
      cw = w / n;
    for (let i = 0; i < n; i++) p.gable(key, faced(moved(h, (i + 0.5) * cw - w / 2, 0, cw, d), 1), H - 0.03, d + 0.5, cw * 0.27, cw);
  } else if (kind < 0.62) p.gable(key, h, H - 0.03, w + 0.6, d * 0.2, d + 0.9);
  else {
    // односкатная: высокая сторона к улице или во двор
    const up = (r() < 0.65 ? 1 : -1) * d * 0.13,
      rise = Math.abs(up);
    p.slope(crown, key, h, 0, H - rise / 2, 0, w - 0.04, rise, d - 0.04, up, 0.95);
    p.slope(crown, key, h, 0, H + rise / 2 + 0.02, 0, w + 0.7, 0.16, d + 0.9, up * (1 + 0.9 / d), 0.6);
  }
  const n = Math.max(1, Math.min(4, Math.floor(w / 7))),
    gh = Math.min(3.6, h0 - 0.7) / 3.6;
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * (w - 1.5),
      c = p.c.setHSL([0.58, 0.02, 0.33, 0.1][h.seed % 4], 0.35, 0.16);
    for (const k of [kits.gate, kits.gateLo]) k.add(own, p.at(h, x, 0.14, F, 1, gh, 1), c);
    if (!i && r() < 0.6) glow.push(lamp(h, x, h0 - 0.4, F + 0.6, 0.3, 0.15, 0.6, '#dfe8ff'));
  }
  // погрузочный навес на тягах, цоколь
  if (r() < 0.6) p.slope(trim, own, h, 0, Math.min(h0, 4.6) - 0.3, F + 0.75, w * 0.8, 0.12, 1.5, -0.25, 0.8);
  p.bar(fine, own, h, 0, 0, F + 0.05, w + 0.06, 0.55, 0.12, 0.8);
  // дефлекторы на крыше
  for (let i = 0, k = Math.floor(w / 9); i < k; i++) p.bar(crown, key, h, ((i + 0.5) / k - 0.5) * w, H + 0.8, -d * 0.08, 0.9, 1.5, 0.9, 0.7);
}
/** Ярусы насквозь: плиты с бортами, колонны, внутренняя стена в глубине, пандус, полосы холодного света. */
export function deck(p: Parts, key: string, h: House, own: string, glow: Glow[], r: () => number, dis: number) {
  const { trim, crown } = p,
    { w, d, h0, hf, floors: n } = h,
    F = d / 2,
    H = heightOf(h),
    pad = Math.min(5.5, d * 0.3, w * 0.3);
  p.shell(key, h, 0, 0, 0, w - pad * 2, H, d - pad * 2, h0, n, 0, h.lit, dis);
  for (let k = 0; k < n; k++) p.tierAt(key, h, 0, h0 + hf * k - 0.25, 0, w, 1.3, d, dis);
  // колонны по краю
  const q = Math.max(2, Math.round(w / 7.5)),
    m = Math.max(2, Math.round(d / 7.5));
  for (let i = 0; i <= q; i++) p.bar(trim, own, h, -w / 2 + 0.4 + ((w - 0.8) * i) / q, 0, F - 0.45, 0.45, H, 0.45, 1.1);
  for (const s of [-1, 1])
    for (let i = 1; i <= m; i++) p.bar(trim, own, h, s * (w / 2 - 0.45), 0, F - 0.45 - ((d - 0.9) * i) / m, 0.45, H, 0.45, 1.1);
  // пандус виден между ярусами косой полосой
  const len = Math.min(w * 0.55, 16);
  for (let k = 0; k < n - 1; k++) {
    const y = k ? h0 + hf * (k - 1) + 0.05 : 0.1,
      up = k ? hf : h0;
    p.ramp(trim, own, h, (k % 2 ? 0.1 : -0.1) * w, y + up / 2 - 0.12, F - pad + 0.9, len, 0.24, 1.6, (k % 2 ? -1 : 1) * (up - 0.3), 0.9);
  }
  // лестница и лифт — башня с краю, выше крыши
  const s = r() < 0.5 ? -1 : 1;
  p.shell(key, h, s * (w / 2 - 1.9), 0, F - 2.25, 3.8, H + 4 + PAR, 5.2, 0, Math.floor((H + 4) / hf), 0, 0.9, dis, 'concrete');
  p.bar(crown, key, h, s * (w / 2 - 1.9), H + 4 + PAR, F - 2.25, 4.2, 0.25, 5.6, 0.8);
  // мачты света на верхнем ярусе, балка над въездом
  for (const u of [-0.25, 0.25]) p.bar(crown, key, h, u * w, H + 1, 0, 0.14, 4.6, 0.14, 0.4);
  p.bar(trim, own, h, -s * (w / 2 - 4), h0 - 0.75, F + 0.12, 6, 0.5, 0.3, 1.5);
  for (const u of [-0.28, 0.28]) glow.push(lamp(h, u * w, h0 - 0.4, F - 1, w * 0.2, 0.1, 0.5, '#d6ecff'));
}
/** Галереи: плиты и перила на всю длину, башня лестницы с торца; стена с дверями отступает вглубь. */
export function slab(p: Parts, key: string, h: House, own: string, glow: Glow[], r: () => number, dis: number) {
  const { fine, trim, crown, kits } = p,
    G = 1.3,
    H = heightOf(h),
    s = r() < 0.5 ? -1 : 1,
    v = moved(h, 0, -G / 2, h.w, h.d - G),
    { w, h0, hf, floors: n } = h,
    F = v.d / 2,
    T = 3.2,
    gw = w - T,
    gx = (-s * T) / 2,
    q = Math.max(1, Math.round(gw / 3.6));
  p.shell(key, v, 0, 0, 0, w, H + 0.2, v.d, h0, n, 0, h.lit, dis);
  for (let f = 1; f <= n; f++) {
    const y = h0 + hf * (f - 1),
      last = f === n;
    // плита видна и вдали: это рисунок дома; вблизи она внутри плиты модели
    p.bar(last ? crown : trim, last ? key : own, v, gx, y - 0.15, F + G / 2 + (last ? 0.1 : -0.03), gw, last ? 0.5 : 0.13, G + (last ? 0.25 : 0), 1.25);
    if (last) break;
    for (let i = 0; i < q; i++)
      for (const k of [kits.rail, kits.railLo]) k.add(own, p.at(v, gx - gw / 2 + ((i + 0.5) * gw) / q, y, F, gw / q / 3, 1, 1));
  }
  // перегородки держат плиты
  for (let i = 0, m = Math.max(1, Math.round(gw / 10.8)); i <= m; i++) p.bar(trim, own, v, gx - gw / 2 + 0.1 + ((gw - 0.2) * i) / m, 0, F + G / 2, 0.2, H, G - 0.06, 1.1);
  // башня лестницы: выше крыши, на ней бак
  p.shell(key, h, s * (w / 2 - T / 2), 0, h.d / 2 - 2.15, T, H + 3 + PAR, 5, 0, Math.floor((H + 3) / hf), 0, 0.95, dis, 'concrete');
  if (n > 4) p.bar(crown, key, h, s * (w / 2 - T / 2), H + 3 + PAR, h.d / 2 - 2.4, 2.2, 1.7, 2.6, 1.1);
  // низ: лавки и подъезды под галереей или глухая стенка велосипедной
  if (h.base === 'blank' || h.base === 'garage' || h.base === 'house') p.bar(fine, own, v, gx, 0, F + G - 0.06, gw, 1.05, 0.12, 1);
  else street(p, key, { ...moved(v, gx, 0, gw, v.d), base: h.base }, own, glow, r, { top: h0, floors: 1, store: false, dis });
  glow.push(lamp(v, gx, h0 - 0.5, F + 0.5, gw * 0.4, 0.1, 0.35, h.seed % 3 ? '#e6f0ff' : '#ffc98a'));
}
/** Камень: пилястры по объёму, пояс и зубцы на каждом уступе, на макушке ступени и шпиль. */
export function deco(p: Parts, key: string, v: Volume, own: string, r: () => number, last: boolean) {
  const { trim, fine, crown, kits } = p,
    { h, y0, y1 } = v,
    { w, d } = h,
    F = d / 2,
    n = Math.max(2, Math.round(w / 4.4)),
    base = v.below ? y0 : h.h0;
  for (let i = 0; i <= n; i++) {
    const edge = i === 0 || i === n,
      bw = edge ? 0.9 : 0.42,
      x = edge ? (i ? 1 : -1) * (w / 2 - bw / 2 + 0.05) : -w / 2 + (w * i) / n;
    p.bar(trim, own, h, x, base, F + 0.1, bw, y1 - base + (edge ? 1.3 : 0.95), edge ? 0.34 : 0.26, edge ? 1.25 : 1.35);
  }
  p.bar(trim, own, h, 0, y1 - 0.35, F + 0.08, w, 0.5, 0.3, 1.5);
  if (!v.below) p.bar(trim, own, h, 0, h.h0 - 0.1, F + 0.12, w + 0.1, 0.5, 0.36, 1.45);
  for (let i = 0, k = Math.floor(w / 1.5); i < k; i++) p.bar(fine, own, h, -w / 2 + ((i + 0.5) * w) / k, y1 + 0.2, F + 0.06, 0.5, 0.55, 0.26, 1.5);
  // углы уступа видны на фоне неба
  for (const q of [-1, 1]) p.bar(crown, key, h, q * (w / 2 - 0.5), y1, F - 0.5, 1.05, 1.5, 1.05, 1.15);
  if (!last) return;
  // макушка: шпиль на ступенях, шатёр, двойная башенка с баком или просто площадка с баком
  const top = h.seed % 5;
  if (top === 4 || w < 8) {
    for (const q of [kits.tank, kits.tankLo]) q.add(own, p.at(h, w * 0.18, y1, F - 2.6));
    p.bar(crown, key, h, -w * 0.2, y1, -d * 0.1, w * 0.4, 3.2, d * 0.45, 1);
    return;
  }
  const n2 = top === 3 ? 1 : top === 2 ? 2 : 3;
  let y = y1,
    k = 0.66;
  for (let i = 0; i < n2; i++) {
    const hh = 3.6 - i * 0.8;
    p.bar(crown, key, h, 0, y, 0, w * k, hh, d * k, 1.1 - i * 0.06);
    y += hh;
    k *= 0.64;
  }
  if (top === 2) p.gable(key, h, y, w * k * 1.5, 4.5, d * k * 1.5);
  else if (top === 3) for (const q of [-0.22, 0.22]) p.bar(crown, key, h, q * w, y, 0, 1.6, 4.2, 1.6, 1.05);
  else if (h.floors > 9) p.bar(crown, key, h, 0, y, 0, 0.35, 4 + r() * 6, 0.35, 0.7);
}
