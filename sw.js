// Работа без сети и обновление. Списки файлов с отпечатками содержимого подставляет сборка.
// Страница берётся сначала из сети, поэтому новая версия видна при первом же заходе. Остальное лежит в кэше под ключом
// «путь?h=отпечаток»: новый код не получит старую модель, а при обновлении скачивается только изменившееся.
// Файлы полной графики (hi/) телефон не скачивает: их докладывает сама страница сообщением «hi».
const HASH = {"app.css":"40c07458","app.js":"d8e78eef","audio/cabin.mp3":"2674486f","audio/city.mp3":"65ff3452","audio/clips.json":"c284ffb7","audio/far.mp3":"a34dfd62","audio/motor.mp3":"1b3f8df7","audio/place.mp3":"a14340f7","audio/road.mp3":"01fc56b6","audio/SOURCES-MUSIC.md":"126b2b2d","audio/SOURCES.md":"263f364b","icons/apple-touch-icon.png":"842205cd","icons/icon-192.png":"ab24ba61","icons/icon-512.png":"590477a8","icons/icon-maskable.png":"242d5b23","icons/icon.svg":"525d6d2d","index.html":"3ebfecda","manifest.webmanifest":"4fd8250e","models/cabin.glb":"ca6e475c","models/city.glb":"c9065cc0","models/hands.glb":"8bad1cff","models/hi/cabin.glb":"afd7bd1e","models/hi/city.glb":"1553a011","models/hi/hands.glb":"a1a9222d","textures/dials.webp":"84b7ef6f","textures/hi/rooms.webp":"aa57f1a8","textures/hi/rooms_b.webp":"40496347","textures/hi/rooms_d.webp":"eea8e407","textures/hi/shops.webp":"909bb471","textures/hi/shops_b.webp":"b8e6b9a8","textures/hi/shops_d.webp":"1843b625","textures/hi/signs.webp":"635281b4","textures/hi/skin_ao.webp":"6ae19017","textures/hi/skin_n.webp":"e04658ff","textures/rooms.webp":"c5f876c0","textures/rooms_b.webp":"ae9ce2b1","textures/rooms_d.webp":"e6be0e89","textures/shops.webp":"bc1774c7","textures/shops_b.webp":"d9026c80","textures/shops_d.webp":"fd9da21d","textures/signs.webp":"cb199ce2","textures/signs_cabin.webp":"de2edb2b","textures/skin_ao.webp":"b05bc472","textures/skin_n.webp":"536c79c5","textures/stereo.webp":"05218f4b"}, STORE = 'nightdrive-files', WAIT = 3000;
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
