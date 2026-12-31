import type { Ctx, Part } from '../core/types';
import { Sound } from './sound';
export function createAudio(ctx: Ctx): Part {
  const s = new Sound(ctx);
  ctx.audio = s;
  return s;
}
