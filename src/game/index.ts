// Ход поездки: просьбы игрока → правила; кнопки, строка ответа, выход из машины.
import type { Ctx, Part, Turn } from '../core/types';
import type { Rig } from '../core/rig';
import type { UIRoot } from '../ui';
import { createStereo } from './stereo';
export function createGame(ctx: Ctx, _rig: Rig, ui: UIRoot): Part {
  const h = ui.hooks,
    send = (c: Parameters<typeof ctx.sim.command>[0]) => {
      ctx.sim.command(c);
      ctx.events.emit('command', c);
    };
  h.turn = (to: Turn) => {
    // стоим — сначала трогаемся: выбор не должен пропасть
    if (ctx.car.mode === 'parked') send({ do: 'go' });
    send({ do: 'turn', to });
    ui.answer();
  };
  h.toggle = () => {
    send({ do: ctx.car.mode === 'drive' || ctx.car.mode === 'starting' ? 'stop' : 'go' });
    ui.answer();
  };
  const stereo = createStereo(ctx, ui);
  h.tap = (x, y) => stereo.tap(x, y);
  return {
    update() {
      stereo.update();
      ui.sync();
    },
  };
}
