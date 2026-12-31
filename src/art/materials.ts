// Таблица материалов: имя → цвет и особенности. Снаружи обычный MeshStandardMaterial (цвет, карта, свечение, clone),
// внутри целиком свои шейдеры, поэтому источников света three в сценах нет.
import * as THREE from 'three';
import type { Ctx, MatName, Mats } from '../core/types';
import palette from './palette.json';
import { LAMP_COL, LAMP_POS, T, U, mirrorMatrix } from './shared';
import { BLADE, REACH, WIPERS } from './wipeArc';
import { FACADE_FRAG, FACADE_VERT } from './glsl/facade';
import { ROAD_FRAG, ROAD_VERT } from './glsl/road';
import { MESH_FRAG, OPEN_FRAG, OPEN_VERT } from './glsl/open';
import { PANE_FRAG, PROP_FRAG, PROP_VERT, SIGN_FRAG, SIGN_VERT, VEND_FRAG } from './glsl/street';
import { SHOP_FRAG, SHOP_VERT } from './glsl/shop';
import { ROOM_CELLS, SHOP_CELLS } from './glsl/relief';
import { CABIN_FRAG, CABIN_VERT, GLASS_FRAG, GLASS_VERT, REAR_FRAG } from './glsl/cabin';
type Kind = readonly [number, number, number, number];
interface Def {
  sh: 'prop' | 'cabin' | 'road' | 'open' | 'mesh' | 'facade' | 'shop' | 'sign' | 'vend' | 'pane' | 'glass' | 'rear';
  k?: Kind;
  rough?: number;
  metal?: number;
  /** Свечение при emissiveIntensity 1. */
  glow?: string;
  /** Печать на лице прибора: assets/textures. */
  map?: string;
  two?: boolean;
}
const c = (k: Kind, rough: number, metal = 0, more: Partial<Def> = {}): Def => ({ sh: 'cabin', k, rough, metal, ...more }),
  p = (k: Kind, more: Partial<Def> = {}): Def => ({ sh: 'prop', k, ...more });
const TABLE: Record<MatName, Def> = {
  dash: c([0, 0.8, 0.5, 0], 0.62),
  dashHard: c([0, 1, 0.12, 0], 0.34),
  dashTrim: c([6, 1, 0, 0], 0.32, 0.8),
  rimLeather: c([1, 1, 0.55, 0], 0.42),
  chrome: c([6, 1, 0, 0], 0.14, 1),
  fabricSeat: c([2, 0.4, 0.3, 0], 0.95),
  headliner: c([3, 0.2, 0.3, 0], 1),
  carpet: c([10, 0.2, 0.6, 0], 1),
  rubber: c([0, 0.7, 0.2, 0], 0.7),
  dialFace: c([8, 0.4, 0, 0], 0.5, 0, { glow: '#ffab4e', map: 'dials' }),
  dialNeedle: c([8, 0.3, 0, 0], 0.5, 0, { glow: '#ff5a1e' }),
  stereoFace: c([0, 1, 0.08, 0], 0.36),
  stereoGlow: c([8, 0.4, 0, 0], 0.4, 0, { glow: '#c4e27a', map: 'stereo' }),
  lampGreen: c([8, 0.4, 0, 0], 0.4, 0, { glow: '#38ff5a' }),
  lampRed: c([8, 0.4, 0, 0], 0.4, 0, { glow: '#ff2a14' }),
  cassette: c([0, 0.8, 0.06, 0], 0.45),
  mirrorGlass: { sh: 'rear' },
  carGlass: { sh: 'glass', two: true },
  carPaint: c([7, 1.3, 0, 0], 0.16),
  paperTag: c([9, 0.2, 0, 0], 0.95),
  skin: c([4, 0.9, 1, 0], 0.46),
  nail: c([9, 1.1, 0, 0], 0.26),
  sleeve: c([5, 0.3, 0.35, 0], 0.95),
  cuff: c([5, 0.3, 0.5, 0], 0.95),
  denim: c([11, 0.3, 0.45, 0], 0.95),
  watchCase: c([6, 1, 0, 0], 0.2, 1),
  watchFace: c([8, 0.6, 0, 0], 0.4),
  watchStrap: c([1, 0.8, 0.4, 0], 0.5),
  road: { sh: 'road', k: [0, 0, 0, 0] },
  walk: { sh: 'road', k: [1, 0, 0, 0] },
  curb: { sh: 'road', k: [2, 0, 0, 0] },
  facade: { sh: 'facade' },
  facadeGlass: { sh: 'facade' },
  shopfront: { sh: 'shop' },
  roofTop: p([1, 0.1, 0, 0]),
  sign: { sh: 'sign', two: true },
  signFrame: p([0, 0.4, 0.3, 0]),
  metalDark: p([0, 0.5, 0.4, 0]),
  metalPaint: p([0, 0.5, 0, 0]),
  metalRust: p([3, 0.15, 0, 0]),
  concrete: p([1, 0.1, 0, 0]),
  brick: p([2, 0.1, 0, 0]),
  plasticCity: p([0, 0.6, 0, 0]),
  wire: p([0, 0.2, 0, 0]),
  glowWarm: p([0, 0, 0, 3.2]),
  glowCold: p([0, 0, 0, 2.6]),
  glowRed: p([0, 0, 0, 2.6]),
  vendingFace: { sh: 'vend' },
  foliage: p([4, 0.15, 0, 0], { two: true }),
  cloth: p([5, 0, 0, 0], { two: true }),
  glassCity: { sh: 'pane' },
  water: { sh: 'open', k: [5, 0, 0, 0] },
  grass: { sh: 'open', k: [3, 0, 0, 0] },
  ground: { sh: 'open', k: [0, 0, 0, 0] },
  bark: p([6, 0.12, 0, 0]),
  mesh: { sh: 'mesh', two: true },
};
const SH = {
  prop: [PROP_VERT, PROP_FRAG], cabin: [CABIN_VERT, CABIN_FRAG], road: [ROAD_VERT, ROAD_FRAG], facade: [FACADE_VERT, FACADE_FRAG], shop: [SHOP_VERT, SHOP_FRAG],
  open: [OPEN_VERT, OPEN_FRAG], mesh: [PROP_VERT, MESH_FRAG],
  sign: [SIGN_VERT, SIGN_FRAG], vend: [PROP_VERT, VEND_FRAG], pane: [PROP_VERT, PANE_FRAG], glass: [GLASS_VERT, GLASS_FRAG], rear: [PROP_VERT, REAR_FRAG],
} as const;
const [W0, W1] = WIPERS;
/** Величины стекла: меняют wipe.ts и dropsView.ts. */
export const glassU = {
  tWipe: { value: null as THREE.Texture | null },
  /** Оси щёток на стекле, м от середины нижнего края (x вправо, y вверх по стеклу). */
  uPiv: { value: new THREE.Vector4(W0.x, W0.y, W1.x, W1.y) },
  /** Углы дуг при фазе 0 и 1; радиусы резинки. */
  uArc: { value: new THREE.Vector4(W0.rest, W0.rest + W0.sweep, W1.rest, W1.rest + W1.sweep) },
  uReach: { value: new THREE.Vector2(BLADE.from, REACH) },
  /** Капли: xy — наклон поверхности, z — радиус / 4 мм, w — есть. Лобовое, левое, правое. */
  tDropF: { value: null as THREE.Texture | null },
  tDropL: { value: null as THREE.Texture | null },
  tDropR: { value: null as THREE.Texture | null },
  uGl: { value: new THREE.Vector4(0, 1, 0, 0) },
  uRes: { value: new THREE.Vector2(1, 1) },
};
export function createMats(ctx: Ctx): Mats {
  const lv = ctx.quality.level,
    skin = ctx.assets.texture('skin_n'),
    skinA = ctx.assets.texture('skin_ao'),
    sign = ctx.assets.texture('signs'),
    shops = ctx.assets.texture('shops'),
    rooms = ctx.assets.texture('rooms'),
    /** Объёмная комната: цвет, глубина двух слоёв, цвет заднего слоя, размеры клеток. */
    inside = (n: 'shops' | 'rooms', cells: THREE.Vector4[]): Record<string, THREE.IUniform> => {
      const d = ctx.assets.texture(n + '_d');
      if (d) d.format = THREE.RGFormat;
      return { tRoom: { value: ctx.assets.texture(n) ?? white }, tRoomD: { value: d ?? white }, tRoomB: { value: ctx.assets.texture(n + '_b') ?? white }, uRoom: { value: cells } };
    },
    white = new THREE.DataTexture(new Uint8Array([90, 60, 200, 255]), 1, 1);
  const pale = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = pale.needsUpdate = true;
  if (sign) sign.anisotropy = lv > 1 ? 8 : 4;
  const shared: Record<string, THREE.IUniform> = {
      ...U,
      ...glassU,
      uLP: { value: LAMP_POS },
      uLC: { value: LAMP_COL },
      tAsphalt: T.asphalt,
      tMirror: T.mirror,
      tStreak: T.streak,
      uMirrorM: mirrorMatrix,
      tCity: T.city,
      tRear: T.rear,
      tSign: { value: sign ?? white },
      uShops: { value: shops ? 1 : 0 },
      uRooms: { value: rooms ? 1 : 0 },
      tSkin: { value: skin ?? white },
      tSkinA: { value: skinA ?? pale },
      uSkin: { value: new THREE.Vector4(skin ? 1 : 0, 0, 0, 0) },
    },
    head = `#define LEVEL ${lv}\n#define LOD_M ${lv > 1 ? 'clamp( 2.4 - d * 0.16, 0.0, 2.4 )' : '0.0'}\n#define WETK ${lv > 1 ? '2.2' : '2.4'}\n`;
  const own: Partial<Record<Def['sh'], Record<string, THREE.IUniform>>> = { shop: inside('shops', SHOP_CELLS), facade: inside('rooms', ROOM_CELLS) };
  /** clone() держит шейдер, особенности и общие ячейки. */
  const dress = (m: THREE.MeshStandardMaterial, d: Def) => {
    const [v, f] = SH[d.sh],
      kind = { value: new THREE.Vector4(...(d.k ?? [0, 0, 0, 0])) };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, shared, own[d.sh], { uKind: kind });
      s.vertexShader = head + v;
      s.fragmentShader = head + f;
    };
    m.customProgramCacheKey = () => d.sh;
    m.clone = (() => dress(new THREE.MeshStandardMaterial().copy(m), d)) as any;
    return m;
  };
  const make = (n: MatName) => {
    const d = TABLE[n] ?? TABLE.metalDark,
      m = new THREE.MeshStandardMaterial({
        name: n, color: (palette.mat as Record<string, string>)[n] ?? '#808080', roughness: d.rough ?? 0.8, metalness: d.metal ?? 0, side: d.two ? THREE.DoubleSide : THREE.FrontSide,
      });
    if (d.glow) m.emissive.set(d.glow);
    const print = d.map && ctx.assets.texture(d.map);
    if (print) {
      print.anisotropy = 8;
      m.map = print;
    }
    if (d.sh === 'glass') {
      m.transparent = true;
      m.depthWrite = false;
      m.blending = THREE.CustomBlending;
      m.blendSrc = THREE.OneFactor;
      m.blendDst = THREE.OneMinusSrcAlphaFactor;
    }
    // прутья тоньше точки: сглаживание кадра само разводит их по долям
    if (d.sh === 'mesh') m.alphaToCoverage = lv > 0;
    if (d.sh === 'pane') {
      m.transparent = true;
      m.depthWrite = false;
    }
    return dress(m, d);
  };
  const all = new Map<string, THREE.Material>();
  return {
    get(n) {
      let m = all.get(n);
      if (!m) all.set(n, (m = make(n)));
      return m;
    },
  };
}
