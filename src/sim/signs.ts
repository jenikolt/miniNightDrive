// Вывески дома: цепь слева направо. Соседние торцевые вывески не висят у одной стены. Надписи и пропорции — src/decor/signs.ts.
import type { BaseKind, DistrictId, House, SignSpec, StreetMood } from './schema';
import { signFits, signMate, signSize } from '../decor/signs';
import { DISTRICT, MOOD } from './tables';
import { clamp, type Rand } from './random';
type Kind = SignSpec['kind'];
/** Не ближе стольких метров висит та же надпись; имя гостиницы и магазинчика заметнее всего. */
const APART: Record<Kind, number> = { blade: 130, fascia: 130, roof: 320, stand: 80, lantern: 40 },
  NAMED = 500;
/** Память надписей по месту: одна и та же не попадается рядом. */
export class Texts {
  private spots = new Map<string, number[]>();
  private round = this.spots.entries();
  /** Одно случайное число на вывеску: с него начинаем перебор. Всё занято — берём ту, что дальше всех. −1 — подходящей нет. */
  pick(kind: Kind, base: BaseKind, d: DistrictId, r: number, x: number, z: number): number {
    const list = signFits(kind, base, d),
      n = list.length,
      apart = base === 'hotel' || base === 'konbini' ? NAMED : APART[kind],
      from = Math.min(n - 1, Math.floor(r * n));
    let best = -1,
      far = -1;
    for (let i = 0; i < n; i++) {
      const t = list[(from + i) % n],
        q = this.nearest(kind, t, x, z);
      if (q > far) {
        far = q;
        best = t;
      }
      if (q >= apart) break;
    }
    if (best >= 0) this.note(kind, best, x, z);
    return best;
  }
  note(kind: Kind, text: number, x: number, z: number) {
    const key = kind + text,
      l = this.spots.get(key);
    if (l) l.push(x, z);
    else this.spots.set(key, [x, z]);
  }
  private nearest(kind: Kind, text: number, x: number, z: number) {
    const l = this.spots.get(kind + text);
    let q = 1e18;
    if (l) for (let i = 0; i < l.length; i += 2) q = Math.min(q, (l[i] - x) ** 2 + (l[i + 1] - z) ** 2);
    return Math.sqrt(q);
  }
  /** Забыть то, что дальше памяти города: по count надписей за вызов, по кругу. */
  forget(x: number, z: number, far: number, count: number) {
    for (let i = 0; i < count; i++) {
      const at = this.round.next();
      if (at.done) {
        this.round = this.spots.entries();
        return;
      }
      const [k, l] = at.value;
      let n = 0;
      for (let i = 0; i < l.length; i += 2)
        if ((l[i] - x) ** 2 + (l[i + 1] - z) ** 2 < far * far) {
          l[n++] = l[i];
          l[n++] = l[i + 1];
        }
      if (n) l.length = n;
      else this.spots.delete(k);
    }
  }
}
/** wake — вывеска обязательна: одинокий огонёк спящей улицы. edge — у какого края висела торцевая вывеска соседа слева: −1, 1 или 0. Возвращает свой край. */
export function signsFor(h: House, home: DistrictId, mood: StreetMood, r: Rand, texts: Texts, edge: number, wake = false): number {
  const D = DISTRICT[home],
    S = D.sign,
    // у реки и парка нет своих надписей: берём обычные
    district = home === 'river' || home === 'park' ? 'plain' : home,
    rate = MOOD[mood].sign,
    lively = mood === 'shops' || mood === 'strip',
    /** Верх стены, на которой висит торцевая вывеска у края side: уступ её обрывает. */
    wall = (side: number) => {
      const p = h.steps.find(q => q.front > 0.2 || (side > 0 ? q.right : q.left) > 0.2);
      return h.h0 + h.hf * ((p?.from ?? h.floors) - 1);
    },
    top = h.h0 + h.hf * (h.floors - 1);
  /** Вписать надпись в w×hh; y — низ вывески. Возвращает высоту, 0 — подходящей надписи нет. */
  const push = (kind: Kind, y: number, w: number, hh: number, at: number, hue = r.pick(D.hues), base: BaseKind = h.base, mate = -1) => {
    const pick = r(),
      text = mate >= 0 ? mate : texts.pick(kind, base, district, pick, h.x, h.z),
      dice = r();
    if (text < 0) return 0;
    const a = signSize(kind, text),
      H = Math.min(hh, w / a);
    h.signs.push({
      kind,
      text,
      y: y + H / 2,
      w: H * a,
      h: H,
      at,
      hue,
      blink: h.scene || dice > S.blink ? 0 : kind === 'blade' && dice < S.blink * 0.3 ? 2 : 1,
    });
    return H;
  };
  if (h.scene === 'hotel') {
    // узнаётся издали: высокая вертикаль и козырёк с тем же именем
    push('fascia', h.h0 - 0.95, 6, 0.8, 0, 2);
    push(
      'blade',
      h.h0 + 0.5,
      1.6,
      Math.min(9, top - h.h0 - 0.8),
      h.w / 2 - 0.4,
      1,
      undefined,
      h.signs.length ? signMate(h.signs[0].text) : -1,
    );
    return 1;
  }
  if (h.scene === 'konbini') {
    push('fascia', h.h0 - 0.9, h.w - 0.4, 0.85, 0, 5);
    return 0;
  }
  let mine = 0;
  const trade = h.base === 'shop' || h.base === 'bar',
    open = trade || h.base === 'lobby' || h.base === 'office';
  if (home === 'lanes') {
    // в переулке вывеска у двери маленькая и тёплая; без огня бар и лавка бывают только там, где темно
    if (trade && (wake || lively || r.chance(rate * 2.5))) {
      const q = r();
      if (h.base === 'bar' && q < S.lantern) {
        push('lantern', 1.85, 0.6, 0.65, -0.95, 1);
        if (r.chance(0.35)) push('lantern', 1.85, 0.6, 0.65, 0.95, 1);
      } else if (q < 0.6 && h.floors > 1)
        mine = push('blade', h.h0 + 0.15, 0.7, r.range(1.1, 1.7), h.w / 2 - 0.35, r.pick([1, 2, 2, 5])) ? 1 : 0;
      if (!h.signs.length) push('fascia', h.h0 - 0.95, h.w * 0.6, 0.65, 0, 2);
      if (mood === 'strip' && r.chance(S.stand)) push('stand', 0, 0.75, 1.1, (r.chance(0.5) ? 1 : -1) * Math.min(1.6, h.w / 2 - 0.8));
    }
    return mine;
  }
  if (wake) {
    // одна, зато крупная: столбик у края или широкая над входом
    const room = Math.min(6, wall(1) - h.h0 - 0.8);
    if (room > 2.6 && r.chance(0.5) && push('blade', h.h0 + 0.4, 1.6, room, h.w / 2 - 0.4)) return 1;
    push('fascia', h.h0 - 0.95, Math.min(6, h.w * 0.8), 0.95, 0);
    return 0;
  }
  if (open && r.chance(S.fascia * rate * (trade ? 1.2 : 0.35)))
    push('fascia', h.h0 - 0.95, h.w * r.range(0.45, 0.85), r.range(0.65, 0.95), 0);
  if (h.base !== 'house' && h.floors >= 3 && !(mood === 'shops' && h.signs.length) && r.chance(S.blade * rate * (open ? 1 : 0.4))) {
    const want = edge === 1 ? 1 : r.chance(0.7) ? 1 : -1,
      // на яркой полосе изредка столбик: внизу вывеска первого этажа, выше врачи, маджонг, танцы
      tiers = mood !== 'strip' || !r.chance(0.3) ? 1 : r.chance(0.3) ? 3 : 2,
      roof = wall(want);
    let y = h.h0 + r.range(0.2, 0.6);
    for (let i = 0; i < tiers; i++) {
      const room = roof - 0.4 - y;
      if (room < 1) break;
      const upper = !open || (i > 0 && r.chance(0.55)),
        // на спящей улице одна, зато крупная
        hh = push(
          'blade',
          y,
          1.45,
          clamp(tiers > 1 ? r.range(2, 4.5) : r.range(3, 6.5), 1, room),
          want * (h.w / 2 - 0.35),
          undefined,
          upper ? 'office' : h.base,
        );
      if (hh) mine = want;
      y += hh + 0.35;
    }
  }
  const board = h.roof === 'billboard' && !h.steps.length && h.floors >= 4 && h.w > 6.5 && lively && r.chance(0.6);
  if (h.roof === 'billboard' && !(board && push('roof', top + 0.9, Math.min(8, h.w - 1), 3, 0))) h.roof = 'aircon';
  if (trade && lively && r.chance(S.stand * rate)) push('stand', 0, 0.75, 1.1, (r.chance(0.5) ? 1 : -1) * Math.min(1.6, h.w / 2 - 0.8));
  if (h.base === 'bar' && !h.signs.length && r.chance(S.lantern * rate)) push('lantern', 1.85, 0.6, 0.65, -0.95, 1);
  return mine;
}
