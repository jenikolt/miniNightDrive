// Предметы на открытой земле: стоянка, заправка, стройка, пустырь, площадь, парк, перила у воды, дворы между домами.
import type { Block, House, PropKind } from './schema';
import { axisOf, facadeOf, frame, INWARD } from './shape';
import { crossing, type Row } from './houses';
import { depthIn, type Pt } from './land';
import { DISTRICT } from './tables';
import type { Recent } from './look';
import type { Layout } from './plan';
import type { Rand } from './random';

const f = frame(),
  /** Деревья района: 0 голое, 1 круглая крона, 2 хвойное, 3 плакучее. */
  LEAF: Record<string, readonly number[]> = {
    neon: [0, 1],
    lanes: [1, 2, 2],
    downtown: [0, 1],
    plain: [0, 1, 1, 2],
    river: [3, 3, 0],
    park: [1, 1, 0, 2],
  };
const before = (h: House, x: number, z: number) => {
  const s = Math.sin(h.yaw),
    c = Math.cos(h.yaw),
    out = (x - h.x) * s + (z - h.z) * c - h.d / 2;
  return out > 0 && out < 17 && Math.abs((x - h.x) * c - (z - h.z) * s) < 2.2;
};
export function* openProps(b: Block, L: Layout, rows: Row[], r: Rand, recent: Recent): Generator<void, void, void> {
  const leaf = () => r.pick(LEAF[b.district]),
    doors = [0, 1, 2, 3].flatMap(k => recent.across(k)?.houses.filter(h => h.scene) ?? []),
    /** Дерево и столб не заслоняют вход особого дома напротив. */
    put = (kind: PropKind, x: number, z: number, yaw: number, v = 0) => {
      if (kind !== 'fence' && kind !== 'car' && doors.some(h => before(h, x, z))) return;
      b.props.push({ kind, x, z, yaw, v });
    },
    /** В стороне от всех домов. */
    clear = (x: number, z: number, m: number) =>
      b.houses.every(h => {
        const s = Math.sin(h.yaw),
          c = Math.cos(h.yaw),
          dx = x - h.x,
          dz = z - h.z;
        return Math.abs(dx * c - dz * s) > h.w / 2 + m || Math.abs(dx * s + dz * c) > h.d / 2 + m;
      }),
    /** Точка у стороны k: s по оси, in — вглубь от линии фасадов. */
    at = (k: number, s: number, deep: number) => {
      const h = facadeOf(b, k) + INWARD[k] * deep;
      axisOf(b.streets[k]).frame(s, f);
      return { x: f.x - f.tz * h, z: f.z + f.tx * h, yaw: Math.atan2(f.tz * INWARD[k], -f.tx * INWARD[k]), k: f.k * h };
    },
    /** Забор вдоль стороны от s0 до s1 секциями по 2 м; gate — пропустить проезд посередине. */
    fence = (k: number, s0: number, s1: number, deep: number, v: number, gate = 0) => {
      const mid = (s0 + s1) / 2,
        scale = 1 + at(k, mid, deep).k,
        n = Math.floor((Math.abs(s1 - s0) * scale + 0.1) / 2),
        step = 2 / scale;
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5 - n / 2) * step;
        if (Math.abs(u) < gate) continue;
        const p = at(k, mid + u, deep);
        if (clear(p.x, p.z, 0.15)) put('fence', p.x, p.z, p.yaw, v);
      }
    },
    /** Концы стороны k на линии фасадов. */
    ends = (k: number) => [crossing(b, k, k % 2 ? 0 : 3), crossing(b, k, k % 2 ? 2 : 1)] as const,
    /** Кучка деревьев. */
    grove = (p: readonly Pt[], x: number, z: number, n: number, wide: number, kinds = leaf) => {
      const v = kinds();
      for (let i = 0; i < n; i++) {
        const a = r() * 6.283,
          q = wide * Math.sqrt(r()),
          X = x + Math.cos(a) * q,
          Z = z + Math.sin(a) * q;
        if (depthIn(p, X, Z) < 1.4 || !clear(X, Z, 2)) continue;
        if (b.props.some(o => (o.kind === 'tree' ? Math.hypot(o.x - X, o.z - Z) < 3.4 : Math.hypot(o.x - X, o.z - Z) < 1.6))) continue;
        put('tree', X, Z, r() * 6.283, r.chance(0.8) ? v : kinds());
      }
    };
  // дворы между домами порознь: забор вдоль тротуара, дерево в глубине
  for (let k = 0; k < 4; k++) {
    if (L.sides[k].fill !== 'loose' || L.sides[k].back > 5) continue;
    const ax = axisOf(b.streets[k]),
      line = rows[k].houses
        .map(h => {
          const q = ax.project(h.x + (Math.sin(h.yaw) * h.d) / 2, h.z + (Math.cos(h.yaw) * h.d) / 2),
            half = h.w / 2 / (1 + ax.frame(q.s, f).k * facadeOf(b, k));
          return [q.s - half, q.s + half];
        })
        .sort((p, q) => p[0] - q[0]);
    const hedge =
      { neon: 0, lanes: r.chance(0.5) ? 1 : 2, downtown: 0, plain: r.int(0, 2), river: r.int(0, 1), park: 2 }[b.district as string] ?? 0;
    for (let i = 1; i < line.length; i++) {
      const [s0, s1] = [line[i - 1][1], line[i][0]];
      if (s1 - s0 < 3) continue;
      if (r.chance(0.6)) fence(k, s0 + 0.1, s1 - 0.1, 0.35, hedge);
      if (r.chance(0.5)) {
        const p = at(k, (s0 + s1) / 2 + r.range(-0.2, 0.2) * (s1 - s0), r.range(3, 7));
        if (clear(p.x, p.z, 1.6)) put('tree', p.x, p.z, r() * 6.283, leaf());
      }
    }
  }
  yield;
  if (L.use === 'none') return;
  if (L.use === 'water') {
    // перила вокруг всей воды: на мосту и на набережной одной ниткой
    for (let k = 0; k < 4; k++) {
      const [s0, s1] = ends(k);
      fence(k, s0, s1, -0.2, 3);
      yield;
    }
    return;
  }
  const area = b.areas[0];
  if (!area) return;
  const p = area.pts,
    [A, B] = p,
    len = Math.hypot(B.x - A.x, B.z - A.z),
    ux = (B.x - A.x) / len,
    uz = (B.z - A.z) / len,
    /** Координаты участка: u вдоль переднего края от середины, v вглубь. */
    spot = (u: number, v: number) => ({ x: (A.x + B.x) / 2 + ux * u - uz * v, z: (A.z + B.z) / 2 + uz * u + ux * v }),
    /** Лицом к улице. */
    face = Math.atan2(uz, -ux),
    ok = (q: Pt, m: number) => depthIn(p, q.x, q.z) > m,
    set = (kind: PropKind, u: number, v: number, yaw = face, k = 0, m = 0.6) => {
      const q = spot(u, v);
      if (!ok(q, m)) return false;
      put(kind, q.x, q.z, yaw, k);
      return true;
    },
    depth = Math.max(...p.map(q => (q.x - A.x) * -uz + (q.z - A.z) * ux)),
    front = L.front,
    [e0, e1] = ends(front),
    mark = (v: number, u: number, d: number) => {
      const q = spot(u, d);
      if (ok(q, 5) && r.chance(0.6) && recent.special('mark', q.x, q.z)) put('mark', q.x, q.z, face + r.range(-0.4, 0.4), v);
    };
  if (L.use === 'parking') {
    // ночью стоит треть машин; сетка мест та же, что у разметки: места по 2,5 м, ряды через проезд
    for (let v = 3.1; v < depth - 2.6; v += v % 16 < 6 ? 11 : 5)
      for (let n = -Math.ceil(len / 5) - 8; n < len / 5 + 8; n++) {
        const u = 2.5 * n + 1.25;
        if ((v < 5.6 && Math.abs(u) < 3.2) || !r.chance(0.3)) continue;
        if (
          ok(spot(u - 1.2, v - 2.5), 0) &&
          ok(spot(u + 1.2, v - 2.5), 0) &&
          ok(spot(u - 1.2, v + 2.5), 0) &&
          ok(spot(u + 1.2, v + 2.5), 0)
        )
          set('car', u, v, face + (r.chance(0.5) ? Math.PI : 0), r.int(0, 5));
      }
    set('booth', 4.4, 1.3, face);
    if (depth > 14) for (const u of len > 44 ? [-len / 4, len / 4] : [0]) set('lamp', u + 1.3, 11.4, face, 0, 1);
    if (r.chance(0.6)) set('board', -len / 2 + 6, depth > 20 ? depth - 3 : 2.4, face, r.int(0, 3), 1.5);
    fence(front, e0 + 1, e1 - 1, 0.25, r.chance(0.7) ? 0 : 2, 4);
  } else if (L.use === 'fuel') {
    const n = len > 34 && r.chance(0.5) ? 2 : 1;
    for (let i = 0; i < n; i++) set('pump', n > 1 ? (i ? 7 : -7) : r.range(-3, 3), 9, face, 0, 4);
    set('board', len / 2 - 5, 2, face, r.int(0, 3), 1.2);
    set('vending', -len / 2 + 5, Math.min(depth - 1.5, 17), face, r.int(0, 3));
    if (r.chance(0.6)) set('car', n > 1 ? -7 : 0, 12.4, face + Math.PI / 2, r.int(0, 5), 2);
    mark(1, 0, depth - 7);
  } else if (L.use === 'site') {
    fence(front, e0 + 0.6, e1 - 0.6, 0.3, 1, 3);
    mark(b.district === 'river' ? 0 : r.int(0, 2), r.range(-6, 6), Math.min(depth - 6, 22));
    for (let i = 0; i < 5; i++) set('crates', r.range(-len / 3, len / 3), r.range(5, Math.min(depth, 26)), r() * 6.283, r.int(0, 3));
    for (let i = 0; i < 4; i++) set('cone', -3 + i * 2, 2 + (i % 2) * 0.6);
    set('lamp', r.range(-8, 8), Math.min(depth - 2, 12), face, 0, 1);
  } else if (L.use === 'waste') {
    fence(front, e0 + 0.6, e1 - 0.6, 0.3, 0, r.chance(0.5) ? 2 : 0);
    if (r.chance(0.5)) set('board', r.range(-len / 4, len / 4), 3, face, r.int(0, 3), 1.5);
    mark(r.int(1, 2), r.range(-8, 8), Math.min(depth - 6, 24));
    for (let i = r.int(1, 3); i > 0; i--) {
      const q = spot(r.range(-len / 2.4, len / 2.4), r.range(6, Math.min(depth, 40)));
      grove(p, q.x, q.z, r.int(1, 4), 5);
    }
  } else if (L.use === 'plaza') {
    // ряды деревьев и светильников поперёк площади
    const n = Math.floor((len - 6) / 9),
      v = leaf();
    for (const d of depth > 13 ? [4, depth - 4] : [depth / 2])
      for (let i = 0; i <= n; i++) {
        const u = (i - n / 2) * 9;
        if (Math.abs(u) > 4) set('tree', u, d, r() * 6.283, v, 1.4);
        if (i < n) {
          if (i % 2) set('glow', u + 4.5, d, face);
          else set('bench', u + 4.5, d, face + (d < depth / 2 ? 0 : Math.PI), r.int(0, 3));
        }
      }
  } else if (L.use === 'garden') {
    for (let i = r.int(2, 4); i > 0; i--) {
      const q = spot(r.range(-len / 2.3, len / 2.3), r.range(3, depth - 2));
      grove(p, q.x, q.z, r.int(2, 5), 5);
    }
    for (let u = -len / 2 + 5; u < len / 2 - 3; u += 11) set('glow', u, 1.2);
    if (r.chance(0.6)) fence(front, e0 + 0.6, e1 - 0.6, 0.2, 2, 2);
  } else yield* park(b, put, grove, r, recent, leaf);
}
function* park(
  b: Block,
  put: (kind: PropKind, x: number, z: number, yaw: number, v?: number) => void,
  grove: (p: readonly Pt[], x: number, z: number, n: number, wide: number, kinds?: () => number) => void,
  r: Rand,
  recent: Recent,
  leaf: () => number,
) {
  const path = b.areas.find(a => a.kind === 'plaza');
  if (path) {
    // светильники и скамейки вдоль дорожки: самая длинная ось участка
    const p = path.pts;
    let i0 = 0,
      long = 0;
    for (let i = 0; i < p.length; i++) {
      const q = p[(i + 1) % p.length],
        l = Math.hypot(q.x - p[i].x, q.z - p[i].z);
      if (l > long) ((long = l), (i0 = i));
    }
    const a = p[i0],
      q = p[(i0 + 1) % p.length],
      ux = (q.x - a.x) / long,
      uz = (q.z - a.z) / long;
    for (let s = 4, i = 0; s < long - 3; s += r.range(9.5, 12), i++) {
      const out = i % 2 ? 3 : -0.45;
      put('glow', a.x + ux * s - uz * out, a.z + uz * s + ux * out, 0);
      if (i % 3 === 1) put('bench', a.x + ux * (s + 3) + uz * 0.7, a.z + uz * (s + 3) - ux * 0.7, Math.atan2(-uz, ux), r.int(0, 3));
    }
  }
  yield;
  for (const a of b.areas) {
    if (a.kind !== 'grass') continue;
    // кучки по краям, посередине поляна
    const p = a.pts,
      cx = p.reduce((s, q) => s + q.x, 0) / p.length,
      cz = p.reduce((s, q) => s + q.z, 0) / p.length;
    for (let i = r.int(2, 4); i > 0; i--) {
      const q = p[Math.floor(r() * p.length)],
        t = r.range(0.25, 0.75);
      grove(p, q.x + (cx - q.x) * t, q.z + (cz - q.z) * t, r.int(3, 7), 7, leaf);
    }
    if (r.chance(0.3) && recent.special('mark', cx, cz)) put('mark', cx, cz, r() * 6.283, 2);
    yield;
  }
}
