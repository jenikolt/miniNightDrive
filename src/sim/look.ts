// Облик дома: цепь слева направо. Соседние дома обязаны отличаться; первый этаж, окна и лавки зависят от характера улицы.
import type { BaseKind, Block, DistrictId, House, HouseStyle, SceneId, Step, StreetMood } from './schema';
import { BASE_AFTER, BASE_STYLE, DARK, DISTRICT, LONG, MOOD, SPECIAL, STYLE } from './tables';
import { clamp, type Rand } from './random';
import type { Texts } from './signs';

/** Память города о недавнем: особые дома не стоят рядом, надписи не повторяются. */
export interface Recent {
  /** Можно ли поставить особый дом или ориентир в этой точке; если да — запоминает. */
  special(kind: 'hotel' | 'konbini' | 'mark', x: number, z: number): boolean;
  /** Последний особый дом не встал. */
  undo(): void;
  /** Уже построенный квартал напротив стороны k. */
  across(k: number): Block | undefined;
  texts: Texts;
}
export interface Look extends Pick<House, 'style' | 'floors' | 'base' | 'roof' | 'tint' | 'lit' | 'stairs' | 'h0' | 'hf' | 'scene'> {
  w: number;
  d: number;
  /** Отступ от линии домов, м. */
  inset: number;
}
type Shape = Pick<Look, 'style' | 'floors' | 'w' | 'inset'> & { hf: number };
const tall = (l: Shape) => l.floors * l.hf;
/** Глазу видно, что это разные дома: стиль, высота, ширина или отступ. */
export const differ = (a: Shape, b: Shape) =>
  +(a.style !== b.style) +
  +(Math.abs(tall(a) - tall(b)) > 0.25 * Math.max(tall(a), tall(b))) +
  +(Math.abs(a.w - b.w) > 0.3 * Math.max(a.w, b.w)) +
  +(Math.abs(a.inset - b.inset) > 1.2);
export interface Where {
  /** Свободная ширина вдоль улицы. */
  max: number;
  x: number;
  z: number;
  corner?: boolean;
  /** Дома порознь: можно отступить от тротуара. */
  loose?: boolean;
  /** Один большой дом на просторе. */
  giant?: boolean;
  /** Здесь можно встать у бордюра. */
  stop?: boolean;
}
export class Chain {
  left: Look | null = null;
  /** Метров улицы после последнего огонька. */
  dark = 0;
  constructor(
    private r: Rand,
    private district: DistrictId,
    private mood: StreetMood,
    private recent: Recent,
  ) {}
  next(o: Where): Look {
    const { r, left } = this,
      D = DISTRICT[this.district],
      M = MOOD[this.mood],
      scene = !o.corner && o.stop ? this.scene(o.max, o.x, o.z) : null, // у самого угла не встать
      inset = scene || !o.loose || r.chance(0.35) ? 0 : r.range(0.8, 5);
    let l = this.shape(o, scene);
    for (let i = 0; left && !scene && i < 4 && differ(left, { ...l, inset }) < 2; i++) l = this.shape(o, scene);
    const S = STYLE[l.style],
      bases = { ...D.base },
      after = left ? BASE_AFTER[left.base] : undefined,
      fits = BASE_STYLE[l.style],
      lamp = this.mood === 'shops' || this.mood === 'strip';
    for (const q in bases) bases[q as BaseKind]! *= (after?.[q as BaseKind] ?? 1) * (fits?.[q as BaseKind] ?? 1);
    for (const q of ['bar', 'shop'] as const) {
      bases[q] = (bases[q] ?? 0) * M.trade;
      if (this.district === 'lanes' && lamp) bases[q]! *= Math.max(1, (this.dark / DARK) ** 3);
    }
    const base: BaseKind = scene === 'hotel' || scene === 'konbini' ? scene : (r.weigh(bases) ?? 'blank'),
      look: Look = {
        ...l,
        base,
        scene,
        inset,
        h0: scene === 'hotel' ? 4.2 : scene === 'konbini' ? 3.8 : S.h0,
        roof: r.weigh(S.roof) ?? 'flat',
        tint: r(),
        lit: l.style === 'deck' ? r.range(...S.lit) : clamp(r.range(...S.lit) * D.lit * M.lit, 0, 0.6),
        stairs: r.chance(S.stairs),
      };
    this.dark = base === 'bar' || base === 'shop' || scene ? 0 : this.dark + look.w;
    if (look.roof === 'pitched' && look.floors > 4) look.roof = 'antenna';
    return (this.left = look);
  }
  /** Стиль, высота и ширина. Рядом с большим чаще встаёт маленький, и наоборот. */
  private shape(o: Where, scene: SceneId | null): Pick<Look, 'style' | 'floors' | 'w' | 'd' | 'hf'> {
    const { r, left } = this,
      D = DISTRICT[this.district],
      styles = { ...D.styles },
      big = left && left.w > 12;
    for (const k in styles) {
      const q = k as HouseStyle;
      if ((LONG[q] ?? 0) > o.max || (o.corner && ['deck', 'slab', 'shed'].includes(q))) styles[q] = 0;
      if (o.giant) styles[q]! *= LONG[q] ? 6 : 0.2;
      if (left?.style === q) styles[q]! *= D.keep;
      if (left) styles[q]! *= STYLE[q].w[0] > 12 === !!big ? 0.55 : 1.4;
    }
    let style =
      scene === 'hotel' ? (this.district === 'lanes' ? 'tile' : r.pick(['concrete', 'brick'] as const)) : (r.weigh(styles) ?? 'concrete');
    if (scene === 'konbini') style = r.pick(['tile', 'concrete'] as const);
    const S = STYLE[style],
      lo = clamp(S.floors[0], Math.min(D.floors[0], S.floors[1]), Math.max(D.floors[1], S.floors[0])),
      hi = Math.max(lo, Math.min(S.floors[1], D.floors[1]));
    let t = r();
    if (left && r.chance(0.6)) t = tall(left) > (S.hf * (lo + hi)) / 2 ? t * 0.45 : 0.55 + t * 0.45;
    let floors = lo + t * (hi - lo + 0.99),
      w = r.range(...S.w) * D.wide;
    // изредка башня среди низких домов
    if (r.chance(0.03) && !scene && !LONG[style] && style !== 'wood') floors *= 1.8;
    if (scene === 'hotel') {
      w = r.range(12, 17);
      floors = this.district === 'lanes' ? 3 : Math.max(6, floors);
    } else if (scene === 'konbini') {
      w = r.range(8.6, 11.5);
      floors = r.chance(0.55) ? 2 : clamp(floors, 2, 7);
    }
    return { style, hf: S.hf, floors: Math.max(1, Math.floor(floors)), w: Math.min(o.max, w), d: r.range(...S.d) };
  }
  private scene(max: number, x: number, z: number): SceneId | null {
    if (!this.left) return null;
    if (max > 12 && this.r.chance(SPECIAL.hotel.p * (this.district === 'lanes' ? 0.4 : 1)) && this.recent.special('hotel', x, z))
      return 'hotel';
    if (max > 8.7 && this.r.chance(SPECIAL.konbini.p) && this.recent.special('konbini', x, z)) return 'konbini';
    return null;
  }
}
/** Уступы снизу вверх; отступы — от исходного прямоугольника. Нью-йоркский закон 1916 года и токийская наклонная линия света. */
export function stepsOf(l: Pick<House, 'style' | 'floors' | 'w' | 'd' | 'scene'>, r: Rand): Step[] {
  const { style, floors, w, d } = l,
    out: Step[] = [],
    add = (from: number, left: number, right: number, front: number, back: number) => {
      const p = out[out.length - 1];
      from = Math.round(from);
      if (from < 2 || from >= floors || (p && from < p.from + 2)) return;
      left = Math.max(left, p?.left ?? 0);
      right = Math.max(right, p?.right ?? 0);
      front = Math.max(front, p?.front ?? 0);
      back = Math.max(back, p?.back ?? 0);
      if (w - left - right < 5 || d - front - back < 5) return;
      out.push({ from, left, right, front, back });
    };
  if (l.scene) return out;
  if (style === 'deco' && floors >= 7) {
    // свадебный торт: симметричные уступы, верх тоньше
    const n = floors > 13 ? 3 : 2,
      g = w * r.range(0.09, 0.13),
      f = d * r.range(0.08, 0.12);
    for (let i = 0; i < n; i++)
      add(floors * (0.45 + (0.42 * i) / Math.max(1, n - 1)) + r.range(-0.6, 0.6), g * (i + 1), g * (i + 1), f * (i + 1), f * (i + 0.6));
  } else if (style === 'glass' && floors >= 12) {
    const q = r();
    if (q < 0.4) {
      // широкое основание, узкая башня
      const e = w * r.range(0.12, 0.2);
      add(r.range(2.6, 5), e, e, d * 0.18, d * 0.1);
    } else if (q < 0.65) {
      const e = w * r.range(0.3, 0.45),
        left = r.chance(0.5);
      add(floors * r.range(0.55, 0.8), left ? e : 0, left ? 0 : e, 0, 0);
    }
  } else if ((style === 'concrete' || style === 'pencil' || style === 'flats') && floors >= 4 && r.chance(0.45)) {
    // верхние этажи отступают, чтобы пустить на улицу свет
    const f = d * r.range(0.12, 0.2),
      s = r.chance(0.35) && w > 9 ? w * r.range(0.15, 0.3) : 0,
      a = r.chance(0.5);
    add(floors - r.range(0.6, 2.4), a ? s : 0, a ? 0 : s, f, 0);
    if (floors >= 7) add(floors - 1, a ? s : 0, a ? 0 : s, f * 2, 0);
  }
  return out;
}
