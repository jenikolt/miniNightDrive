// Общий кусок всех шейдеров: свет улицы из карты сверху, фары, дымка, случайные числа.
import { A } from '../shared';
export const NOISE = /* glsl */ `
float h11( float p ) { p = fract( p * 0.1031 ); p *= p + 33.33; p *= p + p; return fract( p ); }
float h21( vec2 p ) { vec3 q = fract( p.xyx * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
vec2 h22( vec2 p ) { vec3 q = fract( p.xyx * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.xx + q.yz ) * q.zy ); }
vec3 h23( vec2 p ) { vec3 q = fract( p.xyx * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yxz + 33.33 ); return fract( ( q.xxy + q.yzz ) * q.zyx ); }
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }`;
export const COMMON = /* glsl */ `
uniform vec4 uA[ 20 ]; uniform sampler2D tN; uniform sampler2D tF0, tF1;
#define aTIME uA[${A.TIME}].x
#define aRAIN uA[${A.TIME}].y
#define aWET uA[${A.TIME}].z
#define aHAZE uA[${A.TIME}].w
#define aZEN uA[${A.ZEN}].rgb
#define aCALM uA[${A.ZEN}].w
#define aHOR uA[${A.HOR}].rgb
#define aFOG uA[${A.HOR}].w
#define aGLOW uA[${A.GLOW}].rgb
#define aFIELD uA[${A.FIELD}]
#define aHLP uA[${A.HLP}]
#define aHLD uA[${A.HLD}].xyz
#define aPASS uA[${A.PASS}]
#define aAVG uA[${A.AVG}].rgb
#define aCOVER uA[${A.AVG}].w
#define aDIAL uA[${A.DIAL}].rgb
#define aSCALE uA[${A.SCALE}].rgb
#define aVEL uA[${A.VEL}].xyz
#define aODO uA[${A.VEL}].w
#define aEYE uA[${A.EYE}].xyz
#define aOUT uA[${A.EYE}].w
/* координаты рисунка: сдвиг мира их не меняет; масштаб — n/1024 */
#define gP( p ) ( ( p ).xz + uA[${A.ORG}].xy )
#define SC( n ) ( float( n ) / 1024.0 )
${NOISE}
/* Свет всех ламп улицы: карта сверху хранит цвет, среднее направление и высоту источника */
vec3 streetLight( vec3 p, vec3 n, float wrap ) {
  vec2 u = ( p.xz - aFIELD.xy ) * aFIELD.w + 0.5, e = abs( u - 0.5 );
  float edge = smoothstep( 0.5, 0.44, max( e.x, e.y ) ) * smoothstep( 140.0, 95.0, distance( p.xz, aEYE.xz ) );
  vec4 a = textureLod( tF0, u, 0.0 ), b = textureLod( tF1, u, 0.0 );
  vec3 m = b.xyz / max( b.w, 1e-3 ), L = vec3( m.x, m.y - p.y, m.z );
  float d0 = dot( m, m ) + 3.0, d1 = dot( L, L ) + 3.0, k = min( d0 / d1, 5.0 ), nl = dot( n, L ) * inversesqrt( d1 );
  /* плафоны и вывески светят вниз: выше них стена уходит в тень */
  k *= mix( 1.0, 0.16, smoothstep( m.y - 1.0, m.y + 4.5, p.y ) );
  vec3 c = a.rgb * k * max( ( nl + wrap ) / ( 1.0 + wrap ), 0.0 );
  /* рассеянный свет того же места: стены и мокрое возвращают часть */
  c += a.rgb * 0.07 * exp( -p.y * 0.16 );
  return mix( aGLOW * 0.35 * exp( -p.y * 0.10 ), c, edge );
}
/* Цвет улицы вокруг точки без направления; lod 0..6 */
vec3 streetHue( vec2 xz, float lod ) {
  vec2 u = ( xz - aFIELD.xy ) * aFIELD.w + 0.5, e = abs( u - 0.5 );
  return mix( aGLOW * 0.4, textureLod( tF0, u, lod ).rgb, smoothstep( 0.5, 0.42, max( e.x, e.y ) ) * smoothstep( 140.0, 95.0, distance( xz, aEYE.xz ) ) );
}
/* Ближний свет: два пятна, резкая граница сверху, правая сторона чуть дальше */
float beam( vec3 v, float side ) {
  vec3 r = vec3( -aHLD.z, 0.0, aHLD.x ); float z = dot( v, aHLD ), x = dot( v, r ) - side, y = v.y; if ( z < 0.2 ) return 0.0;
  float ax = x / z, ay = y / z, w = ax - 0.03;
  float top = smoothstep( 0.012 + 0.03 * smoothstep( 0.0, 0.2, ax ), -0.035, ay );
  return exp( -w * w * 7.0 ) * top * ( 0.30 + exp( -w * w * 34.0 - ( ay + 0.05 ) * ( ay + 0.05 ) * 220.0 ) * 1.5 ) / ( z * z * 0.010 + 1.0 );
}
vec3 headlight( vec3 p, vec3 n ) {
  if ( aHLP.w < 0.01 ) return vec3( 0.0 );
  vec3 v = p - aHLP.xyz; float d = length( v );
  return vec3( 1.0, 0.80, 0.55 ) * aHLP.w * ( beam( v, -0.6 ) + beam( v, 0.6 ) ) * clamp( dot( n, -v / d ) + 0.06, 0.0, 1.0 );
}
/* Лист в свете E: чем одноцветнее лампа, тем меньше остаётся зелёного */
vec3 leafTint( vec3 c, vec3 E ) { float hi = max( E.r, max( E.g, E.b ) ), m = 1.0 - min( E.r, min( E.g, E.b ) ) / max( hi, 1e-4 ); return mix( c, vec3( dot( c, vec3( 0.3, 0.5, 0.2 ) ) ), 0.85 * m ); }
/* Небо без силуэтов: для дымки и отражений */
vec3 skyTone( vec3 d ) {
  float h = max( d.y, 0.0 );
  vec3 c = mix( aZEN, aHOR, exp( -h * 3.2 ) );
  return c + aGLOW * 0.28 * exp( -h * 7.0 );
}
float fogK( float d ) { float x = d * aFOG; return 1.0 - exp( -x * sqrt( x ) ); }
vec3 fogTone( vec3 p, vec3 dir ) {
  vec3 mid = mix( cameraPosition, p, 0.65 );
  return skyTone( vec3( dir.x, max( dir.y * 0.7, 0.0 ) + 0.01, dir.z ) ) + streetHue( mid.xz, 4.0 ) * 0.075 * ( 0.5 + aHAZE ) * exp( -max( p.y, 0.0 ) * 0.035 );
}
vec3 fogged( vec3 c, vec3 p ) { vec3 v = p - cameraPosition; float d = length( v ); return mix( c, fogTone( p, v / d ), fogK( d ) ); }`;
/** Вершина: скиннинг, повторы, цвет экземпляра. body правит wp (сцена) и wn. */
export const vert = (pars: string, body: string, own = '') => /* glsl */ `
#include <common>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <skinning_pars_vertex>
varying vec3 vP, vN, vO; varying vec2 vU;
${pars}
void main() {
  #include <uv_vertex>
  #include <color_vertex>
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vO = position; vU = uv;
  vec4 wp = vec4( transformed, 1.0 ); vec3 wn = objectNormal;
  ${
    own ||
    `#ifdef USE_INSTANCING
    wp = instanceMatrix * wp; { mat3 im = mat3( instanceMatrix ); wn /= max( vec3( dot( im[ 0 ], im[ 0 ] ), dot( im[ 1 ], im[ 1 ] ), dot( im[ 2 ], im[ 2 ] ) ), 1e-10 ); wn = im * wn; }
  #endif
  wp = modelMatrix * wp; wn = mat3( modelMatrix ) * wn;`
  }
  ${body}
  vP = wp.xyz; { float l = dot( wn, wn ); vN = l > 1e-12 ? wn * inversesqrt( l ) : vec3( 0.0, 1.0, 0.0 ); } /* у тонких моделей нормаль бывает нулевой: normalize дал бы NaN на полэкрана */
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
/** Начало фрагмента: цвет материала, карта, цвет экземпляра. */
export const FRAG_HEAD = /* glsl */ `
#include <common>
#include <uv_pars_fragment>
#include <color_pars_fragment>
#include <map_pars_fragment>
uniform vec3 diffuse, emissive; uniform float roughness, metalness, opacity;
varying vec3 vP, vN, vO; varying vec2 vU;
${COMMON}
vec4 baseColor() {
  vec4 diffuseColor = vec4( diffuse, opacity );
  #include <map_fragment>
  #include <color_fragment>
  return diffuseColor;
}`;
