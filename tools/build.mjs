// Сайт → dist/site (GitHub Pages, PWA). Автономная страница → dist/miniNightDrive.html (открывается двойным щелчком).
// --probe: «следующая версия» в dist/probe, с другим кодом и картинкой. На ней qa/offline.mjs проверяет обновление.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { bundle, html, rich, ROOT, textures } from './bundle.mjs';
const probe = process.argv.includes('--probe'),
  site = path.join(ROOT, probe ? 'dist/probe' : 'dist/site'),
  sha = b => createHash('sha1').update(b).digest('hex').slice(0, 8),
  A = path.join(ROOT, 'assets');
rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
const { js: code, css } = await bundle({ minify: true }),
  js = probe ? code + ';window.__PROBE__=1;' : code,
  put = (f, d) => writeFileSync(path.join(site, f), d);
cpSync(path.join(A, 'icons'), path.join(site, 'icons'), { recursive: true });
mkdirSync(path.join(site, 'models'));
for (const f of existsSync(path.join(A, 'models')) ? readdirSync(path.join(A, 'models')).filter(f => f.endsWith('.glb')) : [])
  put('models/' + f, gzipSync(readFileSync(path.join(A, 'models', f)), { level: 9 })); // Pages не сжимает .glb
mkdirSync(path.join(site, 'textures'));
for (const f of textures()) cpSync(path.join(A, 'textures', f), path.join(site, 'textures', f));
for (const f of rich()) {
  mkdirSync(path.dirname(path.join(site, f)), { recursive: true });
  const d = readFileSync(path.join(A, f));
  put(f, f.endsWith('.glb') ? gzipSync(d, { level: 9 }) : d);
}
// любая текстура: на ней видно, что новая версия берёт новый файл
const any = textures()[0];
if (probe && any) put('textures/' + any, Buffer.concat([readFileSync(path.join(A, 'textures', any)), Buffer.alloc(8)]));
cpSync(path.join(A, 'audio'), path.join(site, 'audio'), { recursive: true });
put('app.js', js);
put('app.css', css);
put('.nojekyll', '');
put(
  'manifest.webmanifest',
  JSON.stringify(
    {
      id: './',
      name: 'Ночная поездка',
      short_name: 'Ночная поездка',
      description: 'Машина едет по ночному городу сама: смотрите, слушайте, выбирайте, куда повернуть',
      lang: 'ru',
      start_url: './',
      scope: './',
      display: 'fullscreen',
      display_override: ['fullscreen', 'standalone'],
      orientation: 'any',
      background_color: '#0e0b14',
      theme_color: '#0e0b14',
      categories: ['games'],
      icons: [
        { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icons/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    null,
    2,
  ),
);
const list = d =>
  readdirSync(d, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? list(path.join(d, e.name)) : [path.relative(site, path.join(d, e.name)).replace(/\\/g, '/')],
  );
// отпечатки нужны странице: по ним она просит именно те файлы, с которыми собрана
const hashes = () => Object.fromEntries(list(site).filter(f => !/^(\.nojekyll|sw\.js)$/.test(f)).map(f => [f, sha(readFileSync(path.join(site, f)))])),
  stamps = Object.fromEntries(Object.entries(hashes()).filter(([f]) => /^(models|textures|audio|fonts)\//.test(f)));
put(
  'index.html',
  html({
    head: `<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icons/icon-192.png"><link rel="apple-touch-icon" href="icons/apple-touch-icon.png"><link rel="stylesheet" href="app.css?h=${sha(css)}">`,
    script: `<script>window.__STAMPS__=${JSON.stringify(stamps)}</script><script src="app.js?h=${sha(js)}"></script>`,
  }),
);
const files = list(site);
put(
  'sw.js',
  readFileSync(path.join(ROOT, 'tools/sw.js'), 'utf8').replace('__FILES__', () => JSON.stringify(hashes())),
);
if (probe) process.exit();
const mime = { glb: 'model/gltf-binary', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', mp3: 'audio/mpeg', woff2: 'font/woff2' },
  inline = Object.fromEntries(
    files
      .filter(f => /^(models|textures|audio|fonts)\//.test(f))
      .map(f => [f, `data:${mime[f.split('.').pop()]};base64,${readFileSync(path.join(site, f)).toString('base64')}`]),
  );
const safe = s => s.replace(/<\/script/gi, '<\\/script');
writeFileSync(
  path.join(ROOT, 'dist/miniNightDrive.html'),
  html({
    head: `<style>${css}</style>`,
    script: `<script>window.__ASSETS__=${JSON.stringify(inline)}</script><script>${safe(js)}</script>`,
  }),
);
const heavy = files.filter(f => f.includes('/hi/')).reduce((s, f) => s + statSync(path.join(site, f)).size, 0);
const mb = f => (statSync(f).size / 1048576).toFixed(2) + ' МБ',
  total = list(site).reduce((s, f) => s + statSync(path.join(site, f)).size, 0);
console.log(
  `сайт ${(total / 1048576).toFixed(2)} МБ, из них только для полной графики ${(heavy / 1048576).toFixed(2)} МБ (код ${mb(path.join(site, 'app.js'))}), автономная страница ${mb(path.join(ROOT, 'dist/miniNightDrive.html'))}`,
);
