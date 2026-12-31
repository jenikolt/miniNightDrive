// Щётки: сколько секунд назад щётка прошла каждое место дуги. Капля видна, если упала позже.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { glassU } from './materials';
const N = 128;
export class Wipe {
  private age = new Float32Array(N).fill(99);
  private tex: THREE.DataTexture;
  private prev = 0;
  private flow = 0;
  constructor(private ctx: Ctx) {
    // half float фильтруется на всех телефонах, float — нет
    this.tex = new THREE.DataTexture(new Uint16Array(N), N, 1, THREE.RedFormat, THREE.HalfFloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
    glassU.tWipe.value = this.tex;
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
    const { env, car } = this.ctx,
      s = Math.min(1, car.speed / 16);
    this.flow += (s * 0.9 - this.flow) * (1 - Math.exp(-0.8 * dt));
    glassU.uFlow.value.set(0, this.flow, 0);
    const g = glassU.uGl.value,
      want = env.rain * (1 - env.cover);
    // под крышей и после дождя капли подсыхают не сразу
    g.x += (want - g.x) * (1 - Math.exp(-(want > g.x ? 1.2 : 0.06) * dt));
    g.y = Math.min(1, Math.max(env.wet * 0.9, g.x * 3));
  }
}
