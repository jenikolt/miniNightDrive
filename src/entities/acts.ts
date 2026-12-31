// Движения рук по делам. Генератор: каждый yield — один кадр, в ответ приходит dt. Прерывание — просто бросить генератор:
// рука уходит с текущего места, скорость не рвётся.
import type { Ctx, SoundName } from '../core/types';
import { damp } from '../core/anim';
import type { Arm } from './arm';
import type { Anchors } from './anchors';
import type { Job, Side } from './brain';
import { dial, gate, type Controls, type StateKey } from './controls';
import { DEG, frame, minjerk, sstep, vec, type V } from './maths';
import { POSES } from './skeleton';
import type { Steering } from './steering';
export type Act = Generator<void, void, number>;
export interface Body {
  ctx: Ctx;
  c: Controls;
  R: Arm;
  L: Arm;
  a: Anchors;
  st: Steering;
  /** Куда правая возвращается после дела; занятие «отдых» меняет на время. */
  rest: Record<Side, 'rim' | 'knob'>;
  /** Передача, которую показывает рычаг; дворники включены рычажком. */
  gear: number;
  wipers: boolean;
  look: { at: V; k: number };
  /** Локоть левой на двери: 0 или 1. */
  sill: number;
  rnd: () => number;
  /** Дело руки сделано, остался путь назад. */
  over: (a: Arm) => void;
}
const LEAVE = vec(0.03, 0.03, 0.055),
  LAND = vec(0.0, 0.05, 0.02),
  SOFT = vec(0.0, 0.0, 0.035),
  TMP = vec(),
  FR = frame();
function* wait(sec: number): Act {
  let t = 0;
  while (t < sec) t += yield;
}
function* land(a: Arm, k = 1): Act {
  while (a.t < a.T * k) yield;
}
const sound = (b: Body, a: Arm, n: SoundName, gain = 1, rate = 1) => {
  const p = a.own(a.cur.p, TMP);
  b.ctx.audio.play(n, { pos: [p.x, p.y, p.z], gain, rate });
};
/** Вести число предмета вместе с рукой. */
function* move(b: Body, key: StateKey, to: number, sec: number): Act {
  const from = b.c.now[key];
  let t = 0;
  while (t < sec) {
    t += yield;
    b.c.now[key] = from + (to - from) * minjerk(t / sec);
  }
}
function* back(b: Body, a: Arm, T?: number): Act {
  b.look.k = 0;
  b.over(a);
  if (a.side > 0 && b.rest.right === 'knob') {
    if (a.anchor !== b.a.knob) a.go(b.a.knob, { T, dep: LEAVE, arr: LAND, fly: POSES.reach });
  } else if (!a.anchor.rim) b.st.home(a, T);
  yield* land(a, 0.5);
}
export function finish(j: Job) {
  const f = j.done;
  j.done = undefined;
  f?.();
}
/** Голова чуть поворачивается к тому, что берёт рука. */
const look = (b: Body, a: Arm, k: number) => {
  a.anchor.at(FR, b.c.now);
  a.own(FR.p, b.look.at);
  b.look.k = k;
};
// ---------- вождение ----------
function* shift(b: Body, a: Arm, j: Job): Act {
  const { c, ctx } = b;
  if (a.anchor !== b.a.knob) a.go(b.a.knob, { T: a.anchor.rim ? 0.62 : undefined, dep: LEAVE, arr: LAND, fly: POSES.reach, shut: 0.7 });
  yield* land(a, 0.96);
  const x0 = c.now.sx,
    z0 = c.now.sz,
    [x1, z1] = gate(j.arg);
  let p = 0,
    out = false,
    ready = false;
  while (p < 1) {
    const dt = yield,
      u = ctx.car.upcoming.find(u => u.id === j.id && u.kind === 'shift'),
      // ход рычага привязан к сцеплению в правилах; опоздали — догоняем с посильной скоростью
      want = u ? Math.max(0, Math.min(1, (-u.in / u.sec - 0.08) / 0.8)) : 1;
    p = Math.max(p, Math.min(want, p + dt / 0.42));
    if (p > 0.03 && !out) {
      out = true;
      sound(b, a, 'shiftOut');
    }
    c.now.sx = x0 + (x1 - x0) * sstep(0.36, 0.64, p);
    c.now.sz = z0 * (1 - minjerk(p / 0.42)) + z1 * minjerk((p - 0.56) / 0.4);
    if (p > 0.86 && !ready) {
      ready = true;
      b.gear = j.arg;
      sound(b, a, 'shiftIn');
    }
  }
  c.now.sx = x1;
  c.now.sz = z1;
  yield* wait(0.12);
  // скоро ещё одна передача — рука остаётся на рычаге
  for (let t = 0; t < 2.6; t += yield) {
    const u = ctx.car.upcoming.find(u => u.kind === 'shift' && u.id !== j.id && u.in > 0);
    if (!u || u.in > 2.6 - t || ctx.car.upcoming.some(u => u.kind === 'turn' && u.in < 0.9)) break;
    if (u.in < 0.8) return;
  }
  yield* back(b, a);
}
function* signal(b: Body, a: Arm, j: Job): Act {
  const { c } = b;
  try {
    a.go(b.a.stalk, { T: 0.36, arr: SOFT, dep: SOFT, shut: 0.3 });
    yield* land(a, 0.95);
    c.pushing = true;
    yield* move(b, 'signal', j.arg, 0.11);
    c.blink = j.arg as -1 | 1;
    sound(b, a, 'signalOn');
    yield* wait(0.16);
  } finally {
    c.pushing = false;
  }
  b.st.home(a, 0.36);
  yield* land(a);
}
function* wipers(b: Body, a: Arm, j: Job): Act {
  a.go(b.a.stalk, { T: 0.42, arr: SOFT, dep: SOFT, shut: 0.3 });
  yield* land(a, 0.95);
  yield* move(b, 'wipers', j.arg, 0.14);
  b.wipers = !!j.arg;
  sound(b, a, 'wiperLever');
  finish(j);
  yield* wait(0.2);
  yield* back(b, a, 0.42);
}
function* brake(b: Body, a: Arm, j: Job): Act {
  a.go(b.a.brake, { dep: LEAVE, arr: LAND, fly: POSES.reach, shut: 0.75 });
  yield* land(a, 0.97);
  yield* move(b, 'button', 1, 0.09);
  sound(b, a, j.arg ? 'handbrakeUp' : 'handbrakeDown');
  finish(j);
  yield* move(b, 'brake', j.arg, j.arg ? 0.42 : 0.36);
  b.c.now.button = 0;
  yield* wait(0.18);
  yield* back(b, a);
}
// ---------- просьбы ----------
function* volume(b: Body, a: Arm, j: Job): Act {
  const { c, ctx } = b;
  a.go(b.a.volume, { dep: LEAVE, arr: vec(0, 0.02, 0.05), fly: POSES.reach, shut: 0.72 });
  look(b, a, 0.3);
  yield* land(a, 0.97);
  sound(b, a, 'knob');
  finish(j);
  // ручка доходит до новой громкости вместе с пальцами; не изменилась — просто поправил
  const from = c.now.volume;
  for (let t = 0; t < 0.75; ) {
    const dt = yield;
    t += dt;
    const to = dial(ctx.settings.music);
    c.now.volume = damp(c.now.volume, Math.abs(to - from) < 0.05 ? from + 0.22 * Math.sin(Math.min(1, t / 0.7) * Math.PI) : to, 7, dt);
  }
  yield* back(b, a);
}
function* tape(b: Body, a: Arm, j: Job): Act {
  a.go(b.a.tape, { dep: LEAVE, arr: vec(0, 0.015, 0.06), fly: POSES.reach, shut: 0.72 });
  look(b, a, 0.3);
  yield* land(a, 0.98);
  sound(b, a, 'cassetteOut');
  yield* move(b, 'cassette', 1, 0.34);
  yield* move(b, 'cassette', 2, 0.52);
  yield* wait(0.18);
  yield* move(b, 'cassette', 1, 0.52);
  yield* move(b, 'cassette', 0, 0.34);
  sound(b, a, 'cassetteIn');
  finish(j);
  yield* wait(0.2);
  yield* back(b, a);
}
function* key(b: Body, a: Arm, j: Job): Act {
  a.go(b.a.key, { dep: LEAVE, arr: vec(0, 0.01, 0.06), fly: POSES.reach, shut: 0.72 });
  yield* land(a, 0.98);
  yield* move(b, 'key', j.arg, 0.26);
  sound(b, a, j.arg ? 'keyOn' : 'keyOff');
  finish(j);
  yield* wait(0.25);
  yield* back(b, a);
}
// ---------- покой ----------
/** Пальцем в такт: касание приходится точно на долю. */
function* tap(b: Body, a: Arm): Act {
  let clock = 0;
  const beat = () => {
      const m = b.ctx.audio.beat();
      return m.playing ? m.beat : clock;
    },
    // палец поднят к середине доли и падает к следующей
    up = (g: number) => sstep(0.25, 0.7, g) * (1 - sstep(0.88, 1, g)),
    e = a.extra;
  let last = Math.floor(beat()),
    left = 14 + Math.floor(b.rnd() * 3) * 4,
    env = 0;
  while (left > 0) {
    const dt = yield;
    clock += dt * 1.55;
    const x = beat(),
      n = Math.floor(x),
      f = x - n;
    if (n < last) return; // сменилась песня
    env = damp(env, left > 1 ? 1 : 0, 6, dt);
    if (n > last) {
      last = n;
      left--;
      sound(b, a, 'tapRim', n % 4 === 0 ? 0.32 : 0.22, 0.95 + b.rnd() * 0.1);
    }
    const strong = n % 2 === 0,
      // раз в два такта — россыпь от мизинца к указательному
      roll = n % 8 === 7,
      u = up(f) * env * DEG;
    e[5] = -26 * u;
    e[6] = -20 * u;
    e[9] = -(strong ? 15 : 5) * u;
    e[10] = -(strong ? 12 : 4) * u;
    e[1] = -(strong ? 4 : 17) * u;
    e[3] = -(strong ? 3 : 14) * u;
    e[13] = roll ? -16 * DEG * env * up(Math.min(1, f + 0.12)) : 0;
    e[17] = roll ? -20 * DEG * env * up(Math.min(1, f + 0.24)) : 0;
    a.tilt = damp(a.tilt, 0.05 * up(f) * env, 20, dt);
  }
  yield* wait(0.3);
}
/** Размять: кисть отрывается от обода, пальцы веером, кулак, снова веер. */
function* stretch(b: Body, a: Arm): Act {
  a.go(b.a.air, { T: 0.8, fly: POSES.open, dep: SOFT });
  yield* land(a, 0.7);
  for (const [p, t, f] of [
    [POSES.spread, 0.95, 0.4],
    [POSES.fist, 0.7, 0.9],
    [POSES.spread, 0.75, 0.2],
    [POSES.relaxed, 0.35, 0],
  ] as const) {
    a.hand = p;
    for (let s = 0; s < t; ) {
      const dt = yield;
      s += dt;
      b.a.float = damp(b.a.float, f, 5, dt);
    }
  }
  yield* back(b, a, 0.75);
}
/** Большой палец ходит по ободу. */
function* stroke(b: Body, a: Arm): Act {
  const N = (3 + Math.floor(b.rnd() * 3)) * 1.5;
  let said = -1;
  for (let t = 0; t < N; ) {
    t += yield;
    const e = sstep(0, 0.5, t) * (1 - sstep(N - 0.5, N, t)) * DEG,
      w = Math.sin((t / 1.5) * Math.PI * 2);
    a.extra[0] = (w * 13 - 2) * e;
    a.extra[2] = (3 - w * 9) * e;
    a.extra[3] = w * 8 * e;
    if (Math.floor(t / 1.5) > said) {
      said = Math.floor(t / 1.5);
      sound(b, a, 'wheelRub', 0.12, 1.3);
    }
  }
}
/** Переложить хват: по очереди обе руки чуть выше или ниже. */
function* regrip(b: Body, a: Arm): Act {
  const o = a === b.L ? b.R : b.L;
  a.base = (a.base > 38 * DEG ? 20 + b.rnd() * 12 : 43 + b.rnd() * 12) * DEG;
  b.st.move(a, a.base, 0.62, false);
  yield* land(a);
  sound(b, a, 'wheelRub', 0.2);
  yield* wait(0.35);
  if (o.onWheel && o.anchor.rim) {
    o.base = a.base + (b.rnd() - 0.5) * 8 * DEG;
    b.st.move(o, o.base, 0.62, false);
    yield* land(o);
  }
}
/** Правая отдыхает на рычаге, левая держит руль на «9 часах». */
function* rest(b: Body, a: Arm): Act {
  const old = b.L.base,
    sec = 22 + b.rnd() * 22;
  try {
    b.rest.right = 'knob';
    a.go(b.a.knob, { T: 0.95, dep: LEAVE, arr: LAND, fly: POSES.reach });
    yield* land(a);
    // левая спускается по ободу, не отрываясь
    b.L.base = 4 * DEG;
    b.st.slideTo(b.L);
    for (let t = 0, n = 3; t < sec; t += yield) {
      if (t < n) continue;
      // пальцы изредка перебирают по набалдашнику
      const k = (t - n) / 0.8;
      for (let i = 1; i < 5; i++) a.extra[i * 4 + 1] = k < 1 ? -9 * DEG * Math.max(0, Math.sin((k * 1.5 - (4 - i) * 0.14) * Math.PI)) * (1 - k) : 0;
      if (k > 1) n = t + 4 + b.rnd() * 7;
    }
  } finally {
    b.rest.right = 'rim';
    b.L.base = old;
  }
  b.st.slideTo(b.L);
  yield* back(b, a, 0.9);
}
/** Локоть на дверь, кисть лежит на ободе. */
function* elbow(b: Body, a: Arm): Act {
  const old = a.base,
    sec = 18 + b.rnd() * 22;
  try {
    a.base = 20 * DEG;
    b.st.slideTo(a);
    b.sill = 1;
    for (let t = 0; t < sec; ) {
      const dt = yield;
      t += dt;
      // три пальца лежат свободно
      for (const f of [2, 3, 4]) a.extra[f * 4 + 1] = damp(a.extra[f * 4 + 1], -7 * DEG, 3, dt);
    }
  } finally {
    a.base = old;
    b.sill = 0;
  }
  b.st.slideTo(a);
}
function* mirror(b: Body, a: Arm): Act {
  a.go(b.a.mirror, { T: 1.05, dep: LEAVE, arr: vec(0.03, -0.04, 0.03), fly: POSES.relaxed, shut: 0.75 });
  yield* land(a, 0.6);
  look(b, a, 0.25);
  yield* land(a);
  sound(b, a, 'mirrorMove');
  const x = (b.rnd() - 0.5) * 0.09,
    y = (b.rnd() - 0.5) * 0.05;
  yield* move(b, 'mirrorX', x + (x > 0 ? 0.05 : -0.05), 0.4);
  yield* move(b, 'mirrorY', y, 0.35);
  yield* move(b, 'mirrorX', x, 0.35);
  yield* wait(0.2);
  yield* back(b, a, 1);
}
/** Протереть запотевшее стекло: три коротких взмаха дугой, каждый чуть ниже, и сразу назад. */
function* wipe(b: Body, a: Arm): Act {
  const w = b.a.wipe;
  w.x = 0.8;
  w.y = 0.5;
  a.go(b.a.glass, { T: 0.66, dep: LEAVE, arr: vec(0, -0.03, 0.05), fly: POSES.relaxed, shut: 0.6 });
  yield* land(a, 0.97);
  sound(b, a, 'glassWipe', 0.7);
  for (let i = 0; i < 3; i++) {
    const x0 = w.x,
      y0 = w.y,
      x1 = i & 1 ? 0.8 : -0.9;
    for (let t = 0; t < 0.29; ) {
      t += yield;
      const k = minjerk(t / 0.29);
      w.x = x0 + (x1 - x0) * k;
      w.y = y0 - 0.4 * k;
    }
  }
  yield* back(b, a, 0.62);
}
function* watch(b: Body, a: Arm): Act {
  a.go(b.a.watch, { T: 0.95, dep: LEAVE, fly: POSES.relaxed });
  sound(b, a, 'cloth', 0.5);
  yield* land(a, 0.75);
  look(b, a, 0.35);
  yield* wait(1.35);
  yield* back(b, a, 0.85);
}
function* knee(b: Body, a: Arm): Act {
  const sec = 14 + b.rnd() * 20;
  a.go(b.a.knee, { T: 1.1, dep: LEAVE, arr: LAND, fly: POSES.relaxed });
  sound(b, a, 'cloth', 0.5);
  yield* land(a);
  for (let t = 0; t < sec; t += yield) {
    const k = (t % 7) / 1.2;
    for (let i = 1; i < 5; i++) a.extra[i * 4 + 1] = t > 6 && k < 1 ? -14 * DEG * Math.max(0, Math.sin((k * 1.7 - (4 - i) * 0.17) * Math.PI)) : 0;
  }
  yield* back(b, a, 1);
}
function* home(b: Body, a: Arm): Act {
  yield* back(b, a, b.ctx.car.speed > 1 ? 0.55 : undefined);
}
const LIST: Record<Job['kind'], (b: Body, a: Arm, j: Job) => Act> = {
  shift, signal, wipers, brake, volume, tape, key, home, tap, stretch, stroke, regrip, rest, elbow, mirror, wipe, watch, knee,
};
export const act = (b: Body, a: Arm, j: Job) => LIST[j.kind](b, a, j);
