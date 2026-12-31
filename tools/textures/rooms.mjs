// Атласы интерьеров 4×2 из картинок генератора (tools/textures/src): витрины shops, комнаты rooms. node tools/textures/rooms.mjs
// Клетки shops: пластинки, книги, одежда, техника / магазинчик, бар, гостиница, кофейня.
import sharp from 'sharp';
import { existsSync, mkdirSync } from 'node:fs';
const S = 'tools/textures/src/',
  O = 'assets/textures/';
mkdirSync(O + 'hi', { recursive: true });
/** list: [файл, столбцов, строк, столбец, строка] */
async function atlas(name, list, cell) {
  const parts = await Promise.all(
    list.map(async ([f, C, R, c, r], i) => {
      const { width: w, height: h } = await sharp(S + f).metadata(),
        cw = w / C,
        ch = h / R,
        m = Math.round(cw * 0.018);
      return {
        input: await sharp(S + f).extract({ left: Math.round(c * cw) + m, top: Math.round(r * ch) + m, width: Math.floor(cw) - 2 * m, height: Math.floor(ch) - 2 * m }).resize(cell, cell, { fit: 'fill' }).toBuffer(),
        left: (i % 4) * cell,
        top: Math.floor(i / 4) * cell,
      };
    }),
  );
  const big = await sharp({ create: { width: cell * 4, height: cell * 2, channels: 3, background: '#000' } }).composite(parts).png().toBuffer();
  await sharp(big).webp({ quality: 80 }).toFile(`${O}hi/${name}.webp`);
  await sharp(big).resize(cell * 2, cell).webp({ quality: 74 }).toFile(`${O}${name}.webp`);
}
const four = f => [0, 1, 2, 3].map(i => [f, 2, 2, i % 2, i >> 1]);
if (existsSync(S + 'shops-a.webp')) await atlas('shops', [...four('shops-a.webp'), ...four('shops-b.webp')], 512);
if (existsSync(S + 'rooms.webp')) await atlas('rooms', Array.from({ length: 8 }, (_, i) => ['rooms.webp', 4, 2, i % 4, i >> 2]), 384);
