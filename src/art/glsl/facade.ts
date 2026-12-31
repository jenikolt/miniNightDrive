// Дома: у каждого стиля свой материал, ритм окон и свет; внутри стиля дома различает зерно. Рисунок считается от метров фасада.
// Сетка окон — facadeGrid.ts, её же берёт навесное; комната в ближнем окне объёмная (relief.ts).
import palette from '../palette.json';
import * as THREE from 'three';
import { GRID_GLSL } from '../facadeGrid';
import { FRAG_HEAD, vert } from './common';
import { relief } from './relief';
const col = (h: string) => {
    const c = new THREE.Color(h);
    return `vec3( ${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)} )`;
  },
  W = Object.values(palette.wall);
export const FACADE_VERT = vert(
  /* glsl */ `attribute vec4 aSize, aLook, aFloor; varying vec3 vL, vF; flat varying vec4 vSz, vLk, vFl;`,
  /* glsl */ `
  vL = vec3( position.x, position.y, position.z ) * aSize.xyz; vF = objectNormal; vSz = aSize; vLk = aLook; vFl = aFloor;`,
);
export const FACADE_FRAG = /* glsl */ `${FRAG_HEAD}
#define REFINE 3
varying vec3 vL, vF; flat varying vec4 vSz, vLk, vFl; uniform float uRooms;
${relief('rooms')}
${GRID_GLSL}
vec3 wallTone( float s, float t ) {
  ${W.map((w, i) => `${i ? 'else ' : ''}${i < W.length - 1 ? `if ( s < ${i}.5 ) ` : ''}return mix( ${col(w[0])}, ${col(w[1])}, t );`).join('\n  ')}
}
vec3 lampTone( float h ) {
  ${palette.window.map((c, i) => `${i ? 'else ' : ''}${i < 7 ? `if ( h < ${[0.36, 0.6, 0.74, 0.82, 0.88, 0.94, 0.965][i]} ) ` : ''}return ${col(c)};`).join('\n  ')}
}
float seam( float x, float w, float a ) { return smoothstep( 0.5 - w - a, 0.5 - w * 0.4, abs( fract( x ) - 0.5 ) ) / ( 1.0 + a * 5.0 ); }
/* Трубки под потолком яруса стоянки: q — метры, ответ — сама трубка и пятно света от неё */
vec2 tubes( vec2 q, float s ) { vec2 i = floor( q / 5.0 + 0.5 ), f = q - i * 5.0; float on = step( 0.22, h21( i + s ) ); return vec2( smoothstep( 0.03, 0.0, max( abs( f.x ) - 0.6, abs( f.y ) - 0.05 ) ), 1.0 / ( 1.0 + dot( f, f ) * 0.55 ) ) * on; }
const vec3 COLD = vec3( 0.72, 0.92, 0.86 );
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( vN + 1e-6 ), F = normalize( vF ), c;
  float st = floor( vLk.x + 0.5 ), seed = floor( vSz.w + 0.5 ), hf = max( vFl.y, 2.0 ), h0 = vFl.x; vec3 hs = h23( vec2( seed * 0.131, 7.7 ) ), hz = h23( vec2( seed * 0.077, 31.3 ) );
  bool deck = st > 7.5 && st < 8.5;
  if ( abs( F.y ) > 0.5 ) { /* крыша, а у стоянки — пол яруса и освещённый потолок над ним */
    vec3 alb = vec3( 0.055, 0.055, 0.065 ) * ( 0.6 + 0.9 * texture2D( tN, gP( vP ) * SC( 113 ) ).r );
    if ( deck ) { vec2 t = tubes( vL.xz, seed + floor( vP.y ) ); alb = wallTone( st, vLk.y ) * ( 0.6 + 0.7 * texture2D( tN, vL.xz * 0.13 ).r ); c = alb * ( streetLight( vP, N, 0.6 ) * 0.5 + COLD * ( F.y < 0.0 ? 0.10 + 0.95 * t.y : 0.12 + 0.35 * t.y ) * ( vP.y > 0.5 ? 1.0 : 0.0 ) ) + ( F.y < 0.0 ? COLD * 3.4 * t.x : vec3( 0.0 ) ); }
    else c = alb * ( streetLight( vP, N, 0.6 ) + aGLOW * 0.35 ) + skyTone( reflect( -V, N ) ) * 0.05 * aWET;
  } else {
    bool front = abs( F.z ) > 0.5; float side = front ? ( F.z > 0.0 ? 0.0 : 1.0 ) : ( F.x > 0.0 ? 2.0 : 3.0 );
    float W = front ? vSz.x : vSz.z, x = front ? vL.x * sign( F.z ) : -vL.z * sign( F.x ), u = x + W * 0.5, y = vL.y, yy = y + vFl.w * hf;
    vec3 R3 = normalize( cross( vec3( 0.0, 1.0, 0.0 ), N ) );
    float fw = max( max( fwidth( u ), fwidth( y ) ), 1e-4 ), aa = fw * 0.75, fine = 1.0 / ( 1.0 + fw * 14.0 );
    vec3 alb = wallTone( st, vLk.y ); float n1 = texture2D( tN, vec2( u * 0.05 + seed * 0.013, yy * 0.021 ) ).r, n2 = texture2D( tN, vec2( u * 0.31, yy * 0.045 ) + seed * 0.07 ).g, gloss = 0.0;
    float fl = floor( ( y - h0 ) / hf ), v = ( y - h0 ) - fl * hf, top = vSz.y - y;
    vec3 E = streetLight( vP + N * 0.05, N, 0.12 ) + ( aGLOW * 0.12 + aHOR * 0.28 ) + headlight( vP, N );
    if ( deck ) { /* стоянка: борта ярусов и внутренняя стена под холодными трубками, у пола — машины */
      alb *= ( 0.6 + 0.5 * n1 ) * ( 0.75 + 0.5 * n2 ) * ( 1.0 - 0.25 * seam( u / 2.5, 0.012, fw ) );
      if ( vFl.z < 0.5 ) { c = alb * ( E + COLD * 0.06 * smoothstep( 0.25, 0.0, y ) ); c *= 1.0 - 0.35 * smoothstep( 0.5, 0.8, n2 ) * smoothstep( 0.9, 0.2, top ); }
      else {
        float lv = floor( ( y - h0 ) / hf ), vv = y < h0 ? y : v, hh = y < h0 ? h0 : hf; vec2 q = vec2( mod( u, 5.0 ) - 2.5, hh - vv ); float on = step( 0.22, h21( vec2( floor( u / 5.0 ), lv + seed ) ) );
        c = alb * ( E * 0.25 + COLD * ( 0.10 + on * 0.85 / ( 1.0 + dot( q, q ) * 0.42 ) ) );
        float id = floor( u / 2.7 ), cx = abs( fract( u / 2.7 ) - 0.5 ) * 2.7; vec3 e = h23( vec2( id, lv + seed * 0.3 ) ); float body = step( e.x, 0.6 ) * smoothstep( aa, -aa, max( cx - 0.86, max( vv - 0.82, 0.22 - vv ) ) ), cab = step( e.x, 0.6 ) * smoothstep( aa, -aa, max( cx - 0.70 + ( vv - 0.8 ) * 0.5, abs( vv - 1.08 ) - 0.28 ) );
        c = mix( c, vec3( 0.010, 0.011, 0.014 ) + COLD * 0.03 * smoothstep( 0.6, 0.85, vv ), max( body, cab ) ); c += vec3( 0.35, 0.02, 0.01 ) * body * smoothstep( 0.09, 0.06, length( vec2( cx - 0.68, vv - 0.62 ) ) ) * 0.25;
      }
    } else {
      /* фасад и остальные стены отделаны по-разному: сзади штукатурка с потёками */
      if ( side > 0.5 ) alb = mix( alb, mix( vec3( 0.21, 0.19, 0.165 ), vec3( 0.12, 0.13, 0.15 ), hs.y ), st > 5.5 && st < 7.5 ? 0.0 : 0.72 ) * 0.85;
      alb *= ( 0.62 + 0.65 * n1 ) * ( 0.78 + 0.44 * n2 ) * mix( 0.72, 1.12, hz.x );
      vec4 g = gridOf( st, seed, hf ); if ( side > 0.5 ) g = st > 6.5 && st < 7.5 ? vec4( 90.0, 0.1, 0.1, 1.0 ) : vec4( 3.4, 0.85, 1.05, 1.05 );
      if ( st < 0.5 ) { /* кирпич; у части домов угловые камни и светлые пояса */
        vec2 q = vec2( u / 0.24, yy / 0.085 ); q.x += 0.5 * mod( floor( q.y ), 2.0 ); vec2 f = abs( fract( q ) - 0.5 ); float m = smoothstep( 0.40, 0.46, max( f.y, f.x + 0.02 ) ); alb *= mix( ( 0.7 + 0.6 * h21( floor( q ) ) ) * ( 1.0 + 0.5 * m ), 1.05, clamp( fw / 0.085, 0.0, 1.0 ) );
        if ( hs.x > 0.55 && side < 0.5 ) { float e = min( u, W - u ), k = step( e, 0.32 + 0.16 * step( 0.5, fract( yy / 0.8 ) ) ); alb = mix( alb, vec3( 0.26, 0.23, 0.19 ) * ( 0.7 + 0.5 * n2 ), k * 0.8 ); }
      } else if ( st < 1.5 || st > 4.5 && st < 5.5 ) { /* плитка: мелкая глянцевая, полосы второго цвета по этажам */
        vec2 sz = st < 1.5 ? vec2( 0.10, 0.10 ) : vec2( 0.23, 0.075 ), q = vec2( u, yy ) / sz, f = abs( fract( q ) - 0.5 ); alb *= mix( ( 0.85 + 0.3 * h21( floor( q ) ) ) * ( 1.0 - 0.3 * step( 0.44, max( f.x, f.y ) ) ), 0.96, clamp( fw / sz.y, 0.0, 1.0 ) ); gloss = 0.3;
        if ( hs.x > 0.5 && side < 0.5 ) alb = mix( alb, hs.y < 0.35 ? vec3( 0.14, 0.035, 0.030 ) : hs.y < 0.65 ? vec3( 0.030, 0.075, 0.080 ) : vec3( 0.30, 0.27, 0.22 ), step( v, g.w - 0.12 ) * step( h0, y ) * 0.85 );
      } else if ( st < 2.5 ) { alb *= 1.0 - 0.4 * seam( u / g.x, 0.02, fw ); gloss = 0.35; }
      else if ( st < 3.5 ) { /* бетон: швы опалубки, отверстия стяжек, тёмные потёки */
        vec2 q = vec2( u / 1.8, yy / 0.9 ); alb *= 1.0 - 0.22 * max( seam( q.x, 0.006, fw ), seam( q.y, 0.012, fw ) ); vec2 f = ( fract( q ) - 0.5 ) * vec2( 1.8, 0.9 ); alb *= 1.0 - 0.6 * smoothstep( 0.03 + fw, 0.02, length( abs( f ) - vec2( 0.45, 0.0 ) ) ) * fine;
      } else if ( st < 4.5 ) { if ( hs.x > 0.6 && side < 0.5 ) alb = mix( alb, hs.y < 0.5 ? vec3( 0.20, 0.085, 0.045 ) : vec3( 0.060, 0.105, 0.115 ), step( abs( u - W * 0.5 ) / W, 0.18 ) * 0.8 ); }
      else if ( st < 6.5 ) { /* доска: ряды по 18 см, угловые планки, облупленная краска */
        float q = yy / 0.18, f = fract( q ); alb *= mix( ( 0.80 + 0.35 * h11( floor( q ) + seed ) ) * ( 1.0 - 0.55 * smoothstep( 0.16, 0.0, f ) ), 0.88, clamp( fw / 0.14, 0.0, 1.0 ) ); alb = mix( alb, vec3( 0.075, 0.062, 0.052 ), smoothstep( 0.58, 0.72, n2 * 0.6 + n1 * 0.4 ) * 0.7 ); alb = mix( alb, vec3( 0.23, 0.215, 0.19 ) * ( 0.6 + 0.5 * n2 ), step( min( u, W - u ), 0.13 ) * step( 0.35, hs.x ) );
      } else if ( st < 7.5 ) { /* профлист: волна 25 см, ржавчина от швов вниз */
        float f = abs( fract( u / 0.25 ) - 0.5 ) * 2.0; alb *= mix( 0.62 + 0.62 * smoothstep( 0.25, 0.75, f ), 0.94, clamp( fw / 0.16, 0.0, 1.0 ) ); float rs = smoothstep( 0.50, 0.70, texture2D( tN, vec2( u * 0.42 + seed, yy * 0.06 ) ).g ); alb = mix( alb, vec3( 0.125, 0.055, 0.026 ), rs * ( 0.35 + 0.5 * hs.x ) ); alb *= 1.0 - 0.35 * seam( yy / 2.4, 0.008, fw ); gloss = 0.12;
      } else if ( st < 9.5 ) alb *= 1.0;
      else { /* камень: крупные блоки, пилястры между окнами, тёмный рельефный простенок */
        vec2 q = vec2( u / 0.9, yy / 0.42 ); q.x += 0.5 * mod( floor( q.y ), 2.0 ); alb *= ( 0.88 + 0.22 * mix( h21( floor( q ) ), 0.5, clamp( fw, 0.0, 1.0 ) ) ) * ( 1.0 - 0.25 * max( seam( q.x, 0.01, fw ), seam( q.y, 0.02, fw ) ) );
      }
      float above = step( h0, y ) * step( fl, vFl.z - ( h0 > 0.1 ? 1.5 : 0.5 ) ); if ( top < 0.5 ) above = 0.0;
      if ( st > 6.5 && st < 7.5 && vFl.z < 1.5 && side < 0.5 ) { above = 1.0; v = y - ( vSz.y - 0.55 - hf ); }
      /* глухие боковые стены у половины домов, задние окна редкие */
      float blind = side > 0.5 && ( st > 1.5 && st < 2.5 ? 0.0 : h21( vec2( seed, side ) ) ) > ( side < 1.5 ? 0.85 : 0.5 ) ? 0.0 : 1.0;
      float cnt = max( floor( ( W - 0.5 ) / g.x ), 1.0 ), step0 = ( W - 0.5 ) / cnt, cx = ( u - 0.25 ) / step0, col = floor( cx ), wu = ( fract( cx ) - 0.5 ) * step0, inside0 = step( 0.0, col ) * step( col, cnt - 0.5 ), ribbon = step( g.x - 0.01, g.y ); if ( ribbon > 0.5 ) g.y = step0;
      bool slab = st > 8.5 && st < 9.5 && side < 0.5; if ( slab ) wu -= 0.65;
      vec2 id = vec2( col + side * 37.0, fl + vFl.w ); vec3 h = h23( id * 1.31 + seed * 0.0137 + 0.5 ), h2 = h23( id.yx * 2.17 + seed * 0.0071 + 9.1 ); float hf0 = h21( vec2( id.y, side + seed * 0.031 ) );
      float wv = v - g.w, inx = max( smoothstep( g.y * 0.5 + aa, g.y * 0.5 - aa, abs( wu ) ), ribbon ), iny = smoothstep( -aa, aa, wv ) * smoothstep( g.z + aa, g.z - aa, wv ), here = above * blind * inside0, win = inx * iny * here;
      if ( side > 0.5 ) { win *= step( h.z, 0.55 ); here *= step( h.z, 0.55 ); }
      /* швы этажей, подоконники, потёки под ними */
      if ( st < 5.5 || st > 7.5 ) alb *= 1.0 - 0.35 * smoothstep( 0.10 + aa, 0.0, abs( v - 0.02 ) ) * step( h0, y );
      float sill = smoothstep( 0.09 + aa, 0.05, abs( wv + 0.05 ) ) * smoothstep( g.y * 0.5 + 0.1 + aa, g.y * 0.5 + 0.1, abs( wu ) ) * here; alb *= 1.0 + 0.8 * sill;
      alb *= 1.0 - 0.45 * here * smoothstep( 1.1, 0.0, -wv ) * step( wv, 0.0 ) * step( abs( wu ), g.y * 0.5 ) * texture2D( tN, vec2( u * 0.9, 0.2 ) ).g;
      /* грязь стекает от кромки крыши, у земли стена темнее */
      alb *= 1.0 - ( 0.25 + 0.45 * hz.y ) * smoothstep( 0.42, 0.75, texture2D( tN, vec2( u * 0.55 + seed * 0.3, yy * 0.012 ) ).g ) * smoothstep( 9.0, 0.0, top );
      if ( st > 9.5 && side < 0.5 ) { float pil = smoothstep( 0.0, 0.10, abs( wu ) - g.y * 0.5 - 0.10 ); alb *= mix( 1.0, 1.28, pil * step( h0, y ) ); float sp = here * inx * step( wv, -0.09 ); alb = mix( alb, vec3( 0.030, 0.034, 0.040 ) * ( 0.7 + 0.9 * step( 0.5, abs( fract( wu * 3.0 + abs( wv ) * 1.5 ) - 0.5 ) * 2.0 ) ), sp * 0.85 ); }
      if ( slab ) { /* галерея: стена за перилами светлее, над каждой дверью лампа */
        float du = wu + 1.95, dr = smoothstep( 0.425 + aa, 0.425 - aa, abs( du ) ) * smoothstep( 2.0 + aa, 2.0 - aa, v ) * step( 0.02, v ) * above * inside0; vec3 dc = h2.x < 0.5 ? vec3( 0.045, 0.085, 0.095 ) : h2.x < 0.8 ? vec3( 0.13, 0.055, 0.035 ) : vec3( 0.15, 0.14, 0.12 );
        dc = hs.x < 0.5 ? vec3( 0.050, 0.090, 0.100 ) * ( 0.8 + 0.4 * h2.x ) : dc; alb = mix( alb, dc, dr ); alb *= 1.0 - 0.5 * dr * smoothstep( 0.03, 0.0, abs( abs( du ) - 0.40 ) ) * fine;
        float on = step( h2.z, 0.86 ), ld = length( vec2( du, v - 2.32 ) ); vec3 lc = hs.z < 0.6 ? vec3( 1.0, 0.86, 0.62 ) : COLD; E += lc * on * above * inside0 * 0.75 / ( 1.0 + ld * ld * 1.6 ); E += lc * on * above * inside0 * 3.6 * smoothstep( 0.10 + aa, 0.09, ld ) / max( max( alb.r, max( alb.g, alb.b ) ), 0.05 ) * 0.5;
      }
      if ( side > 0.5 && d < ( LEVEL > 1 ? 90.0 : 20.0 ) ) { /* бок и тыл дома: заплаты штукатурки, потёки, труба с хомутами, короб, у земли обшарпано */
        vec3 k = h23( vec2( seed * 0.29, side * 3.1 ) ); vec2 pq = vec2( u, yy ) * vec2( 0.42, 0.55 ) + k.xy * 9.0, pi2 = floor( pq ), pf = fract( pq ); vec3 ph = h23( pi2 + seed * 0.03 ); float pm = step( ph.x, 0.30 ) * step( 0.08 * ph.y, pf.x ) * step( pf.x, 0.45 + 0.5 * ph.z ) * step( 0.1 * ph.z, pf.y ) * step( pf.y, 0.5 + 0.45 * ph.y );
        alb *= 1.0 + pm * ( ph.y > 0.5 ? 0.38 : -0.28 );
        vec4 g1 = texture2D( tN, vec2( u * 0.29 + k.x + 0.02 * sin( yy * 0.6 ), yy * 0.013 ) ), g2 = texture2D( tN, vec2( u, yy ) * 0.61 + k.yz ); alb *= mix( 1.0, 0.50 + 0.95 * g1.b, 0.62 ) * ( 0.84 + 0.32 * g2.r ); alb *= 1.0 - 0.30 * smoothstep( 0.55, 0.85, g1.r ) + 0.22 * smoothstep( 0.60, 0.85, g1.g ) * ( 1.0 - st * 0.03 );
        if ( vFl.w < 0.5 ) alb = mix( alb, vec3( 0.040, 0.038, 0.036 ), smoothstep( 1.5, 0.2, y + ( g2.g - 0.5 ) * 1.6 ) * 0.6 );
        float px = W * ( 0.16 + 0.68 * k.y ), q = u - px, hw = 0.075; E *= 1.0 - 0.55 * smoothstep( 0.24, 0.04, abs( q - 0.05 ) ); /* тень трубы */
        vec3 L = E * alb; float pip = smoothstep( hw + aa, hw - aa, abs( q ) ), cl = step( abs( fract( yy / 2.1 ) - 0.5 ), 0.025 ); float bulge = clamp( q / hw, -1.0, 1.0 );
        vec3 pc = ( k.z > 0.5 ? vec3( 0.085, 0.090, 0.095 ) : vec3( 0.105, 0.060, 0.040 ) ) * ( 0.45 + 0.8 * ( 1.0 - bulge * bulge ) ) * ( 1.0 + cl ); L = mix( L, pc * E * 2.0 + streetHue( vP.xz + N.xz * 4.0, 1.0 ) * 0.10 * aWET * smoothstep( 0.55, 0.0, abs( bulge + 0.35 ) ), pip );
        vec2 bq = vec2( u - W * fract( k.y + 0.37 ), y - 1.55 ); float bx = vFl.w < 0.5 ? smoothstep( aa, -aa, max( abs( bq.x ) - 0.32, abs( bq.y ) - 0.42 ) ) : 0.0; L = mix( L, vec3( 0.10, 0.105, 0.10 ) * E * ( 0.7 + 0.6 * smoothstep( -0.42, 0.42, bq.y ) ) * ( 1.0 - 0.6 * smoothstep( 0.03, 0.0, abs( abs( bq.x ) - 0.28 ) ) * fine ), bx );
        /* мокрая стена ловит ближний фонарь */
        L += streetHue( vP.xz + N.xz * 3.0, 0.5 ) * 0.06 * ( 0.4 + aWET ) * ( 0.35 + g1.b ) * exp( -y * 0.16 );
        c = L;
      } else c = alb * E;
      /* подсветка вершины каменного дома: тёплый свет снизу вверх по пилястрам */
      if ( st > 9.5 && hz.z > 0.45 && vFl.w > 0.5 ) c += alb * vec3( 1.0, 0.66, 0.34 ) * 0.85 * exp( -y * 0.32 ) * ( 0.5 + 0.5 * smoothstep( 0.1, 0.5, abs( wu ) - g.y * 0.35 ) );
      if ( gloss > 0.0 ) c += streetHue( vP.xz + N.xz * 5.0, 1.5 ) * gloss * 0.05 * ( 0.4 + aWET );
      if ( win > 0.002 ) {
        vec3 r = vec3( dot( -V, R3 ), -V.y, max( dot( V, N ), 0.03 ) ); vec2 sl = r.xy / r.z, w2 = vec2( wu, wv ) + sl * ( ribbon > 0.5 || d > 60.0 ? 0.0 : 0.10 ), q = vec2( w2.x / g.y + 0.5, w2.y / g.z );
        float office = st > 1.5 && st < 3.5 && side < 0.5 ? 1.0 : 0.0, lit = clamp( vLk.z * ( side > 0.5 ? 0.5 : 1.0 ), 0.0, 0.9 );
        /* конторы горят этажами, жилые дома — вразнобой, целые этажи спят */
        float on = mix( step( h.x, lit * 1.25 ) * step( 0.22, hf0 ), step( hf0, lit * 0.8 ) * step( h.x, 0.80 ) + step( h.x, lit * 0.16 ), office ); on = min( on, 1.0 );
        vec3 lamp = lampTone( office > 0.5 ? 0.62 + hf0 * 0.24 : h.y ), in0 = vec3( 0.0 ); float pw = 0.16 + 1.25 * h.z * h.z + 0.25 * h2.x;
        /* шторы: тюль, половинки, жалюзи, рулон; за плотной шторой комнату не считаем */
        float ct = h2.z, cu = 0.0; vec3 cl = lamp * vec3( 0.75, 0.55, 0.42 );
        if ( office > 0.5 ) { if ( h2.y > 0.55 ) { cu = mix( smoothstep( 0.35, 0.5, abs( fract( q.y * 17.0 ) - 0.5 ) ), 0.55, clamp( fw * 14.0, 0.0, 1.0 ) ) * step( h2.x * 0.7, q.y ); cl = lamp * 0.45; } }
        else if ( slab ) { cu = 1.0; cl = lamp * ( 0.45 + 0.2 * q.y ) * ( 0.8 + 0.2 * step( 0.5, fract( q.x * 14.0 ) ) ); }
        else if ( ct < 0.40 ) { cu = 0.90; vec3 fab = h2.x < 0.35 ? vec3( 0.75, 0.56, 0.38 ) : h2.x < 0.55 ? vec3( 0.70, 0.26, 0.18 ) : h2.x < 0.75 ? vec3( 0.36, 0.55, 0.42 ) : vec3( 0.62, 0.52, 0.60 ); cl = lamp * fab * ( 0.55 + 0.35 * q.y ) * ( 0.75 + 0.25 * sin( q.x * 60.0 + h.x * 9.0 ) / ( 1.0 + fw * 30.0 ) ); }
        else if ( ct < 0.62 ) { float w = 0.18 + 0.20 * h2.x; cu = smoothstep( w + 0.02, w, min( q.x, 1.0 - q.x ) ); cl = lamp * mix( vec3( 0.60, 0.24, 0.15 ), vec3( 0.62, 0.50, 0.32 ), h2.y ) * ( 0.75 + 0.25 * sin( q.x * 90.0 ) / ( 1.0 + fw * 40.0 ) ); }
        else if ( ct < 0.76 ) { cu = mix( smoothstep( 0.35, 0.5, abs( fract( q.y * 17.0 ) - 0.5 ) ), 0.55, clamp( fw * 14.0, 0.0, 1.0 ) ) * step( h2.x * 0.5, q.y ); cl = lamp * 0.5; }
        else if ( ct < 0.87 ) { cu = step( 0.35 + 0.4 * h2.x, q.y ); cl = lamp * vec3( 0.55, 0.45, 0.34 ); }
        if ( on > 0.5 && cu < 0.99 ) {
          if ( uRooms > 0.5 ) {
            float ix = office > 0.5 ? 4.0 : floor( h2.x * 6.99 ); if ( office < 0.5 && ix > 3.5 ) ix += 1.0; vec3 rr = r; vec2 o = vec2( w2.x, wv + g.w ); if ( h2.y > 0.5 ) { rr.x = -rr.x; o.x = -o.x; } int j = int( ix + 0.5 ) * 3;
            #if LEVEL > 1
              int N3 = aPASS.x > 0.5 || d > 26.0 ? 0 : 9;
            #else
              int N3 = aPASS.x > 0.5 || d > 14.0 ? 0 : 5;
            #endif
            in0 = room3( ix, o, rr, g.y, ( uRoom[ j + 2 ].x + uRoom[ j + 2 ].y ) / max( hf - 0.15, 2.2 ), fw, d, N3 ) * mix( vec3( 1.0 ), lamp, 0.55 ) * 1.7;
          } else in0 = lamp * ( 0.18 + 0.6 * q.y * q.y );
        }
        in0 = mix( in0, cl, cu );
        /* телевизор в тёмной комнате */
        float tv = step( 0.955, h2.y ) * ( 1.0 - on ) * step( 0.02, lit ); vec3 tvc = vec3( 0.16, 0.30, 0.62 ) * ( 0.30 + 0.25 * mix( sin( aTIME * 5.0 + h.x * 40.0 ) * sin( aTIME * 2.3 + h.y * 9.0 ), 0.0, aCALM ) );
        vec3 glass = in0 * pw * on + tvc * tv * ( 0.4 + 0.6 * q.y ) + ( 1.0 - on ) * cu * cl * 0.02 * ( 0.3 + E );
        /* стекло отражает небо и свет напротив; у башни ночь видна сильнее */
        float NV = clamp( dot( N, V ), 0.0, 1.0 ), fr = ( st > 1.5 && st < 2.5 ? 0.16 : 0.05 ) + 0.75 * pow( 1.0 - NV, 4.0 ); vec3 rd = reflect( -V, N ); rd.y = abs( rd.y );
        vec3 rf = skyTone( rd ) * 1.2 + streetHue( vP.xz + rd.xz * 14.0, 2.0 ) * ( 0.10 + 0.25 * smoothstep( 0.55, 0.8, texture2D( tN, vec2( u * 0.13, y * 0.05 ) + rd.xy * 0.4 ).r ) ) * exp( -y * 0.03 );
        glass = mix( glass, rf, fr ) + rf * 0.04;
        /* рама и импосты, тень и боковина откоса */
        float mu = ribbon > 0.5 ? step0 * 0.5 - abs( wu ) : 9.0; if ( slab ) mu = abs( fract( wu / 0.13 ) - 0.5 ) * 0.13; else if ( st < 0.5 ) mu = min( abs( w2.y - g.z * 0.5 ), g.y > 2.0 ? abs( w2.x ) : 9.0 ); else if ( st > 5.5 && st < 6.5 ) mu = min( abs( w2.x ), abs( w2.y - g.z * 0.6 ) ); else if ( st > 6.5 && st < 7.5 ) mu = abs( fract( wu / 0.75 ) - 0.5 ) * 0.75; else if ( st > 9.5 ) mu = min( abs( w2.y - g.z * 0.55 ), g.y > 1.5 ? abs( abs( w2.x ) - g.y * 0.22 ) : 9.0 ); else if ( ribbon < 0.5 && ( st < 1.5 || st > 2.5 ) ) mu = abs( w2.x );
        float ex = ribbon > 0.5 ? 9.0 : g.y * 0.5 - abs( w2.x ), ey = min( w2.y, g.z - w2.y ), fr2 = smoothstep( 0.035 + aa, 0.035 - aa, min( mu, min( ex, ey ) ) ) / ( 1.0 + fw * 9.0 );
        vec3 fc = st > 5.5 && st < 6.5 || st < 0.5 && hs.z > 0.5 ? vec3( 0.20, 0.19, 0.17 ) : alb * 0.6;
        glass = mix( glass, fc * E + glass * 0.12, fr2 ); glass = mix( glass, alb * E * 0.5 + in0 * pw * on * 0.10, 1.0 - smoothstep( -aa, aa, min( ex, ey ) ) ); glass *= mix( 0.55, 1.0, smoothstep( 0.0, 0.14, g.z - wv ) );
        c = mix( c, glass, win );
      }
      /* тень у земли */
      c *= vFl.w > 0.5 ? 1.0 : 0.65 + 0.35 * smoothstep( 0.0, 1.6, y );
    }
  }
  gl_FragColor = vec4( fogged( c, vP ), 1.0 );
}`;
