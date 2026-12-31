// Плёнка. Один последний проход переводит свет в экранный цвет, добавляет ореолы и помехи и растягивает кадр на холст.
import { NOISE } from './common';
export const FILM_ID = { clean: 0, vhs: 1, film: 2 } as const;
export const COPY_FRAG = /* glsl */ `uniform sampler2D tMap; void main() { gl_FragColor = vec4( textureLod( tMap, vUv, 0.0 ).rgb, 1.0 ); }`;
export const DOWN_FRAG = /* glsl */ `uniform sampler2D tMap; uniform vec2 uPx; uniform float uFirst;
vec3 t( vec2 o ) { return clamp( textureLod( tMap, vUv + o * uPx, 0.0 ).rgb, 0.0, 12.0 ); }
/* яркие точки взвешены: одинокая искра не мигает в ореоле */
vec4 w( vec3 c ) { float k = uFirst > 0.5 ? 1.0 / ( 1.0 + max( c.r, max( c.g, c.b ) ) ) : 1.0; return vec4( c * k, k ); }
void main() { vec4 s = w( t( vec2( -1.0, -1.0 ) ) ) + w( t( vec2( 1.0, -1.0 ) ) ) + w( t( vec2( -1.0, 1.0 ) ) ) + w( t( vec2( 1.0, 1.0 ) ) ); gl_FragColor = vec4( s.rgb / s.a, 1.0 ); }`;
export const UP_FRAG = /* glsl */ `uniform sampler2D tMap, tAdd; uniform vec2 uPx;
void main() { vec3 s = vec3( 0.0 ); for ( int y = -1; y < 2; y ++ ) for ( int x = -1; x < 2; x ++ ) { float k = ( x == 0 ? 2.0 : 1.0 ) * ( y == 0 ? 2.0 : 1.0 ); s += textureLod( tMap, vUv + vec2( float( x ), float( y ) ) * uPx, 0.0 ).rgb * k; }
  gl_FragColor = vec4( mix( textureLod( tAdd, vUv, 0.0 ).rgb, s / 16.0, 0.62 ), 1.0 ); }`;
const TONE = /* glsl */ `
/* яркость сжимается по самому сильному каналу: неон остаётся цветным, белеет только очень яркое */
vec3 tone( vec3 c ) { c *= 1.6; float m = max( c.r, max( c.g, c.b ) ) + 1e-5, t = 1.0 - exp( -m * ( 1.0 + 0.25 * m ) / ( 1.0 + 0.12 * m ) ); vec3 o = c * t / m; o = mix( o, vec3( t ), 0.42 * smoothstep( 1.6, 9.0, m ) ); return o; }
vec3 srgb( vec3 c ) { return mix( c * 12.92, 1.055 * pow( max( c, 1e-5 ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); }
/* подъём теней в сине-лиловый: ночь не чёрная */
vec3 grade( vec3 c ) { c = srgb( tone( c ) ); float l = dot( c, vec3( 0.3, 0.59, 0.11 ) ); return c + vec3( 0.020, 0.016, 0.036 ) * ( 1.0 - l ) * ( 1.0 - l ); }
const mat3 YIQ = mat3( 0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312 ), RGB = mat3( 1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703 );`;
/** Цвет кассеты: мягче яркости и уезжает вправо. Первый проход уменьшает, второй тянет хвост. */
export const CHROMA_FRAG = /* glsl */ `uniform sampler2D tMap; uniform vec2 uSt; uniform float uGo; ${TONE}
void main() { vec3 s = vec3( 0.0 ); float w = 0.0;
  for ( int i = -3; i <= 9; i ++ ) { float x = float( i ), k = uGo > 0.5 ? ( x < 0.0 ? exp( x * 0.9 ) : exp( -x * 0.26 ) ) : exp( -x * x * 0.12 ); vec3 c = textureLod( tMap, vUv - vec2( uSt.x * x, 0.0 ), 0.0 ).rgb; if ( uGo < 0.5 ) c = YIQ * grade( c ); s += c * k; w += k; }
  gl_FragColor = vec4( s / w, 1.0 ); }`;
export const FILM_FRAG = /* glsl */ `uniform sampler2D tFrame, tBloom, tWide, tChroma; uniform vec4 uRes, uFilm, uSlip; ${NOISE} ${TONE}
vec3 at( vec2 u ) { return textureLod( tFrame, u, 0.0 ).rgb; }
void main() {
  vec2 u = vUv, px = 1.0 / uRes.xy; float k = uFilm.y, T = uFilm.z; vec3 c;
  if ( uFilm.x > 0.5 && uFilm.x < 1.5 ) { /* видеокассета, строк около 480 */
    float ln = floor( u.y * 480.0 ), fr = floor( T * 30.0 ), j = ( h21( vec2( ln, fr ) ) - 0.5 ) * 0.0011 * k + sin( u.y * 9.0 + T * 1.3 ) * 0.0006 * k;
    /* внизу — полоска переключения головок */
    float hs = smoothstep( 0.013, 0.0, u.y ) * k; j += hs * ( 0.010 + 0.014 * h21( vec2( ln, fr + 3.0 ) ) );
    /* редкий срыв: строки уезжают волной */
    float sl = uSlip.x * k; if ( sl > 0.0 ) { float y = fract( u.y + uSlip.y ); j += sl * ( 0.05 * exp( -y * 9.0 ) * ( 0.6 + 0.4 * h21( vec2( ln, fr ) ) ) + 0.006 * sin( u.y * 60.0 + T * 40.0 ) ); }
    u.x += j;
    vec3 a = grade( at( u ) + textureLod( tBloom, u, 0.0 ).rgb * 0.10 + textureLod( tWide, u, 0.0 ).rgb * 0.03 ), b = grade( at( u - vec2( px.x * 1.6, 0.0 ) ) ), d = grade( at( u + vec2( px.x * 1.6, 0.0 ) ) );
    float ya = ( YIQ * a ).x, yb = ( YIQ * b ).x, yd = ( YIQ * d ).x, y = mix( ya, ( ya * 2.0 + yb + yd ) * 0.25, 0.75 * k );
    /* звон: за резким краем справа тонкая светлая тень */
    float ye = dot( grade( at( u - vec2( px.x * 5.0, 0.0 ) ) ), vec3( 0.299, 0.587, 0.114 ) ); y += ( y - ye ) * 0.13 * k;
    #if LEVEL > 1
      vec2 q = ( YIQ * a ).yz, qc = textureLod( tChroma, u - vec2( 0.0018, 0.0 ), 0.0 ).yz;
    #else
      vec2 q = ( YIQ * a ).yz; vec3 lo = grade( textureLod( tChroma, u - vec2( 0.0045, 0.0 ), 0.0 ).rgb ) + grade( textureLod( tChroma, u - vec2( 0.0125, 0.0 ), 0.0 ).rgb ); vec2 qc = ( YIQ * lo ).yz * 0.5;
    #endif
    /* цвет растекается, но на тёмное и серое почти не ложится: иначе вокруг рук красная кайма */
    float lim = length( q ) * 1.5 + 0.35 * max( y, 0.0 ) + 0.01; qc *= 1.24; qc *= min( 1.0, lim / ( length( qc ) + 1e-4 ) );
    q = mix( q, qc, min( k * 1.35, 0.95 ) );
    /* шум: длинные чёрточки вдоль строки, в тенях сильнее; цвет шумит крупными пятнами */
    vec2 g = vec2( floor( u.x * 210.0 + h11( ln + fr ) * 9.0 ), ln ); float n = h21( g + fr * 17.0 ) + h21( vec2( floor( u.x * 640.0 ), ln ) + fr * 31.0 ) - 1.0; y += n * 0.040 * k * ( 1.15 - y );
    q += ( h22( vec2( floor( u.x * 60.0 ), floor( ln / 3.0 ) ) + fr * 7.0 ) - 0.5 ) * 0.028 * k;
    float dr = step( 0.99955 - 0.0006 * sl, h21( vec2( ln, fr + 11.0 ) ) ) * smoothstep( 0.0, 0.05, fract( u.x * 1.0 + h11( ln ) ) ) * smoothstep( 0.22, 0.05, fract( u.x + h11( ln ) ) ); y += dr * 0.35 * k * ( 1.0 - uFilm.w );
    c = RGB * vec3( y, q ); c = mix( c, vec3( 0.5 * h21( vec2( floor( u.x * 180.0 ), ln ) + fr ) ), hs * 0.22 );
    #if LEVEL > 1
      c *= 1.0 - 0.055 * k * ( 0.5 + 0.5 * cos( u.y * 480.0 * 6.2831853 ) ) * smoothstep( 700.0, 1000.0, uRes.w );
    #endif
    c = mix( c, c * 0.985 + 0.014, k );
  } else {
    float cin = step( 1.5, uFilm.x ) * k; if ( cin > 0.0 ) u += vec2( sin( T * 2.1 ) + sin( T * 5.3 ), cos( T * 1.7 ) + sin( T * 4.1 ) ) * 0.00022 * cin * ( 1.0 - uFilm.w );
    vec3 x = at( u ), bl = textureLod( tBloom, u, 0.0 ).rgb, wd = textureLod( tWide, u, 0.0 ).rgb; if ( cin > 0.0 ) x = mix( x, ( x * 2.0 + at( u + px * 0.8 ) + at( u - px * 0.8 ) ) * 0.25, cin * 0.7 );
    /* ореол плёнки: красный слой светится вокруг ярких мест */
    x += bl * mix( vec3( 0.075 ), vec3( 0.17, 0.07, 0.045 ), cin ) + wd * mix( vec3( 0.03 ), vec3( 0.07, 0.035, 0.03 ), cin );
    c = grade( x );
    if ( cin > 0.0 ) { float l = dot( c, vec3( 0.33 ) ); vec2 g = gl_FragCoord.xy * ( 720.0 / uRes.w ); vec3 n = h23( floor( g * 1.4 ) + floor( T * 24.0 ) * 13.7 ) + h23( floor( g * 0.7 ) + floor( T * 24.0 ) * 7.1 ) - 1.0; c += mix( vec3( n.x ), n, 0.35 ) * 0.075 * cin * ( 0.35 + l * ( 1.0 - l ) * 2.6 ); c = mix( c, c * c * ( 3.0 - 2.0 * c ) * vec3( 1.02, 1.0, 0.95 ) + vec3( 0.012, 0.006, 0.016 ), 0.40 * cin ); }
  }
  vec2 v = vUv - 0.5; c *= 1.0 - dot( v, v ) * mix( 0.28, 0.5, k * step( 0.5, uFilm.x ) );
  c += ( ign( gl_FragCoord.xy ) - 0.5 ) / 255.0;
  gl_FragColor = vec4( c, 1.0 );
}`;
