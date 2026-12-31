// Небо: тучи, подсвеченные снизу, и дальний город — тёмная полоса крыш, группы башен с провалами, редкие огни, три приметных силуэта.
// Направления постоянны в мире: при повороте машины город уходит вбок.
import { COMMON } from './common';
export const SKY_FRAG = /* glsl */ `varying vec3 vD; ${COMMON}
/* Где вокруг стоят высокие дома: 0 — провал, 1 — середина группы */
float cluster( float az ) { float a = 0.5 + 0.5 * sin( az * 3.0 + 0.6 + 1.1 * sin( az * 2.0 ) ), b = 0.5 + 0.5 * sin( az * 7.0 + 2.0 ); return smoothstep( 0.42, 0.95, a * 0.8 + b * 0.32 ); }
/* Ряд башен: n — сколько клеток по кругу, low и top — тангенс высоты. Ответ: свет окон, закрытость; red — маячки */
vec4 towers( float az, float y, float n, float low, float top, float s, float dim, float px, inout float red ) {
  float q = ( az / 6.28318 + 0.5 ) * n, i = floor( q ), f = fract( q ); vec4 o = vec4( 0.0 );
  for ( int j = -1; j < 1; j ++ ) { /* башня может залезть на соседнюю клетку: ширина и шаг неровные */
    float id = mod( i + float( j ), n ), x = f - float( j ); vec3 h = h23( vec2( id, s ) ), h2 = h23( vec2( id, s + 5.0 ) ); float w = 0.35 + 0.95 * h.x * h.x, x0 = h2.x * 0.6, cl = cluster( ( id / n - 0.5 ) * 6.28318 );
    float H = low * ( 0.5 + 0.7 * h.y ) + top * cl * ( 0.25 + 0.75 * h.y * h.y ), u = ( x - x0 ) / w; if ( u < 0.0 || u > 1.0 ) continue;
    /* верх: ступень, скос, шпиль */
    float e = abs( u - 0.5 ), T = H * ( h2.y < 0.35 ? ( e > 0.27 ? 0.82 : 1.0 ) : h2.y < 0.5 ? 0.88 + 0.12 * u : 1.0 ); if ( h2.y > 0.86 && cl > 0.5 ) T = max( T, H + 0.030 * smoothstep( 0.05, 0.0, e ) );
    float in0 = smoothstep( T + px, T - px, y ); if ( in0 <= 0.0 ) continue;
    /* огни: у половины башен почти никого, верхние этажи тёмные, изредка светится целый этаж */
    vec2 g = vec2( u * w * 6.28318 / n / 0.0052, y / 0.0056 ), gi = floor( g ), gf = abs( fract( g ) - 0.5 ); vec3 r = h23( gi + id * 3.0 + s ); float dens = h2.z < 0.45 ? 0.015 : 0.05 + 0.10 * h.z, floorOn = step( 0.975, h21( vec2( gi.y, id + s ) ) ) * step( 0.45, h2.z );
    float a = clamp( px / 0.0052, 0.0, 1.0 ), win = max( step( 1.0 - dens, r.x ), floorOn * step( 0.25, r.x ) ) * mix( step( max( gf.x, gf.y ), 0.33 ), 0.44, a ) * step( y, T * ( 0.80 + 0.12 * h.x ) - 0.004 ) * step( 0.012, y );
    vec3 c = r.y < 0.55 ? vec3( 1.0, 0.62, 0.30 ) : r.y < 0.8 ? vec3( 1.0, 0.84, 0.62 ) : r.y < 0.93 ? vec3( 0.70, 0.84, 1.0 ) : vec3( 0.55, 1.0, 0.82 );
    o = vec4( c * win * dim * ( 0.15 + 1.1 * r.z * r.z ), in0 );
    float mk = step( 0.80, h.z ) * step( 0.35, cl ) * mix( smoothstep( -0.3, 0.5, sin( aTIME * 1.5 + h.y * 40.0 ) ), 0.7, aCALM ); vec2 m = vec2( ( u - 0.5 ) * w * 6.28318 / n, y - T + 0.003 ); red += mk * smoothstep( 0.0030, 0.0008, length( m ) );
  }
  return o;
}
/* Приметы: телебашня, вантовый мост, высотка со светлой короной. x — угол от середины приметы */
vec4 marks( float az, float y, float px, inout float red ) {
  vec4 o = vec4( 0.0 ); float x = az - 0.62, blink = mix( smoothstep( -0.2, 0.6, sin( aTIME * 1.1 ) ), 0.7, aCALM );
  if ( abs( x ) < 0.05 ) { /* телебашня: ноги, две площадки, мачта */
    float w = 0.0014 + 0.030 * pow( clamp( 1.0 - y / 0.190, 0.0, 1.0 ), 2.6 ), in0 = smoothstep( w + px, w - px, abs( x ) ) * smoothstep( 0.245, 0.243, y ); float leg = y < 0.055 ? smoothstep( w * 0.55 - px, w * 0.55 + px, abs( x ) ) : 1.0;
    float grid = 0.55 + 0.45 * step( 0.5, fract( y * 95.0 + abs( x ) * 60.0 ) ); float deck = smoothstep( 0.0085 + px, 0.0085 - px, abs( x ) ) * smoothstep( 0.0045 + px, 0.0045 - px, abs( y - 0.118 ) ) + smoothstep( 0.0050 + px, 0.0050 - px, abs( x ) ) * smoothstep( 0.0030 + px, 0.0030 - px, abs( y - 0.172 ) );
    vec3 lit = vec3( 1.0, 0.36, 0.12 ) * 0.15 * grid * ( 1.0 - 0.6 * y / 0.24 ); o = vec4( mix( lit, vec3( 1.0, 0.80, 0.52 ) * 0.42, min( deck, 1.0 ) ), max( in0 * leg, min( deck, 1.0 ) ) );
    red += blink * ( smoothstep( 0.0034, 0.0008, length( vec2( x, y - 0.243 ) ) ) + smoothstep( 0.0028, 0.0008, length( vec2( x, y - 0.205 ) ) ) );
  }
  x = az + 2.05;
  if ( abs( x ) < 0.34 ) { /* мост: два пилона, ванты, цепочка огней по полотну */
    float t = abs( abs( x ) - 0.13 ), H = 0.098, py = smoothstep( 0.0030 + px, 0.0030 - px, t ) * step( y, H ), deck = smoothstep( 0.0022 + px, 0.0022 - px, abs( y - 0.026 ) );
    float cab = mix( H, 0.030, pow( clamp( t / 0.13, 0.0, 1.0 ), 0.75 ) ), cb = smoothstep( px * 1.4 + 0.0006, 0.0, abs( y - cab ) ) * 0.8, hang = step( y, cab ) * step( 0.026, y ) * smoothstep( px, 0.0, abs( fract( x * 55.0 ) - 0.5 ) / 55.0 ) * 0.35;
    float lamp = smoothstep( 0.0024, 0.0008, length( vec2( ( fract( x * 38.0 ) - 0.5 ) / 38.0, y - 0.031 ) ) ), bead = smoothstep( 0.0020, 0.0006, length( vec2( ( fract( x * 60.0 ) - 0.5 ) / 60.0, y - cab ) ) );
    float in0 = max( max( py, deck ), max( cb, hang ) ) * smoothstep( 0.34, 0.30, abs( x ) ); vec4 b = vec4( vec3( 0.45, 0.75, 1.0 ) * 0.07 * py + vec3( 1.0, 0.66, 0.32 ) * lamp * 0.55 + vec3( 0.80, 0.92, 1.0 ) * bead * 0.22, max( in0, max( lamp, bead ) ) );
    o = mix( o, b, step( 0.001, b.a ) ); red += blink * smoothstep( 0.0034, 0.0008, length( vec2( t, y - H - 0.002 ) ) );
  }
  x = az - 2.55;
  if ( abs( x ) < 0.03 ) { /* высотка: уступы и светлая корона */
    float w = y < 0.110 ? 0.0235 : y < 0.150 ? 0.0165 : y < 0.176 ? 0.0095 : 0.0011, in0 = smoothstep( w + px, w - px, abs( x ) ) * step( y, 0.215 ), crown = smoothstep( 0.150, 0.152, y ) * step( y, 0.176 ) + 0.5 * smoothstep( 0.1475, 0.150, y ) * step( y, 0.1500 );
    vec2 g = vec2( x / 0.0042, y / 0.0056 ); float win = step( 0.91, h21( floor( g ) + 77.0 ) ) * step( abs( fract( g.x ) - 0.5 ), 0.25 ) * step( y, 0.14 ); vec4 b = vec4( vec3( 1.0, 0.70, 0.40 ) * win * 0.28 + vec3( 0.55, 1.0, 0.85 ) * crown * 0.20 * ( 0.6 + 0.4 * step( 0.4, fract( x * 260.0 ) ) ), in0 ); o = mix( o, b, in0 ); red += blink * smoothstep( 0.0034, 0.0008, length( vec2( x, y - 0.215 ) ) );
  }
  return o;
}
void main() {
  vec3 d = normalize( vD ); float az = atan( d.x, d.z ), h = max( d.y, 0.0 ); vec3 c = skyTone( vec3( d.x, h, d.z ) );
  vec2 cu = d.xz / ( h + 0.16 ) * 0.09 + vec2( aTIME * 0.0011, 0.0 ); float n = texture2D( tN, cu ).r * 0.65 + texture2D( tN, cu * 2.7 + 0.3 ).g * 0.35, cl = smoothstep( 0.40, 0.78, n );
  c += ( aGLOW * 0.32 + aHOR * 0.10 ) * cl * smoothstep( 0.0, 0.18, h ) * exp( -h * 1.4 );
  float y = d.y / max( length( d.xz ), 1e-3 );
  if ( y < 0.27 && y > -0.02 && ( aPASS.x < 0.5 || LEVEL > 1 ) ) {
    float px = max( fwidth( y ), 0.0006 ), r0 = 0.0, r1 = 0.0, seen = aPASS.x > 0.5 ? 2.5 : 1.0;
    /* тон силуэта — дымка того же направления, как у настоящего дома на пределе видимости: дальнее не бывает темнее ближнего. Чем дальше ряд и выше башня, тем ближе к небу */
    vec3 fog = skyTone( vec3( d.x, max( d.y * 0.7, 0.0 ) + 0.01, d.z ) ) * 1.03, base = c; float up = smoothstep( 0.0, 0.16, y );
    vec4 a = towers( az + 0.05, y, 118.0, 0.018, 0.150, 8.0, 0.17, px, r1 ); c = mix( c, mix( fog, base, 0.50 + 0.25 * up ), a.a ); c += a.rgb * a.a * ( 0.35 + 0.65 * up ) * seen;
    vec4 m = marks( az, y, px, r0 ); c = mix( c, mix( fog, base, 0.15 + 0.25 * up ), m.a ); c += m.rgb * m.a * ( 0.5 + 0.5 * up ) * seen;
    vec4 b = towers( az, y, 71.0, 0.022, 0.120, 3.0, 0.26, px, r0 ); c = mix( c, mix( fog, base, 0.10 + 0.30 * up ), b.a ); c += b.rgb * b.a * ( 0.35 + 0.65 * up ) * seen;
    /* полоса крыш внизу */
    float q = ( az / 6.28318 + 0.5 ) * 260.0, rh = h11( floor( q ) + 9.0 ), roof = 0.010 + 0.016 * rh * rh + 0.008 * texture2D( tN, vec2( az * 0.5, 0.3 ) ).r; float k = smoothstep( roof + px, roof - px, y ); c = mix( c, fog * 0.97, k );
    vec2 lg = vec2( q * 5.0, y / 0.0045 ); c += vec3( 1.0, 0.66, 0.34 ) * step( 0.955, h21( floor( lg ) ) ) * step( length( fract( lg ) - 0.5 ), 0.36 ) * k * 0.16 * seen;
    c += vec3( 1.0, 0.09, 0.05 ) * ( r0 * 0.60 + r1 * 0.25 * ( 1.0 - b.a ) ) * seen;
  }
  gl_FragColor = vec4( c, 1.0 );
}`;
