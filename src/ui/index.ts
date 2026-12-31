import type { Ctx, FilmId, Settings, TapeId, Turn, UI } from '../core/types';
import type { InputHooks } from '../core/input';
import { canInstall, controlsHelp, install, onInstallChange } from './help';
import { btn, el } from './dom';
declare const __CREDITS__: string;
export interface Panel {
  close(): void;
}
export interface UIRoot extends UI {
  started: boolean;
  loading(k: number): void;
  ready(): void;
  /** foot — кнопки под прокруткой: всегда на виду. */
  panel(o: { title: string; body: HTMLElement; wide?: boolean; foot?: HTMLElement; onClose?: () => void }): Panel;
  /** Затемнение на смену места. */
  fade(on: boolean, sec?: number): Promise<void>;
  /** Показать строку ответа на просьбу игрока; text — свои слова вместо состояния машины. */
  answer(text?: string): void;
  /** Раз в кадр: кнопки и строка по состоянию машины. Меняет страницу, только если что-то изменилось. */
  sync(): void;
  hooks: InputHooks;
}
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const LOAD = ['Греем мотор', 'Протираем стёкла', 'Зажигаем вывески', 'Мочим асфальт', 'Ставим кассету'],
  WISH: Record<Turn, string> = {
    left: 'Повернём налево',
    right: 'Повернём направо',
    straight: 'Едем прямо',
    back: 'Развернёмся',
  },
  /** Сколько секунд кнопки видны без касаний. */
  SHOW = 6;
export function createUI(ctx: Ctx): UIRoot {
  const stack: Panel[] = [],
    touch = matchMedia('(pointer: coarse)').matches,
    body = document.body,
    S = ctx.settings;
  body.classList.toggle('touch', touch);
  let shownAt = 0,
    answerAt = -1e9,
    said = '',
    lastText = '',
    lastKey = '',
    wake: any = null;
  const nop = () => {};
  const put = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    S[k] = v;
    ctx.save.set('settings', S);
    ctx.events.emit('settings', S);
  };
  const ui: UIRoot = {
    started: false,
    get panelOpen() {
      return stack.length > 0;
    },
    hooks: {
      free: () => ui.started && !stack.length,
      turn: nop,
      toggle: nop,
      out: nop,
      tap: () => false,
      menu: () => (stack.length ? stack[stack.length - 1].close() : openMenu()),
      poke() {
        shownAt = performance.now();
        body.classList.remove('quiet');
      },
    },
    loading(k) {
      ($('loadbar').firstElementChild as HTMLElement).style.transform = `scaleX(${k})`;
      $('loadtext').textContent = LOAD[Math.min(LOAD.length - 1, Math.floor(k * LOAD.length))];
    },
    ready() {
      body.classList.add('ready');
      if (!touch) $('go').focus({ preventScroll: true });
    },
    toast(text, ms = 3400) {
      const d = el('div', '', text);
      $('toasts').replaceChildren(d);
      setTimeout(() => d.remove(), ms);
    },
    panel(o) {
      const wrap = el('div', 'wrap'),
        root = el('div', 'panel' + (o.wide ? ' wide' : '')),
        head = el('header'),
        x = btn('', () => p.close(), 'key'),
        inner = el('div', 'inner'),
        back = document.activeElement as HTMLElement | null;
      x.setAttribute('aria-label', 'Закрыть');
      x.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
      head.append(el('h2', '', o.title), x);
      inner.append(o.body);
      root.append(head, inner);
      if (o.foot) {
        o.foot.classList.add('foot');
        root.append(o.foot);
      }
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-label', o.title);
      wrap.append(root);
      $('panels').append(wrap);
      const p: Panel = {
        close() {
          const i = stack.indexOf(p);
          if (i < 0) return;
          stack.splice(i, 1);
          wrap.remove();
          if (!touch && back?.isConnected) back.focus({ preventScroll: true });
          o.onClose?.();
        },
      };
      wrap.onclick = e => {
        if (e.target === wrap) p.close();
      };
      stack.push(p);
      if (!touch) x.focus({ preventScroll: true });
      return p;
    },
    fade(on, sec = 0.7) {
      const f = $('fade');
      if (ctx.qa) sec = 0;
      f.style.transition = `opacity ${sec}s`;
      f.getBoundingClientRect();
      f.style.opacity = on ? '1' : '0';
      return new Promise(ok => setTimeout(ok, sec * 1000));
    },
    answer(text = '') {
      said = text;
      answerAt = performance.now();
      ui.hooks.poke();
    },
    sync() {
      if (!ui.started) return;
      const now = performance.now(),
        c = ctx.car;
      if (now - shownAt > SHOW * 1000 && (c.mode !== 'parked' || ctx.env.outside > 0.5) && !stack.length) body.classList.add('quiet');
      const text =
        said && now - answerAt < 3500
          ? said
          : c.mode === 'stopping'
          ? 'Ищем, где встать'
          : c.mode === 'parked'
            ? now - answerAt < 5000
              ? 'Стоим. Можно посидеть или выйти'
              : ''
            : c.wish
              ? WISH[c.wish] + (c.wish === c.next && c.nextIn < 400 ? ` через ${Math.max(10, Math.round(c.nextIn / 10) * 10)} м` : ', как только будет можно')
              : now - answerAt < 2500 && c.mode === 'drive'
                ? 'Едем дальше'
                : '';
      if (text !== lastText) {
        if (text) $('answer').textContent = text;
        $('answer').classList.toggle('on', !!text);
        lastText = text;
      }
      const out = ctx.env.outside > 0.5,
        key = c.mode + c.wish + out;
      if (key !== lastKey) {
        lastKey = key;
        const run = c.mode === 'drive' || c.mode === 'starting';
        $('bStop').textContent = run ? 'Остановиться' : c.mode === 'stopping' ? 'Ехать дальше' : 'Поехали';
        $('bOut').hidden = c.mode !== 'parked';
        $('bMusic').hidden = out;
        $('bOut').textContent = out ? 'Сесть в машину' : 'Выйти';
        for (const b of document.querySelectorAll<HTMLElement>('[data-turn]')) b.setAttribute('aria-pressed', String(b.dataset.turn === c.wish));
      }
    },
  };
  function openMenu() {
    if (stack.length || !ui.started) return;
    const b = el('div', 'menu');
    const range = (label: string, k: 'volume' | 'music' | 'city' | 'filmK', on?: (v: number) => void) => {
      const l = el('label', '', label),
        i = document.createElement('input');
      Object.assign(i, { type: 'range', min: '0', max: '1', step: '0.05', value: String(S[k]) });
      i.oninput = () => {
        put(k, +i.value);
        on?.(+i.value);
      };
      l.append(i);
      b.append(l);
    };
    const pick = (label: string, list: [string, string][], v: string, on: (v: string) => void) => {
      const l = el('label', '', label),
        s = document.createElement('select');
      for (const [id, n] of list) s.append(new Option(n, id, false, id === v));
      s.onchange = () => on(s.value);
      l.append(s);
      b.append(l);
    };
    const check = (label: string, note: string, k: 'calm' | 'steady') => {
      const l = el('label', 'check'),
        t = el('span', '', label),
        i = document.createElement('input');
      t.append(el('small', '', note));
      i.type = 'checkbox';
      i.checked = S[k];
      i.onchange = () => put(k, i.checked);
      l.append(t, i);
      b.append(l);
    };
    range('Громкость', 'volume', v => ctx.audio.setVolume('all', v));
    range('Музыка', 'music', v => ctx.audio.setVolume('music', v));
    range('Город и дождь', 'city', v => ctx.audio.setVolume('city', v));
    pick('Кассета', [['evening', 'Вечерняя'], ['', 'Без музыки']], S.tape ?? '', v => {
      put('tape', (v || null) as TapeId | null);
      ctx.audio.tape(S.tape);
    });
    pick('Картинка', [['vhs', 'Видеокассета'], ['film', 'Киноплёнка'], ['clean', 'Чистая']], S.film, v => put('film', v as FilmId));
    range('Сила плёнки', 'filmK');
    check('Меньше вспышек', 'Без срывов плёнки и мигания вывесок', 'calm');
    check('Меньше качки', 'Почти без крена и наклонов головы', 'steady');
    pick(
      'Графика',
      [['0', 'Для телефона: простая'], ['1', 'Для телефона: обычная'], ['2', 'Для компьютера: обычная'], ['3', 'Для компьютера: полная']],
      String(ctx.quality.level),
      v => {
        put('gfx', +v as Settings['gfx']);
        ui.toast('Графика сменится, когда начнёте новую поездку');
      },
    );
    const row = el('div', 'row'),
      p = ui.panel({ title: 'Меню', body: b });
    row.append(btn('Ехать дальше', () => p.close(), 'key play'), btn('Управление', () => controlsHelp(ui), 'key wide'));
    row.append(btn('Новая поездка', () => location.reload(), 'key wide'));
    if (canInstall()) row.append(btn('На домашний экран', () => install(ui), 'key wide'));
    row.append(
      btn(
        'Авторы звуков и шрифтов',
        () => {
          const c = el('div', 'credits');
          c.innerHTML = __CREDITS__ || '<p>Список появится вместе со звуками.</p>';
          ui.panel({ title: 'Авторы', body: c, wide: true });
        },
        'key wide',
      ),
    );
    b.append(row);
  }
  // экран телефона не гаснет, пока игра открыта
  const stay = async () => {
    if (!ui.started || document.hidden || wake) return;
    try {
      wake = await (navigator as any).wakeLock?.request('screen');
      wake?.addEventListener('release', () => (wake = null));
    } catch {
      /* не везде есть */
    }
  };
  document.addEventListener('visibilitychange', stay);
  const start = () => {
    if (ui.started) return;
    ui.started = true;
    ctx.audio.setVolume('all', S.volume);
    ctx.audio.setVolume('music', S.music);
    ctx.audio.setVolume('city', S.city);
    ctx.audio.tape(S.tape);
    body.classList.add('play');
    $('intro').classList.add('off');
    ui.hooks.poke();
    void stay();
  };
  $('go').onclick = () => {
    ctx.audio.unlock(); // iOS: звук открывается только внутри касания
    if (touch && !ctx.save.get('seenHelp', false) && !ctx.qa) {
      ctx.save.set('seenHelp', true);
      controlsHelp(ui, start);
    } else start();
  };
  $('how').onclick = () => controlsHelp(ui);
  $('bMenu').onclick = openMenu;
  $('bStop').onclick = () => ui.hooks.toggle();
  $('bOut').onclick = () => ui.hooks.out();
  for (const b of document.querySelectorAll<HTMLElement>('[data-turn]')) b.onclick = () => ui.hooks.turn(b.dataset.turn as Turn);
  for (const n of ['focusin', 'pointerdown']) $('hud').addEventListener(n, () => ui.hooks.poke());
  const offer = () => ($('install').hidden = !canInstall());
  onInstallChange(offer);
  offer();
  ctx.events.on('song', e => ($('song').textContent = e.title));
  return ui;
}
