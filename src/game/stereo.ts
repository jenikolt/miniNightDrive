// Магнитола: касание открывает три клавиши, выполняет их рука водителя. Звук меняется в миг, когда пальцы коснулись ручки.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { UIRoot } from '../ui';
import { CABIN } from '../core/layout';
import { btn, el } from '../ui/dom';
export function createStereo(ctx: Ctx, ui: UIRoot) {
  const { at, w, h } = CABIN.stereo,
    v = new THREE.Vector3(),
    box = el('div');
  box.id = 'radio';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Магнитола');
  let until = 0;
  const hold = () => {
      until = performance.now() + 7000;
      ui.hooks.poke();
    },
    volume = (d: number) => async () => {
      hold();
      await ctx.hands.ask('volume');
      const s = ctx.settings;
      s.music = Math.round(Math.min(1, Math.max(0, s.music + d)) * 20) / 20;
      ctx.audio.setVolume('music', s.music);
      ctx.save.set('settings', s);
    };
  box.append(
    btn('Тише', volume(-0.15), 'key wide'),
    btn('Громче', volume(0.15), 'key wide'),
    btn(
      'Другая песня',
      async () => {
        hold();
        await ctx.hands.ask('tape');
        ctx.audio.next();
      },
      'key wide',
    ),
  );
  box.hidden = true;
  document.getElementById('hud')!.append(box);
  /** Экранный прямоугольник магнитолы с запасом под палец: не меньше 56 точек. */
  const hit = (x: number, y: number) => {
    v.set(at[0], at[1], at[2]).project(ctx.eye);
    if (v.z > 1) return false;
    const cx = ((v.x + 1) / 2) * innerWidth,
      cy = ((1 - v.y) / 2) * innerHeight,
      k = innerHeight / (2 * Math.tan((ctx.eye.fov * Math.PI) / 360)) / 0.8;
    return Math.abs(x - cx) < Math.max(28, (w / 2) * k + 14) && Math.abs(y - cy) < Math.max(28, (h / 2) * k + 14);
  };
  return {
    tap(x: number, y: number) {
      if (ctx.env.outside > 0.5 || !hit(x, y)) return false;
      box.hidden = !box.hidden;
      if (!box.hidden) hold();
      return true;
    },
    update() {
      if (!box.hidden && performance.now() > until) box.hidden = true;
    },
  };
}
