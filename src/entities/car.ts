// Машина: руль, стрелки, рычаги, магнитола, зеркало, дворники, лампочки щитка; кузов снаружи.
// Что двигает рука, лежит в controls.ts: руки меняют числа, apply() переносит их на узлы моделей.
import * as THREE from 'three';
import type { Ctx, MatName, Part } from '../core/types';
import { CABIN } from '../core/layout';
import { BLADE, REACH, WIPERS, gToUv, glassPoint, wiperAngle } from '../art/wipeArc';
import { damp } from '../core/anim';
import { KEY_TURN, MIRROR, at3, controls, dial, gate, stickTilt, tapeAt } from './controls';
import { DEG, vec } from './maths';
import { weld } from './weld';
/** Половина периода поворотника, с. */
const TICK = 0.34,
  /** Шкалы щитка — рисунок художника: 0 вверх, + против часовой. */
  DIAL = { from: 130 * DEG, to: -130 * DEG, small: 50 * DEG, kmh: 180, rev: 6500 / 7000 };
interface Node {
  o: THREE.Object3D;
  q: THREE.Quaternion;
  p: THREE.Vector3;
}
export function createCar(ctx: Ctx): Part {
  const c = controls(ctx),
    { assets, mats } = ctx,
    cabin = new THREE.Group(),
    nodes = new Map<string, Node>(),
    q = new THREE.Quaternion(),
    e = new THREE.Euler();
  /** Поставить модель; узлы, которые двигаются, запоминаются как «модель.узел». */
  const put = (name: string, at: readonly number[] = [0, 0, 0], moving: string[] = [], parent: THREE.Object3D = cabin, id = name) => {
    if (!assets.has(name)) return null;
    const m = assets.model(name);
    m.position.set(at[0], at[1], at[2]);
    for (const n of moving) {
      const o = m.getObjectByName(n);
      if (o) nodes.set(`${id}.${n}`, { o, q: o.quaternion.clone(), p: o.position.clone() });
    }
    parent.add(m);
    return m;
  };
  /** Повернуть узел от исходного положения вокруг его местных осей. */
  const turn = (key: string, x: number, y: number, z: number) => {
    const n = nodes.get(key);
    if (n) n.o.quaternion.copy(n.q).multiply(q.setFromEuler(e.set(x, y, z)));
  };
  cabin.name = 'cabinRig';
  cabin.userData.dynamic = true;
  ctx.cabin.add(cabin);
  put('cabinShell');
  const wheel = put('wheel', CABIN.wheel.at, ['spin']);
  if (wheel) wheel.rotation.x = -CABIN.wheel.tilt;
  else rough(ctx, nodes, cabin);
  put('stalkSignal', CABIN.signal.root, ['lever']);
  put('stalkWiper', CABIN.wipers.root, ['lever']);
  put('shifter', CABIN.shifter.pivot, ['stick']);
  put('handbrake', CABIN.handbrake.pivot, ['arm', 'button']);
  put('ignition', CABIN.key, ['key', 'fob']);
  put('mirror', CABIN.mirror.at, ['body', 'glass']);
  const dials = put('dials', CABIN.dials, ['speedNeedle', 'revNeedle', 'fuelNeedle', 'tempNeedle', 'arrowLeft', 'arrowRight', 'brakeLamp']),
    stereo = put('stereo', CABIN.stereo.at, ['volume', 'tune', 'door', 'cassette', 'scaleNeedle']),
    // оси, длина и ход — src/art/wipeArc.ts: по ним же шейдер и капли знают, где протёрто
    blades = WIPERS.map((_, i) => put('wiperBlade', undefined, ['arm'], cabin, 'blade' + i)),
    ends = [vec(), vec()],
    side = [vec(), vec(), vec()],
    face = new THREE.Matrix4(),
    uv = { u: 0, v: 0 };
  /** Поставить щётку: оба конца резинки лежат на выгнутом стекле, поэтому на любом угле она не заходит в салон и не отрывается. */
  const lay = (i: number, phase: number) => {
    const n = nodes.get(`blade${i}.arm`),
      W = WIPERS[i],
      a = wiperAngle(i, phase),
      [X, Y, Z] = side;
    if (!n) return;
    ends.forEach((p, k) => {
      const l = k ? REACH : BLADE.from;
      gToUv(W.x + l * Math.cos(a), W.y + l * Math.sin(a), uv);
      glassPoint(uv.u, uv.v, p);
    });
    X.subVectors(ends[1], ends[0]).normalize();
    // нормаль стекла в середине резинки, наружу
    const m = (BLADE.from + REACH) / 2,
      gx = W.x + m * Math.cos(a),
      gy = W.y + m * Math.sin(a),
      at = (dx: number, dy: number, o: THREE.Vector3) => glassPoint(gToUv(gx + dx, gy + dy, uv).u, uv.v, o);
    at(0.01, 0, Y).sub(at(-0.01, 0, Z));
    p.copy(Y);
    at(0, 0.01, Y).sub(at(0, -0.01, Z));
    Z.crossVectors(p, Y); // в салон: вправо × вверх по стеклу
    Z.addScaledVector(X, -Z.dot(X)).normalize();
    Y.crossVectors(Z, X);
    n.o.quaternion.setFromRotationMatrix(face.makeBasis(X, Y, Z));
    n.o.position.copy(ends[0]).addScaledVector(X, -BLADE.from).addScaledVector(Z, -0.0022);
  };
  for (const g of ['glassFront', 'glassLeft', 'glassRight']) put(g);
  /** Лампа щитка: своя яркость у своей копии материала. */
  const lamp = (root: THREE.Object3D | null | undefined, name: MatName) => {
    const src = mats.get(name),
      own = src.clone() as THREE.MeshStandardMaterial;
    root?.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.material = Array.isArray(m.material) ? m.material.map(x => (x === src ? own : x)) : m.material === src ? own : m.material;
    });
    return (v: number) => {
      own.emissiveIntensity = v;
    };
  };
  const at = (k: string) => nodes.get(k)?.o,
    left = lamp(at('dials.arrowLeft'), 'lampGreen'),
    right = lamp(at('dials.arrowRight'), 'lampGreen'),
    red = lamp(at('dials.brakeLamp'), 'lampRed'),
    faces = [lamp(dials, 'dialFace'), lamp(cabin, 'dialNeedle'), lamp(stereo, 'stereoGlow')],
    show = { speed: 0, rev: 0, lit: 1, fuel: 0.72, temp: 0.2, station: 0, glowL: 0, glowR: 0, fob: 0, fobV: 0 },
    p = vec();
  c.now.volume = dial(ctx.settings.music);
  c.now.key = 1;
  [c.now.sx, c.now.sz] = gate(ctx.car.gear);
  c.now.brake = ctx.car.handbrake ? 1 : 0;
  Object.assign(c.prev, c.now);
  c.apply = () => {
    const s = c.now,
      [rx, rz] = stickTilt(s);
    turn('wheel.spin', 0, 0, s.steer);
    turn('shifter.stick', rx, 0, rz);
    turn('stalkSignal.lever', 0, 0, s.signal * -0.075);
    turn('stalkWiper.lever', 0, 0, s.wipers * -0.06);
    turn('handbrake.arm', s.brake * CABIN.handbrake.lift, 0, 0);
    const b = nodes.get('handbrake.button');
    if (b) b.o.position.copy(b.p).z += s.button * 0.005;
    turn('ignition.key', 0, 0, (1 - s.key) * KEY_TURN);
    turn('ignition.fob', show.fob, 0, 0);
    turn('stereo.volume', 0, 0, s.volume);
    turn('stereo.tune', 0, 0, s.tune);
    const k = nodes.get('stereo.cassette');
    if (k) {
      tapeAt(s.cassette, p);
      k.o.position.set(p.x - CABIN.stereo.at[0], p.y - CABIN.stereo.at[1], p.z - CABIN.stereo.at[2]);
    }
    turn('stereo.door', -1.35 * Math.min(1, s.cassette * 9), 0, 0);
    turn('mirror.body', MIRROR.x + s.mirrorY, MIRROR.y + s.mirrorX, 0);
    turn('mirror.glass', MIRROR.x + s.mirrorY, MIRROR.y + s.mirrorX, 0);
  };
  c.apply();
  // стекло зеркала показывает своё, поэтому отдельно
  c.rig = cabin;
  c.join = () => {
    c.join = () => {};
    const kit = [...nodes].filter(([k]) => !k.startsWith('carBody')).map(([, n]) => n.o);
    cabin.traverse(o => o.userData.mover && kit.push(o));
    weld(cabin, kit, m => (m.material as THREE.Material).name === 'mirrorGlass');
  };
  const body = put('carBody', undefined, ['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR', 'doorFL'], ctx.scene);
  if (body) {
    body.matrixAutoUpdate = false;
    body.visible = false;
  }
  let on = false,
    phase = 0,
    gone = 0;
  const wipe = { t: 0, rest: true };
  return {
    update(dt) {
      const { car, env } = ctx,
        out = env.outside > 0.5;
      c.begin(dt, car.steer);
      if (!c.hands) {
        // рук нет: рычаги ходят сами
        const [x, z] = gate(car.gear);
        c.now.sx = damp(c.now.sx, x, 12, dt);
        c.now.sz = damp(c.now.sz, z, 12, dt);
        c.now.brake = damp(c.now.brake, car.handbrake ? 1 : 0, 8, dt);
        c.now.signal = damp(c.now.signal, car.signal, 14, dt);
        c.now.wipers = damp(c.now.wipers, env.rain > 0.05 ? 1 : 0, 10, dt);
        c.now.volume = damp(c.now.volume, dial(ctx.settings.music), 7, dt);
        c.blink = car.signal;
      } else if (c.blink) {
        // рычажок держится, пока правила не выключат; тогда возвращается сам, со щелчком
        gone = car.signal ? 0 : gone + dt;
        if (gone > 0.7) {
          c.blink = 0;
          ctx.audio.play('signalOff', { pos: CABIN.signal.root });
        }
      }
      if (!c.blink && !c.pushing) c.now.signal = damp(c.now.signal, 0, 22, dt);
      if (c.blink) {
        phase += dt;
        if (phase >= TICK) {
          phase -= TICK;
          on = !on;
          ctx.audio.play(on ? 'signalTick' : 'signalTock', { pos: CABIN.dials, gain: 0.5 });
        }
      } else {
        on = false;
        phase = TICK;
        gone = 0;
      }
      show.glowL = damp(show.glowL, on && c.blink < 0 ? 1.3 : 0, 30, dt);
      show.glowR = damp(show.glowR, on && c.blink > 0 ? 1.3 : 0, 30, dt);
      left(show.glowL);
      right(show.glowR);
      // приборы
      const live = c.now.key > 0.5 ? 1 : 0,
        big = (v: number) => DIAL.from + (DIAL.to - DIAL.from) * Math.min(1, Math.max(0, v)),
        small = (v: number) => DIAL.small * (1 - 2 * v);
      show.lit = damp(show.lit, live, 7, dt);
      for (const f of faces) f(show.lit);
      red(car.handbrake || c.now.brake > 0.2 ? show.lit : 0);
      show.speed = damp(show.speed, (car.speed * 3.6) / DIAL.kmh, 5, dt);
      show.rev = damp(show.rev, car.rpm * live * DIAL.rev, 9, dt);
      show.temp = damp(show.temp, live * 0.48, 0.02, dt);
      turn('dials.speedNeedle', 0, 0, big(show.speed + Math.sin(car.odo * 3) * 0.0015));
      turn('dials.revNeedle', 0, 0, big(show.rev));
      turn('dials.fuelNeedle', 0, 0, small(show.fuel * show.lit + car.lateral * 0.004));
      turn('dials.tempNeedle', 0, 0, small(show.temp));
      // шкала приёмника чуть сдвигается с каждой песней
      const n = nodes.get('stereo.scaleNeedle');
      if (n) {
        const title = ctx.audio.beat().title;
        show.station = damp(show.station, (((title.length * 37 + (title.charCodeAt(0) || 0) * 13) % 74) - 38) / 1000, 2.5, dt);
        n.o.position.copy(n.p).addScaledVector(p.set(1, 0, 0).applyQuaternion(n.q), show.station);
      }
      // брелок качается на ключе
      show.fobV += (-show.fob * 90 - show.fobV * 2.2 + car.accel * -3 + car.heave * 160) * Math.min(dt, 0.033);
      show.fob = Math.max(-0.7, Math.min(0.7, show.fob + show.fobV * Math.min(dt, 0.033)));
      // дворники: доходят до конца хода, даже если их выключили посреди взмаха
      const run = c.now.wipers > 0.5 && live > 0;
      if (run || !wipe.rest) {
        const full = 1.75 - 0.5 * env.rain, // взмах туда и обратно, с
          pause = run && env.rain < 0.35 ? 2.4 * (1 - env.rain / 0.35) : 0;
        wipe.t += dt;
        wipe.rest = false;
        if (wipe.t >= full + pause) {
          wipe.rest = !run;
          wipe.t = 0;
        }
        car.wiper = wipe.t < full ? 0.5 - 0.5 * Math.cos((wipe.t / full) * Math.PI * 2) : 0;
      } else car.wiper = 0;
      car.wipers = run || !wipe.rest;
      lay(0, car.wiper);
      lay(1, car.wiper);
      // снаружи свои щётки у кузова
      for (const b of blades) b?.scale.setScalar(out ? 1e-4 : 1);
      if (body) {
        body.visible = out;
        if (out) {
          body.matrix.copy(car.matrix);
          body.matrixWorldNeedsUpdate = true;
          for (const w of ['wheelFL', 'wheelFR']) turn('carBody.' + w, 0, car.steer / 14, 0);
          for (const w of ['wheelRL', 'wheelRR']) turn('carBody.' + w, -car.odo / 0.305, 0, 0);
        }
      }
      if (!c.hands) {
        c.join();
        c.apply();
      }
    },
  };
}
/** Нет модели руля — кольцо и перекладина. */
function rough(ctx: Ctx, nodes: Map<string, Node>, cabin: THREE.Object3D) {
  const g = new THREE.Group(),
    o = new THREE.Mesh(new THREE.TorusGeometry(CABIN.wheel.radius, CABIN.wheel.rim, 10, 48), ctx.mats.get('rimLeather'));
  g.position.copy(at3(CABIN.wheel.at));
  g.rotation.x = -CABIN.wheel.tilt;
  o.add(new THREE.Mesh(new THREE.BoxGeometry(CABIN.wheel.radius * 2, 0.03, 0.02), ctx.mats.get('dashHard')));
  g.add(o);
  cabin.add(g);
  nodes.set('wheel.spin', { o, q: new THREE.Quaternion(), p: vec() });
}
