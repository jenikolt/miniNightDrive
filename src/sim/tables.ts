// Все вероятности города. Код их только читает: вкус района правится здесь.
import type { BaseKind, DistrictId, HouseStyle, RoofKind, StreetKind, WeatherId } from './schema';

type W<K extends string> = Partial<Record<K, number>>;
/** Районы этой итерации. */
export const LIVE: readonly DistrictId[] = ['neon', 'lanes', 'downtown', 'plain'];

/** Цепь районов: какой новый район ставить рядом с уже стоящим. Свой к себе не липнет. */
export const NEXT_DISTRICT: Record<string, W<DistrictId>> = {
  neon: { lanes: 5, downtown: 3, plain: 2 },
  lanes: { neon: 5, plain: 3, downtown: 1 },
  downtown: { neon: 4, plain: 3, lanes: 1.5 },
  plain: { lanes: 3, neon: 4, downtown: 4 },
};
/** Могут ли два квартала стоять через улицу. 0 — между ними встаёт обычная улица. */
export const NEAR: Record<string, W<DistrictId>> = {
  neon: { neon: 1, lanes: 1, downtown: 1, plain: 1 },
  lanes: { neon: 1, lanes: 1, downtown: 0, plain: 1 },
  downtown: { neon: 1, lanes: 0, downtown: 1, plain: 1 },
  plain: { neon: 1, lanes: 1, downtown: 1, plain: 1 },
};
/** Желаемая доля пути. */
export const WANTED: W<DistrictId> = { neon: 0.23, lanes: 0.32, downtown: 0.28, plain: 0.17 };
/** Радиус района, м: от и до. */
export const REACH: Record<string, readonly [number, number]> = {
  neon: [260, 460],
  lanes: [250, 430],
  downtown: [280, 480],
  plain: [170, 300],
};

/** Улица: что годится району. Вероятности двух сторон перемножаются. */
export const STREET: Record<string, W<StreetKind>> = {
  neon: { street: 6, lane: 2.5, avenue: 1.5 },
  lanes: { street: 2, lane: 10, avenue: 0.1 },
  downtown: { street: 3, lane: 0.15, avenue: 10 },
  plain: { street: 7, lane: 2, avenue: 1 },
};
/** Продолжение той же линии за перекрёстком: проспект редко обрывается. */
export const ALONG: Record<StreetKind, Record<StreetKind, number>> = {
  avenue: { avenue: 12, street: 1, lane: 0.05 },
  street: { avenue: 0.6, street: 3.5, lane: 1.2 },
  lane: { avenue: 0.05, street: 1, lane: 4 },
};
/** Параллельная улица через квартал: проспекты не идут подряд. */
export const BESIDE: Record<StreetKind, Record<StreetKind, number>> = {
  avenue: { avenue: 0.12, street: 1.2, lane: 1.2 },
  street: { avenue: 1, street: 1, lane: 1 },
  lane: { avenue: 1.2, street: 1.3, lane: 0.7 },
};
/** Проезжая часть, тротуар, полосы. Проспект и улица — с полосой стоянки у бордюра. */
export const PROFILE: Record<StreetKind, { road: number; walk: number; lanes: 1 | 2 }> = {
  avenue: { road: 17.2, walk: 4.5, lanes: 2 },
  street: { road: 10.8, walk: 3, lanes: 1 },
  lane: { road: 5.6, walk: 1.5, lanes: 1 },
};
export const WIRES: Record<string, W<StreetKind>> = {
  neon: { street: 0.15, lane: 0.9 },
  lanes: { street: 0.8, lane: 1 },
  downtown: { lane: 0.5 },
  plain: { street: 0.45, lane: 0.9 },
};

/** Переулок тёмный, но дальше стольких метров без огонька не тянется: дом без вывески всё охотнее сменяется баром. */
export const DARK = 10;
export interface StyleRow {
  /** Ширина, глубина, этажи: от и до. */
  w: readonly [number, number];
  d: readonly [number, number];
  floors: readonly [number, number];
  h0: number;
  hf: number;
  roof: W<RoofKind>;
  /** Пожарная лестница. */
  stairs: number;
  lit: readonly [number, number];
}
export const STYLE: Record<HouseStyle, StyleRow> = {
  brick: {
    w: [8, 15],
    d: [10, 14],
    floors: [4, 7],
    h0: 4,
    hf: 3.2,
    roof: { tank: 5, flat: 3, antenna: 2 },
    stairs: 0.65,
    lit: [0.18, 0.42],
  },
  pencil: {
    w: [5, 8.5],
    d: [9, 13],
    floors: [5, 10],
    h0: 3.6,
    hf: 3.1,
    roof: { aircon: 4, billboard: 3, antenna: 2, tank: 1 },
    stairs: 0,
    lit: [0.35, 0.75],
  },
  glass: {
    w: [16, 26],
    d: [13, 17],
    floors: [12, 28],
    h0: 5,
    hf: 3.6,
    roof: { flat: 3, antenna: 4, aircon: 3 },
    stairs: 0,
    lit: [0.05, 0.2],
  },
  concrete: {
    w: [9, 17],
    d: [10, 14],
    floors: [4, 9],
    h0: 4,
    hf: 3.2,
    roof: { aircon: 4, billboard: 2, flat: 3, tank: 1 },
    stairs: 0.15,
    lit: [0.12, 0.35],
  },
  flats: {
    w: [8, 15],
    d: [9, 13],
    floors: [2, 6],
    h0: 3.2,
    hf: 2.9,
    roof: { flat: 3, antenna: 5, aircon: 2, pitched: 2 },
    stairs: 0.08,
    lit: [0.15, 0.4],
  },
  tile: {
    w: [6, 11],
    d: [9, 13],
    floors: [2, 5],
    h0: 3.4,
    hf: 3,
    roof: { flat: 3, antenna: 3, pitched: 3, aircon: 2 },
    stairs: 0,
    lit: [0.12, 0.4],
  },
  wood: { w: [6, 10], d: [8, 12], floors: [2, 2], h0: 3, hf: 2.8, roof: { pitched: 1 }, stairs: 0, lit: [0.1, 0.4] },
  shed: { w: [14, 30], d: [12, 20], floors: [1, 2], h0: 5.5, hf: 4, roof: { flat: 1, pitched: 1 }, stairs: 0, lit: [0, 0.08] },
  deck: { w: [20, 34], d: [14, 20], floors: [4, 7], h0: 3.4, hf: 3, roof: { flat: 1 }, stairs: 0, lit: [0.7, 1] },
  slab: { w: [26, 46], d: [9, 11], floors: [5, 11], h0: 3.2, hf: 2.8, roof: { tank: 2, antenna: 2, flat: 1 }, stairs: 0.3, lit: [0.12, 0.35] },
  deco: { w: [14, 22], d: [13, 18], floors: [9, 20], h0: 5.2, hf: 3.5, roof: { tank: 2, flat: 2 }, stairs: 0.2, lit: [0.08, 0.28] },
};
export interface DistrictRow {
  styles: W<HouseStyle>;
  /** Дом слева → дом справа: насколько тянется тот же стиль. */
  keep: number;
  floors: readonly [number, number];
  /** Множитель ширины. */
  wide: number;
  base: W<BaseKind>;
  /** Переулок-щель между домами. */
  alley: number;
  /** Вывески: торцевая, плоская, штендер, фонарик; мигание. */
  sign: { blade: number; fascia: number; stand: number; lantern: number; blink: number };
  /** Цвета неона, порядок src/art/palette.json: 0 розовый, 1 красный, 2 янтарный, 3 бирюза, 4 синий, 5 кремовый, 6 лиловый, 7 зелёный. */
  hues: readonly number[];
  /** Множитель горящих окон. */
  lit: number;
  /** Мелочь на 100 м тротуара. */
  props: {
    vending: number;
    bin: number;
    crates: number;
    bike: number;
    planter: number;
    phone: number;
    mailbox: number;
    hydrant: number;
    bench: number;
    cone: number;
  };
  /** Доля полосы стоянки под машинами и люков с паром на 100 м дороги. */
  parked: number;
  steam: number;
}
export const DISTRICT: Record<string, DistrictRow> = {
  neon: {
    styles: { pencil: 7, concrete: 2.5, tile: 1.5, brick: 0.7 },
    keep: 1.3,
    floors: [4, 10],
    wide: 0.95,
    base: { shop: 5, bar: 4, konbini: 0.7, lobby: 1.2, office: 0.6, garage: 0.3, blank: 0.2 },
    alley: 0.1,
    sign: { blade: 0.85, fascia: 0.9, stand: 0.3, lantern: 0.2, blink: 0.1 },
    hues: [0, 0, 1, 3, 3, 2, 5, 6],
    lit: 1.2,
    props: { vending: 2.2, bin: 1.6, crates: 1.6, bike: 2, planter: 0.6, phone: 0.4, mailbox: 0.3, hydrant: 0.4, bench: 0, cone: 0.4 },
    parked: 0.12,
    steam: 0.4,
  },
  lanes: {
    styles: { tile: 5, flats: 4, concrete: 1, pencil: 0.5 },
    keep: 1.6,
    floors: [2, 4],
    wide: 0.95,
    base: { house: 6, bar: 2.4, shop: 1.5, garage: 1.1, blank: 0.5, konbini: 0.25, lobby: 0.5 },
    alley: 0.22,
    sign: { blade: 0.8, fascia: 0.5, stand: 0.35, lantern: 0.9, blink: 0.03 },
    hues: [1, 2, 2, 2, 5, 5, 7],
    lit: 0.65,
    props: { vending: 2.4, bin: 1, crates: 1.4, bike: 2.6, planter: 3.4, phone: 0.2, mailbox: 0.5, hydrant: 0.3, bench: 0.1, cone: 0.3 },
    parked: 0.14,
    steam: 0,
  },
  downtown: {
    styles: { glass: 4, brick: 4, concrete: 3 },
    keep: 1.4,
    floors: [6, 26],
    wide: 1.15,
    base: { lobby: 4, office: 4, shop: 2.2, blank: 1, garage: 0.6, konbini: 0.4, bar: 0.4 },
    alley: 0.12,
    sign: { blade: 0.12, fascia: 0.4, stand: 0.04, lantern: 0, blink: 0.03 },
    hues: [5, 5, 1, 2, 4],
    lit: 0.8,
    props: { vending: 0.2, bin: 1, crates: 0.3, bike: 0.4, planter: 1.2, phone: 0.8, mailbox: 0.8, hydrant: 1.3, bench: 0.8, cone: 0.4 },
    parked: 0.3,
    steam: 1.6,
  },
  plain: {
    styles: { concrete: 4, tile: 3, brick: 2.5, flats: 3 },
    keep: 1.5,
    floors: [3, 7],
    wide: 1,
    base: { shop: 4, office: 1.6, house: 1.6, garage: 1.4, blank: 1, lobby: 1.4, bar: 0.8, konbini: 0.6 },
    alley: 0.14,
    sign: { blade: 0.3, fascia: 0.7, stand: 0.14, lantern: 0.15, blink: 0.04 },
    hues: [2, 5, 1, 3, 4],
    lit: 0.85,
    props: { vending: 1.2, bin: 1, crates: 0.7, bike: 1.6, planter: 1.4, phone: 0.5, mailbox: 0.6, hydrant: 0.7, bench: 0.4, cone: 0.4 },
    parked: 0.24,
    steam: 0.4,
  },
};
/** Первый этаж зависит от дома слева: два бара рядом обычны, два магазинчика — нет. */
export const BASE_AFTER: Partial<Record<BaseKind, W<BaseKind>>> = {
  bar: { bar: 2, konbini: 0.5 },
  shop: { shop: 1.2 },
  konbini: { konbini: 0, garage: 0.5 },
  garage: { garage: 0.3 },
  blank: { blank: 0.1, shop: 1.4 },
  lobby: { lobby: 0.6, shop: 1.3 },
  office: { bar: 0.5 },
};
/** Первый этаж по стилю: в стеклянной башне не живёт бар. */
export const BASE_STYLE: Partial<Record<HouseStyle, W<BaseKind>>> = {
  glass: { bar: 0, house: 0, garage: 0.3, konbini: 0.4 },
  pencil: { house: 0, garage: 0.2 },
  brick: { house: 0.3 },
};
/** Особые дома: не ближе стольких метров друг к другу и как охотно ставить, когда можно. */
export const SPECIAL = { hotel: { apart: 125, p: 0.6 }, konbini: { apart: 90, p: 0.5 } } as const;

/** Погода: переходы и длина, с. Дождь — самая частая ночь. */
export const WEATHER: Record<WeatherId, { next: W<WeatherId>; sec: readonly [number, number]; rain: number; wet: number; haze: number }> = {
  clear: { next: { drizzle: 6, fog: 1 }, sec: [120, 240], rain: 0, wet: 0.12, haze: 0.25 },
  drizzle: { next: { rain: 7, wet: 2 }, sec: [100, 220], rain: 0.35, wet: 0.75, haze: 0.45 },
  rain: { next: { wet: 6, drizzle: 3 }, sec: [200, 420], rain: 0.85, wet: 1, haze: 0.6 },
  wet: { next: { drizzle: 3, fog: 2.5, clear: 4.5 }, sec: [150, 300], rain: 0, wet: 0.85, haze: 0.35 },
  fog: { next: { wet: 2, clear: 3, drizzle: 3 }, sec: [120, 220], rain: 0, wet: 0.6, haze: 0.95 },
};
/** Скорость, м/с: спокойный ход по виду улицы, от и до. */
export const PACE: Record<StreetKind, readonly [number, number]> = {
  avenue: [13.9, 16.4],
  street: [10.2, 12.4],
  lane: [8.6, 10.6],
};
