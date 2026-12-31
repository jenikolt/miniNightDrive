// Маршрут: какая кривая ведёт через перекрёсток и куда водителю хочется самому.
import type { Street, StreetKind, Turn } from './schema';
import { Along, arc, HAND, shiftSpeed, straight, wheel, type Cross } from './path';
import { axisOf, cornerOf } from './shape';
import type { City } from './city';
import { clamp, type Rand } from './random';

/** Сдвиг полосы от оси: у середины и у края. */
export const LANE: Record<StreetKind, { inner: number; outer: number }> = {
  avenue: { inner: 1.6, outer: 4.8 },
  street: { inner: 1.6, outer: 1.6 },
  lane: { inner: 1.25, outer: 1.25 },
};
const WIDE: Record<StreetKind, number> = { avenue: 3, street: 2, lane: 1 },
  /** Курс стороны света: 0 +x, 1 −z, 2 −x, 3 +z. */
  WAYS = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
export const wayOf = (a: Along) => a.street.axis + (a.dir > 0 ? 0 : 2);
export const nodeOf = (a: Along) => (a.dir > 0 ? a.street.b : a.street.a);
export interface Plan {
  turn: Turn;
  cross: Cross;
  /** Из какой полосы начинается кривая. */
  lane: number;
}
export class Route {
  private bearing: number;
  private bearingAt = 0;
  private turns: Turn[] = [];
  private seen = new Map<string, number>();
  constructor(
    private city: City,
    private r: Rand,
  ) {
    this.bearing = r() * Math.PI * 2;
  }
  /** Поперечные улицы у конца a. */
  private sides(a: Along): Street[] {
    const n = nodeOf(a),
      w = wayOf(a);
    return [this.city.from(n, (w + 1) % 4), this.city.from(n, (w + 3) % 4)].filter(s => !!s);
  }
  /** Расстояние от узла до начала закругления. */
  mouth(a: Along) {
    return this.sides(a).reduce((m, s) => Math.max(m, s.road / 2 + cornerOf(a.street.kind, s.kind)), 6);
  }
  /** Кривая через перекрёсток; null — так здесь не проехать. now ≥ 0 — мы уже здесь и перестроиться негде: прямо из той полосы, где едем. */
  plan(a: Along, turn: Turn, now = -1): Plan | null {
    const n = nodeOf(a),
      w = wayOf(a),
      way = turn === 'left' ? (w + 1) % 4 : turn === 'right' ? (w + 3) % 4 : turn === 'back' ? (w + 2) % 4 : w,
      st = this.city.from(n, way),
      kind = a.street.kind;
    if (!st) return null;
    const mouth = this.mouth(a),
      dir: 1 | -1 = way < 2 ? 1 : -1,
      L = LANE[st.kind],
      l = LANE[kind],
      wide = kind === 'avenue';
    let lane = l.inner;
    if (turn === 'right') lane = l.outer;
    else if (turn === 'straight' && wide && st.kind === 'avenue')
      lane = Math.abs(a.target - l.inner) < Math.abs(a.target - l.outer) ? l.inner : l.outer;
    if (now >= 0) lane = a.target;
    // та же улица, но уже в нужной полосе: перестроение закончится раньше
    const from = new Along(a.street, a.dir, a.s0, lane),
      full = from.end,
      out = (cross: number, off: number) => new Along(st, dir, dir > 0 ? cross : st.len - cross, off);
    if (turn === 'straight') {
      const off = wide && st.kind === 'avenue' ? lane : L.inner,
        // перестраиваемся прямо на перекрёстке: кривая длиннее
        more = Math.abs(off - lane) > 0.5 ? clamp(full - mouth - now - 0.6, 0, 7) : 0,
        cross = straight(from, Math.max(full - mouth - more, now + 0.3), out(mouth + more * 0.6, off));
      cross.speed = Math.abs(off - lane) > 0.5 ? clamp(shiftSpeed(off - lane, cross.end), 2.5, 20) : 20;
      return { turn, cross, lane };
    }
    let cross: Cross | null = null;
    if (turn === 'back') {
      // разворот помещается, если хоть одна из улиц шире переулка
      if (kind === 'lane' && this.sides(a).every(s => s.kind === 'lane')) return null;
      // петля стоит серединой на перекрёстке
      for (let start = full - 14, i = 0; i < 4; i++) {
        cross = arc(from, start, out(4, wide ? l.outer : l.inner), wide ? 0.17 : 0.2, 2.4, 'back');
        if (!cross) return null;
        let far = -1e9;
        for (let j = 0; j < cross.x.length; j++) far = Math.max(far, along(a, cross.x[j] - n.x, cross.z[j] - n.z));
        if (Math.abs(far - 5) < 0.3) break;
        start += 5 - far;
      }
      if (cross && !this.clear(cross, a)) return null;
    } else {
      const right = turn === 'right',
        R = right
          ? clamp(0.9 * (cornerOf(kind, st.kind) + Math.min(a.street.road / 2 - lane, st.road / 2 - L.outer)) - 0.6, 5, 8.5)
          : clamp(mouth * 0.75 + L.inner - 2.8, 5.4, 10),
        // скорость такая, чтобы руки успевали перехватывать обод, а дуга не растянулась на бордюр
        v = clamp(Math.sqrt(1.65 * R), 2.85, 4.3),
        T = R + ((0.75 * wheel(1 / R)) / HAND) * v;
      const go = (v: number) => arc(from, full - T, out(T, right ? L.outer : L.inner), (right ? -1 : 1) / R, v, turn);
      cross = go(v);
      // острый угол переулка: тише ход, круче дуга
      if (right && R < 5.5 && cross && !this.clear(cross, a)) cross = go(2.45) ?? cross;
    }
    return cross && { turn, cross, lane };
  }
  /** Просят развернуться, а здесь тесно: куда свернуть, чтобы следующий перекрёсток годился. */
  roomy(a: Along): Turn[] {
    const narrow = (s: Street | null) => !s || s.kind === 'lane',
      // сколько ещё перекрёстков до места, где развернёмся: улица st по стороне света way
      far = (st: Street | null, way: number, deep: number): number => {
        if (!st) return 9;
        const n = way < 2 ? st.b : st.a,
          l = (way + 1) % 4,
          r = (way + 3) % 4,
          sides = +narrow(this.city.from(n, l)) + +narrow(this.city.from(n, r));
        if (st.kind === 'lane' ? !sides : sides < 2) return 0;
        // на широкой улице с двумя переулками поместится не всегда
        const here = st.kind === 'lane' ? 9 : 0.6;
        if (!deep) return Math.min(here, 3);
        return Math.min(here, 1 + Math.min(...[way, l, r].map(w => far(this.city.from(n, w), w, deep - 1))));
      },
      w = wayOf(a),
      n = nodeOf(a);
    return (
      [
        ['straight', w],
        ['right', (w + 3) % 4],
        ['left', (w + 1) % 4],
      ] as [Turn, number][]
    )
      .map(([t, way], i) => ({ t, k: far(this.city.from(n, way), way, 3) + i * 0.1 }))
      .sort((p, q) => p.k - q.k)
      .map(q => q.t);
  }
  /** Колёса не заезжают на бордюр у узкой поперечной улицы. */
  private clear(c: Cross, a: Along): boolean {
    const n = nodeOf(a),
      arms = [0, 1, 2, 3].map(w => this.city.from(n, w)).filter(s => !!s);
    if (arms.every(s => s.kind !== 'lane')) return true;
    for (let i = 0; i < c.x.length; i += 4) {
      const s = Math.sin(c.yaw[i]),
        k = Math.cos(c.yaw[i]);
      for (const [u, v] of [
        [0.8, 1.3],
        [0.8, -1.3],
        [-0.8, 1.3],
        [-0.8, -1.3],
      ]) {
        const x = c.x[i] + k * u - s * v,
          z = c.z[i] - s * u - k * v,
          out = arms.map(st => {
            const at = axisOf(st).project(x, z, st.a === n ? 5 : st.len - 5);
            return at.s < 0 || at.s > st.len ? null : Math.abs(at.side) - st.road / 2;
          });
        if (out.some(d => d !== null && d < 0.03)) continue;
        // закругление угла между соседними улицами
        let ok = false;
        for (let j = 0; j < arms.length && !ok; j++)
          for (let q = j + 1; q < arms.length && !ok; q++) {
            const p = out[j],
              o = out[q],
              r = cornerOf(arms[j].kind, arms[q].kind);
            ok = arms[j].axis !== arms[q].axis && p !== null && o !== null && p < r && o < r && Math.hypot(r - p, r - o) > r - 0.03;
          }
        if (!ok) return false;
      }
    }
    return true;
  }
  /** Перекрёсток пройден: запомнить, чтобы не кружить. */
  passed(a: Along, turn: Turn, odo: number) {
    this.turns.push(turn);
    if (this.turns.length > 8) this.turns.shift();
    this.seen.set(nodeOf(a).key, odo);
    if (this.seen.size > 80) for (const [k, v] of this.seen) if (odo - v > 3500) this.seen.delete(k);
  }
  /** Куда хочется, когда игрок не выбрал: в порядке предпочтения. */
  prefer(a: Along, odo: number): Turn[] {
    const { r, city, turns } = this;
    if (odo - this.bearingAt > 900) {
      this.bearingAt = odo;
      this.bearing += r.range(-1.1, 1.1);
    }
    const w = wayOf(a),
      n = nodeOf(a),
      past = turns.filter(t => t !== 'straight'),
      last = past[past.length - 1],
      calm = Math.max(0, turns.length - 1 - (last ? turns.lastIndexOf(last) : -1)),
      score: Partial<Record<Turn, number>> = {};
    for (const [turn, way, base] of [
      ['straight', w, 1.5],
      ['left', (w + 1) % 4, 0.62],
      ['right', (w + 3) % 4, 0.7],
    ] as [Turn, number, number][]) {
      const st = city.from(n, way);
      if (!st) continue;
      let k = base * Math.exp(1.1 * Math.cos(WAYS[way] - this.bearing));
      if (turn === 'straight') {
        if (!calm) k *= 1.7;
        if (calm > 2) k *= Math.pow(0.7, calm - 2);
        if (WIDE[st.kind] < WIDE[a.street.kind]) k *= 0.5;
      } else if (last === turn) k *= past[past.length - 2] === turn ? 0.02 : 0.35; // почти круг
      // дальний конец этой улицы: были там недавно или район надоел
      const far = way < 2 ? st.b : st.a,
        was = this.seen.get(far.key);
      if (was !== undefined && odo - was < 2500) k *= 0.02;
      if (city.run > 900) {
        const d = city.district(far.x + (far.x - n.x) * 1.5, far.z + (far.z - n.z) * 1.5);
        if (d && d !== city.now) k *= 1 + city.run / 500;
      }
      score[turn] = k;
    }
    const first = r.weigh(score) ?? 'straight';
    return [first, ...(['straight', 'right', 'left'] as Turn[]).filter(t => t !== first)];
  }
}
/** Проекция на ход улицы у её конца. */
const along = (a: Along, x: number, z: number) => {
  const n = nodeOf(a);
  return (x * (a.street.axis ? n.jx : n.ix) + z * (a.street.axis ? n.jz : n.iz)) * a.dir;
};
