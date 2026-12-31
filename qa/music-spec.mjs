// Спектр песни картинкой: node qa/music-spec.mjs --song=1 [--from=60 --sec=20] [--dir=qa/tmp/music]  → qa/shots/music-spec-NN.png (снизу вверх 30 Гц … 10 кГц по октавам)
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import sharp from 'sharp';
import { fft } from '../tools/music/dsp.mjs';
import { ROOT } from '../tools/music/core.mjs';
const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d,
  dir = arg('dir', 'qa/tmp/music'),
  SR = 22050,
  W = 1500,
  H = 420,
  N = 4096,
  C = [[0, 0, 0], [40, 10, 80], [150, 30, 110], [240, 90, 60], [255, 200, 90], [255, 255, 240]];
for (const id of arg('song', '1').split(',')) {
  const nn = id.padStart(2, '0'),
    b = execFileSync('ffmpeg', ['-v', 'error', '-ss', arg('from', '0'), ...(arg('sec') ? ['-t', arg('sec')] : []), '-i', path.join(dir, nn + '.mp3'), '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }),
    d = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)),
    px = Buffer.alloc(W * H * 3),
    win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  for (let x = 0; x < W; x++) {
    const re = new Float64Array(N),
      im = new Float64Array(N),
      s = Math.floor((x / W) * (d.length - N));
    for (let i = 0; i < N; i++) re[i] = (d[s + i] ?? 0) * win[i];
    fft(re, im);
    for (let y = 0; y < H; y++) {
      const f = 30 * (10000 / 30) ** (1 - y / H),
        k = Math.max(1, Math.min(N / 2 - 2, (f * N) / SR)),
        q = k | 0,
        p = Math.hypot(re[q], im[q]) * (1 - k + q) + Math.hypot(re[q + 1], im[q + 1]) * (k - q),
        // верх чуть поднят, чтобы его было видно
        v = Math.max(0, Math.min(0.999, (20 * Math.log10(p + 1e-6) + 22 + 3 * Math.log2(f / 200)) / 70)) * 5,
        c = v | 0;
      for (let j = 0; j < 3; j++) px[(y * W + x) * 3 + j] = C[c][j] + (C[c + 1][j] - C[c][j]) * (v - c);
    }
  }
  const f = path.join(ROOT, `qa/shots/music-spec-${nn}.png`);
  await sharp(px, { raw: { width: W, height: H, channels: 3 } }).png().toFile(f);
  console.log(f);
}
