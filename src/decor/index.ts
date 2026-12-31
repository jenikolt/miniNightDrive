// Декоратор: вывески, мелочь тротуара, провода, пар, вещицы в салоне.
import type * as THREE from 'three';
import type { BlockLayer, Ctx, Part } from '../core/types';
import type { Pool, Seen } from '../core/pool';
import { Chunks } from './chunks';
import { heapOf, LampBook } from './kit';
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
    heap = heapOf(ctx),
    pools: (Pool | typeof heap)[] = [...signs.pools, ...props.pools, heap];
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
  if (ctx.qa) (window as any).__decor = { pools, props, chunks,
      /** Проба: поставить предметы в готовый город, показать сразу. */
      put(block: any, list: any[]) {
        list.forEach((p, i) => props.one(block, p, i * 7919 + 13));
        for (const p of pools) p.refresh();
        lamps.show([]), lamps.show(chunks.list);
      },
       stat: () => pools.map(p => [p.mesh.name, p.used, p === heap ? +heap.mesh.visible : (p.mesh as THREE.InstancedMesh).count, p.misses, p === heap ? heap.mesh.geometry.drawRange.count / 3 : ((p.mesh.geometry.index?.count ?? p.mesh.geometry.attributes.position.count) / 3) * (p.mesh as THREE.InstancedMesh).count]) };
  return {
    update(dt, t) {
      props.update(t);
      things.update(dt, t);
    },
  };
}
