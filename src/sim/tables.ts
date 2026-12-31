// Все вероятности города. Код их только читает: вкус района правится здесь.
import type { BaseKind, BlockPlan, DistrictId, HouseStyle, RoofKind, StreetKind, StreetMood, WeatherId } from './schema';

type W<K extends string> = Partial<Record<K, number>>;
/** Районы этой итерации. */
export const LIVE: readonly DistrictId[] = ['neon', 'lanes', 'downtown', 'plain', 'river', 'park'];

/** Цепь районов: какой новый район ставить рядом с уже стоящим. Свой к себе не липнет. */
export const NEXT_DISTRICT: Record<string, W<DistrictId>> = {
  neon: { lanes: 4, downtown: 3, plain: 2, river: 4, park: 3 },
  lanes: { neon: 4, plain: 3, downtown: 1, river: 3, park: 3 },
  downtown: { neon: 3, plain: 3, lanes: 1.5, river: 3, park: 5 },
  plain: { lanes: 3, neon: 4, downtown: 4, river: 3, park: 2 },
  river: { neon: 4, lanes: 3, downtown: 3, plain: 3, park: 2 },
  park: { downtown: 5, neon: 3, lanes: 3, plain: 2, river: 2 },
};
/** Могут ли два квартала стоять через улицу. 0 — между ними встаёт обычная улица. */
export const NEAR: Record<string, W<DistrictId>> = {
  neon: { neon: 1, lanes: 1, downtown: 1, plain: 1, river: 1, park: 1 },
  lanes: { neon: 1, lanes: 1, downtown: 0, plain: 1, river: 1, park: 1 },
  downtown: { neon: 1, lanes: 0, downtown: 1, plain: 1, river: 1, park: 1 },
  plain: { neon: 1, lanes: 1, downtown: 1, plain: 1, river: 1, park: 1 },
  river: { neon: 1, lanes: 1, downtown: 1, plain: 1, river: 1, park: 1 },
  park: { neon: 1, lanes: 1, downtown: 1, plain: 1, river: 1, park: 1 },
};
/** Желаемая доля пути. */
export const WANTED: W<DistrictId> = { neon: 0.15, lanes: 0.21, downtown: 0.19, plain: 0.14, river: 0.17, park: 0.15 };
/** Радиус района, м: от и до. У реки — вдоль русла. */
export const REACH: Record<string, readonly [number, number]> = {
  neon: [200, 360],
  lanes: [230, 400],
  downtown: [250, 420],
  plain: [170, 280],
  river: [320, 560],
  park: [150, 230],
};
/** Русло шириной в два квартала — редкий простор. */
export const WIDE_RIVER = 0.3;

/** Застройка квартала по вкусу района. */
export const PLAN: Record<string, W<BlockPlan>> = {
  neon: { row: 5, loose: 3.5, court: 0.8, lot: 1.7 },
  lanes: { row: 2, loose: 7, court: 0.8, lot: 1.3 },
  downtown: { row: 2.5, loose: 2, court: 4, lot: 1.6 },
  plain: { row: 1.5, loose: 4.5, court: 1.2, lot: 2.3 },
  river: { row: 0.6, loose: 4, court: 1, lot: 3, park: 1 },
  park: { row: 0.5, loose: 3, court: 3, lot: 0.4 },
};
/** Раскладки домов порознь: yards — дворы между домами, through — сквозной двор, giant — один большой дом, corners — заняты углы, island — открыты углы. */
export const LOOSE: Record<string, Partial<Record<'yards' | 'through' | 'giant' | 'corners' | 'island', number>>> = {
  neon: { yards: 6, through: 2.5, giant: 0.6, corners: 1.2, island: 1.5 },
  lanes: { yards: 6, through: 2.5, giant: 0.4, corners: 1.3, island: 1.6 },
  downtown: { yards: 4, through: 2.5, giant: 1.6, corners: 1.5, island: 1.5 },
  plain: { yards: 4, through: 2.5, giant: 1.8, corners: 1.3, island: 2 },
  river: { yards: 3, through: 2, giant: 2.5, corners: 1.3, island: 2 },
  park: { yards: 3, through: 2, giant: 2, corners: 2, island: 2 },
};
/** Тот же план через улицу: плотные ряды и пустыри не липнут друг к другу. */
export const PLAN_AGAIN: Record<BlockPlan, number> = { row: 0.3, loose: 0.9, court: 0.5, lot: 0.25, park: 1, water: 1 };
/** Две сплошные стены друг против друга: как часто можно и сколько метров улиц подряд, считая повороты. */
export const WALL = { p: 0.6, max: 174 } as const;

/** Характер улицы: вкус двух районов перемножается. */
export const MOODS: Record<string, W<StreetMood>> = {
  neon: { strip: 12, shops: 4, quiet: 2.5, dark: 0.7, trees: 0.5 },
  lanes: { strip: 0.6, shops: 4, quiet: 4, dark: 2 },
  downtown: { strip: 2.4, shops: 3.4, quiet: 4, dark: 1.3, trees: 2.5 },
  plain: { strip: 2.2, shops: 3.4, quiet: 3.5, dark: 1.7, trees: 2 },
  river: { shops: 1.4, quiet: 4, dark: 1.6, trees: 2 },
  park: { shops: 0.4, quiet: 2, dark: 1.5, trees: 6 },
};
/** В переулке деревьям тесно, яркая полоса — улица или проспект. */
export const MOOD_KIND: Record<StreetKind, W<StreetMood>> = {
  avenue: { dark: 0.5, quiet: 1.2, trees: 1.5, shops: 1, strip: 1 },
  street: { dark: 1, quiet: 1, trees: 1, shops: 1, strip: 1 },
  lane: { dark: 1.2, quiet: 1, trees: 0, shops: 1, strip: 0.15 },
};
/** Характер держится столько отрезков линии; яркая полоса вместе с поворотами не длиннее max. */
export const MOOD_RUN = [2, 6] as const;
export const STRIP_MAX = 380;
/** Почти без света — не дольше двух кварталов. */
export const DARK_MAX = 250;
export interface MoodRow {
  /** Множитель вывесок и лавок в первом этаже. */
  sign: number;
  trade: number;
  /** Множитель горящих окон. */
  lit: number;
  /** Шаг фонарей, м, и доля пропусков. */
  lamp: number;
  miss: number;
}
export const MOOD: Record<StreetMood, MoodRow> = {
  dark: { sign: 0.05, trade: 0.12, lit: 0.3, lamp: 48, miss: 0.12 },
  quiet: { sign: 0.17, trade: 0.45, lit: 0.65, lamp: 28, miss: 0 },
  trees: { sign: 0.18, trade: 0.5, lit: 0.65, lamp: 29, miss: 0 },
  shops: { sign: 0.55, trade: 1.4, lit: 0.8, lamp: 28, miss: 0.05 },
  strip: { sign: 1.15, trade: 3, lit: 1.2, lamp: 27, miss: 0 },
};
/** Свет фонарей линии: 0 натрий, 1 ртуть, 2 холодный белый; держится дольше характера. */
export const LAMPS: Record<string, readonly [number, number, number]> = {
  neon: [5, 1.5, 3],
  lanes: [4, 5, 1],
  downtown: [6, 1, 4],
  plain: [6, 3, 1],
  river: [5, 2, 3],
  park: [4, 5, 1],
};

/** Улица: что годится району. Вероятности двух сторон перемножаются. */
export const STREET: Record<string, W<StreetKind>> = {
  neon: { street: 6, lane: 2.5, avenue: 1.5 },
  lanes: { street: 2, lane: 10, avenue: 0.1 },
  downtown: { street: 3, lane: 0.15, avenue: 10 },
  plain: { street: 7, lane: 2, avenue: 1 },
  river: { street: 7, lane: 0.05, avenue: 2.5 },
  park: { street: 8, lane: 0.1, avenue: 2 },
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
  river: { street: 0.15 },
  park: {},
};

/** Переулок с лавками тёмный, но дальше стольких метров без огонька не тянется: дом без вывески всё охотнее сменяется баром. */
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
    w: [7, 15],
    d: [10, 14],
    floors: [3, 8],
    h0: 4,
    hf: 3.2,
    roof: { tank: 5, flat: 3, antenna: 2 },
    stairs: 0.65,
    lit: [0.08, 0.3],
  },
  pencil: {
    w: [5, 8],
    d: [9, 13],
    floors: [5, 11],
    h0: 3.6,
    hf: 3.1,
    roof: { aircon: 4, billboard: 1.5, antenna: 2, tank: 1 },
    stairs: 0,
    lit: [0.12, 0.42],
  },
  glass: {
    w: [16, 26],
    d: [13, 17],
    floors: [12, 28],
    h0: 5,
    hf: 3.6,
    roof: { flat: 3, antenna: 4, aircon: 3 },
    stairs: 0,
    lit: [0.03, 0.16],
  },
  concrete: {
    w: [8, 18],
    d: [10, 14],
    floors: [3, 9],
    h0: 4,
    hf: 3.2,
    roof: { aircon: 4, billboard: 1, flat: 3, tank: 1 },
    stairs: 0.15,
    lit: [0.06, 0.26],
  },
  flats: {
    w: [8, 16],
    d: [9, 13],
    floors: [2, 6],
    h0: 3.2,
    hf: 2.9,
    roof: { flat: 3, antenna: 5, aircon: 2, pitched: 2 },
    stairs: 0.08,
    lit: [0.08, 0.32],
  },
  tile: {
    w: [5.5, 11],
    d: [9, 13],
    floors: [2, 5],
    h0: 3.4,
    hf: 3,
    roof: { flat: 3, antenna: 3, pitched: 3, aircon: 2 },
    stairs: 0,
    lit: [0.06, 0.3],
  },
  wood: { w: [6, 10], d: [8, 12], floors: [2, 2], h0: 3, hf: 2.8, roof: { pitched: 1 }, stairs: 0, lit: [0.05, 0.4] },
  shed: { w: [14, 30], d: [12, 20], floors: [1, 2], h0: 5.5, hf: 4, roof: { flat: 1, pitched: 1 }, stairs: 0, lit: [0, 0.06] },
  deck: { w: [18, 32], d: [18, 20], floors: [4, 7], h0: 3.4, hf: 2.9, roof: { flat: 1 }, stairs: 0, lit: [0.7, 1] },
  slab: {
    w: [24, 46],
    d: [9, 11],
    floors: [4, 10],
    h0: 3.2,
    hf: 2.8,
    roof: { tank: 2, antenna: 2, flat: 1 },
    stairs: 0.3,
    lit: [0.06, 0.26],
  },
  deco: { w: [13, 22], d: [13, 18], floors: [9, 21], h0: 5.2, hf: 3.5, roof: { tank: 2, flat: 2 }, stairs: 0.2, lit: [0.04, 0.2] },
};
/** Стили, которым нужна длинная сторона: в узком промежутке не ставим. */
export const LONG: Partial<Record<HouseStyle, number>> = { shed: 14, deck: 18, slab: 24, glass: 13, deco: 12 };
export interface DistrictRow {
  styles: W<HouseStyle>;
  /** Дом слева → дом справа: множитель того же стиля. Меньше 1 — соседи разные. */
  keep: number;
  floors: readonly [number, number];
  /** Множитель ширины. */
  wide: number;
  base: W<BaseKind>;
  /** Переулок-щель между домами плотного ряда. */
  alley: number;
  /** Вывески на яркой полосе: торцевая, плоская, штендер, фонарик; мигание. Для прочих улиц множитель MOOD.sign. */
  sign: { blade: number; fascia: number; stand: number; lantern: number; blink: number };
  /** Цвета неона, порядок src/art/palette.json: 0 розовый, 1 красный, 2 янтарный, 3 бирюза, 4 синий, 5 кремовый, 6 лиловый, 7 зелёный. */
  hues: readonly number[];
  /** Множитель горящих окон. */
  lit: number;
  /** Мелочь на 100 м тротуара. */
  props: Record<'vending' | 'bin' | 'crates' | 'bike' | 'planter' | 'phone' | 'mailbox' | 'hydrant' | 'bench' | 'cone', number>;
  /** Доля полосы стоянки под машинами и люков с паром на 100 м дороги. */
  parked: number;
  steam: number;
}
export const DISTRICT: Record<string, DistrictRow> = {
  neon: {
    styles: { pencil: 6, concrete: 3, tile: 2.5, brick: 1, deck: 0.35 },
    keep: 0.7,
    floors: [2, 11],
    wide: 0.95,
    base: { shop: 4, bar: 3, lobby: 2, office: 1.2, garage: 0.8, blank: 0.8 },
    alley: 0.15,
    sign: { blade: 0.75, fascia: 0.8, stand: 0.25, lantern: 0.2, blink: 0.08 },
    hues: [0, 0, 1, 3, 3, 2, 5, 6],
    lit: 1.1,
    props: { vending: 1.6, bin: 1.4, crates: 1.2, bike: 1.6, planter: 0.4, phone: 0.4, mailbox: 0.3, hydrant: 0.4, bench: 0, cone: 0.4 },
    parked: 0.12,
    steam: 0.5,
  },
  lanes: {
    styles: { wood: 6, tile: 3.5, flats: 3, concrete: 0.7, shed: 0.5, pencil: 0.3 },
    keep: 0.8,
    floors: [1, 5],
    wide: 0.95,
    base: { house: 7, bar: 1.6, shop: 1.2, garage: 1.2, blank: 0.8, lobby: 0.6 },
    alley: 0.25,
    sign: { blade: 0.6, fascia: 0.5, stand: 0.3, lantern: 0.9, blink: 0.02 },
    hues: [1, 2, 2, 2, 5, 5, 7],
    lit: 0.7,
    props: { vending: 1.4, bin: 0.8, crates: 1.1, bike: 2, planter: 3.2, phone: 0.2, mailbox: 0.5, hydrant: 0.3, bench: 0.1, cone: 0.3 },
    parked: 0.14,
    steam: 0,
  },
  downtown: {
    styles: { glass: 3.5, deco: 3.5, brick: 3, concrete: 2, deck: 0.3 },
    keep: 0.6,
    floors: [3, 28],
    wide: 1.1,
    base: { lobby: 4, office: 4, shop: 1.8, blank: 1.4, garage: 0.6, bar: 0.4 },
    alley: 0.15,
    sign: { blade: 0.15, fascia: 0.45, stand: 0.04, lantern: 0, blink: 0.03 },
    hues: [5, 5, 1, 2, 4],
    lit: 0.9,
    props: { vending: 0.1, bin: 0.9, crates: 0.3, bike: 0.3, planter: 1.2, phone: 0.8, mailbox: 0.8, hydrant: 1.3, bench: 0.8, cone: 0.4 },
    parked: 0.26,
    steam: 1.8,
  },
  plain: {
    styles: { concrete: 3, tile: 2.5, brick: 2, flats: 2.5, slab: 1.4, shed: 1.6, wood: 1, deck: 0.2 },
    keep: 0.6,
    floors: [1, 9],
    wide: 1,
    base: { shop: 3, office: 1.6, house: 2, garage: 2, blank: 1.6, lobby: 1.6, bar: 0.7 },
    alley: 0.18,
    sign: { blade: 0.3, fascia: 0.6, stand: 0.12, lantern: 0.12, blink: 0.03 },
    hues: [2, 5, 1, 3, 4],
    lit: 0.85,
    props: { vending: 0.9, bin: 0.9, crates: 0.7, bike: 1.2, planter: 1, phone: 0.5, mailbox: 0.6, hydrant: 0.7, bench: 0.4, cone: 0.5 },
    parked: 0.24,
    steam: 0.3,
  },
  river: {
    styles: { shed: 4, slab: 2, brick: 2.5, concrete: 2, tile: 1.2, deck: 0.3, wood: 0.6 },
    keep: 0.7,
    floors: [1, 9],
    wide: 1.1,
    base: { garage: 3, blank: 3, lobby: 1.6, office: 1.4, house: 1.4, shop: 1.2, bar: 0.7 },
    alley: 0.2,
    sign: { blade: 0.25, fascia: 0.5, stand: 0.08, lantern: 0.15, blink: 0.02 },
    hues: [5, 2, 4, 3, 1],
    lit: 0.7,
    props: { vending: 0.5, bin: 0.4, crates: 1.4, bike: 0.7, planter: 0.2, phone: 0.5, mailbox: 0.2, hydrant: 0.5, bench: 0.6, cone: 0.8 },
    parked: 0.14,
    steam: 0.2,
  },
  park: {
    styles: { deco: 3.5, slab: 2, brick: 3, flats: 1.5, glass: 0.8 },
    keep: 0.6,
    floors: [3, 18],
    wide: 1.1,
    base: { lobby: 6, office: 1.2, blank: 1, shop: 0.8, house: 0.8 },
    alley: 0.1,
    sign: { blade: 0.08, fascia: 0.4, stand: 0.04, lantern: 0.05, blink: 0 },
    hues: [5, 5, 2, 3],
    lit: 0.9,
    props: { vending: 0.2, bin: 0.6, crates: 0, bike: 0.8, planter: 0.8, phone: 0.5, mailbox: 0.5, hydrant: 0.7, bench: 1.8, cone: 0.1 },
    parked: 0.2,
    steam: 0.2,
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
  glass: { bar: 0, house: 0, garage: 0.3 },
  pencil: { house: 0, garage: 0.2 },
  brick: { house: 0.3 },
  wood: { office: 0.1, lobby: 0, garage: 0.4, blank: 0.3 },
  shed: { house: 0, bar: 0, lobby: 0, shop: 0.15, office: 0.3, garage: 2 },
  deck: { house: 0, bar: 0, lobby: 0, office: 0, shop: 0.4 },
  slab: { bar: 0.1, shop: 0.4, office: 0.2, garage: 0.3 },
  deco: { house: 0, garage: 0.2, bar: 0.5 },
};
/** Особые дома: не ближе стольких метров друг к другу и как охотно ставить, когда можно. Одинокий магазинчик на тёмной улице виден издали. */
export const SPECIAL = { hotel: { apart: 180, p: 0.6 }, konbini: { apart: 115, p: 0.55 } } as const;
/** Ориентир (кран, башня, мачта) — один на столько метров. */
export const MARK = 800;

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
