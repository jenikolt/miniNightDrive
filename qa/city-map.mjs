// План города сверху картинкой: районы, планы кварталов, дома, земля, вода, мосты, характер улиц, предметы, путь машины.
// node qa/city-map.mjs [--seed=7] [--skip=0 секунд езды] [--district=river] [--r=520 полразмера в метрах] [--name=city-map] [--scale=1.6 точек на метр] [--labels]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { S, corners } from './city-audit.mjs';
const a = Object.fromEntries(
    process.argv
      .slice(2)
      .map(s => s.replace(/^--/, '').split('='))
      .map(([k, v]) => [k, v ?? '1']),
  ),
  R = Number(a.r ?? 520),
  q = Number(a.scale ?? 1.6),
  sim = S.createSim({ seed: Number(a.seed ?? 7), district: a.district }),
  way = [];
for (let i = 0; i < Number(a.skip ?? 0) * 60; i++) {
  sim.step();
  if (i % 30 === 0) way.push([sim.car.x, sim.car.z]);
}
const { x: cx, z: cz } = sim.car,
  P = (x, z) => `${((x - cx + R) * q).toFixed(1)},${((z - cz + R) * q).toFixed(1)}`,
  poly = (pts, fill, more = '') => `<polygon points="${pts.map(p => P(...p)).join(' ')}" fill="${fill}" ${more}/>`,
  GROUND = { neon: '#3b2237', lanes: '#3a3020', downtown: '#22304a', plain: '#2c2c30', river: '#1f3538', park: '#1f3a24' },
  AREA = { plaza: '#8a8577', parking: '#565b66', yard: '#5a5140', grass: '#3f7a3a', site: '#8a6a3a', water: '#1f6fb0' },
  MOOD = { dark: '#15151a', quiet: '#4a4a50', trees: '#2f5a33', shops: '#a8762a', strip: '#ff3fa0' },
  STYLE = {
    brick: '#a5553c',
    pencil: '#d977b8',
    glass: '#7fc4e8',
    concrete: '#9a9a9a',
    flats: '#c9b48a',
    tile: '#d9d2c0',
    wood: '#8a5a2c',
    shed: '#6d7f86',
    deck: '#e8e8f8',
    slab: '#c98f5a',
    deco: '#e8d06a',
  },
  DOT = {
    tree: ['#7ee06a', 1.5],
    lamp: ['#ffd98a', 1.1],
    glow: ['#fff3b0', 0.7],
    fence: ['#ddd', 0.35],
    pump: ['#ff5a3a', 3],
    booth: ['#fff', 1.4],
    board: ['#ff9ad0', 1.8],
    mark: ['#ff0000', 4],
    car: ['#b8c4ff', 1.2],
    pole: ['#888', 0.6],
  },
  low = [],
  mid = [],
  top = [];
for (const b of sim.city.blocks.values()) {
  low.push(
    poly(
      b.nodes.map(n => [n.x, n.z]),
      GROUND[b.district],
    ),
  );
  for (const p of b.areas)
    mid.push(
      poly(
        p.pts.map(e => [e.x, e.z]),
        AREA[p.kind],
      ),
      `<circle cx="${P((p.pts[0].x + p.pts[1].x) / 2, 0).split(',')[0]}" cy="${P(0, (p.pts[0].z + p.pts[1].z) / 2).split(',')[1]}" r="2" fill="#fff"/>`,
    );
  for (const h of b.houses) {
    const c = corners(h),
      lit = h.signs.length ? 'stroke="#ff2f7d" stroke-width="2.4"' : 'stroke="#000" stroke-width="0.6"';
    mid.push(poly(c, STYLE[h.style], lit));
    for (const s of h.steps) {
      const n = Math.sin(h.yaw),
        k = Math.cos(h.yaw),
        at = (u, v) => [h.x + k * u + n * v, h.z - n * u + k * v];
      mid.push(
        poly(
          [
            at(h.w / 2 - s.right, h.d / 2 - s.front),
            at(h.w / 2 - s.right, -h.d / 2 + s.back),
            at(-h.w / 2 + s.left, -h.d / 2 + s.back),
            at(-h.w / 2 + s.left, h.d / 2 - s.front),
          ],
          'none',
          'stroke="#000" stroke-width="0.8"',
        ),
      );
    }
    if (h.scene)
      top.push(
        `<text x="${P(h.x, h.z).split(',')[0]}" y="${P(h.x, h.z).split(',')[1]}" font-size="11" fill="#000">${h.scene[0].toUpperCase()}</text>`,
      );
    if (a.labels)
      top.push(`<text x="${P(h.x, h.z).split(',')[0]}" y="${P(h.x, h.z).split(',')[1]}" font-size="7" fill="#000">${h.floors}</text>`);
  }
  for (const p of b.props) {
    const d = DOT[p.kind];
    if (d) top.push(`<circle cx="${P(p.x, p.z).split(',')[0]}" cy="${P(p.x, p.z).split(',')[1]}" r="${d[1] * q}" fill="${d[0]}"/>`);
  }
  const c = P(
    b.nodes.reduce((s, n) => s + n.x / 4, 0),
    b.nodes.reduce((s, n) => s + n.z / 4, 0),
  ).split(',');
  top.push(
    `<text x="${c[0]}" y="${c[1]}" font-size="${7 * q}" text-anchor="middle" fill="#fff" stroke="#000" stroke-width="0.4">${b.plan}</text>`,
  );
}
const line = [];
for (const s of sim.city.streets.values()) {
  const pts = Array.from({ length: 13 }, (_, i) => S.streetAt(s, i / 12))
    .map(p => P(p.x, p.z))
    .join(' ');
  if (s.bridge) line.push(`<polyline points="${pts}" fill="none" stroke="#fff" stroke-width="${(s.road + 2 * s.walk) * q}"/>`);
  line.push(`<polyline points="${pts}" fill="none" stroke="${MOOD[s.mood]}" stroke-width="${s.road * q}"/>`);
  line.push(
    `<polyline points="${pts}" fill="none" stroke="${['#ffb066', '#9affc0', '#e8f0ff'][s.lamp]}" stroke-width="1" stroke-dasharray="3 6"/>`,
  );
}
const size = Math.round(2 * R * q),
  svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="100%" height="100%" fill="#000"/>${low.join('')}${line.join('')}${mid.join('')}${top.join('')}
  <polyline points="${way.map(p => P(...p)).join(' ')}" fill="none" stroke="#ff0" stroke-width="2"/><circle cx="${R * q}" cy="${R * q}" r="6" fill="#ff0"/></svg>`,
  file = path.join(fileURLToPath(new URL('shots', import.meta.url)), `${a.name ?? 'city-map'}.png`);
await sharp(Buffer.from(svg)).png().toFile(file);
console.log(file, 'кварталов', sim.city.blocks.size);
