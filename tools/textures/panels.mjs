// Щиток приборов и шкала магнитолы: SVG → WebP. node tools/textures/panels.mjs
// Щиток 318×106 мм (раскладка — tools/blender/a_42_panels.py): тахометр x −98, обороты 0..7; спидометр x +98, 0..180 км/ч; 
// топливо y +22, температура y −22. Стрелка: 0 — вверх, + против часовой. Большие ±130°, малые ±50°.
import sharp from 'sharp';
const rad = a => (a * Math.PI) / 180,
  pt = (x, y, r, a) => [x + Math.sin(rad(a)) * r, y - Math.cos(rad(a)) * r],
  F = `font-family="Bahnschrift, 'DIN Alternate', 'Arial Narrow', Arial, sans-serif"`,
  W = 318,
  H = 106,
  out = [];
const tick = (x, y, a, r0, r1, w, c = '#fff') => {
  const [p, q] = pt(x, y, r0, a),
    [s, t] = pt(x, y, r1, a);
  out.push(`<line x1="${p}" y1="${q}" x2="${s}" y2="${t}" stroke="${c}" stroke-width="${w}"/>`);
};
const text = (x, y, s, z, c = '#fff', o = 1, extra = '') => out.push(`<text x="${x}" y="${y}" font-size="${z}" fill="${c}" fill-opacity="${o}" text-anchor="middle" ${F} ${extra}>${s}</text>`);
const arc = (x, y, r, a, b, w, c, o = 1) => {
  const [p, q] = pt(x, y, r, a),
    [s, t] = pt(x, y, r, b);
  out.push(`<path d="M${p} ${q}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${s} ${t}" fill="none" stroke="${c}" stroke-width="${w}" stroke-opacity="${o}"/>`);
};
const cy = H / 2,
  T = W / 2 - 98,
  S = W / 2 + 98,
  M = W / 2;
for (const x of [T, S]) out.push(`<circle cx="${x}" cy="${cy}" r="43.5" fill="url(#g)"/>`);
for (const y of [cy - 22, cy + 22]) out.push(`<circle cx="${M}" cy="${y}" r="20.5" fill="url(#g)"/>`);
for (let i = 0; i <= 35; i++) tick(T, cy, -130 + (i * 260) / 35, i % 5 ? 37.6 : 35, 40.6, i % 5 ? 0.45 : 1.05, i >= 30 ? '#ff3a1c' : '#fff');
for (let i = 0; i <= 7; i++) {
  const [x, y] = pt(T, cy, 28.8, -130 + (i * 260) / 7);
  text(x, y + 2.9, i, 8.2, i >= 6 ? '#ff4a26' : '#fff');
}
arc(T, cy, 41.6, 130 - 260 / 7, 130, 1.5, '#ff3018');
text(T, cy - 11, '×1000', 4, '#fff', 0.75);
text(T, cy - 6.6, 'r/min', 3.4, '#fff', 0.6);
for (let i = 0; i <= 36; i++) tick(S, cy, -130 + (i * 260) / 36, i % 4 ? 37.8 : 35, 40.6, i % 4 ? 0.42 : 1.0);
for (let i = 0; i <= 9; i++) {
  const [x, y] = pt(S, cy, 28.2, -130 + (i * 260) / 9);
  text(x, y + 2.6, i * 20, 7.1);
}
text(S, cy - 10, 'km/h', 4.2, '#fff', 0.75);
out.push(`<rect x="${S - 11}" y="${cy + 14}" width="22" height="6" rx="0.8" fill="#000" stroke="#fff" stroke-opacity="0.35" stroke-width="0.3"/>`);
text(S, cy + 18.7, '0 8 4 1 9 2', 4.6, '#fff', 0.85, 'xml:space="preserve"');
for (const [y, a, b, n] of [[cy - 22, 'E', 'F', 'FUEL'], [cy + 22, 'C', 'H', 'TEMP']]) {
  for (let i = 0; i <= 8; i++) tick(M, y, -50 + i * 12.5, i % 4 ? 16 : 14.4, 18.2, i % 4 ? 0.4 : 0.9, (n === 'FUEL' && i === 0) || (n === 'TEMP' && i === 8) ? '#ff3a1c' : '#fff');
  const p = pt(M, y, 12.4, -58),
    q = pt(M, y, 12.4, 58);
  text(p[0], p[1] + 2, a, 4.6);
  text(q[0], q[1] + 2, b, 4.6);
  text(M, y + 11, n, 3.1, '#fff', 0.6);
}
const svg = (w, h, W, H, body) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${W} ${H}"><defs>
<radialGradient id="g"><stop offset="0" stop-color="#1c140c"/><stop offset="0.7" stop-color="#120d08"/><stop offset="1" stop-color="#2a1d10"/></radialGradient>
<linearGradient id="s" x1="0" x2="1"><stop offset="0" stop-color="#5a6a30"/><stop offset="0.5" stop-color="#8c9a4a"/><stop offset="1" stop-color="#5a6a30"/></linearGradient></defs>
<rect width="100%" height="100%" fill="#050505"/>${body.join('')}</svg>`);
const save = (b, f) => sharp(b).webp({ quality: 92, smartSubsample: true }).toFile(`assets/textures/${f}.webp`);
await save(svg(1272, 424, W, H, out), 'dials');
// шкала 104×12.4 мм: сверху FM, снизу AM
const sc = [`<rect width="104" height="12.4" fill="url(#s)" fill-opacity="0.5"/>`],
  st = (x, y, s, z, a = 'middle') => sc.push(`<text x="${x}" y="${y}" font-size="${z}" fill="#fff" text-anchor="${a}" ${F}>${s}</text>`);
st(2, 4.6, 'FM', 3.1, 'start');
st(102, 4.6, 'MHz', 2.6, 'end');
st(2, 10.9, 'AM', 3.1, 'start');
st(102, 10.9, 'kHz', 2.6, 'end');
[76, 78, 80, 82, 84, 86, 88, 90].forEach((n, i) => st(14 + i * 10.6, 4.7, n, 3.5));
[53, 60, 70, 80, 100, 120, 140, 160].forEach((n, i) => st(14 + i * 10.6, 11, n, 3.2));
for (let i = 0; i <= 74; i++) sc.push(`<rect x="${14 + i - 0.09}" y="5.6" width="0.18" height="${i % 5 ? 1.0 : 1.8}" fill="#fff"/>`);
await save(svg(1040, 124, 104, 12.4, sc), 'stereo');
console.log('dials.webp, stereo.webp');
