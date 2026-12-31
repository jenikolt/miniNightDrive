// Черновик салона: панель, руль, стойки.
import * as THREE from 'three';
import type { Ctx, Part } from '../core/types';
import { CABIN } from '../core/layout';
export function createCar(ctx: Ctx): Part {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: 'dash' | 'headliner' | 'stereoGlow' = 'dash') => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ctx.mats.get(m));
    b.position.set(x, y, z);
    ctx.cabin.add(b);
    return b;
  };
  box(1.5, 0.3, 0.4, 0, 0.78, -0.8);
  box(0.2, 0.07, 0.02, ...(CABIN.stereo.at as unknown as [number, number, number]), 'stereoGlow');
  box(1.5, 0.05, 1.4, 0, 1.42, 0.4, 'headliner');
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(CABIN.wheel.radius, CABIN.wheel.rim, 10, 48), ctx.mats.get('rimLeather')),
    hub = new THREE.Group();
  hub.position.set(...(CABIN.wheel.at as unknown as [number, number, number]));
  hub.rotation.x = -CABIN.wheel.tilt;
  hub.add(wheel);
  ctx.cabin.add(hub);
  return {
    update() {
      wheel.rotation.z = ctx.car.steer;
    },
  };
}
