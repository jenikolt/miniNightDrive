// Мелочь на тротуаре и дороге: ряд у бордюра и ряд у стен домов.
import type { Block, House, Prop, PropKind } from './schema';
import { DISTRICT } from './tables';
import { axisOf, ENDS, frame, INWARD, mouthOf } from './shape';
import type { Rand } from './random';
import type { Row } from './houses';
import type { Recent } from './look';
import { lampStep, type Layout } from './plan';

/** Машины у бордюра стороны: места на оси улицы. Водитель ищет между ними, где встать. */
export type Parked = readonly number[];
const f = frame(),
  /** Столько метров в обе стороны от двери гостиницы свободно. */
  DOOR = 3.2;
export function* buildProps(b: Block, L: Layout, rows: Row[], r: Rand, recent: Recent): Generator<void, Parked[], void> {
  const D = DISTRICT[b.district],
    P = D.props,
    parked: number[][] = [[], [], [], []];
  for (let k = 0; k < 4; k++) {
    const st = b.streets[k],
      ax = axisOf(st),
      w = INWARD[k],
      lane = st.kind === 'lane',
      { lamp: every, miss } = lampStep(st),
      wet = L.plan === 'water',
      rate = wet ? 0.12 : L.sides[k].fill === 'none' ? 0.4 : 1,
      a = mouthOf(b, k, 0) + 1.2,
      z = ax.len - mouthOf(b, k, 1) - 1.2,
      len = z - a,
      kerb = st.road / 2 + (lane ? 0.28 : 0.5),
      busy: [number, number][] = [],
      // вход гостиницы открыт весь, витрину магазинчика не перечёркивает высокое
      shut = rows[k].houses
        .filter(h => h.scene)
        .map(h => ({
          s: ax.project(h.x + (Math.sin(h.yaw) * h.d) / 2, h.z + (Math.cos(h.yaw) * h.d) / 2).s,
          r: h.scene === 'hotel' ? DOOR : h.w / 2 - 0.2,
          tall: h.scene !== 'hotel',
        })),
      // напротив — вход особого дома: столбам и деревьям в этом створе не место
      door = (recent.across(k)?.houses ?? [])
        .filter(h => h.scene)
        .map(h => ax.project(h.x + (Math.sin(h.yaw) * h.d) / 2, h.z + (Math.cos(h.yaw) * h.d) / 2))
        .filter(q => q.side * w < 0 && Math.abs(q.side) < st.road / 2 + st.walk + 1)
        .map(q => q.s),
      open = (s: number, half: number, tall = false) =>
        (!tall || door.every(q => Math.abs(s - q) > 2.6)) &&
        shut.every(q => (q.tall && !tall) || Math.abs(s - q.s) >= q.r + (q.tall ? 0 : half));
    /** Ближайшее к s место для столба: от двери и витрины — к краю фасада. null — столбу здесь не стоять. */
    const post = (s: number): number | null => {
      for (let i = 0; i < 80; i++) {
        const q = s + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.3;
        if (q > a - 0.5 && q < z + 0.5 && open(q, 0.3, true) && !busy.some(([u, v]) => q + 0.7 > u && q - 0.7 < v)) return q;
      }
      return null;
    };
    const free = (s: number, half: number) =>
      open(s, half) && s - half > a - 1 && s + half < z + 1 && !busy.some(([p, q]) => s + half > p && s - half < q);
    /** side — от оси к кварталу. Лицо (+z) к дороге, по ходу a→b или против. */
    const put = (kind: PropKind, s: number, side: number, v: number, half: number, face: 'road' | 'along' | 'back' = 'road') => {
      ax.frame(s, f);
      const rx = -f.tz * w,
        rz = f.tx * w,
        dx = face === 'road' ? -rx : face === 'along' ? f.tx : -f.tx,
        dz = face === 'road' ? -rz : face === 'along' ? f.tz : -f.tz;
      b.props.push({ kind, x: f.x + rx * side, z: f.z + rz * side, yaw: Math.atan2(dx, dz), v });
      if (half) busy.push([s - half, s + half]);
    };
    // светофор за перекрёстком, лицом к тем, кто подъезжает
    const e = w > 0 ? 0 : 1,
      other = b.streets[ENDS[k][e]];
    if (!lane && other.kind !== 'lane' && open(e ? z + 0.6 : a - 0.6, 0.3, true))
      put('signal', e ? z + 0.6 : a - 0.6, kerb, other.kind === 'avenue' ? 0 : 1, 0.8, e ? 'along' : 'back');
    // столбы держит левая сторона улицы, фонари переулка висят напротив
    const poles = st.wires && w < 0,
      n = Math.max(1, Math.round(len / 27)),
      step = len / n;
    if (poles)
      for (let i = 0; i < n; i++) {
        const s = post(a + step * (i + 0.5)),
          v = r.int(0, 2);
        if (s !== null) put('pole', s, kerb, v, 0.7);
      }
    // ночью горит не всё: на тёмной улице фонари редкие, на набережной и мосту — ровная цепочка
    const lamps: number[] = [],
      gap = wet ? 24 : every,
      m = Math.max(1, Math.round(len / gap));
    if (!(lane && poles && every < 40))
      for (let i = 0; i < m; i++) {
        if (!wet && r.chance(miss)) continue;
        const s = post(a + (len / m) * (i + (poles ? 0.06 : w < 0 ? 0.3 : 0.75)) + (wet ? 0 : r.range(-0.6, 0.6)));
        if (s === null) continue;
        put('lamp', s, kerb, lane ? 1 : 0, 0.7);
        lamps.push(s);
      }
    // деревья вдоль тротуара
    if (!lane && (wet ? b.district === 'river' && !st.bridge && r.chance(0.5) : st.mood === 'trees')) {
      const v = wet ? 3 : r.pick([0, 1, 1]),
        pitch = wet ? 15 : r.range(8.5, 10.5);
      for (let s = a + r.range(1, 4); s < z - 1; s += pitch)
        if (lamps.every(q => Math.abs(q - s) > 4) && free(s, 0.8) && open(s, 1.5, true)) put('tree', s, st.road / 2 + 0.8, v, 0.8);
    }
    // машины у бордюра: одна кучка на полсотни метров, чтобы между ними было где встать
    if (!lane && !wet)
      for (let from = a + 4; from + 30 < z; from += 50) {
        if (!r.chance(D.parked * 2.2)) continue;
        const cars = r.int(1, 3);
        let s = from + r.range(2, 14);
        for (let i = 0; i < cars && s + 3 < Math.min(z - 4, from + 46); i++, s += 5.7 + r.range(0, 0.9)) {
          ax.frame(s, f);
          const x = f.x - (f.tz * w * st.road) / 2,
            y = f.z + (f.tx * w * st.road) / 2;
          if (rows[k].houses.some(h => h.scene && Math.hypot(h.x - x, h.z - y) < h.d / 2 + 16)) continue;
          // у машины перёд −z, как у нашей: справа стоят по ходу a→b
          put('car', s, st.road / 2 - 1.12, r.int(0, 5), 0, w > 0 ? 'back' : 'along');
          parked[k].push(s);
        }
      }
    const amount = (per: number) => {
      const x = (per * rate * len) / 100;
      return Math.floor(x) + (r.chance(x % 1) ? 1 : 0);
    };
    if (!lane) {
      for (const [kind, half, side, k1] of [
        ['hydrant', 0.6, 0, 1],
        ['mailbox', 0.5, 0, 1],
        ['phone', 0.8, 0.3, 1],
        ['planter', 1, 0, 0.5],
        ['bench', 1.1, 0.1, 1],
      ] as const)
        for (let i = amount(P[kind] * k1); i > 0; i--) {
          const s = r.range(a, z);
          if (free(s, half)) put(kind, s, kerb + side, r.int(0, 3), half);
        }
      for (let i = amount(P.cone); i > 0; i--) {
        const s = r.range(a + 2, z - 2);
        if (free(s, 1.2)) for (let j = 0; j < 2; j++) put('cone', s - 0.5 + j, kerb - 0.1, 0, j ? 0 : 1.2);
      }
      for (let i = amount(P.bike * 0.4); i > 0; i--) {
        const s = r.range(a, z);
        if (free(s, 1.2)) for (let j = 0; j < 3; j++) put('bike', s - 0.6 + j * 0.6, kerb + 0.45, r.int(0, 3), j ? 0 : 1.2);
      }
    }
    // у стен: место у края фасада, дверь посередине свободна
    const ends: { h: House; u: number }[] = [];
    for (const h of rows[k].houses)
      if (h.scene !== 'hotel' && h.w > 5.5)
        for (const u of [-1, 1]) if (!h.signs.some(q => q.kind === 'stand' && Math.sign(q.at) === u)) ends.push({ h, u });
    const wall = (kind: PropKind, half: number, out: number, along: boolean, many = 1) => {
      if (!ends.length) return;
      const { h, u } = ends.splice(Math.floor(r() * ends.length), 1)[0],
        c = Math.cos(h.yaw),
        s = Math.sin(h.yaw);
      for (let i = 0; i < many; i++) {
        const at = u * (h.w / 2 - half - 0.15 - i * half * 2),
          x = h.x + c * at + s * (h.d / 2 + out),
          y = h.z - s * at + c * (h.d / 2 + out),
          q = ax.project(x, y).s;
        if (Math.abs(at) < half + 0.7 || q < a - 2 || q > z + 2) return;
        b.props.push({ kind, x, z: y, yaw: h.yaw + (along ? Math.PI / 2 : 0), v: r.int(0, 3) });
      }
    };
    for (let i = amount(P.vending); i > 0; i--) wall('vending', 0.52, 0.42, false, r.chance(0.35) ? 2 : 1);
    for (let i = amount(P.crates); i > 0; i--) wall('crates', 0.5, 0.4, false);
    for (let i = amount(P.bin); i > 0; i--) wall('bin', 0.35, 0.36, false, r.chance(0.4) ? 2 : 1);
    for (let i = amount(P.planter * (lane ? 1 : 0.5)); i > 0; i--) wall('planter', 0.4, 0.3, false, r.int(1, 3));
    for (let i = amount(P.bike * (lane ? 1 : 0.6)); i > 0; i--) wall('bike', 0.9, 0.35, true);
    // люки на своей половине дороги, из некоторых идёт пар
    const mid = lane ? 1.3 : st.kind === 'street' ? 1.7 : r.pick([1.6, 4.8]);
    for (let i = amount(1.1 / rate); i > 0; i--) put('manhole', r.range(a, z), mid + r.range(-0.4, 0.4), r.int(0, 2), 0);
    for (let i = amount(st.bridge ? 0 : (D.steam * (lane ? 0.3 : 1)) / rate); i > 0; i--) {
      const s = r.range(a, z);
      for (const kind of ['manhole', 'steam'] as const) put(kind, s, mid, 0, 0);
    }
    yield;
  }
  return parked;
}
