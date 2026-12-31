// Декоратор: вывески, мелочь тротуара, провода, пар, вещицы в салоне.
import type { BlockLayer, Ctx, Part } from '../core/types';
import type { Pool, Seen } from '../core/pool';
import { Chunks } from './chunks';
import { LampBook } from './kit';
import { SignLayer } from './sign-layer';
import { PropLayer } from './props';
import { createThings } from './cabin';
export function createDecor(ctx: Ctx): Part {
  const low = ctx.quality.level < 2,
    chunks = new Chunks(),
    lamps = new LampBook(ctx, low ? 90 : 120, 10),
    signs = new SignLayer(ctx, lamps, chunks),
    props = new PropLayer(ctx, lamps, chunks, signs),
    things = createThings(ctx),
    pools: Pool[] = [...signs.pools, ...props.pools];
  const layer: BlockLayer = {
    *build(b) {
      chunks.add(b);
      yield;
      yield* props.build(b);
      yield* signs.build(b);
    },
    drop(key) {
      for (const s of chunks.keys(key)) {
        for (const p of pools) p.drop(s.key);
        lamps.drop(s.key);
      }
      props.forget(key);
      chunks.drop(key);
    },
    show(seen: readonly Seen[]) {
      chunks.see(seen, ctx.car.x, ctx.car.z);
      for (const p of pools) p.show(chunks.list);
      lamps.show(chunks.list);
    },
    shift(dx, dz) {
      for (const p of pools) p.shift(dx, dz);
    },
  };
  ctx.world.layers.push(layer);
  if (ctx.qa) (window as any).__decor = { pools, stat: () => pools.map(p => [p.mesh.name, p.used, p.mesh.count, p.misses, ((p.mesh.geometry.index?.count ?? p.mesh.geometry.attributes.position.count) / 3) * p.mesh.count]) };
  return {
    update(dt, t) {
      props.update(t);
      things.update(dt, t);
    },
  };
}
