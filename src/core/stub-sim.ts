// Черновые правила, пока нет настоящих: ровная сетка, машина едет прямо и иногда переключает передачу.
import type { Block, CityNode, CityView, Drive, House, Sim, SimOptions, Street } from '../sim/schema';
import { MEMORY, STEP } from '../sim/schema';
import { reach } from '../sim/curve';
import { rng } from './anim';
const W = 80,
  D = 120;
export function stubSim(o: SimOptions): Sim {
  const blocks = new Map<string, Block>(),
    streets = new Map<string, Street>(),
    nodes = new Map<string, CityNode>();
  let added: Block[] = [],
    removed: Block[] = [];
  const node = (i: number, j: number) => {
    const key = `${i},${j}`;
    let n = nodes.get(key);
    if (!n) nodes.set(key, (n = { key, i, j, x: i * W, z: -j * D, ix: 1, iz: 0, jx: 0, jz: -1, level: 0 }));
    return n;
  };
  const street = (i: number, j: number, axis: 0 | 1) => {
    const key = `${axis}:${i},${j}`;
    let s = streets.get(key);
    if (!s) {
      const a = node(i, j),
        b = axis ? node(i, j + 1) : node(i + 1, j);
      s = { key, axis, a, b, kind: 'street', road: 9, walk: 3, lanes: 1, wires: !axis, len: reach(a, b) };
      streets.set(key, s);
    }
    return s;
  };
  const build = (i: number, j: number): Block => {
    const r = rng((i * 73856093) ^ (j * 19349663) ^ o.seed),
      houses: House[] = [];
    for (const side of [0, 1])
      for (let z = 14; z < D - 20; ) {
        const w = 8 + r() * 10,
          floors = 2 + Math.floor(r() * 7);
        houses.push({
          key: `${i},${j}:${houses.length}`,
          x: i * W + (side ? W - 14 : 14),
          z: -(j * D + z + w / 2),
          yaw: side ? Math.PI / 2 : -Math.PI / 2,
          w,
          d: 13,
          floors,
          h0: 4,
          hf: 3.2,
          style: (['brick', 'pencil', 'concrete', 'tile'] as const)[Math.floor(r() * 4)],
          base: (['shop', 'konbini', 'bar', 'blank'] as const)[Math.floor(r() * 4)],
          roof: 'flat',
          tint: r(),
          seed: Math.floor(r() * 1e6),
          lit: 0.2 + r() * 0.4,
          stairs: r() < 0.3,
          signs: [
            { kind: 'fascia', text: Math.floor(r() * 20), y: 3.6, w: w * 0.7, h: 0.9, at: 0, hue: Math.floor(r() * 8), blink: 0 },
            { kind: 'blade', text: Math.floor(r() * 20), y: 8, w: 1, h: 5, at: w * 0.4, hue: Math.floor(r() * 8), blink: 0 },
          ],
          scene: null,
        });
        z += w + 0.4;
      }
    return {
      key: `${i},${j}`,
      i,
      j,
      gen: 0,
      district: o.district ?? 'neon',
      nodes: [node(i, j), node(i + 1, j), node(i + 1, j + 1), node(i, j + 1)],
      streets: [street(i, j, 0), street(i + 1, j, 1), street(i, j + 1, 0), street(i, j, 1)],
      houses,
      props: [0, 1, 2, 3].flatMap(k => [
        { kind: 'lamp' as const, x: i * W + 5.3, z: -(j * D + 18 + k * 28), yaw: -Math.PI / 2, v: 0 },
        { kind: 'lamp' as const, x: i * W + W - 5.3, z: -(j * D + 30 + k * 26), yaw: Math.PI / 2, v: 0 },
      ]),
      seed: Math.floor(r() * 1e9),
    };
  };
  const car: Drive = {
    mode: 'drive', x: 1.7, z: 0, yaw: 0, speed: 10, accel: 0, lateral: 0, steer: 0, gear: 3, shifting: 0, rpm: 0.4, brake: 0, handbrake: false,
    signal: 0, wish: null, next: 'straight', nextIn: 100, upcoming: [], odo: 0, street: 'street', district: 'neon', stop: null,
  };
  let time = 0,
    id = 0;
  const around = () => {
    const ci = Math.round(car.x / W),
      cj = Math.round(-car.z / D),
      far = (b: { i: number; j: number }) => Math.hypot((b.i + 0.5) * W - car.x, -(b.j + 0.5) * D - car.z);
    for (let i = ci - 8; i <= ci + 8; i++)
      for (let j = cj - 6; j <= cj + 6; j++) {
        const k = `${i},${j}`;
        if (blocks.has(k) || far({ i, j }) > MEMORY.build) continue;
        const b = build(i, j);
        blocks.set(k, b);
        added.push(b);
      }
    for (const [k, b] of blocks)
      if (far(b) > MEMORY.forget) {
        blocks.delete(k);
        removed.push(b);
      }
  };
  const rain = o.weather === 'clear' ? 0 : o.weather === 'drizzle' ? 0.35 : 0.8;
  const city: CityView = {
    blocks,
    streets,
    nodes,
    drain() {
      const r = { added, removed };
      added = [];
      removed = [];
      return r;
    },
    district: () => 'neon',
  };
  around();
  return {
    seed: o.seed,
    city,
    car,
    weather: { id: o.weather ?? 'rain', rain, wet: rain ? 0.95 : 0.1, haze: 0.5 },
    get time() {
      return time;
    },
    command(c) {
      if (c.do === 'turn') car.wish = c.to;
      else if (c.do === 'stop') car.mode = 'parked';
      else car.mode = 'drive';
    },
    step() {
      time += STEP;
      const want = car.mode === 'parked' ? 0 : 10 + Math.sin(time * 0.15) * 3;
      car.accel = Math.max(-3, Math.min(1.5, want - car.speed));
      car.speed += car.accel * STEP;
      car.z -= car.speed * STEP;
      car.odo += car.speed * STEP;
      car.steer = Math.sin(time * 0.4) * 0.06;
      car.lateral = car.steer * 2;
      if (time % 14 < STEP) car.upcoming.push({ kind: 'shift', in: 1.5, sec: 0.9, dir: 0, gear: car.gear === 3 ? 4 : 3, id: ++id });
      for (const u of car.upcoming) {
        u.in -= STEP;
        const k = -u.in / u.sec;
        if (u.kind === 'shift' && k >= 0 && k <= 1) {
          car.shifting = Math.sin(k * Math.PI);
          if (k > 0.5) car.gear = u.gear!;
        }
      }
      car.upcoming = car.upcoming.filter(u => u.in > -u.sec);
      if (!car.upcoming.length) car.shifting = 0;
      car.rpm = car.speed < 0.2 ? 0.12 : 0.2 + (car.speed / 25) * (1.6 - car.gear * 0.2);
      if (Math.floor(time * 2) !== Math.floor((time - STEP) * 2)) around();
    },
  } as Sim;
}
