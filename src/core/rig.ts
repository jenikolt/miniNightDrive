// Голова водителя: взгляд на дорогу, осмотр, лёгкий поворот вслед за рулём и рукой, качка.
import * as THREE from 'three';
import type { Ctx, ViewId } from './types';
import type { Stage } from './stage';
import { CABIN, LOOK, VIEWS } from './layout';
import { clamp, damp } from './anim';
export class Rig {
  /** Куда смотрит игрок сверх обычного взгляда; само возвращается к дороге. */
  private want = { yaw: 0, pitch: 0 };
  private now = { yaw: 0, pitch: 0, fov: VIEWS.road.fov as number, turn: 0, ax: 0, az: 0 };
  private hold = 0;
  private fixed: ViewId | null = null;
  /** Съёмка: свободная камера в координатах сцены или салона. */
  free: { space: 'scene' | 'car'; eye: THREE.Vector3; at: THREE.Vector3; fov: number } | null = null;
  /** Стоянка, вышли из машины: 0 внутри, 1 снаружи (мгновенная смена под затемнением — дело игры). */
  outside = false;
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private v = new THREE.Vector3();
  constructor(
    private ctx: Ctx,
    private stage: Stage,
  ) {}
  /** Держать взгляд (съёмка); null — обычный. */
  view(id: ViewId | null) {
    this.fixed = id;
    this.free = null;
    if (id) {
      const v = VIEWS[id];
      Object.assign(this.now, { yaw: v.yaw, pitch: v.pitch, fov: v.fov, turn: 0 });
    }
  }
  /** Осмотр, радианы. */
  look(dx: number, dy: number) {
    this.want.yaw = clamp(this.want.yaw + dx, -LOOK.yaw, LOOK.yaw);
    this.want.pitch = clamp(this.want.pitch + dy, -LOOK.down, LOOK.up);
    this.hold = 2.5;
  }
  /** Осмотр игрока: им же поворачивается взгляд снаружи. */
  get wanted(): Readonly<{ yaw: number; pitch: number }> {
    return this.want;
  }
  /** Мышь без нажатия: взгляд чуть тянется за указателем, −1..1. */
  lean = { x: 0, y: 0 };
  update(dt: number, t: number) {
    const { ctx, stage, now, want } = this,
      { car, camera, eye, settings } = ctx,
      calm = settings.steady ? 0.2 : 1;
    if ((this.hold -= dt) < 0) {
      want.yaw = damp(want.yaw, 0, 1.4, dt);
      want.pitch = damp(want.pitch, 0, 1.4, dt);
    }
    let yaw: number = VIEWS.road.yaw,
      pitch: number = VIEWS.road.pitch,
      fov: number = VIEWS.road.fov;
    if (this.fixed) ({ yaw, pitch, fov } = VIEWS[this.fixed]);
    // в поворот голова смотрит раньше, чем поворачивает машина
    const soon = car.upcoming.find(u => u.kind === 'turn' && u.in < 1.2),
      into = this.fixed ? 0 : clamp(-car.steer * 0.07 - (soon ? soon.dir * -0.1 : 0), -0.42, 0.42);
    // узкий экран: голова поворачивается меньше, а взгляд чуть ниже, чтобы руки на руле не уходили из кадра
    now.turn = damp(now.turn, into * (eye.aspect < 1 ? 0.5 : 1), 2.2, dt);
    if (!this.fixed) pitch -= 0.12 * Math.min(1, Math.abs(car.steer) / 1.5);
    const a = this.fixed ? null : ctx.hands.attention();
    let gx = 0,
      gy = 0;
    if (a) {
      this.v.copy(a.at).sub(eye.position);
      gx = Math.atan2(this.v.x, -this.v.z) * a.k;
      gy = Math.atan2(this.v.y, Math.hypot(this.v.x, this.v.z)) * a.k;
    }
    now.ax = damp(now.ax, gx, 3, dt);
    now.az = damp(now.az, gy, 3, dt);
    const lx = this.fixed ? 0 : want.yaw + this.lean.x * 0.12 * calm,
      ly = this.fixed ? 0 : want.pitch + this.lean.y * 0.07 * calm;
    now.yaw = damp(now.yaw, yaw + lx, 9, dt);
    now.pitch = damp(now.pitch, pitch + ly, 9, dt);
    now.fov = damp(now.fov, fov, 6, dt);
    if (stage.fov !== now.fov && Math.abs(stage.fov - now.fov) > 0.01) {
      stage.fov = now.fov;
      stage.applyFov();
    }
    const breath = Math.sin(t * 1.35) * 0.0016 * calm;
    if (this.free?.space === 'car') {
      eye.position.copy(this.free.eye);
      eye.lookAt(this.free.at);
    } else {
      // голова наклоняется против крена: горизонт спокойнее, чем кузов
      eye.position.set(CABIN.eye[0] + car.lateral * -0.006 * calm, CABIN.eye[1] + breath - car.heave * 0.35, CABIN.eye[2] - car.accel * 0.008 * calm);
      // вертикальный экран узкий: отодвигаемся, чтобы кисти на ободе не резал край
      eye.position.z += clamp((0.95 - eye.aspect) * 0.08, 0, 0.04);
      const y = now.yaw + now.turn + now.ax;
      eye.position.x += Math.sin(y) * 0.05;
      eye.position.z -= (1 - Math.cos(y)) * 0.05;
      eye.quaternion.setFromEuler(this.e.set(now.pitch + now.az + breath, -y, car.roll * 0.6 * calm));
    }
    eye.updateMatrix();
    eye.matrixWorld.copy(eye.matrix);
    if (this.free?.space === 'scene') {
      camera.matrixWorld.lookAt(this.free.eye, this.free.at, camera.up).setPosition(this.free.eye);
    } else camera.matrixWorld.multiplyMatrices(car.matrix, eye.matrixWorld);
    if (this.free && stage.fov !== this.free.fov) {
      stage.fov = this.now.fov = this.free.fov;
      stage.applyFov();
    }
    for (const c of [camera, eye]) c.matrixWorldInverse.copy(c.matrixWorld).invert();
  }
}
