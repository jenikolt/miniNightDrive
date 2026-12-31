// Листва: рисунок веток (рисуется при запуске) и материал деревьев. Свет считается в вершинах: крону освещают фонари снизу и сбоку и просвечивают насквозь.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { COMMON } from '../art/glsl/common';
import { U } from '../art/shared';
import { rng } from '../core/anim';
const N = 256;
/** Клетки рисунка 2×2: лист, хвоя, плакучие плети, голые ветки. Рисунок держится в ромбе: карточки моделей — ромбы. v = 1 — кончик ветки. */
export const CELL = { round: 0, pine: 1, willow: 2, bare: 3 } as const;
export type Cell = keyof typeof CELL;
/** Место в рисунке: u, v карточки 0..1 → общая развёртка. */
export function leafUv(cell: Cell, u: number, v: number): [number, number] {
  const c = CELL[cell],
    e = 0.02;
  return [((c % 2) + e + u * (1 - 2 * e)) / 2, (Math.floor(c / 2) + e + v * (1 - 2 * e)) / 2];
}
function draw(cell: Cell) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d', { willReadFrequently: true })!,
    r = rng(911 + CELL[cell] * 37),
    X = (u: number) => u * N,
    Y = (v: number) => (1 - v) * N,
    grey = (t: number) => `rgb(${(t * 255) | 0},0,0)`,
    line = (a: number, b: number, c: number, d: number, w: number, t: number) => {
      g.strokeStyle = grey(t);
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(X(a), Y(b));
      g.quadraticCurveTo(X((a + c) / 2 + (d - b) * 0.08), Y((b + d) / 2), X(c), Y(d));
      g.stroke();
    },
    leaf = (u: number, v: number, a: number, l: number, w: number, t: number) => {
      g.save();
      g.translate(X(u), Y(v));
      g.rotate(-a);
      g.fillStyle = grey(t);
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(l * N * 0.45, -w * N, l * N, 0);
      g.quadraticCurveTo(l * N * 0.45, w * N, 0, 0);
      g.fill();
      g.restore();
    },
    /** Полуширина ромба на высоте v. */
    half = (v: number) => 0.47 * (1 - Math.abs(v - 0.5) * 1.9);
  g.lineCap = 'round';
  if (cell === 'round') {
    line(0.5, 0, 0.5, 0.92, 4, 0.2);
    for (let i = 0; i < 11; i++) {
      const v = 0.1 + i * 0.075,
        s = i % 2 ? 1 : -1,
        w = half(Math.min(0.92, v + 0.12)) * (0.75 + 0.3 * r());
      line(0.5, v, 0.5 + s * w, v + 0.16, 2, 0.25);
      for (let k = 0; k < 7; k++) {
        const q = 0.15 + (k / 6) * 0.85;
        leaf(0.5 + s * w * q, v + 0.16 * q, Math.PI / 2 - s * (0.4 + 1.7 * r()), 0.085 + 0.045 * r(), 0.026 + 0.012 * r(), 0.45 + 0.55 * r());
      }
    }
    for (let k = 0; k < 6; k++) leaf(0.5, 0.86, Math.PI * (0.1 + 0.16 * k), 0.1, 0.03, 0.6 + 0.4 * r());
  } else if (cell === 'pine') {
    line(0.5, 0, 0.5, 0.95, 5, 0.2);
    for (let i = 0; i < 15; i++) {
      const v = 0.04 + i * 0.056,
        s = i % 2 ? 1 : -1,
        w = half(Math.min(0.94, v + 0.08)) * 0.95;
      line(0.5, v, 0.5 + s * w, v + 0.14, 3, 0.2);
      for (let k = 0; k < 30; k++) {
        const q = r(),
          u = 0.5 + s * w * q,
          y = v + 0.14 * q,
          a = Math.PI / 2 - s * 0.9 + (r() - 0.5) * 2.4,
          l = 0.05 + 0.03 * r();
        g.strokeStyle = grey(0.35 + 0.6 * r());
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(X(u), Y(y));
        g.lineTo(X(u + Math.cos(a) * l), Y(y + Math.sin(a) * l));
        g.stroke();
      }
    }
  } else if (cell === 'willow') {
    for (let i = 0; i < 7; i++) {
      const u0 = 0.5 + (i - 3) * 0.045,
        u1 = 0.5 + (i - 3) * 0.105 + (r() - 0.5) * 0.04,
        top = 0.97 - Math.abs(i - 3) * 0.1 - 0.08 * r();
      line(u0, 0, u1, top, 1.6, 0.3);
      for (let v = 0.05; v < top; v += 0.03) {
        const q = v / top,
          u = u0 + (u1 - u0) * q + top * 0.04 * q * (1 - q) * 4 * 0.5,
          s = r() < 0.5 ? 1 : -1;
        leaf(u, v, Math.PI / 2 - s * (0.25 + 0.35 * r()), 0.07 + 0.03 * r(), 0.011, 0.45 + 0.55 * r());
      }
    }
  } else {
    const twig = (u: number, v: number, a: number, l: number, w: number) => {
      const x = u + Math.cos(a) * l,
        y = v + Math.sin(a) * l;
      if (Math.abs(x - 0.5) > half(y) || y > 0.97) return;
      line(u, v, x, y, w, 0.5 + 0.4 * r());
      if (w < 1) return;
      twig(x, y, a + 0.25 + 0.4 * r(), l * 0.78, w * 0.68);
      twig(x, y, a - 0.25 - 0.4 * r(), l * 0.78, w * 0.68);
      if (r() < 0.5) twig((u + x) / 2, (v + y) / 2, a + (r() - 0.5) * 2, l * 0.6, w * 0.6);
    };
    twig(0.5, 0, Math.PI / 2, 0.24, 5);
  }
  return g.getImageData(0, 0, N, N).data;
}
/** R — тон листа, G — вырез. Под вырезом тон средний: на дальних уровнях нет тёмной каймы. */
function atlas() {
  const W = N * 2,
    out = new Uint8Array(W * W * 2);
  for (const cell of Object.keys(CELL) as Cell[]) {
    const d = draw(cell),
      c = CELL[cell];
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const p = (y * N + x) * 4,
          q = ((Math.floor(c / 2) * N + (N - 1 - y)) * W + (c % 2) * N + x) * 2;
        out[q] = d[p + 3] > 20 ? d[p] : 150;
        out[q + 1] = d[p + 3];
      }
  }
  const t = new THREE.DataTexture(out, W, W, THREE.RGFormat);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
/** Материал дерева целиком. Атрибут aLeaf: x — 1 листва, 0 кора; y — затенение внутри кроны; z — насколько качается, м. Цвет экземпляра красит листву. */
export function leafMat(ctx: Ctx) {
  const m = new THREE.ShaderMaterial({
    name: 'leaves',
    side: THREE.DoubleSide,
    uniforms: { ...U, tLeaf: { value: atlas() }, uBark: { value: new THREE.Color('#3a2f27') } },
    vertexShader: /* glsl */ `attribute vec3 aLeaf; uniform vec3 uBark; varying vec2 vU; varying vec3 vC, vFog; varying float vK; flat varying float vL;
${COMMON}
/* как streetLight, но плафон светит и на листву над собой: низкий светильник парка подсвечивает крону снизу */
vec3 crownLight( vec3 p, vec3 n ) {
  vec2 u = ( p.xz - aFIELD.xy ) * aFIELD.w + 0.5, e = abs( u - 0.5 );
  float edge = smoothstep( 0.5, 0.44, max( e.x, e.y ) ) * smoothstep( 140.0, 95.0, distance( p.xz, aEYE.xz ) );
  vec4 a = textureLod( tF0, u, 0.0 ), b = textureLod( tF1, u, 0.0 ); vec3 m = b.xyz / max( b.w, 1e-3 ), L = vec3( m.x, m.y - p.y, m.z );
  float d1 = dot( L, L ) + 3.0, k = min( ( dot( m, m ) + 3.0 ) / d1, 4.0 ), nl = dot( n, L ) * inversesqrt( d1 );
  /* лист светится и с той стороны, куда лампа не смотрит */
  vec3 c = a.rgb * k * ( max( nl + 0.35, 0.0 ) * 0.75 + max( 0.5 - nl, 0.0 ) * 0.42 * vec3( 1.05, 1.0, 0.55 ) );
  return mix( aGLOW * 0.12, c + a.rgb * 0.05, edge );
}
void main() {
  vec4 w = modelMatrix * ( instanceMatrix * vec4( position, 1.0 ) ); vec3 n = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * normal );
  float t = aTIME * ( 1.0 - 0.6 * aCALM ); vec2 g = gP( w );
  w.xz += aLeaf.z * vec2( sin( t * 1.3 + g.x * 0.7 + w.y ), cos( t * 1.05 + g.y * 0.8 + w.y * 0.7 ) ); vL = aLeaf.x;
  vec3 tint = vec3( 1.0 );
#ifdef USE_INSTANCING_COLOR
  tint = instanceColor;
#endif
  vec3 E = ( aLeaf.x > 0.5 ? crownLight( w.xyz, n ) : streetLight( w.xyz, n, 0.25 ) ) + headlight( w.xyz, n ) + ( aGLOW * 0.05 + aHOR * 0.10 ) * ( 0.7 + 0.3 * n.y );
  /* одноцветный свет съедает зелень: под натрием лист бурый, под белым — зелёный */
  float hi = max( E.r, max( E.g, E.b ) ), lo = min( E.r, min( E.g, E.b ) );
  tint = mix( tint, vec3( dot( tint, vec3( 0.3, 0.5, 0.2 ) ) ), 0.85 * ( 1.0 - lo / max( hi, 1e-4 ) ) );
  vC = ( aLeaf.x > 0.5 ? tint : uBark ) * E * aLeaf.y;
  /* мокрый лист поблёскивает */
  vC += aLeaf.x * aWET * 0.012 * E;
  vec3 v = w.xyz - cameraPosition; float d = length( v ); vK = fogK( d ); vFog = fogTone( w.xyz, v / d ); vU = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `uniform sampler2D tLeaf; varying vec2 vU; varying vec3 vC, vFog; varying float vK; flat varying float vL;
void main() {
  float a = 1.0, tone = 0.8;
  if ( vL > 0.5 ) {
    vec2 q = texture2D( tLeaf, vU ).rg, s = vU * ${N * 2}.0; vec2 dx = dFdx( s ), dy = dFdy( s ); float lod = max( 0.0, 0.5 * log2( max( dot( dx, dx ), dot( dy, dy ) ) ) );
    /* дальние уровни рисунка размыты: поднимаем вырез, чтобы крона не таяла */
    a = q.g * ( 1.0 + lod * 0.22 ); a = clamp( ( a - 0.42 ) / max( fwidth( a ), 0.02 ) + 0.5, 0.0, 1.0 ); tone = 0.35 + 1.15 * q.r;
    if ( a < 0.25 ) discard;
  }
  gl_FragColor = vec4( mix( vC * tone, vFog, vK ), a );
}`,
  });
  m.alphaToCoverage = ctx.quality.level > 0;
  return m;
}
