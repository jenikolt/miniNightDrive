// Щётки: сколько секунд назад щётка прошла каждое место дуги — для испарины и свежего следа. Капли стирает drops.ts.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { glassU } from './materials';
const N = 128;
export class Wipe {
  private age = new Float32Array(N).fill(99);
  private tex: THREE.DataTexture;
  private prev = 0;
  constructor(private ctx: Ctx) {
    // half float фильтруется на всех телефонах, float — нет
    this.tex = new THREE.DataTexture(new Uint16Array(N), N, 1, THREE.RedFormat, THREE.HalfFloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
    glassU.tWipe.value = this.tex;
    glassU.uGl.value.set(ctx.env.rain, Math.min(1, ctx.env.rain * 3), 0, 0);
  }
  update(dt: number) {
    const w = THREE.MathUtils.clamp(this.ctx.car.wiper, 0, 1),
      a = Math.min(w, this.prev) * N - 0.5,
      b = Math.max(w, this.prev) * N + 0.5,
      d = this.tex.image.data as unknown as Uint16Array,
      moved = Math.abs(w - this.prev) > 1e-5;
    for (let i = 0; i < N; i++) {
      this.age[i] = moved && i + 0.5 >= a && i + 0.5 <= b ? 0 : Math.min(99, this.age[i] + dt);
      d[i] = THREE.DataUtils.toHalfFloat(this.age[i]);
    }
    this.tex.needsUpdate = true;
    this.prev = w;
    const { env } = this.ctx,
      g = glassU.uGl.value,
      want = env.rain * (1 - env.cover);
    // под крышей и после дождя испарина сходит не сразу
    g.x += (want - g.x) * (1 - Math.exp(-(want > g.x ? 1.2 : 0.06) * dt));
    g.y = Math.min(1, Math.max(env.wet * 0.9, g.x * 3));
  }
}
