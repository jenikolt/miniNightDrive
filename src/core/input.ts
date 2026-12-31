// Мышь, касания, клавиши. Один палец — смахнуть, выбрать поворот; два — оглядеться. Мышь — оглядеться.
import type { Turn } from '../sim/schema';
import type { Rig } from './rig';
export interface InputHooks {
  free(): boolean;
  turn(t: Turn): void;
  /** Ехать или остановиться. */
  toggle(): void;
  /** Короткое касание: точка экрана. true — предмет взял его себе. */
  tap(x: number, y: number): boolean;
  /** Выйти из машины или сесть обратно. */
  out(): void;
  menu(): void;
  /** Любое касание: показать кнопки. */
  poke(): void;
}
const KEYS: Record<string, Turn> = {
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
    ArrowUp: 'straight',
    KeyW: 'straight',
    ArrowDown: 'back',
    KeyS: 'back',
  },
  SWIPE = 42;
export function bindInput(el: HTMLElement, rig: Rig, on: InputHooks) {
  const touches = new Map<number, { x: number; y: number }>();
  let one: { id: number; x0: number; y0: number; t0: number; mouse: boolean; done: boolean; dist: number } | null = null;
  const turnHead = (dx: number, dy: number) => {
    const k = 1.35 / innerHeight;
    rig.look(-dx * k, dy * k);
  };
  el.addEventListener('pointerdown', e => {
    on.poke();
    if (!on.free()) return;
    el.setPointerCapture?.(e.pointerId);
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    one =
      touches.size === 1
        ? { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), mouse: e.pointerType === 'mouse', done: false, dist: 0 }
        : null; // второй палец отменяет жест без действия
  });
  el.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') {
      rig.lean.x = (e.clientX / innerWidth) * 2 - 1;
      rig.lean.y = 1 - (e.clientY / innerHeight) * 2;
      on.poke();
    }
    const q = touches.get(e.pointerId);
    if (!q || !on.free()) return;
    const dx = e.clientX - q.x,
      dy = e.clientY - q.y;
    q.x = e.clientX;
    q.y = e.clientY;
    if (touches.size > 1) return turnHead(dx / touches.size, dy / touches.size);
    if (!one || one.id !== e.pointerId) return;
    one.dist += Math.hypot(dx, dy);
    if (one.mouse) return turnHead(dx, dy);
    const X = e.clientX - one.x0,
      Y = e.clientY - one.y0;
    if (one.done || Math.max(Math.abs(X), Math.abs(Y)) < SWIPE || performance.now() - one.t0 > 700) return;
    one.done = true;
    on.turn(Math.abs(X) > Math.abs(Y) ? (X < 0 ? 'left' : 'right') : Y < 0 ? 'straight' : 'back');
  });
  const end = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    if (one?.id !== e.pointerId) return;
    if (e.type === 'pointerup' && !one.done && one.dist < 12 && performance.now() - one.t0 < 500 && on.free()) on.tap(e.clientX, e.clientY);
    one = null;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('contextmenu', e => e.preventDefault());
  for (const n of ['touchstart', 'touchmove', 'gesturestart', 'dblclick']) el.addEventListener(n, e => e.preventDefault(), { passive: false });
  addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement)?.matches?.('input,select')) return;
    if (e.code === 'Escape' || e.code === 'KeyM') return on.menu();
    if (!on.free()) return;
    on.poke();
    const t = KEYS[e.code];
    if (t) {
      e.preventDefault();
      on.turn(t);
    } else if (e.code === 'Space') {
      e.preventDefault();
      (document.activeElement as HTMLElement)?.blur?.();
      on.toggle();
    } else if (e.code === 'KeyE') on.out();
  });
  addEventListener('blur', () => {
    touches.clear();
    one = null;
  });
}
