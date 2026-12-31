import * as THREE from 'three';
import type { Ctx, Part } from '../core/types';
import { CABIN } from '../core/layout';
import { at3, controls } from './controls';
export function createCar(ctx: Ctx): Part {
  const c = controls(ctx),
    g = new THREE.Group();
  g.position.copy(at3(CABIN.wheel.at));
  g.rotation.x = -CABIN.wheel.tilt;
  const w = ctx.assets.model('wheel'),
    spin = w.getObjectByName('spin')!;
  g.add(w);
  ctx.cabin.add(g);
  c.apply = () => void (spin.rotation.z = c.now.steer);
  return {
    update(dt) {
      c.begin(dt, ctx.car.steer);
      if (!c.hands) c.apply();
    },
  };
}
