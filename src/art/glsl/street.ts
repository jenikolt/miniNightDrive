// Город помимо домов и дороги: предметы, вывески, витрины, автоматы, светящееся, простое стекло.
import palette from '../palette.json';
import * as THREE from 'three';
import { FRAG_HEAD, vert } from './common';
export const rgb = (h: string) => {
  const c = new THREE.Color(h);
  return `vec3( ${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)} )`;
};
export const PROP_VERT = vert('', '');
/** Предметы. uKind: x — рисунок (0 гладкое, 1 бетон, 2 кирпич, 3 ржавчина, 4 листва, 5 ткань), y — блеск, z — металл, w — свечение цвета. */
export const PROP_FRAG = /* glsl */ `${FRAG_HEAD}
uniform vec4 uKind;
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( gl_FrontFacing ? vN : -vN );
  vec3 alb = baseColor().rgb, c;
  if ( uKind.w > 0.001 ) c = ( alb * uKind.w + emissive ) * ( aPASS.x > 0.5 ? 2.2 : 1.0 );
  else {
    vec3 q = abs( N ); vec2 u = q.y > max( q.x, q.z ) ? vP.xz : q.x > q.z ? vP.zy : vP.xy; float fw = fwidth( u.x ) + fwidth( u.y );
    vec4 n = texture2D( tN, u * 0.23 ), n2 = texture2D( tN, u * vec2( 1.1, 0.35 ) );
    alb *= 0.72 + 0.56 * mix( n.r, n2.g, 0.5 );
    if ( uKind.x > 1.5 && uKind.x < 2.5 ) { vec2 b = vec2( u.x / 0.24, u.y / 0.085 ); b.x += 0.5 * mod( floor( b.y ), 2.0 ); vec2 f = abs( fract( b ) - 0.5 ); alb *= mix( ( 0.7 + 0.6 * h21( floor( b ) ) ) * ( 1.0 + 0.4 * smoothstep( 0.38, 0.46, max( f.x, f.y ) ) ), 1.0, clamp( fw * 9.0, 0.0, 1.0 ) ); }
    else if ( uKind.x > 2.5 && uKind.x < 3.5 ) alb = mix( alb, vec3( 0.045, 0.045, 0.055 ), smoothstep( 0.42, 0.6, n.g ) );
    else if ( uKind.x > 3.5 && uKind.x < 4.5 ) alb *= 0.6 + 0.9 * n2.b;
    float wrap = uKind.x > 3.5 ? 0.6 : 0.25;
    vec3 E = streetLight( vP, N, wrap ) + headlight( vP, N ) + aGLOW * 0.08 * ( 0.6 + 0.4 * N.y );
    c = alb * E * ( 1.0 - 0.3 * aWET );
    /* блеск: огни улицы с той стороны, куда уходит отражённый луч */
    vec3 R = reflect( -V, N ); float NV = clamp( dot( N, V ), 0.0, 1.0 ), gl = clamp( uKind.y + aWET * 0.25 * smoothstep( 0.0, 0.6, N.y ), 0.0, 1.0 );
    vec3 S = streetHue( vP.xz + R.xz * 7.0, 1.0 ) * ( 0.10 + 0.5 * smoothstep( 0.50, 0.75, texture2D( tN, R.xy * 0.5 + R.zz * 0.31 + vP.xz * 0.01 ).r ) ) * exp( -vP.y * 0.05 ) + skyTone( vec3( R.x, abs( R.y ), R.z ) );
    c += S * gl * mix( vec3( 0.05 + 0.95 * pow( 1.0 - NV, 5.0 ) ), alb * 3.0 + 0.2, uKind.z ) + emissive;
  }
  gl_FragColor = vec4( fogged( c, vP ), opacity );
}`;
/** Простое стекло города: прозрачное, видно по отсветам. */
export const PANE_FRAG = /* glsl */ `${FRAG_HEAD}
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( gl_FrontFacing ? vN : -vN ), R = reflect( -V, N );
  float NV = clamp( dot( N, V ), 0.0, 1.0 ), F = 0.05 + 0.85 * pow( 1.0 - NV, 4.0 ), k = fogK( d );
  vec3 S = skyTone( vec3( R.x, abs( R.y ), R.z ) ) * 1.3 + streetHue( vP.xz + R.xz * 9.0, 1.0 ) * ( 0.12 + 0.5 * smoothstep( 0.5, 0.75, texture2D( tN, R.xy * 0.4 + vP.xz * 0.02 ).r ) );
  float drop = smoothstep( 0.72, 0.8, texture2D( tN, vP.xy * 1.7 + vP.zz * 1.3 ).b ) * aWET;
  gl_FragColor = vec4( fogged( S, vP ), clamp( F + 0.10 + drop * 0.2, 0.0, 1.0 ) * ( 1.0 - k * 0.7 ) );
}`;
export const SIGN_VERT = vert(/* glsl */ `attribute vec4 aUv, aGlow; flat varying vec4 vG; varying vec2 vT;`, /* glsl */ `vG = aGlow; vT = mix( aUv.xy, aUv.zw, uv );`);
const NEON = (j: number) => palette.neon.map((c, i) => (i < 7 ? `h < ${i}.5 ? ${rgb(c[j])} : ` : rgb(c[j]))).join('');
export const SIGN_FRAG = /* glsl */ `${FRAG_HEAD}
flat varying vec4 vG; varying vec2 vT; uniform sampler2D tSign;
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( gl_FrontFacing ? vN : -vN );
  vec3 m = texture2D( tSign, vT ).rgb; float h = vG.x; vec3 a = ${NEON(0)}, b = ${NEON(1)};
  float k = vG.y, t = aTIME + vG.w * 91.0;
  if ( vG.z > 0.5 && aCALM < 0.5 ) {
    if ( vG.z < 1.5 ) { float s = floor( t * 14.0 ), e = step( 0.93, h11( floor( t * 0.23 ) + vG.w * 7.0 ) ); k *= 1.0 - e * step( 0.45, h11( s ) ) * 0.8; }
    else k *= 0.45 + 0.75 * smoothstep( 0.25, 0.0, abs( fract( vU.y + vU.x * 0.2 + t * 0.35 ) - 0.5 ) - 0.1 );
  }
  /* сердцевина трубки белее края */
  float core = smoothstep( 0.55, 1.0, m.r );
  vec3 e = ( mix( a, a + 0.22, core ) * m.r * 2.6 + vec3( 1.0, 0.95, 0.88 ) * m.g * 1.5 + b * m.b * 1.05 ) * k * uA[${3}].w * ( aPASS.x > 0.5 ? 3.6 : 1.0 );
  vec3 face = vec3( 0.030, 0.030, 0.036 ) * ( streetLight( vP, N, 0.3 ) + 0.4 * aGLOW ) + streetHue( vP.xz + N.xz * 4.0, 2.0 ) * 0.012;
  /* мокрый воздух съедает яркость медленнее, чем форму */
  vec3 c = face + e; float f = fogK( d ); c = mix( c, fogTone( vP, -V ) + e * 0.35, f );
  gl_FragColor = vec4( c, 1.0 );
}`;
export const SHOP_VERT = vert(/* glsl */ `attribute vec4 aSize, aLook; varying vec2 vQ; flat varying vec4 vSz, vLk;`, /* glsl */ `vSz = aSize; vLk = aLook; vQ = vec2( uv.x * aSize.x, uv.y * aSize.y );`);
/** Первый этаж: витрина с глубиной, дверь, вывеска-козырёк рисует декоратор. */
export const SHOP_FRAG = /* glsl */ `${FRAG_HEAD}
varying vec2 vQ; flat varying vec4 vSz, vLk; uniform sampler2D tShops; uniform float uShops;
float box( vec2 p, vec2 c, vec2 h, float a ) { vec2 q = abs( p - c ) - h; return smoothstep( a, -a, max( q.x, q.y ) ); }
/* полки с товаром: g — координаты, м */
vec3 goods( vec2 g, float s ) { vec2 q = g / vec2( 0.11, 0.42 ); vec2 i = floor( q ), f = fract( q ); vec3 h = h23( i + s ); float body = step( abs( f.x - 0.5 ), 0.36 + 0.1 * h.x ) * step( f.y, 0.45 + 0.4 * h.y ) * step( 0.08, f.y ); vec3 k = 0.45 + 0.35 * cos( 6.283 * ( h.z + vec3( 0.0, 0.33, 0.67 ) ) ); return mix( vec3( 0.20 ), max( k, 0.06 ), body ) * ( 0.75 + 0.5 * f.y ) + step( f.y, 0.07 ) * 0.35; }
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( vN ), R3 = normalize( cross( vec3( 0.0, 1.0, 0.0 ), N ) );
  float W = vSz.x, H = vSz.y, kind = floor( vLk.x + 0.5 ), on = vLk.z, s = vSz.w, x = vQ.x, y = vQ.y, a = max( fwidth( x ), fwidth( y ) ) * 0.8; vec3 h = h23( vec2( s * 0.017, s * 0.0031 + 4.0 ) );
  vec3 wall = mix( vec3( 0.16, 0.12, 0.10 ), vec3( 0.20, 0.21, 0.24 ), step( 0.5, h.x ) ) * ( 0.5 + 0.6 * vLk.y ) * ( 0.7 + 0.5 * texture2D( tN, vQ * 0.3 + h.xy ).r );
  vec3 E = streetLight( vP + N * 0.05, N, 0.12 ) + aGLOW * 0.10 + aHOR * 0.2 + headlight( vP, N ), c = wall * E, r = vec3( dot( -V, R3 ), -V.y, max( dot( V, N ), 0.04 ) );
  /* проём: низ, верх, поля; цвет и сила света внутри, глубина */
  vec4 o = vec4( 0.35, 0.25, 0.45, H - 0.75 ); vec3 lamp = vec3( 1.0, 0.82, 0.58 ); float pw = 1.0, deep = 3.2, mull = 1.6, door = 0.0, dark = 0.0, frost = 0.0;
  if ( kind < 0.5 ) { lamp = mix( vec3( 1.0, 0.78, 0.50 ), vec3( 0.95, 0.95, 0.88 ), step( 0.55, h.y ) ); pw = 1.25; }
  else if ( kind < 1.5 ) { o = vec4( 0.15, 0.15, 0.12, H - 0.7 ); lamp = vec3( 0.90, 1.0, 0.96 ); pw = 1.9; deep = 5.0; mull = 1.9; }
  else if ( kind < 2.5 ) { o = vec4( 0.5, W * 0.45, 0.95, 2.1 ); lamp = mix( vec3( 1.0, 0.42, 0.16 ), vec3( 1.0, 0.25, 0.32 ), step( 0.7, h.y ) ); pw = 0.9; frost = 0.75; mull = 0.45; }
  else if ( kind < 3.5 ) { lamp = vec3( 0.80, 0.90, 1.0 ); pw = 0.35; deep = 6.0; mull = 1.4; }
  else if ( kind < 4.5 ) { o = vec4( W * 0.28, W * 0.28, 0.02, 2.7 ); lamp = vec3( 1.0, 0.80, 0.52 ); pw = 0.9; deep = 5.0; mull = 1.2; }
  else if ( kind < 5.5 ) { o = vec4( W * 0.55, 0.8, 1.0, 2.1 ); lamp = vec3( 1.0, 0.70, 0.40 ); pw = 0.55; frost = 0.9; }
  else if ( kind < 6.5 ) { o = vec4( 0.4, 0.4, 0.02, H - 0.8 ); dark = 1.0; }
  else if ( kind < 7.5 ) { o = vec4( 0.6, 0.6, 0.05, H - 0.6 ); lamp = vec3( 1.0, 0.72, 0.42 ); pw = 1.5; deep = 6.0; mull = 1.8; }
  else dark = h.z < 0.5 ? 1.0 : 2.0;
  if ( on < 0.05 && kind < 2.5 ) dark = 1.0;
  float win = step( dark, 1.5 ) * smoothstep( -a, a, x - o.x ) * smoothstep( -a, a, W - o.y - x ) * smoothstep( -a, a, y - o.z ) * smoothstep( a, -a, y - o.w );
  if ( win > 0.002 ) {
    vec3 g; float pier = 9.0;
    if ( dark > 0.5 ) { /* роллета */ float w = abs( fract( y / 0.085 ) - 0.5 ); g = mix( vec3( 0.20, 0.21, 0.23 ), vec3( 0.24, 0.20, 0.17 ), h.y ) * ( mix( 0.55 + 0.9 * w, 1.0, clamp( a * 14.0, 0.0, 1.0 ) ) ) * ( 0.7 + 0.5 * texture2D( tN, vQ * 0.17 + h.yz ).g ) * E; }
    else {
      if ( uShops > 0.5 ) { /* снимок лавки стоит за стеклом: при движении сдвигается */
        float ow = W - o.x - o.y, wt = ow / max( 1.0, floor( ow / 4.6 + 0.5 ) ), bx = ( x - o.x ) / wt, bay = floor( bx ), odd = mod( bay, 2.0 ), oh = o.w - o.z;
        /* широкая витрина — несколько отделов через столб, у каждого свой снимок или свой кусок снимка; ничего не отражается и не повторяется встык */
        float ix = kind < 0.5 ? mod( floor( h.z * 4.99 ) + bay * ( 1.0 + floor( h.x * 2.99 ) ), 5.0 ) : kind < 1.5 ? 4.0 : kind < 2.5 ? 5.0 : kind < 3.5 ? 7.0 : 6.0; if ( ix == 4.0 && kind < 0.5 ) ix = 7.0;
        float zx = min( 0.80, 0.80 * wt / 3.4 ), zy = clamp( zx * oh / wt * 1.5, 0.55, 0.86 ); float part = kind > 0.5 ? odd : 0.0; /* второй отдел той же лавки — ближе и сбоку */ zx *= 1.0 - 0.36 * part; zy *= 1.0 - 0.36 * part; vec2 pl = clamp( r.xy / r.z, -1.6, 1.6 ) * ( 1.0 - vec2( zx, zy ) ) * vec2( 0.26, 0.28 ) * ( 1.0 - 0.6 * part );
        vec2 f = clamp( vec2( 0.5 - part * ( h.y < 0.5 ? 0.19 : -0.19 ) + ( bx - bay - 0.5 ) * zx, 0.5 + ( ( y - o.z ) / oh - 0.5 ) * zy ) + pl, 0.012, 0.988 );
        pier = min( bx - bay, 1.0 - bx + bay ) * wt;
        vec3 al = textureGrad( tShops, ( vec2( mod( ix, 4.0 ), 1.0 - floor( ix / 4.0 ) ) + f ) / vec2( 4.0, 2.0 ), vec2( a * 0.25 * zx / wt, 0.0 ), vec2( 0.0, a * 0.5 * zy / oh ) ).rgb; g = al * al * mix( vec3( 1.0 ), lamp, 0.35 ) * ( aPASS.x > 0.5 ? 2.6 : 1.5 );
      } else g = lamp * goods( vec2( x, y ) + r.xy / r.z, s ) * 0.8;
      /* силуэты у стекла: товар на подоконнике, люди внутри */
      vec2 pf = vec2( x - W * 0.5, y ) + r.xy * ( 0.45 / r.z ); float sx = floor( pf.x / 0.7 ), sh = h21( vec2( sx, s ) ), item = step( 0.35, sh ) * smoothstep( 0.03 + a, 0.0, length( max( abs( vec2( fract( pf.x / 0.7 ) * 0.7 - 0.35, pf.y - o.z - 0.02 ) ) - vec2( 0.10 + 0.13 * fract( sh * 7.0 ), 0.25 + 0.75 * fract( sh * 13.0 ) ), 0.0 ) ) - 0.03 ); if ( kind < 0.5 && uShops < 0.5 ) g = mix( g, lamp * ( 0.06 + 0.10 * h23( vec2( sx, s ) ) ), item * 0.9 );
      g = mix( g, lamp * ( 0.42 + 0.3 * y / H ), frost ) * pw * max( on, kind > 2.5 ? 0.6 : 0.0 );
      float NV = max( dot( N, V ), 0.0 ), fr = 0.04 + 0.7 * pow( 1.0 - NV, 4.0 ); vec3 rd = reflect( -V, N ); g = mix( g, skyTone( vec3( rd.x, abs( rd.y ), rd.z ) ) + streetHue( vP.xz + rd.xz * 10.0, 1.5 ) * 0.25, fr );
      float m = abs( mod( x - o.x, mull ) ); m = min( m, mull - m ); m = min( m, min( min( x - o.x, W - o.y - x ), min( y - o.z, o.w - y ) ) ); if ( kind > 1.5 && kind < 2.5 || kind > 4.5 && kind < 5.5 ) m = min( m, abs( mod( y - o.z + 0.2, 0.4 ) - 0.2 ) );
      g = mix( g, vec3( 0.05 ) * E, smoothstep( 0.035 + a, 0.035 - a, m ) / ( 1.0 + a * 8.0 ) );
      if ( frost < 0.1 ) g = mix( g, wall * E, smoothstep( 0.11 + a, 0.11 - a, pier ) );
    }
    c = mix( c, g, win );
  }
  /* дверь бара и дома */
  if ( kind > 1.5 && kind < 2.5 || kind > 4.5 && kind < 5.5 ) { vec2 dc = vec2( kind < 3.0 ? W * 0.76 : W * 0.24, 1.08 ); float k = box( vQ, dc, vec2( 0.50, 1.06 ), a ), g = box( vQ, dc + vec2( 0.0, 0.35 ), vec2( 0.26, 0.45 ), a ); vec3 dr = mix( vec3( 0.10, 0.035, 0.03 ), vec3( 0.03, 0.05, 0.07 ), h.z ) * E * 1.6; dr = mix( dr, lamp * 0.8 * pw, g * step( 0.05, on + step( 4.0, kind ) ) ); c = mix( c, dr, k ); }
  c *= 0.7 + 0.3 * smoothstep( 0.0, 0.5, y );
  gl_FragColor = vec4( fogged( c, vP ), 1.0 );
}`;
/** Лицо торгового автомата: три ряда банок, реклама, монетник, окно выдачи. Раскладка UV — у модельера Б. */
export const VEND_FRAG = /* glsl */ `${FRAG_HEAD}
float inb( vec2 p, vec4 r, float a ) { vec2 q = smoothstep( r.xz - a, r.xz + a, p ) * smoothstep( r.yw + a, r.yw - a, p ); return q.x * q.y; }
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( vN ); vec2 u = vU, m = vec2( 0.92, 1.62 ); float a = max( fwidth( u.x ), fwidth( u.y ) ) + 1e-4;
  float s = floor( fract( vN.x + dot( floor( ( vP - vO ) * 0.1 ), vec3( 0.13, 0.0, 0.37 ) ) ) * 7.0 ); vec3 body = baseColor().rgb, E = streetLight( vP, N, 0.3 ) + headlight( vP, N ) + aGLOW * 0.1, c = body * 0.55 * E;
  float w = inb( u, vec4( -9.0, 9.0, 0.46, 0.95 ), a );
  if ( w > 0.0 && ( u.x > 0.06 - a && u.x < 0.94 + a || u.x > 1.0 || u.x < 0.0 ) ) {
    float r = ( u.y - 0.46 ) / 0.16333, row = floor( r ), fy = fract( r ); float gx = ( u.x - 0.06 ) / 0.11, id = floor( gx ), fx = fract( gx ) - 0.5; vec3 h = h23( vec2( id, row ) + s * 3.0 );
    float bottle = step( 0.62, h.x ), hw = mix( 0.27, bottle > 0.5 && fy > 0.70 ? 0.12 : 0.25, bottle ), top = mix( 0.74, 0.90, bottle ), k = smoothstep( hw + a * 9.0, hw - a * 9.0, abs( fx ) ) * step( 0.24, fy ) * step( fy, top );
    vec3 can = 0.5 + 0.5 * cos( 6.283 * ( h.y + vec3( 0.0, 0.33, 0.67 ) ) ); can = mix( can * can, vec3( 0.9 ), step( 0.75, h.z ) * 0.8 ); float band = step( abs( fy - 0.48 ), 0.08 + 0.06 * h.z ); can = mix( can, vec3( 0.95, 0.93, 0.86 ), band * 0.8 ); can *= 0.45 + 0.75 * sqrt( max( 1.0 - fx * fx / ( hw * hw ), 0.0 ) );
    vec3 g = mix( vec3( 0.72, 0.80, 0.86 ) * ( 0.55 + 0.5 * fy ), can * 1.15, k ); float strip = step( fy, 0.19 ); g = mix( g, vec3( 0.92, 0.94, 0.9 ) * 0.8, strip ); float bt = smoothstep( 0.12 + a * 9.0, 0.12, max( abs( fx ), abs( fy - 0.095 ) * 1.6 ) ); g = mix( g, h.z > 0.85 ? vec3( 1.0, 0.15, 0.08 ) : vec3( 0.12, 0.45, 0.9 ), bt * 0.85 );
    c = mix( c, g * 1.5, w );
  }
  if ( u.x > 0.0 && u.x < 1.0 ) {
    float ad = inb( u, vec4( 0.06, 0.66, 0.24, 0.42 ), a ); vec2 q = ( u - vec2( 0.06, 0.24 ) ) / vec2( 0.60, 0.18 ); vec3 ac = mix( vec3( 0.9, 0.12, 0.10 ), vec3( 0.05, 0.25, 0.7 ), step( 3.0, s ) ); float wv = smoothstep( 0.03, 0.0, abs( q.y - 0.5 - 0.22 * sin( q.x * 7.0 ) ) - 0.06 ), sun = smoothstep( 0.24, 0.22, length( ( q - vec2( 0.78, 0.6 ) ) * vec2( 2.05, 1.0 ) ) ); c = mix( c, ( mix( ac, vec3( 1.0, 0.92, 0.8 ), max( wv, sun ) ) ) * 0.95, ad );
    float mo = inb( u, vec4( 0.70, 0.94, 0.24, 0.42 ), a ); vec3 mc = vec3( 0.16 ) * E; mc += vec3( 1.0, 0.18, 0.06 ) * inb( u, vec4( 0.73, 0.85, 0.375, 0.402 ), a ) * 1.4; mc += vec3( 0.3 ) * inb( u, vec4( 0.88, 0.90, 0.34, 0.40 ), a ); c = mix( c, mc, mo );
    float ta = inb( u, vec4( 0.12, 0.88, 0.05, 0.19 ), a ); c = mix( c, vec3( 0.018 ) + vec3( 0.05 ) * E * smoothstep( 0.05, 0.19, u.y ), ta );
  }
  c += streetHue( vP.xz + N.xz * 6.0, 2.0 ) * 0.02 + emissive;
  gl_FragColor = vec4( fogged( c, vP ), 1.0 );
}`;
