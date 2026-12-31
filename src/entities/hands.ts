import type { Ctx, Part } from '../core/types';
import { Arm, MID } from './arm';
import { controls } from './controls';
import { HandModel, readSkeleton } from './hand-model';
import { vec } from './maths';
import { Skeleton } from './skeleton';
import { Steering } from './steering';
import { WheelGrip } from './wheel-grip';
export function createHands(ctx: Ctx): Part {
  const c = controls(ctx),
    { skel, capsules } = readSkeleton(ctx),
    grip = new WheelGrip(skel),
    skelL = new Skeleton(skel.joints),
    R = new Arm(1, skel, grip, c),
    L = new Arm(-1, skelL, grip, c),
    st = new Steering(c, R, L, () => true),
    mr = new HandModel(ctx, 1, capsules, MID),
    ml = new HandModel(ctx, -1, capsules, MID),
    w = vec();
  skelL.skin = skel.skin;
  skelL.palm = skel.palm;
  ctx.cabin.add(mr.root, ml.root);
  c.hands = true;
  return {
    update(dt) {
      const turn = ctx.car.upcoming.find(u => u.kind === 'turn' && u.in < 1);
      st.update(dt, turn?.steer ?? c.now.steer + c.omega * 0.5);
      for (const [a, m] of [[R, mr], [L, ml]] as const) {
        a.update(dt, w);
        m.apply(a);
      }
      c.apply();
    },
  };
}
