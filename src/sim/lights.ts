// Ритм ночи: на каждой улице есть хотя бы один огонёк, и от перекрёстка до него недалеко. Тёмная улица тем и хороша, что впереди кто-то не спит.
import type { Block, House } from './schema';
import { axisOf, facadeOf, frame, INWARD } from './shape';
import { BASE_STYLE } from './tables';
import type { Recent } from './look';
import type { Row } from './houses';
import type { Layout } from './plan';
import type { Rand } from './random';
import { signsFor } from './signs';

/** От перекрёстка до огонька и между огоньками, м. Через перекрёсток складываются два конца. */
const END = 64,
  APART = 120,
  f = frame();
/** Места огней вдоль стороны k: вывески, гостиница, магазинчик, автомат, телефонная будка, заправка. */
function lights(b: Block, from: Block, k: number, out: number[]) {
  const st = b.streets[k],
    ax = axisOf(st),
    far = st.road / 2 + st.walk + 18,
    add = (x: number, z: number, h?: House) => {
      const q = ax.project(x, z);
      if (Math.abs(q.side) > far || q.s < 0 || q.s > ax.len) return;
      // дом светит той улице, на которую смотрит
      if (h && Math.abs(Math.sin(h.yaw) * ax.frame(q.s, f).tx + Math.cos(h.yaw) * f.tz) > 0.5) return;
      out.push(q.s);
    };
  for (const h of from.houses) if (h.scene || h.signs.length) add(h.x + (Math.sin(h.yaw) * h.d) / 2, h.z + (Math.cos(h.yaw) * h.d) / 2, h);
  for (const p of from.props) if (p.kind === 'vending' || p.kind === 'phone' || p.kind === 'pump') add(p.x, p.z);
}
export function* buildLights(b: Block, L: Layout, rows: Row[], r: Rand, recent: Recent): Generator<void, void, void> {
  for (let k = 0; k < 4; k++) {
    const st = b.streets[k],
      ax = axisOf(st),
      len = ax.len,
      over = recent.across(k),
      at: number[] = [];
    // на мосту огней довольно: цепочка фонарей и вода
    if (st.bridge) continue;
    // напротив ещё ничего нет: можно оставить огонёк ему, а можно зажечь свой
    if (!over && r.chance(0.5)) continue;
    lights(b, b, k, at);
    if (over) lights(b, over, k, at);
    for (let guard = 0; guard < 4; guard++) {
      at.sort((p, q) => p - q);
      let lo: number, hi: number;
      if (!at.length) [lo, hi] = [len - END, END];
      else if (at[0] > END) [lo, hi] = [at[0] - APART, END];
      else if (len - at[at.length - 1] > END) [lo, hi] = [len - END, at[at.length - 1] + APART];
      else break;
      const a = Math.max(22, Math.min(lo, hi)),
        z = Math.min(len - 22, Math.max(lo, hi)),
        near = rows[k].houses
          .map(h => ({ h, s: ax.project(h.x + (Math.sin(h.yaw) * h.d) / 2, h.z + (Math.cos(h.yaw) * h.d) / 2).s }))
          .filter(q => !q.h.scene && !q.h.signs.length && q.s > a && q.s < z),
        one = near.length ? r.pick(near) : null;
      at.push(one ? wake(b, k, one.h, one.s, r, recent) : lone(b, k, r.range(a, z), L.plan === 'water', r));
    }
    yield;
  }
}
/** Дом просыпается: лавка или бар с одной вывеской, иначе автомат у стены. */
function wake(b: Block, k: number, h: House, s: number, r: Rand, recent: Recent) {
  const fits = BASE_STYLE[h.style],
    base = r.weigh({ shop: 1.2 * (fits?.shop ?? 1), bar: 1 * (fits?.bar ?? 1) });
  if (base && r.chance(0.55)) {
    h.base = base;
    signsFor(h, b.district, b.streets[k].mood, r, recent.texts, 0, true);
    if (h.signs.length) return s;
  }
  const u = r.chance(0.5) ? 1 : -1,
    c = Math.cos(h.yaw),
    n = Math.sin(h.yaw),
    many = h.w > 7 && r.chance(0.4) ? 2 : 1;
  for (let i = 0; i < many; i++) {
    const x = u * (h.w / 2 - 0.67 - i * 1.04);
    b.props.push({
      kind: 'vending',
      x: h.x + c * x + n * (h.d / 2 + 0.42),
      z: h.z - n * x + c * (h.d / 2 + 0.42),
      yaw: h.yaw,
      v: r.int(0, 3),
    });
  }
  return s;
}
/** На открытом месте — телефонная будка или автомат у заднего края тротуара. */
function lone(b: Block, k: number, s: number, wet: boolean, r: Rand) {
  const side = facadeOf(b, k) - INWARD[k] * (wet ? 0.85 : 0.6);
  axisOf(b.streets[k]).frame(s, f);
  b.props.push({
    kind: wet || r.chance(0.5) ? 'phone' : 'vending',
    x: f.x - f.tz * side,
    z: f.z + f.tx * side,
    yaw: Math.atan2(f.tz * INWARD[k], -f.tx * INWARD[k]),
    v: r.int(0, 3),
  });
  return s;
}
