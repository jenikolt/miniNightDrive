// Правила идут шагом 1/60, картинка — как успеет: сглаживаем положение и добавляем подвеску. Физики нет.
import * as THREE from 'three';
import type { CarView, Settings, Sim } from './types';
import { STEP } from '../sim/schema';
import { damp } from './anim';
const wrap = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2,
  SMOOTH = ['speed', 'accel', 'lateral', 'steer', 'shifting', 'rpm', 'brake', 'odo'] as const;
export class Car {
  view: CarView;
  private prev = { x: 0, z: 0, yaw: 0, speed: 0, accel: 0, lateral: 0, steer: 0, shifting: 0, rpm: 0, brake: 0, odo: 0 };
  private left = 0;
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  constructor(
    private sim: Sim,
    private settings: Settings,
    private origin: { x: number; z: number },
  ) {
    this.view = { ...sim.car, roll: 0, pitch: 0, heave: 0, matrix: new THREE.Matrix4(), inverse: new THREE.Matrix4(), wipers: false, wiper: 0 };
    this.keep();
  }
  private keep() {
    const c = this.sim.car,
      p = this.prev;
    p.x = c.x;
    p.z = c.z;
    p.yaw = c.yaw;
    for (const k of SMOOTH) p[k] = c[k];
  }
  update(dt: number, t: number) {
    this.left += dt;
    // после паузы догоняем не больше четверти секунды
    if (this.left > 0.25) this.left = 0.25;
    while (this.left >= STEP) {
      this.left -= STEP;
      this.keep();
      this.sim.step();
    }
    const k = this.left / STEP,
      c = this.sim.car,
      p = this.prev,
      v = this.view;
    const { roll, pitch, heave } = v;
    Object.assign(v, c);
    v.x = p.x + (c.x - p.x) * k;
    v.z = p.z + (c.z - p.z) * k;
    v.yaw = p.yaw + wrap(c.yaw - p.yaw) * k;
    for (const n of SMOOTH) v[n] = p[n] + (c[n] - p[n]) * k;
    const calm = this.settings.steady ? 0.25 : 1,
      s = Math.min(1, v.speed / 12),
      // неровности: по пройденному пути, поэтому на месте их нет; холостой ход мелко дрожит
      bump = (Math.sin(v.odo * 0.9) * 0.5 + Math.sin(v.odo * 2.13 + 1.7) * 0.3 + Math.sin(v.odo * 4.7) * 0.16) * s,
      hum = v.rpm > 0 ? Math.sin(t * 61) * 0.00012 * (1.4 - s) : 0;
    v.roll = damp(roll, (v.lateral * 0.0085 + Math.sin(v.odo * 0.61) * 0.0022 * s) * calm, 5, dt);
    v.pitch = damp(pitch, (v.accel * 0.0075 + bump * 0.0012) * calm, 6, dt);
    v.heave = damp(heave, bump * 0.006 * calm + hum, 14, dt);
    this.place();
  }
  /** Матрица по текущему началу координат. */
  place() {
    const v = this.view;
    v.matrix.compose(
      this.p.set(v.x - this.origin.x, v.heave, v.z - this.origin.z),
      this.q.setFromEuler(this.e.set(v.pitch, v.yaw, -v.roll)),
      this.one,
    );
    v.inverse.copy(v.matrix).invert();
  }
}
