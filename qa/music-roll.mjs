// Ноты песни картинкой: node qa/music-roll.mjs --song=1..3 [--seed=1] [--bars=0-60]  → qa/shots/music-roll-*.png
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { album, core, ROOT } from '../tools/music/core.mjs';
const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d,
  [a, b = a] = arg('song', '1').split('..').map(Number),
  m = await core(),
  songs = album(m, b, +arg('seed', 1)),
  [b0, b1] = arg('bars', '0-200').split('-').map(Number);
mkdirSync(path.join(ROOT, 'qa/shots'), { recursive: true });
const COL = { lead: '#ff4d8d', bell: '#ffb020', keys: '#5aa0ff', pad: '#35506e', guitar: '#4dc48a', bass: '#c78bff', drums: '#888' },
  NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
for (let i = a; i <= b; i++) {
  const t = songs[i - 1],
    per = 16,
    X = 6.2,
    H = 4.4,
    top = 92,
    lo = 26,
    rowH = (top - lo) * H + 90,
    bars = t.sections.filter(s => s.bar + s.bars > b0 && s.bar < b1),
    from = bars[0].bar,
    to = Math.min(b1, bars.at(-1).bar + bars.at(-1).bars),
    rows = Math.ceil((to - from) / per);
  let s = '';
  for (let r = 0; r < rows; r++) {
    const y0 = r * rowH + 30,
      y = k => y0 + (top - k) * H;
    for (let k = lo; k <= top; k++) if (k % 12 === t.key) s += `<rect x="0" y="${y(k)}" width="${per * 16 * X}" height="${H}" fill="#1d2430"/>`;
    for (let q = 0; q <= per * 4; q++) s += `<rect x="${q * 4 * X}" y="${y0}" width="1" height="${rowH - 60}" fill="${q % 4 ? '#1a1f28' : '#39424f'}"/>`;
    for (let q = 0; q < per; q++) {
      const bar = from + r * per + q,
        sec = t.sections.find(x => bar >= x.bar && bar < x.bar + x.bars);
      if (!sec || bar >= to) continue;
      const c = [0, 1].map(h => sec.chords[(bar - sec.bar) * 2 + h].name);
      s += `<text x="${q * 16 * X + 3}" y="${y0 - 4}" fill="#9fb0c4" font-size="12">${c[0]}${c[1] !== c[0] ? ' ' + c[1] : ''}</text>`;
      if (bar === sec.bar) s += `<text x="${q * 16 * X + 3}" y="${y0 - 18}" fill="#fff" font-size="13" font-weight="700">${sec.id} ${sec.lift ? '+' + sec.lift : ''}</text>`;
    }
    const s0 = (from + r * per) * 16;
    for (const track of ['pad', 'keys', 'guitar', 'bass', 'bell', 'lead', 'drums'])
      for (const n of t.notes) {
        if (n.track !== track || n.at < s0 || n.at >= s0 + per * 16 || n.at >= to * 16 || n.at < from * 16) continue;
        const x = (n.at - s0) * X;
        if (track === 'drums') {
          const row = { 36: 0, 38: 1, 37: 1, 39: 1.3 }[n.key] ?? (n.key === 42 || n.key === 46 ? 2 : 3);
          s += `<rect x="${x}" y="${y0 + rowH - 88 + row * 7}" width="3.5" height="5" fill="${['#f66', '#fd6', '#789', '#5b8'][row | 0]}" opacity="${0.35 + n.vel * 0.65}"/>`;
        } else if (n.inst !== 'scratch' && n.inst !== 'ghost') s += `<rect x="${x}" y="${y(n.key)}" width="${Math.max(3, n.len * X - 1)}" height="${H + (track === 'lead' ? 1 : 0)}" fill="${n.pass ? '#fff' : COL[track]}" opacity="${track === 'pad' ? 0.6 : 0.4 + n.vel * 0.6}"/>`;
      }
  }
  const f = path.join(ROOT, `qa/shots/music-roll-${String(i).padStart(2, '0')}.png`);
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${per * 16 * X}" height="${rows * rowH}" font-family="Arial"><rect width="100%" height="100%" fill="#10141b"/>${s}</svg>`)).png().toFile(f);
  console.log(f, t.title, NAMES[t.key], t.plan.mode, t.bpm, t.plan.groove.id, 'lead', t.plan.lead);
}
