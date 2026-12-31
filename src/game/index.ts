// Ход поездки: просьбы игрока → правила; кнопки, строка ответа, выход из машины.
import type { Ctx, Part, Turn } from '../core/types';
import type { Rig } from '../core/rig';
import type { UIRoot } from '../ui';
import { createStereo } from './stereo';
import { createStop } from './stop';
export function createGame(ctx: Ctx, rig: Rig, ui: UIRoot): Part {
  const h = ui.hooks,
    send = (c: Parameters<typeof ctx.sim.command>[0]) => {
      ctx.sim.command(c);
      ctx.events.emit('command', c);
    };
  const stop = createStop(ctx, rig, ui);
  h.out = () => void stop.toggle();
  h.turn = async (to: Turn) => {
    if (stop.busy) return;
    if (stop.outside) await stop.back();
    // стоим — сначала трогаемся: выбор не должен пропасть
    if (ctx.car.mode === 'parked') send({ do: 'go' });
    send({ do: 'turn', to });
    ui.answer();
  };
  h.toggle = async () => {
    if (stop.busy) return;
    if (stop.outside) await stop.back();
    send({ do: ctx.car.mode === 'drive' || ctx.car.mode === 'starting' ? 'stop' : 'go' });
    ui.answer();
  };
  const stereo = createStereo(ctx, ui);
  h.tap = (x, y) => !stop.outside && stereo.tap(x, y);
  return {
    update(dt) {
      stop.update(dt);
      stereo.update();
      ui.sync();
    },
  };
}
