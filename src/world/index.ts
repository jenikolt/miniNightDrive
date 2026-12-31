// Мир: очередь стройки, видимый набор, слои, лампы. Подробности — docs/WORLD.md.
import * as THREE from 'three';
import type { Block, Ctx, Part } from '../core/types';
import { Houses, type View } from './houses';
import { Roads } from './roads';
import { SeenList } from './seen';
/** Время на стройку за кадр, мс; rush — когда недостройка подошла к границе видимого. */
const BUDGET = { ms: 2, rush: 5 },
  /** Через сколько метров пути пересчитывать видимое; на столько же набор берётся с запасом. */
  STEP = 6;
interface Lot {
  b: Block;
  dist: number;
  state: 'known' | 'wait' | 'work' | 'ready';
}
export function createWorld(ctx: Ctx): Part {
  const { world, quality, sim } = ctx,
    see = quality.see + STEP * 2,
    build = quality.see + 110,
    forget = build + 90,
    cap = quality.see > 300 ? 170 : 110,
    roads = new Roads(ctx, cap),
    houses = new Houses(ctx, cap),
    lots = new Map<string, Lot>(),
    queue: Lot[] = [],
    seen = new SeenList();
  let work: Generator<void, void, void> | null = null,
    now: Lot | null = null,
    /** Следующий слой, которому показать новый набор; −1 — все показаны. */
    stage = -1,
    dirty = true,
    warm = true,
    /** Ближе всего к машине подобралась недостроенная часть города за поездку, м. */
    closest = Infinity,
    px = Infinity,
    pz = Infinity;
  const car = ctx.car;
  /** Расстояние от точки до квартала; внутри — 0. */
  function distance(b: Block, x: number, z: number) {
    let best = Infinity,
      inside = true;
    for (let i = 0; i < 4; i++) {
      const p = b.nodes[i],
        q = b.nodes[(i + 1) % 4],
        ex = q.x - p.x,
        ez = q.z - p.z,
        wx = x - p.x,
        wz = z - p.z,
        t = Math.max(0, Math.min(1, (wx * ex + wz * ez) / (ex * ex + ez * ez || 1)));
      best = Math.min(best, Math.hypot(wx - ex * t, wz - ez * t));
      if (ex * wz - ez * wx > 0) inside = false;
    }
    return inside ? 0 : Math.max(0, best - 4);
  }
  function* raise(l: Lot): Generator<void, void, void> {
    roads.build(l.b);
    yield;
    yield* houses.build(l.b);
    for (const layer of world.layers) {
      yield;
      yield* layer.build(l.b);
    }
  }
  function raze(l: Lot) {
    if (now === l) work = now = null;
    const i = queue.indexOf(l);
    if (i >= 0) queue.splice(i, 1);
    if (l.state === 'work' || l.state === 'ready') {
      if (l.dist < quality.see && !warm) world.pops++;
      roads.drop(l.b);
      houses.drop(l.b.key);
      for (const layer of world.layers) layer.drop(l.b.key);
      world.lamps.drop(l.b.key);
    }
    l.state = 'known';
    dirty = true;
  }
  function drain() {
    const { added, removed } = sim.city.drain();
    for (const b of removed) {
      const l = lots.get(b.key);
      if (l?.b !== b) continue;
      raze(l);
      roads.forget(b);
      lots.delete(b.key);
    }
    for (const b of added) {
      if (sim.city.blocks.get(b.key) !== b || lots.get(b.key)?.b === b) continue;
      const old = lots.get(b.key);
      if (old) {
        raze(old);
        roads.forget(old.b);
      }
      lots.set(b.key, { b, dist: Infinity, state: 'known' });
      roads.know(b);
      dirty = true;
    }
  }
  /** Расстояния, очередь и видимый набор. */
  function survey() {
    const { x, z } = car;
    px = x;
    pz = z;
    dirty = false;
    seen.reset();
    for (const l of lots.values()) {
      l.dist = distance(l.b, x, z);
      if (l.state === 'known' && l.dist < build) {
        l.state = 'wait';
        queue.push(l);
      } else if (l.state !== 'known' && l.dist > forget) raze(l);
      if (l.state === 'ready' && l.dist < see) seen.push(l.b.key, l.dist);
    }
    seen.list.sort((a, b) => a.dist - b.dist);
    dirty = false;
    stage = 0;
  }
  /** Показать набор одному слою; дальние не видны, поэтому слои могут отстать на несколько кадров. */
  function reveal() {
    const n = stage++;
    if (n === 0) {
      roads.show(seen.list);
      houses.show(seen.list, px, pz);
    } else if (n === 1) parts();
    else {
      world.layers[n - 2]?.show(seen.list);
      if (n - 1 >= world.layers.length) stage = -1;
    }
  }
  /** Навесное за спиной не рисуем: конус взгляда с запасом, у компьютера ещё и конус зеркала. */
  const cone: View = { x: 0, z: 0, fx: 0, fz: -1, half: Math.PI, bx: 0, bz: 0 },
    SPARE = 0.42;
  let aim = 0,
    open = 0;
  function gaze() {
    const e = ctx.camera.matrixWorld.elements,
      p = ctx.camera.projectionMatrix.elements;
    aim = Math.atan2(-e[8], -e[10]);
    // у наклонённой камеры края кадра захватывают больше по курсу
    open = Math.atan(1 / p[0] / Math.max(0.2, Math.hypot(e[8], e[10])));
  }
  function parts() {
    gaze();
    const e = ctx.camera.matrixWorld.elements;
    cone.x = e[12] + ctx.origin.x;
    cone.z = e[14] + ctx.origin.z;
    cone.fx = Math.sin(aim);
    cone.fz = Math.cos(aim);
    cone.half = open + SPARE;
    if (quality.level > 1) {
      cone.bx = Math.sin(car.yaw);
      cone.bz = Math.cos(car.yaw);
    }
    houses.showParts(cone);
    roads.showSides(houses.ahead);
  }
  /** Взгляд вышел за запас: пересобрать до отрисовки этого же кадра. */
  function turned() {
    gaze();
    const e = ctx.camera.matrixWorld.elements,
      off = Math.acos(Math.max(-1, Math.min(1, Math.sin(aim) * cone.fx + Math.cos(aim) * cone.fz)));
    return off + open > cone.half - 0.03 || Math.hypot(e[12] + ctx.origin.x - cone.x, e[14] + ctx.origin.z - cone.z) > 14;
  }
  function next() {
    // ближайший по ходу: считаем от точки впереди машины
    const { x, z } = car,
      fx = x - Math.sin(ctx.car.yaw) * 90,
      fz = z - Math.cos(ctx.car.yaw) * 90;
    let best = -1,
      bd = Infinity;
    for (let i = 0; i < queue.length; i++) {
      const q = queue[i],
        n = q.b.nodes,
        d = Math.min(q.dist, Math.hypot((n[0].x + n[2].x) / 2 - fx, (n[0].z + n[2].z) / 2 - fz));
      if (d < bd) ((bd = d), (best = i));
    }
    now = queue.splice(best, 1)[0];
    now.state = 'work';
    work = raise(now);
  }
  function run(limit: number) {
    const end = performance.now() + limit;
    while (work || queue.length) {
      if (!work) next();
      if (work!.next().done) {
        now!.state = 'ready';
        now!.dist = distance(now!.b, ctx.car.x, ctx.car.z);
        if (now!.dist < quality.see && !warm) world.pops++;
        if (now!.dist < see) dirty = true;
        work = now = null;
      }
      if (performance.now() > end) break;
    }
    world.pending = queue.length + (work ? 1 : 0);
    world.nearestPending = now?.dist ?? Infinity;
    for (const q of queue) world.nearestPending = Math.min(world.nearestPending, q.dist);
    closest = Math.min(closest, world.nearestPending);
  }
  world.pops = 0;
  world.flush = () => {
    warm = true;
    drain();
    survey();
    run(Infinity);
    closest = Infinity;
    survey();
    while (stage >= 0) reveal();
    warm = false;
  };
  const view = { eye: new THREE.Vector3(), at: new THREE.Vector3(), fov: 42 },
    M = new THREE.Vector3();
  world.stopView = () => {
    const h = ctx.car.stop?.house;
    // с другой стороны улицы, чуть спереди: машина, тротуар и вход за ней
    view.eye.set(-5.2, 1.55, -6.4).applyMatrix4(ctx.car.matrix);
    view.at.set(0.9, 1.5, 0.4).applyMatrix4(ctx.car.matrix);
    view.eye.y = 1.55;
    if (h) {
      M.set(h.x - ctx.origin.x + (Math.sin(h.yaw) * h.d) / 2, 2.6, h.z - ctx.origin.z + (Math.cos(h.yaw) * h.d) / 2);
      view.at.lerp(M, 0.45);
    }
    return view;
  };
  ctx.events.on('shift', ({ dx, dz }) => {
    roads.shift(dx, dz);
    houses.shift(dx, dz);
    for (const l of world.layers) l.shift(dx, dz);
    world.lamps.shift(dx, dz);
  });
  // проверки: запасы и видимое
  if (ctx.qa)
    (window as unknown as { __world: unknown }).__world = {
      roads,
      houses,
      lots,
      seen,
      budget: BUDGET,
      closest: () => closest,
      /** Подставные кварталы: правила изменены снаружи, всё строим заново. */
      rebuild() {
        warm = true;
        for (const l of lots.values()) raze(l);
        world.flush();
      },
      stats: () => Object.fromEntries(Object.entries({ ...roads.parts, ...houses.parts }).map(([k, p]) => [k, [p.used, p.misses]])),
    };
  return {
    update() {
      drain();
      const { x, z } = car;
      if (dirty || Math.hypot(x - px, z - pz) > STEP) survey();
      else if (stage >= 0) reveal();
      if (turned()) parts();
      run(world.nearestPending < quality.see + 45 ? BUDGET.rush : BUDGET.ms);
    },
  };
}
