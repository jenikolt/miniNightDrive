// Вывески дома: цепь слева направо. Соседние торцевые вывески не висят у одной стены. Надписи и пропорции — src/decor/signs.ts.
import type { BaseKind, DistrictId, House, SignSpec } from './schema';
import { signSize, signText } from '../decor/signs';
import { DISTRICT } from './tables';
import { clamp, type Rand } from './random';
type Kind = SignSpec['kind'];
/** Память о последних надписях: одна и та же не висит рядом. */
export class Texts {
  private last: Record<Kind, number[]> = { blade: [], fascia: [], roof: [], stand: [], lantern: [] };
  /** Одно случайное число на вывеску; при повторе шагаем по списку без новых бросков. */
  pick(kind: Kind, base: BaseKind, d: DistrictId, r: number): number {
    const l = this.last[kind];
    let t = signText(kind, base, d, r);
    for (let i = 1; i < 6 && l.includes(t); i++) t = signText(kind, base, d, (r + i * 0.381966) % 1);
    if (t >= 0) {
      l.push(t);
      if (l.length > (kind === 'roof' || kind === 'lantern' ? 3 : 9)) l.shift();
    }
    return t;
  }
}
/** edge — у какого края висела торцевая вывеска соседа слева: −1, 1 или 0. Возвращает свой край. */
export function signsFor(h: House, district: DistrictId, r: Rand, texts: Texts, edge: number): number {
  const D = DISTRICT[district],
    S = D.sign,
    top = h.h0 + h.hf * (h.floors - 1);
  /** Вписать надпись в w×hh; y — низ вывески. Возвращает высоту, 0 — подходящей надписи нет. */
  const push = (kind: Kind, y: number, w: number, hh: number, at: number, hue = r.pick(D.hues), base: BaseKind = h.base) => {
    const text = texts.pick(kind, base, district, r()),
      dice = r();
    if (text < 0) return 0;
    const a = signSize(kind, text),
      H = Math.min(hh, w / a);
    h.signs.push({
      kind, text, y: y + H / 2, w: H * a, h: H, at, hue,
      blink: h.scene || dice > S.blink ? 0 : kind === 'blade' && dice < S.blink * 0.3 ? 2 : 1,
    });
    return H;
  };
  if (h.scene === 'hotel') {
    // узнаётся издали: высокая вертикаль и козырёк
    push('blade', h.h0 + 0.5, 1.6, Math.min(9, top - h.h0 - 0.8), h.w / 2 - 0.4, 1);
    push('fascia', h.h0 - 0.95, 6, 0.8, 0, 2);
    return 1;
  }
  if (h.scene === 'konbini') {
    push('fascia', h.h0 - 0.9, h.w - 0.4, 0.85, 0, 5);
    return h.floors > 2 && push('blade', h.h0 + 0.3, 1.2, 1.8, h.w / 2 - 0.4, 3) ? 1 : 0;
  }
  let mine = 0;
  const trade = h.base === 'shop' || h.base === 'bar',
    open = trade || h.base === 'lobby' || h.base === 'office';
  if (open && r.chance(S.fascia * (trade ? 1 : 0.45))) push('fascia', h.h0 - 0.95, h.w * r.range(0.6, 0.92), r.range(0.65, 0.95), 0);
  if (h.base !== 'house' && h.floors >= 3 && r.chance(S.blade * (open ? 1 : 0.4))) {
    const want = edge === 1 ? 1 : r.chance(0.7) ? 1 : -1,
      // столбик до крыши: внизу вывеска первого этажа, выше врачи, маджонг, танцы
      tiers = district === 'neon' ? r.int(2, 4) : h.style === 'pencil' ? r.int(1, 3) : 1;
    let y = h.h0 + r.range(0.2, 0.6);
    for (let i = 0; i < tiers; i++) {
      const room = top - 0.4 - y;
      if (room < 1) break;
      const upper = !open || (i > 0 && r.chance(0.55)),
        hh = push('blade', y, 1.35, clamp(r.range(2.4, i ? 7 : 5), 1, room), want * (h.w / 2 - 0.35), undefined, upper ? 'office' : h.base);
      if (hh) mine = want;
      y += hh + 0.35;
    }
  }
  if (h.roof === 'billboard' && !(h.floors >= 4 && h.w > 6.5 && r.chance(S.fascia) && push('roof', top + 0.9, Math.min(8, h.w - 1), 3, 0))) h.roof = 'aircon';
  if (trade && r.chance(S.stand)) push('stand', 0, 0.75, 1.1, (r.chance(0.5) ? 1 : -1) * Math.min(1.6, h.w / 2 - 0.8));
  if (h.base === 'bar' && r.chance(S.lantern)) {
    push('lantern', 1.85, 0.6, 0.65, -0.95, 1);
    if (r.chance(0.6)) push('lantern', 1.85, 0.6, 0.65, 0.95, 1);
  }
  return mine;
}
