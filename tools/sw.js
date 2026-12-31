// Работа без сети и обновление. Списки файлов с отпечатками содержимого подставляет сборка.
// Страница берётся сначала из сети, поэтому новая версия видна при первом же заходе. Остальное лежит в кэше под ключом
// «путь?h=отпечаток»: новый код не получит старую модель, а при обновлении скачивается только изменившееся.
// Файлы полной графики (hi/) телефон не скачивает: их докладывает сама страница сообщением «hi».
const HASH = __FILES__, STORE = 'nightdrive-files', WAIT = 3000;
const key = f => new URL(`${f}?h=${HASH[f]}`, registration.scope).href, rich = f => f.includes('/hi/');
async function fill(c, list) {
  // по четыре сразу: телефон не захлёбывается
  await Promise.all([0, 1, 2, 3].map(async n => {
    for (let i = n; i < list.length; i += 4) {
      const k = key(list[i]);
      if (await c.match(k)) continue;
      const r = await fetch(k);
      if (!r.ok) throw new Error(list[i] + ' ' + r.status);
      await c.put(k, r);
    }
  }));
}
self.addEventListener('install', e => e.waitUntil(caches.open(STORE).then(c => fill(c, Object.keys(HASH).filter(f => !rich(f)))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  const c = await caches.open(STORE), live = new Set(Object.keys(HASH).map(key));
  for (const r of await c.keys()) if (!live.has(r.url)) await c.delete(r);
  await self.clients.claim();
})()));
self.addEventListener('message', e => {
  if (e.data === 'hi') e.waitUntil(caches.open(STORE).then(c => fill(c, Object.keys(HASH).filter(rich))).catch(() => {}));
});
async function page(url) {
  const net = fetch(url, { cache: 'no-cache' }).then(r => (r.ok ? r : null), () => null),
    fresh = await Promise.race([net, new Promise(ok => setTimeout(ok, WAIT, null))]);
  return fresh ?? (await (await caches.open(STORE)).match(key('index.html'))) ?? (await net) ?? Response.error();
}
async function file(e, f) {
  const c = await caches.open(STORE), k = key(f), hit = await c.match(k);
  if (hit) return hit;
  const r = await fetch(k);
  // кэш переполнен — не беда, файл уже у игры
  if (r.ok) e.waitUntil(c.put(k, r.clone()).catch(() => {}));
  return r;
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !u.href.startsWith(registration.scope)) return;
  if (e.request.mode === 'navigate') return e.respondWith(page(u.href));
  const f = decodeURIComponent(u.href.slice(registration.scope.length).split(/[?#]/)[0]), h = u.searchParams.get('h');
  // чужой отпечаток: страница новее или старше этого файла, пусть решает сеть
  if (HASH[f] && (!h || h === HASH[f])) e.respondWith(file(e, f));
});
