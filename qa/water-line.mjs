// Рисунок воды по времени: полоса шипения 1,5–8 кГц, по полсекунды, дБ. node qa/water-line.mjs файл.wav …
import { readFileSync } from 'node:fs';
import { hp, loud, lp } from '../tools/audio/dsp.mjs';
for (const f of process.argv.slice(2)) {
  const b = readFileSync(f), n = (b.length - 44) >> 2, m = new Float32Array(n);
  for (let i = 0; i < n; i++) m[i] = (b.readInt16LE(44 + i * 4) + b.readInt16LE(46 + i * 4)) / 65536;
  const x = lp(hp(m, 1500), 8000), h = 22050, v = [];
  for (let i = h * 2; i + h <= n; i += h) v.push(loud(x.subarray(i, i + h), true));
  const s = [...v].sort((p, q) => p - q), q = k => s[Math.floor(k * (s.length - 1))].toFixed(1);
  console.log(`${f.split('/').pop().padEnd(28)} тихо ${q(0.1)}  обычно ${q(0.5)}  громко ${q(0.9)}  размах ${(q(0.9) - q(0.1)).toFixed(1)}\n   ${v.map(y => ' ▁▂▃▄▅▆▇█'[Math.max(0, Math.min(8, Math.round((y + 50) / 2.5)))]).join('')}`);
}
