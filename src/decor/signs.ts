// Таблица вывесок для правил и сцены. Чистые данные: без three.js, DOM и случайности — от неё зависит, какой город даст зерно.
// Порядок строк после сдачи не меняется, новые надписи — в конец своего вида (tools/textures/signs_table.py). Переводы — docs/SIGNS.md.
import type { BaseKind, DistrictId, SignSpec } from '../sim/schema';
import { SIGN_ROWS } from './signs-data';
export type SignKind = SignSpec['kind'];
export interface SignText {
  title: string;
  /** Первые этажи, которым подходит. */
  bases: readonly BaseKind[];
  /** Районы; пусто — любой. */
  districts: readonly DistrictId[];
  /** Цвет, заданный ремеслом (аптека зелёная); −1 — цвет из SignSpec. */
  hue: number;
  shape: 'box' | 'round' | 'lantern';
  /** Мигание, заданное самой вывеской: лампочки по краю бегут. */
  blink: 0 | 1 | 2;
  /** Место в атласе: u0, v0 — левый нижний угол, u1, v1 — правый верхний. */
  uv: readonly [number, number, number, number];
  /** Ширина / высота. */
  aspect: number;
  /** Средний свет по роли: основной цвет, белый, второй цвет. Для ламп. */
  glow: readonly [number, number, number];
  /** Номер вертикальной вывески того же заведения (у плоских вывесок гостиниц) или −1. */
  mate: number;
}
const KINDS = ['blade', 'fascia', 'roof', 'stand', 'lantern'] as const,
  SHAPES = ['box', 'round', 'lantern'] as const,
  BASE: Record<string, BaseKind> = { s: 'shop', k: 'konbini', b: 'bar', o: 'office', l: 'lobby', h: 'house', g: 'garage', H: 'hotel', x: 'blank' },
  DISTRICT: Record<string, DistrictId> = { n: 'neon', l: 'lanes', d: 'downtown', p: 'plain' };
export const SIGNS: Readonly<Record<SignKind, readonly SignText[]>> = (() => {
  const out: Record<SignKind, SignText[]> = { blade: [], fascia: [], roof: [], stand: [], lantern: [] };
  for (const [k, where, hue, shape, blink, u0, v0, u1, v1, aspect, g0, g1, g2, mate, title] of SIGN_ROWS) {
    const [b, d = ''] = where.split(':');
    out[KINDS[k]].push({
      title, hue, blink, aspect, bases: [...b].map(c => BASE[c]), districts: [...d].map(c => DISTRICT[c]), shape: SHAPES[shape], uv: [u0, v0, u1, v1], glow: [g0, g1, g2], mate,
    });
  }
  return out;
})();
export const SIGN_COUNT: Readonly<Record<SignKind, number>> = {
  blade: SIGNS.blade.length, fascia: SIGNS.fascia.length, roof: SIGNS.roof.length, stand: SIGNS.stand.length, lantern: SIGNS.lantern.length,
};
/** Строка таблицы для SignSpec: text берётся по модулю списка своего вида. */
export const signRow = (s: Pick<SignSpec, 'kind' | 'text'>): SignText => SIGNS[s.kind][s.text % SIGN_COUNT[s.kind]];
/** Номер плоской надписи по словам, −1 — нет такой. */
export const signNamed = (title: string) => SIGNS.fascia.findIndex(t => t.title === title);
const fits = new Map<string, readonly number[]>();
/** Номера надписей, подходящих первому этажу и району. Нет ни одной — пустой список: такой вывески у этого дома нет. */
export function signFits(kind: SignKind, base: BaseKind, district: DistrictId): readonly number[] {
  const key = kind + base + district;
  let l = fits.get(key);
  if (!l) {
    const all = SIGNS[kind].map((_, i) => i);
    l = all.filter(i => SIGNS[kind][i].bases.includes(base) && (!SIGNS[kind][i].districts.length || SIGNS[kind][i].districts.includes(district)));
    // щиты на крыше — чужая реклама: годятся любому дому, кроме названий гостиниц
    if (!l.length && kind === 'roof') l = all.filter(i => !SIGNS.roof[i].bases.includes('hotel'));
    fits.set(key, l);
  }
  return l;
}
/** Номер надписи (SignSpec.text) под дом; r — случайное 0..1. −1 — подходящей нет, вывеску не ставить. */
export function signText(kind: SignKind, base: BaseKind, district: DistrictId, r: number): number {
  const l = signFits(kind, base, district);
  return l.length ? l[Math.min(l.length - 1, Math.floor(r * l.length))] : -1;
}
/** Вертикальная вывеска под плоскую: у гостиницы на стене и на козырьке одно имя. −1 — пары нет. */
export const signMate = (fascia: number) => signRow({ kind: 'fascia', text: fascia }).mate;
/** Ширина / высота вывески: слой вписывает её в w×h из SignSpec, не искажая букв. */
export const signSize = (kind: SignKind, text: number) => signRow({ kind, text }).aspect;
