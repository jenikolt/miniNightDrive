// Подсказка по управлению и установка на домашний экран (iOS — через «Поделиться», остальные — системное окно).
import { btn, el } from './dom';
import type { UIRoot } from './index';
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  standalone = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as any).standalone === true;
let deferred: any = null;
const watchers = new Set<() => void>();
export const onInstallChange = (f: () => void) => watchers.add(f);
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferred = e;
  watchers.forEach(f => f());
});
addEventListener('appinstalled', () => {
  deferred = null;
  watchers.forEach(f => f());
});
export const canInstall = () => /^https?:$/.test(location.protocol) && !standalone() && (ios || !!deferred);
export function install(ui: UIRoot) {
  if (deferred) return void deferred.prompt();
  const b = el('div', 'help');
  b.innerHTML = `<ol><li>Откройте страницу в Safari.</li><li>Нажмите «Поделиться».</li><li>Выберите «На экран „Домой“» и подтвердите.</li></ol>
    <p>Игра откроется на весь экран и будет работать без сети.</p>`;
  ui.panel({ title: 'На домашний экран', body: b });
}
const ROWS: [string, string, string][] = [
  ['Повернуть', 'Смахните влево или вправо. Машина повернёт на ближайшем перекрёстке, где это можно.', 'Клавиши ← и → или A и D. Машина повернёт на ближайшем перекрёстке, где это можно.'],
  ['Передумать', 'Смахните вверх: машина поедет прямо.', '↑ или W: машина поедет прямо.'],
  ['Развернуться', 'Смахните вниз.', '↓ или S.'],
  ['Остановиться и ехать дальше', 'Кнопка внизу. Коснитесь экрана, если кнопки погасли.', 'Пробел или кнопка внизу. Двиньте мышью, если кнопки погасли.'],
  ['Выйти из машины', 'Остановитесь: внизу появится кнопка «Выйти».', 'Остановитесь и нажмите E или кнопку внизу.'],
  ['Музыка', 'Кнопка с нотой внизу или сама магнитола в машине.', 'Кнопка с нотой внизу или сама магнитола в машине.'],
  ['Оглядеться', 'Ведите двумя пальцами.', 'Ведите мышью с нажатой кнопкой.'],
];
export function controlsHelp(ui: UIRoot, then?: () => void) {
  const touch = document.body.classList.contains('touch'),
    b = el('div', 'help'),
    list = el('dl');
  for (const [n, t, m] of ROWS) list.append(el('dt', '', n), el('dd', '', touch ? t : m));
  b.append(el('p', '', 'Машина едет сама, поэтому делать ничего не обязательно.'), list);
  if (ios) b.append(el('p', '', 'Нет звука? Выключите беззвучный режим на iPhone.'));
  const foot = then && el('div'),
    p = ui.panel({ title: 'Управление', body: b, foot, onClose: then });
  foot?.append(btn('Поехали', () => p.close(), 'key play'));
}
