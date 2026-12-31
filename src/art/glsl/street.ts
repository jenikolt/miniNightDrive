// Город помимо домов, витрин и дороги: предметы, вывески, автоматы, светящееся, простое стекло.
import palette from '../palette.json';
import * as THREE from 'three';
import { FRAG_HEAD, vert } from './common';
export const rgb = (h: string) => {
  const c = new THREE.Color(h);
  return `vec3( ${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)} )`;
};
export const PROP_VERT = vert('', '');
/** Предметы. uKind: x — рисунок (0 гладкое, 1 бетон, 2 кирпич, 3 ржавчина, 4 листва, 5 ткань, 6 кора), y — блеск, z — металл, w — свечение цвета. */
export const PROP_FRAG = /* glsl */ `${FRAG_HEAD}
uniform vec4 uKind;
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( ( gl_FrontFacing ? vN : -vN ) + 1e-6 );
  vec3 alb = baseColor().rgb, c;
  if ( uKind.w > 0.001 ) c = ( alb * uKind.w + emissive ) * ( aPASS.x > 0.5 ? 2.2 : 1.0 );
  else {
    vec3 q = abs( N ); vec2 u = q.y > max( q.x, q.z ) ? vP.xz : q.x > q.z ? vP.zy : vP.xy; float fw = fwidth( u.x ) + fwidth( u.y );
    vec4 n = texture2D( tN, u * 0.23 ), n2 = texture2D( tN, u * vec2( 1.1, 0.35 ) );
    alb *= 0.72 + 0.56 * mix( n.r, n2.g, 0.5 );
    if ( uKind.x > 1.5 && uKind.x < 2.5 ) { vec2 b = vec2( u.x / 0.24, u.y / 0.085 ); b.x += 0.5 * mod( floor( b.y ), 2.0 ); vec2 f = abs( fract( b ) - 0.5 ); alb *= mix( ( 0.7 + 0.6 * h21( floor( b ) ) ) * ( 1.0 + 0.4 * smoothstep( 0.38, 0.46, max( f.x, f.y ) ) ), 1.0, clamp( fw * 9.0, 0.0, 1.0 ) ); }
    else if ( uKind.x > 2.5 && uKind.x < 3.5 ) alb = mix( alb, vec3( 0.045, 0.045, 0.055 ), smoothstep( 0.42, 0.6, n.g ) );
    else if ( uKind.x > 3.5 && uKind.x < 4.5 ) alb *= 0.6 + 0.9 * n2.b;
    else if ( uKind.x > 5.5 ) { vec2 b = vec2( atan( N.x, N.z ) * 0.35, vP.y * 0.11 ); float r = texture2D( tN, b * vec2( 2.0, 1.0 ) ).g, f = texture2D( tN, b * vec2( 9.0, 2.0 ) ).b; alb *= 0.35 + 1.1 * smoothstep( 0.32, 0.62, r * 0.55 + f * 0.45 ); }
    else if ( uKind.x > 0.5 && uKind.x < 1.5 && q.y < 0.5 && d < ( LEVEL > 1 ? 80.0 : 16.0 ) ) { /* бетон стен: ряды блоков, часть светлее, потёки, у земли темнее; видно и на заплатах во всю стену */
      float bx = q.x > q.z ? gP( vP ).y : gP( vP ).x; vec2 b = vec2( bx / 0.40, vP.y / 0.20 ); b.x += 0.5 * mod( floor( b.y ), 2.0 ); vec2 f = abs( fract( b ) - 0.5 );
      alb *= mix( ( 0.80 + 0.40 * h21( floor( b ) ) ) * ( 1.0 - 0.40 * smoothstep( 0.44, 0.48, max( f.x + 0.02, f.y ) ) ), 0.95, clamp( fw * 3.5, 0.0, 1.0 ) );
      vec4 s1 = texture2D( tN, vec2( bx * 0.29 + 0.02 * sin( vP.y * 0.6 ), vP.y * 0.013 ) ), s2 = texture2D( tN, vec2( bx, vP.y ) * 0.13 + 0.37 ); alb *= ( 0.72 + 0.56 * s1.b ) * ( 0.65 + 0.7 * s2.g ) * ( 1.0 + 0.22 * smoothstep( 0.58, 0.82, s1.g ) ) * ( 0.7 + 0.3 * smoothstep( 0.0, 1.4, vP.y ) );
      alb = mix( alb, vec3( 0.10, 0.060, 0.035 ), smoothstep( 0.55, 0.85, s1.r ) * 0.3 ); }
    float wrap = uKind.x > 3.5 && uKind.x < 5.5 ? 0.6 : 0.25;
    vec3 E = streetLight( vP, N, wrap ) + headlight( vP, N ) + aGLOW * 0.08 * ( 0.6 + 0.4 * N.y ); if ( uKind.x > 0.5 && uKind.x < 1.5 && q.y < 0.5 ) E += aGLOW * 0.07 + aHOR * 0.28; /* бетон у стены освещён тем же небом, что и сама стена */
    /* под одноцветным фонарём зелень теряет свой цвет, под белым остаётся зелёной */
    if ( uKind.x > 3.5 && uKind.x < 4.5 ) alb = leafTint( alb, E );
    c = alb * E * ( 1.0 - 0.3 * aWET );
    if ( uKind.x > 0.5 && uKind.x < 1.5 && q.y < 0.5 ) c += streetHue( vP.xz + N.xz * 3.0, 0.5 ) * 0.05 * ( 0.4 + aWET ) * ( 0.35 + n.r ) * exp( -vP.y * 0.16 );
    /* блеск: огни улицы с той стороны, куда уходит отражённый луч */
    vec3 R = reflect( -V, N ); float NV = clamp( dot( N, V ), 0.0, 1.0 ), gl = clamp( uKind.y + aWET * 0.25 * smoothstep( 0.0, 0.6, N.y ), 0.0, 1.0 );
    vec3 S = streetHue( vP.xz + R.xz * 7.0, 1.0 ) * ( 0.10 + 0.5 * smoothstep( 0.50, 0.75, texture2D( tN, R.xy * 0.5 + R.zz * 0.31 + vP.xz * 0.01 ).r ) ) * exp( -vP.y * 0.05 ) + skyTone( vec3( R.x, abs( R.y ), R.z ) );
    c += S * gl * mix( vec3( 0.05 + ( uKind.y > 0.25 ? 0.95 : 0.30 ) * pow( 1.0 - NV, 5.0 ) ), alb * 3.0 + 0.2, uKind.z ) + emissive;
  }
  gl_FragColor = vec4( fogged( c, vP ), opacity );
}`;
/** Простое стекло города: прозрачное, видно по отсветам. */
export const PANE_FRAG = /* glsl */ `${FRAG_HEAD}
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( ( gl_FrontFacing ? vN : -vN ) + 1e-6 ), R = reflect( -V, N );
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
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( ( gl_FrontFacing ? vN : -vN ) + 1e-6 );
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
/** Лицо торгового автомата: три ряда банок, реклама, монетник, окно выдачи. Раскладка UV — у модельера Б. */
export const VEND_FRAG = /* glsl */ `${FRAG_HEAD}
float inb( vec2 p, vec4 r, float a ) { vec2 q = smoothstep( r.xz - a, r.xz + a, p ) * smoothstep( r.yw + a, r.yw - a, p ); return q.x * q.y; }
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( vN + 1e-6 ); vec2 u = vU, m = vec2( 0.92, 1.62 ); float a = max( fwidth( u.x ), fwidth( u.y ) ) + 1e-4;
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
