// Готовая сборка: сервис-воркер, запуск без сети, выход новой версии, что качает телефон, автономный файл, экран авторов.
// Сначала node tools/build.mjs.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import path from 'node:path';
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { serve } from '../tools/serve.mjs';
import { ROOT } from '../tools/bundle.mjs';
const s = await serve(),
  url = `http://127.0.0.1:${s.address().port}/`,
  b = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
  });
let bad = 0;
const check = (n, ok, x = '') => (console.log(ok ? '✓' : '✗', n, x), ok || bad++),
  ready = p => p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 45000 });
/** Ждём сами: waitForFunction не дожидается ответа асинхронного условия и проходит сразу. */
async function until(p, what, f, arg) {
  for (let i = 0; i < 150; i++) {
    if (await p.evaluate(f, arg)) return;
    await p.waitForTimeout(200);
  }
  throw new Error('не дождались: ' + what);
}
const settled = p =>
  until(p, 'воркер запущен', async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated');
/** Все файлы полной графики лежат в кэше. */
const hiCached = p =>
  until(p, 'файлы полной графики в кэше', async () => {
    const want = Object.keys(window.__STAMPS__).filter(f => f.includes('/hi/')),
      have = (await (await caches.open('nightdrive-files')).keys()).map(r => r.url);
    return want.length > 0 && want.every(f => have.some(u => u.endsWith(f + '?h=' + window.__STAMPS__[f])));
  });
/** Игрок был в старой версии, на том же адресе вышла новая. */
async function update() {
  const PIC = 'textures/poster.webp',
    built = promisify(execFile)(process.execPath, [path.join(ROOT, 'tools/build.mjs'), '--probe']),
    from = {},
    s = await serve(0, from),
    home = `http://127.0.0.1:${s.address().port}/?quality=1`,
    c = await b.newContext(),
    visit = async () => {
      const p = await c.newPage(),
        t = Date.now();
      await p.goto(home);
      const wait = Date.now() - t;
      await ready(p);
      const got = await p.evaluate(async f => {
        const r = await fetch(`${f}?h=${window.__STAMPS__[f]}`);
        return { code: !!window.__PROBE__, pic: (await r.arrayBuffer()).byteLength };
      }, PIC);
      return { p, wait, ...got };
    };
  try {
    const a = await visit();
    await settled(a.p);
    await a.p.close();
    await built;
    from.dir = path.join(ROOT, 'dist/probe');
    const n = await visit(),
      fresh = v => v.code && v.pic === a.pic + 8;
    check('новая версия видна при первом заходе: код и картинка', !a.code && fresh(n), `картинка ${a.pic} → ${n.pic}`);
    await until(
      n.p,
      'в кэше только новая версия',
      async f => {
        const k = (await (await caches.open('nightdrive-files')).keys()).map(r => r.url).filter(u => u.includes(f));
        return k.length === 1 && k[0].endsWith(window.__STAMPS__[f]);
      },
      PIC,
    );
    await n.p.close();
    from.hang = true;
    const h = await visit();
    check('сеть зависла: игра из кэша, ждать не дольше трёх секунд', fresh(h) && h.wait < 4500, `страница через ${h.wait} мс`);
    await h.p.close();
    s.close();
    s.closeAllConnections();
    check('после обновления игра идёт без сети', fresh(await visit()));
  } finally {
    s.close();
    s.closeAllConnections();
    await c.close();
  }
}
/** Игрок остался с самой первой версией: её воркер отдаёт страницу из своего кэша раньше сети. */
async function updateFirst() {
  const dir = path.join(ROOT, 'qa/tmp/first'),
    site = path.join(ROOT, 'dist/site'),
    from = { dir };
  await rm(dir, { recursive: true, force: true });
  await cp(site, dir, { recursive: true, filter: f => !f.includes('hi') || !/[\\/]hi([\\/]|$)/.test(f) });
  const page = await readFile(path.join(site, 'index.html'), 'utf8');
  await writeFile(path.join(dir, 'index.html'), page.replace('<head>', '<head><script>window.__FIRST__ = 1</script>'));
  await writeFile(path.join(dir, 'sw.js'), await readFile(path.join(ROOT, 'qa/sw-first.js'), 'utf8'));
  const s = await serve(0, from),
    home = `http://127.0.0.1:${s.address().port}/?quality=1`,
    c = await b.newContext();
  try {
    const p = await c.newPage();
    await p.goto(home);
    await ready(p);
    await settled(p);
    await p.close();
    from.dir = site;
    const q = await c.newPage();
    await q.goto(home);
    const was = await q.evaluate(() => !!window.__FIRST__);
    let now = true;
    for (let i = 0; i < 100 && now; i++) {
      await q.waitForTimeout(200);
      now = await q.evaluate(() => !!window.__FIRST__).catch(() => true);
    }
    check('с первой версии: новая открывается сама за первый заход', was && !now, `старый воркер отдал старую страницу: ${was}`);
    await ready(q);
    const note = await q
      .waitForFunction(
        () => {
          // текст должен быть на виду, а не просто в разметке
          const e = document.getElementById('news'),
            r = e?.getBoundingClientRect();
          return !!r && document.elementFromPoint(r.left + 20, r.top + r.height / 2) === e && e.textContent;
        },
        null,
        { timeout: 6000 },
      )
      .then(h => h.jsonValue(), () => '');
    await q.screenshot({ path: path.join(ROOT, 'qa/shots/offline-updated.png') });
    check('с первой версии: игра объясняет, что обновилась', /обновилась/.test(note), note);
    let loads = 0;
    q.on('load', () => loads++);
    await q.waitForTimeout(2500);
    check('с первой версии: страница обновляется один раз', !loads);
  } finally {
    s.close();
    s.closeAllConnections();
    await c.close();
  }
}
const updated = update().catch(e => check('обновление', false, e.message.slice(0, 300)));
try {
  const c = await b.newContext(),
    p = await c.newPage();
  await p.goto(url);
  await ready(p);
  await settled(p);
  await hiCached(p);
  await p.close();
  // первый вход с телефона: подсказка по жестам открывается поверх заставки, закрывается касанием, игра начинается
  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ]) {
    const t = await (await b.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true })).newPage();
    let bytes = 0,
      heavy = 0;
    t.on('response', async r => {
      const n = +((await r.allHeaders().catch(() => ({})))['content-length'] ?? 0) || (await r.body().catch(() => '')).length;
      bytes += n;
      if (r.url().includes('/hi/')) heavy++;
    });
    await t.goto(url);
    await ready(t);
    await settled(t);
    check('телефон не качает файлы полной графики', !heavy, `запросов hi: ${heavy}, скачано ${(bytes / 1048576).toFixed(1)} МБ`);
    await t.locator('#go').tap({ timeout: 5000 });
    const tap = await t
      .locator('.help .btn')
      .tap({ timeout: 5000 })
      .then(
        () => '',
        () => 'кнопка подсказки не нажимается',
      );
    check(`первый вход с телефона ${width}×${height}`, !tap && (await t.evaluate(() => document.body.classList.contains('play'))), tap);
    await t.context().close();
  }
  s.close();
  s.closeAllConnections();
  const q = await c.newPage(),
    err = [];
  q.on('pageerror', e => err.push(e.message));
  q.on('console', m => /недоступ|не собрался/.test(m.text()) && err.push(m.text()));
  await q.goto(url);
  await ready(q);
  const audio = await q.evaluate(async () => (await fetch('icons/icon-192.png')).ok);
  check('без сети игра запускается, файлы в кэше', audio && !err.length, err.join('; '));
  // сеть пропала раньше, чем докачалась полная графика: вместо подробных текстур обычные, а не белые стены
  const half = await c.newPage(),
    gone = [];
  await half.goto(url);
  await half.evaluate(async () => {
    const k = await caches.open('nightdrive-files');
    for (const r of await k.keys()) if (r.url.includes('/hi/')) await k.delete(r);
  });
  // и обычный кэш браузера: иначе он подставит те же файлы
  await (await c.newCDPSession(half)).send('Network.clearBrowserCache');
  half.on('console', m => /Текстура недоступна/.test(m.text()) && gone.push(m.text()));
  await half.goto(url);
  await ready(half);
  check('без сети и без подробных файлов текстуры на месте', !gone.length, gone.slice(0, 3).join('; '));
  await half.close();
  await q.locator('#go').click();
  await q.keyboard.press('KeyM');
  await q.locator('.menu .btn', { hasText: 'Авторы' }).click();
  const t = await q.locator('.credits').textContent();
  check('экран авторов', t.length > 200, t.length + ' знаков');
  const f = await (await b.newContext()).newPage(),
    e2 = [];
  f.on('pageerror', e => e2.push(e.message));
  f.on('console', m => /недоступ|не собрался/.test(m.text()) && e2.push(m.text()));
  await f.goto(pathToFileURL(path.join(ROOT, 'dist/miniHanabiMaker.html')).href);
  await ready(f);
  check('автономный файл открывается с диска', !e2.length, e2.join('; '));
  await updated;
  await updateFirst().catch(e => check('с первой версии', false, e.message.slice(0, 300)));
} catch (e) {
  check('сбой', false, e.message.slice(0, 300));
} finally {
  await b.close();
  s.close();
}
process.exitCode = bad ? 1 : 0;
