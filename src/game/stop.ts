// Стоянка: выйти из машины и вернуться. Камера снаружи — неподвижный кадр с медленным дрейфом; у гостиницы, магазинчика и улицы свои точки.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { House } from '../sim/schema';
import type { Rig } from '../core/rig';
import type { UIRoot } from '../ui';
import { CABIN } from '../core/layout';
import { clamp, damp } from '../core/anim';
/** Точки в осях машины: вправо, вверх, вперёд. */
type Shot = { eye: THREE.Vector3; at: THREE.Vector3; fov: number };
/** Сколько места нужно камере рядом с предметом, м; чего нет в списке, то низкое и не мешает. */
const ROOM: Partial<Record<string, number>> = { tree: 1.1, car: 2.7, vending: 1, phone: 1, pole: 0.6, lamp: 0.6, signal: 0.6, booth: 2, pump: 5.5, board: 3.5, fence: 1.2, planter: 0.8, bike: 0.9, crates: 0.8 },
  /** Через что не видно машину, если стоит на луче взгляда: полуширина, м. */
  WIDE: Partial<Record<string, number>> = { tree: 0.35, car: 1.1, vending: 0.6, phone: 0.6, booth: 1.5, board: 1.5, pole: 0.35, lamp: 0.35, signal: 0.35 };
export function createStop(ctx: Ctx, rig: Rig, ui: UIRoot) {
  const { car, env, audio, origin } = ctx;
  let busy = false,
    shot: Shot | null = null,
    t = 0,
    yaw = 0,
    pitch = 0;
  const dir = new THREE.Vector3(),
    sph = new THREE.Spherical();
  /** Точка сцены по осям машины. */
  const local = (right: number, y: number, ahead: number) => {
    const c = Math.cos(car.yaw),
      s = Math.sin(car.yaw);
    return new THREE.Vector3(car.x - origin.x + c * right - s * ahead, y, car.z - origin.z - s * right - c * ahead);
  };
  /** Насколько точка плоха: внутри дома, вплотную к предмету, машина закрыта. 0 — чисто. */
  function cost(s: Shot) {
    const ex = s.eye.x + origin.x,
      ez = s.eye.z + origin.z,
      dx = car.x - ex,
      dz = car.z - ez,
      len = Math.hypot(dx, dz);
    let bad = 0;
    for (const b of ctx.sim.city.blocks.values()) {
      for (const h of b.houses) {
        const X = ex - h.x,
          Z = ez - h.z;
        if (Math.hypot(X, Z) > h.w + h.d) continue;
        const u = X * Math.cos(h.yaw) - Z * Math.sin(h.yaw),
          v = X * Math.sin(h.yaw) + Z * Math.cos(h.yaw);
        if (Math.abs(u) < h.w / 2 + 0.7 && Math.abs(v) < h.d / 2 + 0.7) bad += 10;
        // вплотную к стене она съедает полкадра
        else if (Math.abs(u) < h.w / 2 + 1.7 && Math.abs(v) < h.d / 2 + 1.7) bad += 1.5;
        // между камерой и машиной: чужой дом или козырёк с вывеской над его тротуаром
        if (h === car.stop?.house) continue;
        const du = dx * Math.cos(h.yaw) - dz * Math.sin(h.yaw),
          dv = dx * Math.sin(h.yaw) + dz * Math.cos(h.yaw);
        let wall = false,
          roof = false;
        for (let k = 0; k < 0.8; k += 0.08) {
          const a = Math.abs(u + du * k),
            b = v + dv * k;
          if (a < h.w / 2 && Math.abs(b) < h.d / 2) wall = true;
          else if (a < h.w / 2 + 0.6 && b > 0 && b < h.d / 2 + 1.9) roof = true;
        }
        if (wall) bad += 8;
        else if (roof) bad += 3;
      }
      for (const p of b.props) {
        const X = p.x - ex,
          Z = p.z - ez,
          far = Math.hypot(X, Z);
        if (far > 45) continue;
        if (far < (ROOM[p.kind] ?? 0)) bad += 4;
        const k = (X * dx + Z * dz) / (len * len);
        if (k > 0.05 && k < 0.85 && Math.abs(X * dz - Z * dx) / len < (WIDE[p.kind] ?? 0)) bad += p.kind === 'car' ? 3 : 2;
      }
    }
    return bad;
  }
  /** Фасад и машина в одном кадре: смотрим через дорогу. */
  function houseShots(h: House): Shot[] {
    const nx = Math.sin(h.yaw),
      nz = Math.cos(h.yaw),
      door = new THREE.Vector3(h.x + (nx * h.d) / 2 - origin.x, 0, h.z + (nz * h.d) / 2 - origin.z),
      out: Shot[] = [];
    // в узком переулке ближе, но шире угол
    for (const back of [13, 11, 15, 9, 7.4, 6.2])
      for (const side of [5, -5, 8, -8, 2, -2]) {
        const eye = new THREE.Vector3(door.x + nx * back + nz * side, 1.55, door.z + nz * back - nx * side),
          at = door.clone().lerp(local(0, 0, 0), 0.4);
        at.y = 2.3;
        out.push({ eye, at, fov: back < 9 ? 64 : 50 });
      }
    return out;
  }
  function streetShots(): Shot[] {
    const s = (r: number, y: number, a: number, R: number, Y: number, A: number, fov: number): Shot => ({ eye: local(r, y, a), at: local(R, Y, A), fov });
    return [
      s(2.3, 1.5, -7.2, -0.6, 1.5, 6, 46), // с тротуара сзади: машина и улица за ней
      s(2.4, 1.5, 7.4, -0.8, 1.4, -4, 46), // спереди: фары в лицо
      s(2.3, 1.5, -9.5, -0.6, 1.6, 6, 42),
      s(2.4, 1.5, 9.5, -0.8, 1.5, -4, 42),
      s(0.9, 1.5, -8.5, -0.6, 1.5, 6, 44), // тротуар узкий: с края проезжей части
      s(-2.6, 1.5, -8, 0.2, 1.5, 6, 46),
      s(-6.2, 1.5, -6, 0.4, 1.5, 2, 48), // с дороги
      s(-6.2, 1.5, 6.5, 0.4, 1.5, -1, 48),
      s(-4.5, 1.6, -9, 0.4, 1.5, 4, 46),
    ];
  }
  function choose(): Shot {
    const stop = car.stop,
      list = stop?.house && stop.scene !== 'street' ? houseShots(stop.house) : streetShots();
    let best = list[0],
      low = Infinity;
    list.forEach((s, i) => {
      const c = cost(s) + i * 0.02;
      if (c < low) [best, low] = [s, c];
    });
    return best;
  }
  async function out() {
    if (busy || shot || car.mode !== 'parked') return;
    busy = true;
    audio.play('doorOpen', { pos: CABIN.sill });
    await ui.fade(true, 0.55);
    if (car.mode === 'parked') {
      audio.play('doorClose');
      audio.play('steps');
      shot = choose();
      t = yaw = pitch = 0;
      env.outside = 1;
      rig.outside = true;
      ctx.events.emit('outside', { on: true });
      aim(0);
    }
    await ui.fade(false, 0.9);
    busy = false;
  }
  /** Сесть обратно; дальше можно ехать. */
  async function back() {
    if (busy || !shot) return;
    busy = true;
    audio.play('steps');
    await ui.fade(true, 0.55);
    audio.play('doorOpen');
    shot = null;
    rig.free = null;
    rig.outside = false;
    rig.view('road');
    rig.view(null);
    env.outside = 0;
    ctx.events.emit('outside', { on: false });
    audio.play('doorClose', { pos: CABIN.sill });
    await ui.fade(false, 0.7);
    busy = false;
  }
  function aim(dt: number) {
    if (!shot) return;
    t += dt;
    const k = ctx.settings.steady ? 0 : 1,
      { eye, at, fov } = shot,
      look = rig.wanted;
    yaw = damp(yaw, clamp(look.yaw + rig.lean.x * 0.1, -0.9, 0.9), 5, dt);
    pitch = damp(pitch, clamp(look.pitch + rig.lean.y * 0.05, -0.25, 0.4), 5, dt);
    dir.subVectors(at, eye);
    sph.setFromVector3(dir);
    sph.theta -= yaw + Math.sin(t * 0.07) * 0.035 * k;
    sph.phi = clamp(sph.phi - pitch - Math.sin(t * 0.11) * 0.008 * k, 0.6, 2);
    dir.setFromSpherical(sph);
    const f = (rig.free ??= { space: 'scene', eye: new THREE.Vector3(), at: new THREE.Vector3(), fov });
    f.eye.copy(eye);
    f.eye.y += Math.sin(t * 0.9) * 0.006 * k;
    f.at.copy(f.eye).add(dir);
    f.fov = fov;
  }
  // начало координат сдвинулось — кадр едет вместе с миром
  ctx.events.on('shift', ({ dx, dz }) => {
    for (const p of shot ? [shot.eye, shot.at] : []) {
      p.x -= dx;
      p.z -= dz;
    }
  });
  return {
    get busy() {
      return busy;
    },
    get outside() {
      return !!shot;
    },
    toggle: () => (shot ? back() : out()),
    back,
    update: aim,
  };
}
