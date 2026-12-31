// Черновик: серые коробки вместо домов, чтобы было куда ехать.
import * as THREE from 'three';
import type { Ctx, Part } from '../core/types';
export function createWorld(ctx: Ctx): Part {
  const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    im = new THREE.InstancedMesh(g, ctx.mats.get('concrete'), 6000),
    m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    up = new THREE.Vector3(0, 1, 0);
  im.frustumCulled = false;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), ctx.mats.get('road'));
  ctx.scene.add(im, ground);
  const fill = () => {
    let n = 0;
    for (const b of ctx.sim.city.blocks.values())
      for (const h of b.houses) {
        if (n >= 6000) break;
        m.compose(
          new THREE.Vector3(h.x - ctx.origin.x, 0, h.z - ctx.origin.z),
          q.setFromAxisAngle(up, h.yaw),
          new THREE.Vector3(h.w, h.h0 + h.hf * (h.floors - 1), h.d),
        );
        im.setMatrixAt(n++, m);
      }
    im.count = n;
    im.instanceMatrix.needsUpdate = true;
  };
  ctx.events.on('shift', fill);
  ctx.world.flush = fill;
  return {
    update() {
      ground.position.set(ctx.car.x - ctx.origin.x, 0, ctx.car.z - ctx.origin.z);
      const d = ctx.sim.city.drain();
      if (d.added.length || d.removed.length) fill();
    },
  };
}
