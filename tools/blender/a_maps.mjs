// Карты кожи из запечённых PNG (qa/tmp/model/<имя>_n.png, _ao.png) в webp: node tools/blender/a_maps.mjs skin [hi]
import sharp from 'sharp';
import { mkdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const [stem = 'skin', hi] = process.argv.slice(2),
  root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  out = path.join(root, 'assets/textures', hi ? 'hi' : '');
mkdirSync(out, { recursive: true });
for (const [k, o] of [['n', { quality: 90, nearLossless: true }], ['ao', { quality: 78 }]]) {
  const f = path.join(out, `skin_${k}.webp`);
  await sharp(path.join(root, `qa/tmp/model/${stem}_${k}.png`)).webp({ ...o, effort: 6 }).toFile(f);
  console.log(f, Math.round(statSync(f).size / 1024) + ' КБ');
}
