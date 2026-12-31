// Слой вывесок: короб, круг и бумажный фонарик — по одному вызову отрисовки на форму.
import * as THREE from 'three';
import palette from '../art/palette.json';
import type { Block, House, SignSpec } from '../sim/schema';
import type { Ctx } from '../core/types';
import { Pool } from '../core/pool';
import { SIGNS, signNamed, signRow, type SignText } from './signs';
import { chance, onHouse, place, PropPool, type LampBook } from './kit';
import type { Chunks } from './chunks';
/** Плоский короб 1×1×1: лица ±z читаются с обеих сторон, бока берут тёмный край надписи. */
export function boxGeo(sides = true) {
  const p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    ix: number[] = [],
    e = 0.006,
    face = (c: number[][], nn: number[], t: number[][]) => {
      const o = p.length / 3;
      c.forEach((v, i) => (p.push(...v), n.push(...nn), uv.push(...t[i])));
      ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
    },
    full = [[0, 0], [1, 0], [1, 1], [0, 1]],
    h = 0.5;
  face([[-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]], [0, 0, 1], full);
  face([[h, -h, -h], [-h, -h, -h], [-h, h, -h], [h, h, -h]], [0, 0, -1], full);
  if (!sides) return geo(p, n, uv, ix);
  const l = [[e, 0], [e, 0], [e, 1], [e, 1]],
    b = [[0, e], [1, e], [1, e], [0, e]];
  face([[h, -h, h], [h, -h, -h], [h, h, -h], [h, h, h]], [1, 0, 0], l);
  face([[-h, -h, -h], [-h, -h, h], [-h, h, h], [-h, h, -h]], [-1, 0, 0], l);
  face([[-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h]], [0, -1, 0], b);
  return geo(p, n, uv, ix);
}
function geo(p: number[], n: number[], uv: number[], ix: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  return g;
}
/** Круглый короб: два лица и обод. */
function discGeo(k: number) {
  const p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    ix: number[] = [],
    R = 0.485; // край круга в клетке атласа чуть внутри
  for (const s of [1, -1]) {
    const o = p.length / 3;
    p.push(0, 0, s / 2);
    n.push(0, 0, s);
    uv.push(0.5, 0.5);
    for (let i = 0; i <= k; i++) {
      const a = (i / k) * Math.PI * 2,
        x = Math.cos(a),
        y = Math.sin(a);
      p.push((x * s) / 2, y / 2, s / 2);
      n.push(0, 0, s);
      uv.push(0.5 + x * R, 0.5 + y * R);
      if (i < k) ix.push(o, o + 1 + i, o + 2 + i);
    }
  }
  const o = p.length / 3;
  for (let i = 0; i <= k; i++) {
    const a = (i / k) * Math.PI * 2,
      x = Math.cos(a),
      y = Math.sin(a);
    p.push(x / 2, y / 2, 0.5, x / 2, y / 2, -0.5);
    n.push(x, y, 0, x, y, 0);
    uv.push(0.5 + x * R, 0.5 + y * R, 0.5 + x * R, 0.5 + y * R);
    if (i < k) ix.push(o + i * 2, o + i * 2 + 1, o + i * 2 + 3, o + i * 2, o + i * 2 + 3, o + i * 2 + 2);
  }
  return geo(p, n, uv, ix);
}
/** Бумажный фонарик 1×1×1: бочонок из двух половин, надпись на каждой; чёрные кольца нарисованы. k — граней на половину. */
function lanternGeo(k: number, rows: number) {
  const p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    ix: number[] = [];
  for (const half of [0, 1]) {
    const o = p.length / 3;
    for (let j = 0; j <= rows; j++) {
      const v = j / rows,
        r = 0.5 * Math.min(1, 0.55 + 0.6 * Math.pow(Math.sin(Math.PI * Math.min(0.98, Math.max(0.02, v))), 0.6));
      for (let i = 0; i <= k; i++) {
        const a = (i / k - 0.5 + half) * Math.PI,
          x = Math.sin(a),
          z = Math.cos(a);
        p.push(x * r, v - 0.5, z * r);
        n.push(x, (v - 0.5) * 0.9, z);
        uv.push(i / k, v);
      }
    }
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < k; i++) {
        const q = o + j * (k + 1) + i;
        ix.push(q, q + 1, q + k + 2, q, q + k + 2, q + k + 1);
      }
  }
  return geo(p, n, uv, ix);
}
const lin = (h: string) => new THREE.Color(h).toArray(),
  MAIN = palette.neon.map(c => lin(c[0])),
  SECOND = palette.neon.map(c => lin(c[1])),
  /** Узел sign модели konbiniFront; витрина утоплена в дом на 1.12 м и растянута на (w − 0.6) / 7 (src/world/houses.ts). */
  KON = { y: 2.89, z: 1.075 - 1.12, w: 6.8, h: 0.44 };
export class SignLayer {
  private box: Pool;
  private boxLo: Pool;
  /** Только телефон: дальние щиты без отражения, там они мельче точки. */
  private boxFar: Pool | null = null;
  private disc: Pool;
  private lantern: Pool;
  private arm: PropPool;
  private spot = { x: 0, z: 0 };
  /** Улица дома с лавками или яркая полоса. */
  private lively = false;
  constructor(
    private ctx: Ctx,
    private lamps: LampBook,
    private chunks: Chunks,
  ) {
    const mat = ctx.mats.get('sign'),
      attrs = { aUv: 4, aGlow: 4 },
      low = ctx.quality.level < 2;
    // вдали бока короба не видны: только два лица
    const cut = low ? 40 : 130;
    this.box = new Pool(boxGeo(), mat, { max: 20000, attrs, range: cut });
    this.boxLo = new Pool(boxGeo(false), mat, { max: 20000, attrs, from: cut + 1e-3, range: low ? 130 : Infinity });
    if (low) {
      this.boxFar = new Pool(boxGeo(false), mat, { max: 20000, attrs, from: 130 + 1e-3, range: 300 });
      this.boxFar.mesh.name = 'decor:sign:boxFar';
      this.boxFar.mesh.userData.noMirror = true;
      ctx.scene.add(this.boxFar.mesh);
    }
    this.disc = new Pool(discGeo(low ? 8 : 24), mat, { max: 1600, attrs, range: low ? 200 : 260 });
    this.lantern = new Pool(lanternGeo(low ? 4 : 7, low ? 4 : 6), mat, { max: 2600, attrs, range: low ? 130 : 180 });
    this.arm = new PropPool(ctx, 'signArm', { max: low ? 1 : 24000, range: 70, flat: true, box: ['signFrame', 0.06, 0.06, 0.3] });
    for (const [n, p] of [['box', this.box], ['boxLo', this.boxLo], ['disc', this.disc], ['lantern', this.lantern]] as const) {
      p.mesh.name = 'decor:sign:' + n;
      ctx.scene.add(p.mesh);
    }
  }
  get pools(): Pool[] {
    return [this.box, this.boxLo, ...(this.boxFar ? [this.boxFar] : []), this.disc, this.lantern, ...this.arm.pools];
  }
  *build(b: Block): Generator<void, void, void> {
    for (const h of b.houses) {
      if (!h.signs.length) continue;
      const key = this.chunks.of(b.key, h.x, h.z);
      onHouse(h, 0, 1, this.spot);
      const { mood } = b.streets[this.chunks.near(b.key, this.spot.x, this.spot.z).k];
      this.lively = mood === 'shops' || mood === 'strip';
      for (let i = 0; i < h.signs.length; i++) this.one(b, key, h, h.signs[i], i);
      yield;
    }
  }
  private one(b: Block, key: string, h: House, s: SignSpec, i: number) {
    const { ctx, spot } = this,
      t = signRow(s),
      seed = chance(h.seed, 31 + i * 7),
      hue = t.hue >= 0 ? t.hue : s.hue % 8,
      blink = Math.max(s.blink, t.blink);
    // лавка ночью закрыта: щит погашен, живые места горят. На тихой улице вывеска одна — она горит, и ярче
    const day = !t.bases.some(k => k === 'bar' || k === 'konbini' || k === 'hotel' || k === 'garage' || k === 'blank'),
      off = day && this.lively && chance(h.seed, 71 + i) < (b.district === 'neon' ? 0.1 : 0.25);
    let k = (off ? 0.06 : (this.lively ? 0.85 : 1.05) + 0.3 * seed) * (b.district === 'lanes' ? 0.85 : 1);
    // торцевая висит на кронштейне 0.3 м, у домов с лоджиями — за лоджией
    const out = h.style === 'flats' ? 1.2 : 0.32;
    // вписать надпись в отведённое место, не искажая букв больше чем на десятую
    let H = s.h,
      W = H * t.aspect;
    if (W > s.w * 1.1) {
      W = s.w * 1.1;
      H = Math.min(s.h, (W / t.aspect) * 1.1);
    }
    if (t.shape === 'round') {
      W = H = Math.min(1.5, Math.max(s.w * 1.15, 0.7), s.h);
      if (s.kind === 'blade') onHouse(h, s.at, W / 2 + out, spot);
      else onHouse(h, s.at, 0.32, spot);
      const yaw = h.yaw + (s.kind === 'blade' ? Math.PI / 2 : 0);
      this.disc.add(key, place(ctx, spot.x, s.y, spot.z, yaw, W, H, 0.2), ...t.uv, hue, k, blink, seed);
      this.glow(key, t, hue, k, s.y, W, H, yaw);
      this.arms(key, h, s.at, s.y, 0.12);
      return;
    }
    if (s.kind === 'lantern') {
      const w = Math.min(s.w, s.h * 0.85);
      onHouse(h, s.at, w / 2 + 0.22, spot);
      // надписи смотрят вдоль улицы, навстречу едущим
      this.lantern.add(key, place(ctx, spot.x, s.y, spot.z, h.yaw + Math.PI / 2 + (seed - 0.5) * 0.5, w, s.h, w), ...t.uv, hue, k * (t.glow[1] > 0.3 ? 0.42 : 0.75), 0, seed);
      this.glow(key, t, hue, k, s.y, 0.2, 0.25, h.yaw);
      return;
    }
    if (s.kind === 'blade') {
      onHouse(h, s.at, W / 2 + out, spot);
      const yaw = h.yaw + Math.PI / 2;
      this.board(key, place(ctx, spot.x, s.y, spot.z, yaw, W, H, 0.24), ...t.uv, hue, k, blink, seed);
      this.glow(key, t, hue, k, s.y, W, H, yaw);
      if (s.y > 16) return; // выше кронштейнов с дороги не видно
      this.arms(key, h, s.at, s.y + H * 0.36, 0);
      if (H > 2) this.arms(key, h, s.at, s.y - H * 0.4, 0);
      return;
    }
    if (s.kind === 'stand') {
      onHouse(h, s.at, 0.55 + W / 2, spot);
      const yaw = h.yaw + Math.PI / 2 + (seed - 0.5) * 0.5,
        y = 0.14 + 0.06 + H / 2;
      k *= 0.8;
      this.board(key, place(ctx, spot.x, y, spot.z, yaw, W, H, 0.26), ...t.uv, hue, k, blink, seed);
      this.glow(key, t, hue, k, y, W, H, yaw);
      return;
    }
    if (s.kind === 'fascia' && h.base === 'konbini' && h.w > 5.5 && ctx.assets.has('konbiniFront')) return this.konbini(key, h, t, hue, seed);
    if (s.kind === 'fascia' && h.base === 'hotel') {
      // имя гостиницы стоит на козырьке (hotelCanopy: 3.8×2.3 м, верх 3.69 м): на стене козырёк его закрывает
      H = Math.min(0.75, 3.7 / t.aspect);
      W = H * t.aspect;
      onHouse(h, 0, 2.2, spot);
      const y = 3.73 + H / 2;
      this.board(key, place(ctx, spot.x, y, spot.z, h.yaw, W, H, 0.12), ...t.uv, hue, k, 0, seed);
      this.glow(key, t, hue, k, y, W, H, h.yaw);
      return;
    }
    const roof = s.kind === 'roof';
    onHouse(h, s.at, roof ? -0.9 : 0.3, spot);
    this.board(key, place(ctx, spot.x, s.y, spot.z, h.yaw, W, H, roof ? 0.4 : 0.2), ...t.uv, hue, k, blink, seed);
    this.glow(key, t, hue, k, s.y, W, H, h.yaw);
  }
  /** Световая табличка на предмете: пояс телефонной будки. Точка абсолютная, вписать в w×h. */
  plate(key: string, title: string, x: number, y: number, z: number, yaw: number, w: number, h: number) {
    const t = SIGNS.fascia[signNamed(title)];
    if (!t) return;
    const H = Math.min(h, w / t.aspect);
    this.board(key, place(this.ctx, x, y, z, yaw, H * t.aspect, H, 0.03), ...t.uv, t.hue, 1, 0, 0);
  }
  /** Вывеска на предмете с собственным светом. Точка — середина лица, абсолютная; вписать в w×h. */
  wide(key: string, kind: 'fascia' | 'roof' | 'blade', title: string, x: number, y: number, z: number, yaw: number, w: number, h: number, d = 0.08) {
    const t = SIGNS[kind].find(q => q.title.split(' / ')[0] === title);
    if (t) this.face(key, t, t.hue < 0 ? 1 : t.hue, x, y, z, yaw, w, h, d);
  }
  /** Реклама на щите: своя у каждого места. */
  ad(key: string, seed: number, x: number, y: number, z: number, yaw: number, w: number, h: number) {
    const l = SIGNS.roof.filter(q => !q.bases.includes('hotel')),
      t = l[seed % l.length];
    this.face(key, t, t.hue < 0 ? 2 : t.hue, x, y, z, yaw, w, h);
  }
  private face(key: string, t: SignText, hue: number, x: number, y: number, z: number, yaw: number, w: number, h: number, d = 0.08) {
    const H = Math.min(h, w / t.aspect);
    this.board(key, place(this.ctx, x, y, z, yaw, H * t.aspect, H, d), ...t.uv, hue, 0.95, 0, 0);
    this.spot.x = x;
    this.spot.z = z;
    this.lively = false;
    this.glow(key, t, hue, 0.95, y, H * t.aspect, H, yaw);
  }
  /** Полоса над стеклом магазинчика: надпись посередине, полосы того же щита тянутся до краёв. */
  private konbini(key: string, h: House, t: SignText, hue: number, seed: number) {
    const { ctx, spot } = this,
      W = (KON.w * (h.w - 0.6)) / 7,
      w = Math.min(W, KON.h * t.aspect * 1.05),
      [u0, v0, u1, v1] = t.uv,
      a = u0 + (u1 - u0) * 0.05,
      e = u0 + (u1 - u0) * 0.09,
      side = (W - w) / 2;
    onHouse(h, 0, KON.z + 0.06, spot);
    this.board(key, place(ctx, spot.x, KON.y, spot.z, h.yaw, w, KON.h, 0.1), ...t.uv, hue, 1.1, 0, seed);
    if (side > 0.05)
      for (const s of [-1, 1]) {
        onHouse(h, s * (w + side) * 0.5, KON.z + 0.06, spot);
        this.board(key, place(ctx, spot.x, KON.y, spot.z, h.yaw, side, KON.h, 0.1), a, v0, e, v1, hue, 1.1, 0, seed);
      }
    onHouse(h, 0, KON.z + 0.1, spot);
    this.glow(key, t, hue, 1.1, KON.y, W, KON.h, h.yaw);
  }
  private board(key: string, m: THREE.Matrix4, ...v: number[]) {
    this.box.add(key, m, ...v);
    this.boxLo.add(key, m, ...v);
    this.boxFar?.add(key, m, ...v);
  }
  private arms(key: string, h: House, at: number, y: number, dy: number) {
    if (this.ctx.quality.level < 2) return; // на экране телефона кронштейн тоньше точки
    onHouse(h, at, 0, this.spot);
    this.arm.add(key, place(this.ctx, this.spot.x, y - dy, this.spot.z, h.yaw));
  }
  /** Свет вывески в книгу ламп: средний цвет надписи, сила растёт с площадью. */
  private glow(key: string, t: SignText, hue: number, k: number, y: number, w: number, h: number, yaw: number) {
    const [g0, g1, g2] = t.glow,
      m = MAIN[hue],
      s = SECOND[hue],
      r = m[0] * g0 * 2.6 + g1 * 1.5 + s[0] * g2,
      g = m[1] * g0 * 2.6 + g1 * 1.42 + s[1] * g2,
      b = m[2] * g0 * 2.6 + g1 * 1.32 + s[2] * g2,
      top = Math.max(r, g, b),
      size = w ? Math.sqrt(w * h) : 0.6,
      power = Math.min(0.85, top * k * (0.18 + size * 0.24)) * (this.lively ? 1 : 1.7);
    if (power < 0.06 || y > 26) return;
    this.lamps.add(key, this.spot.x, y, this.spot.z, r / top, g / top, b / top, power, (this.lively ? 6 : 8) + size * 5, w / 2, h / 2, Math.sin(yaw), Math.cos(yaw));
  }
}
