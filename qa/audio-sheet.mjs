// Лист картинок «волна + спектр»: звук глазами, раз ушами нельзя.
// node qa/audio-sheet.mjs --out=qa/shots/audio-x.png [--cols=4] [--sec=2] файлы…       — любые записи
// node qa/audio-sheet.mjs --out=qa/shots/audio-x.png --clips=spark,flame               — готовые звуки игры
import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { SR, decode, peak } from '../tools/audio/dsp.mjs';
const W = 380,
  HW = 44,
  HS = 150,
  LO = 40,
  HI = 16000;
/** БПФ на месте, длина — степень двойки. */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) (([re[i], re[j]] = [re[j], re[i]]), ([im[i], im[j]] = [im[j], im[i]]));
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(a * k),
        s = Math.sin(a * k);
      for (let i = k; i < n; i += len) {
        const j = i + len / 2,
          x = re[j] * c - im[j] * s,
          y = re[j] * s + im[j] * c;
        re[j] = re[i] - x;
        im[j] = im[i] - y;
        re[i] += x;
        im[i] += y;
      }
    }
  }
}
/** Плитка: сверху волна, ниже спектр (частоты по октавам, 70 дБ), сетка 100 Гц / 1 кГц / 10 кГц. */
function tile(d, sec) {
  const H = HW + HS,
    px = Buffer.alloc(W * H * 3),
    len = Math.max(1, sec ? sec * SR : d.length),
    top = peak(d) || 1,
    n = 1024,
    set = (x, y, r, g, b) => px.set([r, g, b], (y * W + x) * 3),
    cols = [];
  let max = 1e-9;
  for (let x = 0; x < W; x++) {
    const a = Math.floor((x / W) * len),
      z = Math.floor(((x + 1) / W) * len);
    let lo = 0,
      hi = 0;
    for (let i = a; i < z; i++) ((lo = Math.min(lo, d[i] ?? 0)), (hi = Math.max(hi, d[i] ?? 0)));
    for (let y = Math.round((HW / 2) * (1 - hi / top)); y <= Math.min(HW - 1, Math.round((HW / 2) * (1 - lo / top))); y++)
      set(x, y, 150, 220, 255);
    const re = new Float64Array(n),
      im = new Float64Array(n),
      c = (a + z) >> 1;
    for (let i = 0; i < n; i++) re[i] = (d[c + i - n / 2] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    fft(re, im);
    const col = new Float64Array(HS);
    for (let y = 0; y < HS; y++) {
      const f0 = LO * (HI / LO) ** ((HS - 1 - y) / HS),
        f1 = LO * (HI / LO) ** ((HS - y) / HS),
        b0 = (f0 * n) / SR,
        b1 = Math.max(b0 + 1, (f1 * n) / SR);
      let e = 0;
      for (let b = Math.floor(b0); b < b1; b++) e = Math.max(e, re[b] ** 2 + im[b] ** 2);
      col[y] = e;
      max = Math.max(max, e);
    }
    cols.push(col);
  }
  cols.forEach((col, x) => {
    for (let y = 0; y < HS; y++) {
      const k = Math.max(0, 1 + (10 * Math.log10(col[y] / max + 1e-12)) / 70),
        grid = [100, 1000, 10000].some(f => Math.round(HS - 1 - (HS * Math.log(f / LO)) / Math.log(HI / LO)) === y) ? 45 : 0;
      set(
        x,
        y + HW,
        Math.min(255, 330 * k ** 1.3 + grid),
        Math.min(255, 300 * Math.max(0, k - 0.35) ** 1.2 + grid),
        Math.min(255, 120 * Math.sin(k * 3.1) + grid),
      );
    }
  });
  return { input: px, raw: { width: W, height: H, channels: 3 } };
}
const arg = Object.fromEntries(
    process.argv
      .slice(2)
      .filter(s => s.startsWith('--'))
      .map(s => s.slice(2).split('=')),
  ),
  list = [];
if (arg.clips) {
  const root = path.join(import.meta.dirname, '../assets/audio'),
    { clips } = JSON.parse(readFileSync(path.join(root, 'clips.json'), 'utf8')),
    raw = {};
  for (const n of arg.clips === 'all' ? Object.keys(clips) : arg.clips.split(','))
    clips[n].takes.forEach(([at, len], i) => {
      const p = clips[n].pack,
        d = (raw[p] ??= decode(path.join(root, p + '.mp3')));
      list.push([`${n} ${i + 1}`, d.slice(Math.round(at * SR), Math.round((at + len) * SR))]);
    });
} else
  for (const f of process.argv.slice(2).filter(s => !s.startsWith('--'))) list.push([path.basename(f).replace(/\.\w+$/, ''), decode(f)]);
const C = +(arg.cols ?? 4),
  rows = Math.ceil(list.length / C),
  esc = s => s.replace(/[&<>]/g, '');
await sharp({ create: { width: C * (W + 6), height: rows * (HW + HS + 6), channels: 3, background: '#445' } })
  .composite(
    list.flatMap(([name, d], i) => {
      const left = (i % C) * (W + 6),
        top = ((i / C) | 0) * (HW + HS + 6),
        text = `${esc(name)} · ${(d.length / SR).toFixed(2)} с · пик ${peak(d).toFixed(2)}`;
      return [
        { ...tile(d, +(arg.sec ?? 0)), left, top },
        {
          input: Buffer.from(
            `<svg width="${W}" height="18"><text x="3" y="13" font-family="Arial" font-size="13" fill="#ff6" stroke="#000" stroke-width="3" paint-order="stroke">${text}</text></svg>`,
          ),
          left,
          top,
        },
      ];
    }),
  )
  .png()
  .toFile(arg.out);
