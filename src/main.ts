import './ui/fonts.css';
import './ui/style.css';
import { boot } from './core/app';
const started = boot(document.getElementById('scene') as HTMLCanvasElement).catch(e => {
  console.error(e);
  const n = document.getElementById('loadtext');
  if (n) n.textContent = 'Не удалось запустить графику. Нужен браузер с WebGL 2.';
});
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !new URLSearchParams(location.search).has('qa'))
  addEventListener('load', () => {
    const sw = navigator.serviceWorker,
      // файлы полной графики кладём в кэш, только если они нужны этой странице: телефон их не качает.
      // воркер бывает готов раньше игры, поэтому ждём обоих
      more = async () => {
        await started;
        if ((window as any).__drive?.ctx.quality.rich) sw.controller?.postMessage('hi');
      };
    sw.addEventListener('controllerchange', more);
    sw.register('sw.js')
      .then(() => sw.ready)
      .then(more)
      .catch(() => {});
  });
