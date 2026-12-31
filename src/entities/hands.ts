// Руки водителя: мозг (brain) выбирает дело, движение (acts) ведёт руку к предмету, рулём обе руки занимаются сами (steering).
import type { Chore, Ctx, Hands, IdleId, Part } from '../core/types';
import { CABIN } from '../core/layout';
import { damp, rng } from '../core/anim';
import { act, finish, type Act, type Body } from './acts';
import { Anchors } from './anchors';
import { Arm, MID } from './arm';
import { Brain, type Job, type Look, type Side } from './brain';
import { controls } from './controls';
import { HandModel, readSkeleton } from './hand-model';
import { Spring, vec } from './maths';
import { Skeleton } from './skeleton';
import { Steering } from './steering';
import { WheelGrip } from './wheel-grip';
export interface HandsPart extends Part, Hands {
  /** Для проверок. */
  R: Arm;
  L: Arm;
  brain: Brain;
  body: Body;
  st: Steering;
  models: HandModel[];
}
/** Просьба не ждёт дольше: обещание выполняется и без руки. */
const PATIENCE = 12;
/** Держит обод: пальцами или ладонью, пока пальцы на рычажке. */
const holds = (a: Arm) => a.onWheel || (a.anchor.id === 'stalk' && a.arrived);
export function createHands(ctx: Ctx): HandsPart {
  const c = controls(ctx),
    { skel, capsules } = readSkeleton(ctx),
    grip = new WheelGrip(skel),
    anchors = new Anchors(skel, grip),
    skelL = new Skeleton(skel.joints),
    R = new Arm(1, skel, grip, c),
    L = new Arm(-1, skelL, grip, c),
    rnd = rng(ctx.sim.seed ^ 0x5a17),
    brain = new Brain(rnd),
    acts: Record<Side, { run: Act; job: Job } | null> = { left: null, right: null },
    st = new Steering(c, R, L, a => (acts[a.side > 0 ? 'right' : 'left']?.job.kind ?? 'elbow') === 'elbow'),
    body: Body = {
      ctx, c, R, L, a: anchors, st, rnd,
      rest: { right: 'rim', left: 'rim' },
      gear: ctx.car.gear,
      wipers: false,
      look: { at: vec(0, 0.9, -0.6), k: 0 },
      sill: 0,
      over: a => {
        const j = acts[a.side > 0 ? 'right' : 'left']?.job;
        if (j && !j.done) j.over = true;
      },
    },
    models = [new HandModel(ctx, 1, capsules, MID), new HandModel(ctx, -1, capsules, MID)],
    arms = [R, L];
  R.other = L;
  L.other = R;
  skelL.skin = skel.skin;
  skelL.palm = skel.palm;
  models.forEach((m, i) => {
    (c.rig ?? ctx.cabin).add(m.root);
    m.apply(arms[i]);
  });
  c.join();
  c.hands = true;
  const asked: { done: () => void; t: number }[] = [],
    see: Look = {
      time: 0, upcoming: [], moving: false, steer: 0, gear: 0, handbrake: false, rain: 0, music: false,
      stickGear: 0, brakeOn: false, wipersOn: false, onWheel: { left: true, right: true }, settled: true,
    },
    start = (job: Job) => {
      const s = job.hand,
        old = acts[s];
      if (old) {
        // генератор закрывается: его finally возвращает обычные места рук. Недоделанная просьба — снова в очередь
        acts[s] = null;
        old.run.return();
        if (old.job.done) brain.queue.push(old.job);
        body.look.k = 0;
      }
      const run = act(body, s === 'right' ? R : L, job);
      acts[s] = { run, job };
      run.next();
    },
    pump = (s: Side, dt: number) => {
      const a = acts[s];
      if (!a || !a.run.next(dt).done || acts[s] !== a) return;
      finish(a.job);
      acts[s] = null;
      if (brain.current[s] === a.job) brain.finish(s);
    };
  // ---------- жизнь ----------
  const wob = [vec(), vec()],
    bounce = new Spring(11),
    lean = new Spring(5),
    twitch = [
      { t: 2, f: 1, k: 9 },
      { t: 3.4, f: 2, k: 9 },
    ],
    sillK = new Spring(3.2);
  L.own(vec(-0.735, 0.965, -0.1), L.sill);
  let time = 0,
    steer = c.now.steer,
    rubbing = 0;
  function life(dt: number) {
    const { car } = ctx,
      calm = ctx.settings.steady ? 0.4 : 1,
      breath = Math.sin(time * 1.35);
    // плечи отвечают на неровности с опозданием, локти — следом
    bounce.step(-car.heave * 1.6 * calm, dt);
    lean.step(car.lateral * -0.004 * calm, dt);
    for (let i = 0; i < 2; i++) {
      const a = arms[i],
        n = Math.sin(time * 0.37 + i * 2.1) + Math.sin(time * 0.83 + i) * 0.5,
        job = acts[a.side > 0 ? 'right' : 'left']?.job;
      wob[i].set(n * 0.003 + lean.x * a.side, breath * 0.0045 + bounce.x + n * 0.002, car.accel * 0.004 * calm + breath * 0.002);
      // хват чуть перекатывается по ободу
      if (job?.kind !== 'tap') a.tilt = damp(a.tilt, n * 0.022 + breath * 0.008 + bounce.x * 2.2, 6, dt);
      // пальцы изредка чуть перехватывают; остатки прошлого жеста гаснут
      if (job && job.pri === 0 && job.kind !== 'home') continue;
      const w = twitch[i];
      if ((w.t -= dt) < 0) {
        w.t = 2.5 + rnd() * 6;
        w.f = Math.floor(rnd() * 5);
        w.k = 0;
      }
      w.k += dt / 0.55;
      const lift = w.k < 1 ? Math.sin(w.k * Math.PI) * -0.14 : 0;
      for (let k = 0; k < 20; k++) a.extra[k] = damp(a.extra[k], k === w.f * 4 + 1 ? lift : 0, 12, dt);
    }
  }
  const name = (s: Side) => {
      const a = s === 'left' ? L : R;
      return acts[s]?.job.kind ?? (a.anchor.rim ? 'wheel' : a.anchor.id);
    },
    part: HandsPart = {
      R, L, brain, body, st, models,
      update(dt) {
        if (dt <= 0) return;
        time += dt;
        const { car } = ctx;
        // время прокрутили: руль уже в другом месте — руки там же, на ободе
        if (Math.abs(c.now.steer - steer) > 0.5) {
          for (const a of arms) if (a.anchor.rim) a.phi += (steer - c.now.steer) * a.side;
          c.prev.steer = c.now.steer;
          c.omega = 0;
        }
        steer = c.now.steer;
        see.time = time;
        see.upcoming = car.upcoming;
        see.moving = car.speed > 0.4;
        see.steer = car.steer;
        see.gear = car.gear;
        see.handbrake = car.handbrake;
        see.rain = ctx.env.rain;
        see.music = ctx.audio.beat().playing;
        see.stickGear = body.gear;
        see.brakeOn = c.now.brake > 0.5;
        see.wipersOn = body.wipers;
        see.settled = st.settled;
        see.onWheel.left = holds(L);
        see.onWheel.right = holds(R);
        brain.update(dt, see, start);
        pump('left', dt);
        pump('right', dt);
        // куда придёт руль в этом повороте
        let end = c.now.steer + c.omega * 0.45;
        for (const u of car.upcoming) if (u.kind === 'turn' && u.steer && u.in < 0.6 && c.omega * u.steer > 0 && Math.abs(u.steer) > Math.abs(end)) end = u.steer;
        st.update(dt, end);
        life(dt);
        L.rest = sillK.step(body.sill, dt);
        for (let i = 0; i < 2; i++) {
          arms[i].update(dt, wob[i]);
          models[i].apply(arms[i]);
          models[i].show(ctx.env.outside <= 0.5);
        }
        rubbing -= dt;
        if (st.rub > 0.8 && rubbing < 0) {
          rubbing = 0.28;
          ctx.audio.play('wheelRub', { pos: CABIN.wheel.at, gain: Math.min(0.6, st.rub * 0.14), rate: 0.9 + rnd() * 0.2 });
        }
        c.apply();
        for (let i = asked.length - 1; i >= 0; i--) {
          if ((asked[i].t += dt) <= PATIENCE) continue;
          brain.drop(asked[i].done);
          asked[i].done();
        }
      },
      ask(ch: Chore) {
        return new Promise<void>(ok => {
          const e = {
              t: 0,
              done: () => {
                const i = asked.indexOf(e);
                if (i >= 0) asked.splice(i, 1);
                ok();
              },
            },
            still = ctx.car.mode === 'parked' || ctx.car.mode === 'stopping',
            arg = ch === 'handbrake' ? +still : ch === 'key' ? +(c.now.key < 0.5) : ch === 'wipers' ? +!body.wipers : 0;
          if (ch === 'handbrake' && +(c.now.brake > 0.5) === arg) return ok();
          asked.push(e);
          brain.ask(ch, arg, e.done);
        });
      },
      idle(id: IdleId) {
        brain.force(id, time);
      },
      state: () => ({ left: name('left'), right: name('right'), leftOnWheel: holds(L), rightOnWheel: holds(R) }),
      attention: () => (body.look.k > 0 ? body.look : null),
    };
  ctx.hands = part;
  return part;
}
