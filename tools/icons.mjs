// Иконки из одного SVG: ночная дорога в лобовом стекле.
import sharp from 'sharp';
import path from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';
import { ROOT } from './bundle.mjs';
const out = path.join(ROOT, 'assets/icons'),
  svg = readFileSync(path.join(out, 'icon.svg'), 'utf8'),
  art = pad => svg.replace('<g id="art">', `<g transform="translate(256 256) scale(${pad}) translate(-256 -256)">`);
mkdirSync(out, { recursive: true });
await Promise.all(
  [
    ['icon-192', 192, 1],
    ['icon-512', 512, 1],
    ['icon-maskable', 512, 0.8],
    ['apple-touch-icon', 180, 0.96],
  ].map(([n, s, p]) =>
    sharp(Buffer.from(art(p)), { density: 200 })
      .resize(s, s)
      .flatten({ background: '#0e0b14' })
      .png({ palette: true, quality: 92 })
      .toFile(path.join(out, n + '.png')),
  ),
);
console.log('иконки готовы');
