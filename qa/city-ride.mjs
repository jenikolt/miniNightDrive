// Длинные поездки бота для qa/city.test.mjs: каждая в своём потоке, чтобы 300 км укладывались в полминуты.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { S, auditBlock, auditCity, auditDoors, Watch } from './city-audit.mjs';
import { View, streetStat } from './city-view.mjs';

const { createSim, MEMORY } = S;
export const dice = seed => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
export const TURNS = ['left', 'right', 'straight', 'back'];
/** Подпись квартала: что стоит и где. */
export const mark = b =>
  b.houses.map(h => `${h.x.toFixed(2)},${h.z.toFixed(2)},${h.floors},${h.base},${h.seed}`).join('|') +
  b.props.length +
  b.props
    .filter(p => p.kind !== 'fence')
    .slice(0, 9)
    .map(p => p.x.toFixed(2))
    .join() +
  b.district;

/** Проехать km и собрать всё, что нужно тестам. style: idle, turns, spam, back. */
function ride(seed, km, style, audit = 1) {
  const sim = createSim({ seed }),
    c = sim.car,
    r = dice(seed * 7 + 1),
    w = new Watch(sim),
    v = new View(),
    met = [],
    o = {
      seed,
      km,
      style,
      bad: [],
      share: {},
      longest: 0,
      back: 0,
      again: 0,
      same: 0,
      hole: 1e9,
      blocks: 0,
      loops: 0,
      marks: 1e9,
      turns: w.turns,
      wishes: [],
    },
    old = new Map();
  let odo = 0,
    here = null,
    from = 0,
    asked = null,
    n = 0;
  for (let i = 0; c.odo < km * 1000; i++) {
    if (style === 'turns' && i % 540 === 0) sim.command({ do: 'turn', to: TURNS[Math.floor(r() * 3)] });
    if (style === 'spam' && r() < 0.02) sim.command({ do: 'turn', to: TURNS[Math.floor(r() * 4)] });
    if (style === 'back' && i % 1500 === 0 && !c.wish) {
      sim.command({ do: 'turn', to: 'back' });
      asked = sim.time;
    }
    sim.step();
    if (asked !== null && c.wish !== 'back') {
      o.wishes.push(sim.time - asked);
      asked = null;
    }
    w.see(i % 15 === 0);
    v.see(sim);
    if (c.district !== here) {
      here = c.district;
      from = c.odo;
    }
    o.longest = Math.max(o.longest, c.odo - from);
    o.share[here] = (o.share[here] ?? 0) + c.odo - odo;
    odo = c.odo;
    if (i % 60) continue;
    const { added, removed } = sim.city.drain();
    for (const b of added) {
      o.blocks++;
      met.push(b);
      // ориентиры не толпятся
      for (const p of b.props)
        if (p.kind === 'mark')
          for (const e of sim.city.blocks.values())
            for (const m of e.props) if (m.kind === 'mark' && m !== p) o.marks = Math.min(o.marks, Math.hypot(m.x - p.x, m.z - p.z));
      if (n++ % audit === 0) o.bad.push(...auditBlock(b));
      if (old.has(b.key)) {
        o.again++;
        if (old.get(b.key) === mark(b)) o.same++;
      }
    }
    for (const b of removed) {
      old.set(b.key, mark(b));
      const d = Math.hypot(Math.max(b.i * 80 - c.x, c.x - (b.i + 1) * 80, 0), Math.max(-(b.j + 1) * 120 - c.z, c.z + b.j * 120, 0));
      if (d < MEMORY.forget - 1) o.bad.push(`${b.key} забыт в ${d.toFixed(0)} м`);
    }
    if (i % 600 === 0) {
      o.bad.push(...auditCity(sim.city), ...auditDoors(sim.city));
      // ближайшая клетка без квартала
      const ci = Math.floor(c.x / 80),
        cj = Math.floor(-c.z / 120);
      for (let a = ci - 9; a <= ci + 9; a++)
        for (let q = cj - 7; q <= cj + 7; q++)
          if (!sim.city.blocks.has(`${a},${q}`))
            o.hole = Math.min(
              o.hole,
              Math.hypot(Math.max(a * 80 - c.x, c.x - (a + 1) * 80, 0), Math.max(-(q + 1) * 120 - c.z, c.z + q * 120, 0)),
            );
    }
  }
  // сколько раз за 2,5 км возвращались на один перекрёсток
  for (const t of w.turns)
    o.loops = Math.max(
      o.loops,
      w.turns.filter(q => q.odo <= t.odo && t.odo - q.odo < 2500 && Math.hypot(q.x - t.x, q.z - t.z) < 45).length,
    );
  o.bad.push(...w.report());
  return { ...o, view: v.sum(), streets: streetStat(met), lead: w.lead.turn, steerRate: w.max.steerRate, time: sim.time, odo: c.odo };
}
/** list — [зерно, км, стиль]; audit — разбирать каждый какой по счёту квартал. */
export async function rides(list, audit) {
  const out = [],
    todo = list.map((data, i) => ({ data, i }));
  const one = async () => {
    for (let t; (t = todo.shift());)
      out[t.i] = await new Promise((ok, no) =>
        new Worker(new URL(import.meta.url), { workerData: { ride: [...t.data, audit] } }).once('message', ok).once('error', no),
      );
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() - 1)) }, one));
  return out;
}
if (!isMainThread && workerData?.ride) parentPort.postMessage(ride(...workerData.ride));
