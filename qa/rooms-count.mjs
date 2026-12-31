// Доля каждой комнаты среди проёмов первых этажей впереди до 50 м и повторы у соседних домов: node qa/rooms-count.mjs. Выбор комнаты повторяет src/art/glsl/shop.ts.
import { S } from './city-audit.mjs';
const fr = x => x - Math.floor(x), h23 = (x, y) => { let v = [fr(x * .1031), fr(y * .103), fr(x * .0973)]; const d = v[0] * (v[1] + 33.33) + v[1] * (v[0] + 33.33) + v[2] * (v[2] + 33.33); v = v.map(e => e + d); return [fr((v[0] + v[1]) * v[2]), fr((v[0] + v[2]) * v[1]), fr((v[1] + v[2]) * v[0])]; };
const T = ['records', 'books', 'clothes', 'tv', 'cafe', 'laundry', 'barber', 'flowers', 'ramen', 'garage', 'arcade', 'fish'], O = ['lobby', 'desks', 'bank', 'marble', 'travel', 'model', 'lift'];
const B = ['shop', 'konbini', 'bar', 'office', 'lobby', 'house', 'garage', 'hotel', 'blank'], memo = new Map();
const rooms = h => { if (memo.has(h)) return memo.get(h); const s = h.seed % 997, W = h.w - .5, k = B.indexOf(h.base), a = h23(s * .017, s * .0031 + 4), out = [], H = Math.max(2.4, h.h0 - .55);
  const [ox, unit] = k === 0 ? [.7, 3.2 + 1.3 * a[1]] : k === 1 ? [.3, 4.4] : k === 3 ? [.7, 4.6] : k === 4 ? [W * .52, 6] : k === 7 ? [1.2, 4.4] : [W * .42 + .5, 9], n = Math.max(1, Math.floor((W - ox) / unit + .35));
  for (let b = 0; b < n; b++) { const hb = h23(b * 3.7 + s * .37, s * .11 + 1.7); let id, dark = false;
    if (k === 0) { if (hb[2] < .16) continue; id = T[(Math.floor(a[0] * 11.99) + b * 5) % 12]; dark = hb[2] < .34; } else if (k === 1) id = 'konbini'; else if (k === 2) { if (a[0] < .35) continue; id = a[2] < .5 ? 'bar' : 'ramen'; } else if (k === 7) id = 'hotel'; else { id = O[(Math.floor(a[0] * 6.99) + b * 3) % 7]; dark = a[1] < .42 || hb[2] < .17; }
    out.push([id, dark]); } memo.set(h, out); return out; };
const c = {}, L = {}; let all = 0, lit = 0, off = 0, offD = 0, pair = 0, same = 0, houses = {};
for (let k = 0; k < 10; k++) { const sim = S.createSim({ seed: 70001 + k * 997 });
  for (let t = 0; t < 900; t++) { for (let i = 0; i < 120; i++) sim.step(); const q = sim.car, near = [];
    for (const b of sim.city.blocks.values()) for (const h of b.houses) { const dx = h.x - q.x, dz = h.z - q.z; if (Math.hypot(dx, dz) > 50 || -Math.sin(q.yaw) * dx - Math.cos(q.yaw) * dz < 0 || !['shop', 'konbini', 'bar', 'hotel', 'lobby', 'office'].includes(h.base)) continue; near.push(h); houses[h.base] = (houses[h.base] ?? 0) + 1;
      for (const [id, d] of rooms(h)) { all++; c[id] = (c[id] ?? 0) + 1; if (!d) { lit++; L[id] = (L[id] ?? 0) + 1; } if (O.includes(id)) { off++; offD += d; } } }
    for (let i = 0; i < near.length; i++) for (let j = 0; j < i; j++) if (Math.abs(near[i].yaw - near[j].yaw) < .01 && Math.hypot(near[i].x - near[j].x, near[i].z - near[j].z) < (near[i].w + near[j].w) / 2 + 3) { pair++; const A = rooms(near[i]).filter(e => !e[1]).map(e => e[0]); if (rooms(near[j]).some(e => !e[1] && A.includes(e[0]))) same++; } } }
const pct = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / n * 100).toFixed(1)}`).join(', ');
console.log('все проёмы, %:', pct(c, all)); console.log('освещённые, %:', pct(L, lit)); console.log('погашено контор', (offD / off * 100).toFixed(0) + '%', '; соседние дома с одной освещённой комнатой', (same / pair * 100).toFixed(1) + '%'); console.log('дома', JSON.stringify(houses));
process.exit(0);
