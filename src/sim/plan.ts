// План квартала: как застроена каждая сторона. Два сплошных ряда друг против друга редки и не тянутся.
import type { Block, BlockPlan, DistrictId, Street } from './schema';
import { facadeOf } from './shape';
import { LOOSE, MOOD, PLAN, PLAN_AGAIN, WALL } from './tables';
import type { Rand } from './random';

export interface Side {
  /** Линия домов отступила от тротуара на столько метров. */
  back: number;
  /** Плотный ряд, дома порознь, домов нет. */
  fill: 'row' | 'loose' | 'none';
  /** Не больше стольких домов. */
  max: number;
  /** Пустые куски стороны, доли длины между углами: дома туда не ставим. */
  holes: readonly (readonly [number, number])[];
}
/** Раскладка домов порознь: дворы между домами, сквозной двор, один большой дом, углы заняты, углы пусты. */
export type Loose = 'yards' | 'through' | 'giant' | 'corners' | 'island';
/** Что на открытом месте. */
export type Use = 'none' | 'plaza' | 'garden' | 'parking' | 'fuel' | 'site' | 'waste' | 'park' | 'water';
export interface Layout {
  plan: BlockPlan;
  sides: [Side, Side, Side, Side];
  use: Use;
  /** Сторона, с которой открытое место. */
  front: number;
  loose: Loose;
}
export interface Around {
  district: DistrictId;
  water: boolean;
  /** Середина парка. */
  green: boolean;
  streets: Block['streets'];
  /** Кварталы через улицу: 0…3 — за своей стороной; undefined — ещё не решено. */
  near: readonly (Layout | undefined)[];
  /** Станет ли стена на стороне k двусторонним коридором, и сколько его метров уже вместе с нею. */
  hall(k: number): number;
}
const side = (fill: Side['fill'] = 'none', back = 0, max = 99, holes: Side['holes'] = []): Side => ({ back, fill, max, holes });
/** Стена без просветов. Ряд, отступивший меньше чем на 12 м, из машины тоже стена. */
export const solid = (s: Side) => s.fill === 'row' && s.back < 12 && !s.holes.length;
export function layout(o: Around, r: Rand): Layout {
  if (o.water) return { plan: 'water', use: 'water', front: 0, loose: 'yards', sides: [side(), side(), side(), side()] };
  const bright = o.streets.filter(s => s.mood === 'strip').length,
    w = { ...PLAN[o.district] };
  for (const n of o.near) if (n && w[n.plan]) w[n.plan]! *= PLAN_AGAIN[n.plan];
  if (bright) {
    w.lot = (w.lot ?? 0) * 0.4;
    w.row = (w.row ?? 0) * 2.5;
  }
  let closed = 0;
  const plan = o.green ? 'park' : (r.weigh(w) ?? 'loose'),
    // сколько места внутри тротуаров поперёк стороны k
    f = (k: number) => Math.abs(facadeOf(o, k)),
    room = (k: number) => (k % 2 ? 80 - f(1) - f(3) : 120 - f(0) - f(2)),
    /** Ряд, если он не замыкает коридор; иначе дома порознь. */
    wall = (k: number, p: number): Side['fill'] => {
      const st = o.streets[k];
      if (!r.chance(st.mood === 'strip' ? Math.max(p, 0.75) : p)) return 'loose';
      const hall = o.hall(k);
      if (!hall) return 'row';
      // этот же квартал мог замкнуть коридор за углом: длины складываются
      if (closed + hall > WALL.max || !r.chance(WALL.p)) return 'loose';
      closed += hall;
      return 'row';
    },
    all = (p: number) => [0, 1, 2, 3].map(k => side(wall(k, p))) as Layout['sides'],
    out: Layout = { plan, use: 'none', front: 0, loose: 'yards', sides: [side(), side(), side(), side()] };
  if (plan === 'park') out.use = 'park';
  else if (plan === 'row') {
    out.sides = all(1);
    // коридор не разрешил ни одного ряда целиком: это уже квартал порознь
    if (out.sides.some(s => s.fill !== 'row')) out.plan = 'loose';
  } else if (plan === 'loose') scatter(o, out, all, r);
  else {
    // открываем сторону, где улица пошире, но не всегда; напротив воды и парка открывать незачем
    const pull = [0, 1, 2, 3].map(k => {
      const n = o.near[k],
        s = o.streets[k];
      return (
        (k % 2 ? 1.6 : 1) *
        (s.kind === 'lane' ? 0.5 : 1) *
        (n?.plan === 'water' || n?.plan === 'park' ? 0.15 : 1) *
        (s.mood === 'strip' ? 0.3 : s.mood === 'shops' ? 0.45 : 1)
      );
    });
    const k = r.weigh({ 0: pull[0], 1: pull[1], 2: pull[2], 3: pull[3] }),
      front = (out.front = Number(k ?? 1)),
      far = (front + 2) % 4,
      deep = room(front);
    if (plan === 'court') {
      out.sides = all(0.4);
      out.sides[front] = side(r.chance(0.55) ? 'row' : 'loose', Math.min(r.range(7, front % 2 ? 15 : 24), deep - 30));
      out.use = r.chance(0.55) ? 'plaza' : 'garden';
    } else {
      const uses = { parking: 4, fuel: 2.2, site: 1.4, waste: 2 };
      if (o.district === 'lanes') uses.fuel = 0.4;
      if (o.district === 'downtown') uses.waste = 0.5;
      if (o.district === 'river') uses.site = 3;
      if (o.streets[front].mood === 'dark') uses.fuel *= 1.6; // яркий остров на тёмной улице
      out.use = r.weigh(uses)!;
      if (r.chance(out.use === 'fuel' ? 0.15 : 0.4)) {
        // весь квартал открыт, у дальнего края до трёх домов
        out.sides[far] = side('loose', 0, r.int(1, 3));
      } else {
        out.sides = all(0.5);
        // у дальней стороны — дома, до их задних стен всё открыто
        out.sides[front] = side('none', deep - (front % 2 ? r.range(14, 20) : r.range(16, 50)));
      }
    }
  }
  return out;
}
/** Дома порознь по одной из узнаваемых раскладок. */
function scatter(o: Around, out: Layout, all: (p: number) => Layout['sides'], r: Rand) {
  const w = { ...LOOSE[o.district] };
  for (const n of o.near) if (n?.plan === 'loose') w[n.loose]! *= 0.35;
  out.loose = r.weigh(w) ?? 'yards';
  const dense = o.district === 'neon' || o.district === 'downtown' ? 0.65 : 0.4;
  if (out.loose === 'yards') out.sides = all(dense);
  else if (out.loose === 'through') {
    // двор насквозь: с одной улицы видно другую
    const k = r.chance(0.7) ? 1 : 0,
      c = r.range(0.35, 0.65),
      half = k ? r.range(0.1, 0.16) : r.range(0.14, 0.2);
    out.sides = all(0.7);
    for (const q of [k, k + 2]) out.sides[q] = { ...out.sides[q], holes: [[c - half, c + half]] };
  } else if (out.loose === 'giant') {
    // большой дом на длинной стороне, вокруг пусто, с торца один-два малых
    const k = r.chance(0.5) ? 1 : 3;
    out.sides = all(0.6);
    out.sides[(k + 2) % 4] = side(r.chance(0.5) ? 'loose' : 'none', 0, r.int(1, 2));
    for (const q of [0, 2]) if (o.streets[q].mood !== 'shops' && r.chance(0.6)) out.sides[q] = side();
    out.sides[k] = side('loose', r.chance(0.5) ? r.range(3, 10) : 0, r.int(1, 2));
    out.use = r.chance(0.4) ? 'garden' : 'none';
    out.front = (k + 2) % 4;
  } else if (out.loose === 'corners') {
    out.sides = [0, 1, 2, 3].map(k => side('loose', 0, 99, [[k % 2 ? 0.32 : 0.34, k % 2 ? 0.68 : 0.66]])) as Layout['sides'];
  } else {
    // середина сторон застроена, перекрёстки открыты
    out.sides = [0, 1, 2, 3].map(k =>
      side(k % 2 && r.chance(0.6) ? 'row' : 'loose', 0, 99, [
        [-1, k % 2 ? 0.13 : 0.2],
        [k % 2 ? 0.87 : 0.8, 2],
      ]),
    ) as Layout['sides'];
  }
}
/** Сколько фонарей на стороне: шаг и доля пропусков. */
export const lampStep = (s: Street) => (s.bridge ? { lamp: 24, miss: 0 } : MOOD[s.mood]);
