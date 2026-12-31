// Салон, руки и всё, что с машиной: тёмное, рисуется приборами, шкалой магнитолы и светом улицы через окна.
// Проход салона — координаты машины; те же материалы в городе (кузов снаружи) берут уличный свет.
import { CABIN } from '../../core/layout';
import { CABIN_LAMPS } from '../shared';
import { FRAG_HEAD, vert } from './common';
const f = (n: number) => n.toFixed(4),
  G = CABIN.glass,
  dy = G.top[1] - G.bottom[1],
  dz = G.top[2] - G.bottom[2],
  L = Math.hypot(dy, dz);
/** Нормаль лобового стекла наружу и направление вверх по стеклу. */
export const GLASS = { n: [0, dz / L, -dy / L] as const, up: [0, dy / L, dz / L] as const, len: L };
export const CABIN_LIGHT = /* glsl */ `
uniform vec4 uLP[ ${CABIN_LAMPS} ], uLC[ ${CABIN_LAMPS} ];
const vec3 GN = vec3( 0.0, ${f(GLASS.n[1])}, ${f(GLASS.n[2])} ), GT = vec3( 0.0, ${f(G.top[1])}, ${f(G.top[2])} );
/* Доля луча из точки салона наружу: лобовое, боковые, заднее; стойки и крыша не пускают. s — угловая мягкость */
float passOut( vec3 p, vec3 l, float s ) {
  if ( dot( GN, p - GT ) > 0.0 || p.y < 0.98 && p.z < -1.0 ) return 1.0; /* снаружи: капот, щётки */
  float tx = ( ( l.x > 0.0 ? 0.75 : -0.75 ) - p.x ) / ( l.x + ( l.x > 0.0 ? 1e-4 : -1e-4 ) ), g = dot( GN, l ), tg = g > 1e-3 ? dot( GN, GT - p ) / g : 99.0, tz = l.z > 1e-3 ? ( 1.35 - p.z ) / l.z : 99.0;
  float t = min( tx, min( tg, tz ) ), e = 0.006 + s * t; vec3 q = p + l * t; float v;
  if ( t == tg ) { float k = clamp( ( q.y - ${f(G.bottom[1])} ) / ${f(dy)}, 0.0, 1.0 ); v = smoothstep( ${f(G.bottom[1])} - e, ${f(G.bottom[1])} + e, q.y ) * smoothstep( ${f(G.top[1])} + e, ${f(G.top[1])} - e, q.y ) * smoothstep( e, -e, abs( q.x ) - mix( ${f(G.half[1])}, ${f(G.half[0])}, k ) ); }
  else if ( t == tx ) { float a = -0.86 + ( q.y - 0.98 ) * 1.35, w = smoothstep( a - e, a + e, q.z ) * smoothstep( 0.30 + e, 0.30 - e, q.z ) + smoothstep( 0.40 - e, 0.40 + e, q.z ) * smoothstep( 1.0 + e, 1.0 - e, q.z ); v = w * smoothstep( 0.965 - e, 0.965 + e, q.y ) * smoothstep( 1.325 + e, 1.325 - e, q.y ); }
  else v = smoothstep( 0.98 - e, 0.98 + e, q.y ) * smoothstep( 1.30 + e, 1.30 - e, q.y ) * smoothstep( 0.55 + e, 0.55 - e, abs( q.x ) );
  return v;
}
/* Светящийся прямоугольник окна как мягкий источник */
float pane( vec3 p, vec3 n, vec3 c, float a, float w ) { vec3 l = c - p; float r2 = dot( l, l ); return a * max( dot( n, l ) * inversesqrt( r2 + 1e-4 ) * ( 1.0 - w ) + w, 0.0 ) / ( r2 + 0.22 ); }
vec3 windows( vec3 p, vec3 n ) {
  float v = pane( p, n, vec3( 0.0, 1.17, -0.68 ), 0.30, 0.25 ) + pane( p, n, vec3( -0.76, 1.15, -0.05 ), 0.10, 0.22 ) + pane( p, n, vec3( 0.76, 1.15, -0.05 ), 0.10, 0.22 );
  /* ниже панели и подоконников темно */
  return aAVG * v * mix( 0.22, 1.0, smoothstep( 0.45, 1.05, p.y ) ) * mix( 1.0, 0.38, smoothstep( 1.22, 1.36, p.y ) );
}
/* Приборы и шкала магнитолы светят к водителю */
vec3 panelLight( vec3 p, vec3 n, vec3 c, vec3 col, float r, float w ) { vec3 l = c - p; float r2 = dot( l, l ), i = inversesqrt( r2 + 1e-5 ); l *= i; return col * max( ( dot( n, l ) + w ) / ( 1.0 + w ), 0.0 ) * smoothstep( -0.15, 0.7, -l.z ) * r / ( r + r2 ); }
const vec3 SHIFTC = vec3( ${f(CABIN.shifter.pivot[0])}, ${f(CABIN.shifter.pivot[1] + 0.17)}, ${f(CABIN.shifter.pivot[2] + 0.03)} ), CONS = SHIFTC + vec3( 0.16, 0.30, -0.16 );
const vec3 DIALC = vec3( ${f(CABIN.dials[0])}, ${f(CABIN.dials[1])}, ${f(CABIN.dials[2])} ), SCALEC = vec3( ${f(CABIN.stereo.at[0])}, ${f(CABIN.stereo.at[1])}, ${f(CABIN.stereo.at[2] + 0.02)} );`;
export const CABIN_VERT = vert(/* glsl */ `varying vec3 vNO;`, /* glsl */ `vNO = normal;`);
/** uKind.x — рисунок: 0 пластик, 1 кожа руля, 2 ткань сиденья, 3 потолок, 4 кожа рук, 5 рукав, 6 металл, 7 краска, 8 светится, 9 бумага, 10 ковёр, 11 джинсы. y — блеск, z — сила рисунка, w — свечение. */
export const CABIN_FRAG = /* glsl */ `${FRAG_HEAD}
varying vec3 vNO; uniform vec4 uKind; uniform sampler2D tCity, tSkin, tSkinA; uniform vec4 uSkin; uniform mat4 projectionMatrix;
${CABIN_LIGHT}
/* отражение того, что видно за стеклом: луч попадает в кадр города */
vec3 glassy( vec3 R, float lod ) {
  vec3 q = mat3( viewMatrix ) * R; if ( q.z > -0.05 ) return aAVG * 0.12;
  vec2 u = vec2( q.x * projectionMatrix[ 0 ][ 0 ], q.y * projectionMatrix[ 1 ][ 1 ] ) / -q.z; vec2 e = smoothstep( 1.35, 0.9, abs( u ) );
  return mix( aAVG * 0.12, textureLod( tCity, clamp( u * 0.5 + 0.5, 0.01, 0.99 ), lod ).rgb, e.x * e.y );
}
float ggx( float nh, float a ) { float a2 = a * a, k = nh * nh * ( a2 - 1.0 ) + 1.0; return a2 / ( 3.1416 * k * k ); }
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( gl_FrontFacing ? vN : -vN + 1e-6 ), alb = baseColor().rgb;
  float kind = floor( uKind.x + 0.5 ), rough = roughness, gloss = uKind.y;
  /* рисунок — от координат модели: едет вместе с предметом */
  vec3 an = abs( vNO ), o = vO; vec2 u = an.y > max( an.x, an.z ) ? o.xz : an.x > an.z ? o.zy : o.xy; float px = length( fwidth( u ) ); vec3 T1 = normalize( cross( N, vec3( 0.31, 0.2, 0.93 ) ) ), T2 = cross( N, T1 );
  vec2 b = vec2( 0.0 ); float cav = 1.0;
  if ( kind == 0.0 || kind == 1.0 ) { float s = kind == 1.0 ? 5.5 : 4.2, k = 1.0 / ( 1.0 + px * s * 700.0 ); vec4 g = texture2D( tN, u * s ), g2 = texture2D( tN, u * s * 2.7 + 0.3 ); b = ( vec2( g.b, g2.b ) - 0.5 ) * uKind.z * k; alb *= 1.0 + ( g.b - 0.5 ) * uKind.z * k; rough = clamp( rough + ( texture2D( tN, u * 1.7 ).r - 0.5 ) * 0.22, 0.1, 1.0 ); }
  else if ( kind == 2.0 || kind == 5.0 ) { /* ткань: саржа и ворс */
    float s = kind == 2.0 ? 2000.0 : 3000.0, k = smoothstep( 1.4, 0.3, px * s ); float w = sin( ( u.x + u.y ) * s ) * 0.5 + sin( ( u.x - u.y ) * s * 0.5 ) * 0.25; vec4 g = texture2D( tN, u * 3.1 ); alb *= ( 0.82 + 0.36 * g.r ) * ( 1.0 + w * 0.35 * k ); b = vec2( w, g.b - 0.5 ) * uKind.z * vec2( k, 1.0 ); }
  else if ( kind == 11.0 ) { /* джинсы: косая нить с белёсой основой, потёртости */
    vec4 g = texture2D( tN, u * 2.3 ), g2 = texture2D( tN, u * vec2( 60.0, 9.0 ) ); alb = mix( alb, vec3( 0.13, 0.18, 0.28 ), 0.20 * smoothstep( 0.45, 0.75, g.r ) + 0.12 * g2.b );
    #if LEVEL > 2
      float s = 2600.0, k = smoothstep( 2.2, 0.5, px * s ), w = sin( ( u.x + u.y * 0.55 ) * s ); alb *= 1.0 + 0.30 * w * k; b = vec2( w * k, g2.b - 0.5 ) * uKind.z * 0.7;
    #endif
    kind = 5.0; }
  else if ( kind == 3.0 || kind == 10.0 ) { vec4 g = texture2D( tN, u * 9.0 ); alb *= 0.8 + 0.4 * g.b; b = ( g.bg - 0.5 ) * uKind.z / ( 1.0 + px * 900.0 ); }
  else if ( kind == 4.0 ) { /* кожа: поры, пятна крови под кожей */
    vec4 g = texture2D( tN, u * 11.0 ), g2 = texture2D( tN, u * 4.0 + 0.4 ); float k = 1.0 / ( 1.0 + px * 2600.0 ); b = ( vec2( g.b, texture2D( tN, u.yx * 11.0 + 0.2 ).b ) - 0.5 ) * 0.34 * uKind.z * k; alb *= mix( vec3( 1.0 ), vec3( 1.06, 0.88, 0.84 ), smoothstep( 0.35, 0.75, g2.r ) ) * ( 0.94 + 0.12 * g2.g ); rough = clamp( rough + ( g.b - 0.5 ) * 0.25 * k, 0.2, 0.9 );
    if ( uSkin.x > 0.0 ) { vec3 m = texture2D( tSkin, vU ).xyz * 2.0 - 1.0; vec3 dp1 = dFdx( vP ), dp2 = dFdy( vP ); vec2 du1 = dFdx( vU ), du2 = dFdy( vU ); vec3 p2 = cross( dp2, N ), p1 = cross( N, dp1 ), T = p2 * du1.x + p1 * du2.x, B = p2 * du1.y + p1 * du2.y; float im = inversesqrt( max( max( dot( T, T ), dot( B, B ) ), 1e-20 ) ); N = normalize( T * im * m.x * uSkin.x + B * im * m.y * uSkin.x + N * m.z ); cav = mix( 1.0, texture2D( tSkinA, vU ).r, 0.6 ); } }
  else if ( kind == 6.0 ) rough = clamp( rough + ( texture2D( tN, u * 6.0 ).r - 0.5 ) * 0.15, 0.05, 1.0 );
  else if ( kind == 7.0 ) { vec3 h = vec3( texture2D( tN, u * 1.3 ).r ); alb *= 0.9 + 0.2 * h; }
  N = normalize( N + T1 * b.x + T2 * b.y );
  float NV = clamp( dot( N, V ), 0.02, 1.0 ); vec3 F0 = mix( vec3( 0.04 ), alb, metalness ), R = reflect( -V, N ), df = alb * ( 1.0 - metalness ), c;
  if ( aPASS.w < 0.5 ) { /* город: кузов на улице */
    c = df * ( streetLight( vP, N, 0.2 ) + headlight( vP, N ) + aGLOW * 0.08 );
    vec3 S = skyTone( vec3( R.x, abs( R.y ), R.z ) ) * 1.4 + streetHue( vP.xz + R.xz * 8.0, 1.0 ) * ( 0.10 + 0.8 * smoothstep( 0.52, 0.72, texture2D( tN, R.xy * 0.45 + R.zz * 0.2 + gP( vP ) * SC( 8 ) ).r ) );
    float drop = smoothstep( 0.60, 0.72, texture2D( tN, u * 5.0 ).b ) * aWET * smoothstep( -0.2, 0.5, N.y );
    c += S * ( F0 + ( 1.0 - F0 ) * pow( 1.0 - NV, 5.0 ) ) * gloss * ( 1.0 + drop * 1.6 );
    gl_FragColor = vec4( fogged( c + emissive + alb * uKind.w, vP ), 1.0 ); return;
  }
  vec3 dif = windows( vP, N ), spec = vec3( 0.0 ), thru = vec3( 0.0 ); float al = max( rough * rough, 0.02 ), skin = kind == 4.0 || kind == 9.0 ? 1.0 : 0.0;
  bool out0 = dot( GN, vP - GT ) > 0.0 || vP.y < 0.98 && vP.z < -1.0;
  if ( out0 ) dif += aAVG * 0.35 * ( N.y * 0.5 + 0.5 );
  vec3 wr = kind == 4.0 ? vec3( 0.34, 0.20, 0.15 ) : kind == 5.0 || kind == 2.0 ? vec3( 0.22 ) : vec3( 0.04 );
  for ( int i = 0; i < ${CABIN_LAMPS}; i ++ ) {
    vec3 e = uLC[ i ].rgb; if ( uLC[ i ].w < 0.003 ) continue;
    vec3 l = normalize( uLP[ i ].xyz - vP ); float nl = dot( N, l ); if ( nl < - wr.x && kind != 4.0 ) continue; float v = passOut( vP + N * 0.004, l, uLP[ i ].w ); if ( v < 0.002 ) continue; e *= v;
    dif += e * max( ( nl + wr ) / ( 1.0 + wr ), 0.0 );
    if ( nl > 0.0 ) { vec3 h = normalize( l + V ); spec += e * ggx( max( dot( N, h ), 0.0 ), al + 0.02 ) * nl * ( F0 + ( 1.0 - F0 ) * pow( 1.0 - max( dot( V, h ), 0.0 ), 5.0 ) ) * 0.5; }
    thru += e * pow( clamp( dot( V, -l ), 0.0, 1.0 ), 3.0 );
  }
  spec = min( spec, 3.0 );
  /* приборы: снизу-спереди, янтарь; шкала — слабее */
  vec3 pd = panelLight( vP, N, DIALC, aDIAL, 0.030, wr.x ), ps = panelLight( vP, N, SCALEC, aSCALE, 0.010, wr.x );
  if ( ! out0 ) { dif += pd + ps; vec3 ld = normalize( DIALC - vP ), h = normalize( ld + V ); spec += pd * ggx( max( dot( N, h ), 0.0 ), al + 0.08 ) * 0.03; }
  /* рычаг: отсвет магнитолы на консоли, чтобы его находил глаз */
  float con = smoothstep( 0.30, 0.12, distance( vP, SHIFTC ) ); vec3 rim = vec3( 0.0 );
  if ( con > 0.0 ) { vec3 l = CONS - vP; float r2 = dot( l, l ); l *= inversesqrt( r2 ); vec3 q = ( dot( aDIAL + aSCALE, vec3( 0.33 ) ) * vec3( 0.75, 0.66, 0.58 ) + aDIAL * 0.25 ) * con * 0.05 / ( 0.05 + r2 ), h = normalize( l + V );
    dif += q * max( ( dot( N, l ) + 0.15 ) / 1.15, 0.0 ) * 0.55; spec += q * ggx( max( dot( N, h ), 0.0 ), al + 0.05 ) * ( F0 + 0.05 ) * 0.7; rim = q * ( alb * 0.6 + F0 * 0.6 + 0.05 ) * pow( 1.0 - NV, 1.6 ); }
  c = df * dif * cav * 0.9 + rim;
  if ( kind == 4.0 ) c += df * vec3( 1.0, 0.22, 0.10 ) * thru * 0.14 * pow( 1.0 - NV, 1.5 );
  if ( kind == 5.0 || kind == 2.0 || kind == 3.0 ) c += df * dif * pow( 1.0 - NV, 3.0 ) * 0.9;
  vec3 F = F0 + ( 1.0 - F0 ) * pow( 1.0 - NV, 5.0 ) * ( 1.0 - rough * 0.8 );
  float open0 = passOut( vP + N * 0.004, R, 0.05 + al * 0.5 );
  c += glassy( R, 1.5 + rough * 5.0 ) * F * open0 * gloss + spec * gloss * cav;
  if ( kind == 7.0 && out0 ) { /* капот: капли собирают огни */
    float dr = smoothstep( 0.60, 0.70, texture2D( tN, u * 4.0 ).b ) * aWET; c += dr * glassy( normalize( R + vec3( b * 3.0, 0.0 ).xzy + ( texture2D( tN, u * 9.0 ).rgb - 0.5 ) * 0.5 ), 2.0 ) * 0.10; }
  #ifdef USE_MAP
    { vec3 m = texture2D( map, vMapUv ).rgb; c += emissive * m * m * 1.7; }
  #else
    c += emissive + alb * uKind.w;
  #endif
  gl_FragColor = vec4( clamp( c, 0.0, 20.0 ), 1.0 );
}`;
/** Зеркало заднего вида: картинка камеры назад. */
export const REAR_FRAG = /* glsl */ `${FRAG_HEAD}
uniform sampler2D tRear;
void main() { vec2 u = vec2( 1.0 - vU.x, vU.y ); vec3 c = texture2D( tRear, u ).rgb * 0.75; vec2 e = min( vU, 1.0 - vU ); c *= smoothstep( 0.0, 0.05, min( e.x * 3.8, e.y ) ); gl_FragColor = vec4( c + aAVG * 0.01, 1.0 ); }`;
/** Стёкла салона: капли, струйки, след щётки, испарина. Непрозрачны только капли. */
export const GLASS_VERT = vert('', '');
export const GLASS_FRAG = /* glsl */ `${FRAG_HEAD}
uniform sampler2D tCity, tWipe; uniform vec4 uPiv, uArc, uGl; uniform vec2 uRes; uniform vec3 uFlow; uniform vec4 uLP[ ${CABIN_LAMPS} ], uLC[ ${CABIN_LAMPS} ];
const vec3 GU = vec3( 0.0, ${f(GLASS.up[1])}, ${f(GLASS.up[2])} ), GB = vec3( 0.0, ${f(G.bottom[1])}, ${f(G.bottom[2])} );
/* секунд с последнего прохода щётки; вне дуг — давно */
float wiped( vec2 g ) {
  float a = 99.0;
  for ( int i = 0; i < 2; i ++ ) { vec2 r = g - ( i == 0 ? uPiv.xy : uPiv.zw ); float l = length( r ), an = atan( r.y, r.x ), k = ( an - uArc.x ) / ( uArc.y - uArc.x );
    if ( k > 0.0 && k < 1.0 && l > uArc.z && l < uArc.w ) a = min( a, texture2D( tWipe, vec2( k, 0.5 ) ).r ); }
  return a;
}
/* капли сидят на местах сетки: каждая упала в своё время и видна, если щётка с тех пор не проходила. xy — наклон, z — есть, w — размер */
vec4 beads( vec2 g, float s, float dens, float age, float T ) {
  vec2 q = g / s, i = floor( q ), f = fract( q ) - 0.5; vec3 h = h23( i + s * 971.0 ), h2 = h23( i.yx * 1.7 + s * 313.0 ); if ( h.z > dens ) return vec4( 0.0 );
  float tl = fract( aTIME / ( T * ( 0.7 + 0.6 * h2.x ) ) + h2.y ) * T * ( 0.7 + 0.6 * h2.x ); if ( tl > age ) return vec4( 0.0 );
  float r = ( 0.13 + 0.25 * h2.z * h2.z ) * smoothstep( 0.0, 0.05, tl ) * smoothstep( T * ( 0.7 + 0.6 * h2.x ), T * ( 0.6 + 0.6 * h2.x ), tl ); vec2 d = f - ( h.xy - 0.5 ) * 0.28; float an = atan( d.y, d.x ); r *= 1.0 + 0.13 * sin( an * 2.0 + h.x * 9.0 ) + 0.07 * sin( an * 3.0 + h.y * 17.0 );
  float l = length( d ) / max( r, 1e-3 ), e = clamp( length( fwidth( q ) ) / max( r, 0.02 ), 0.04, 0.7 ); return vec4( d / max( r, 1e-3 ), smoothstep( 1.0 + e, 1.0 - e, l ), r * s );
}
/* струйка: крупная капля ползёт рывками, за ней дорожка мелких */
vec4 runner( vec2 g, float s, float dens, float age, float k ) {
  float cx = floor( g.x / s ); vec3 h = h23( vec2( cx, s * 777.0 ) ); float L0 = 0.95, T = 5.0 + 9.0 * h.y, ph = aTIME / T + h.z, n = floor( ph ), t = fract( ph ); vec3 q = h23( vec2( cx + 13.0, n ) ); if ( q.z > dens ) return vec4( 0.0 );
  float y = L0 * ( 1.02 - ( t + 0.035 * sin( t * 37.0 + q.x * 9.0 ) + 0.02 * sin( t * 91.0 ) ) * ( 0.55 + 0.6 * q.y ) * 1.5 ), wx = ( cx + 0.5 + ( q.x - 0.5 ) * 0.45 ) * s + 0.004 * sin( g.y * 41.0 + q.y * 9.0 ) + 0.002 * sin( g.y * 113.0 );
  vec2 d = vec2( g.x - wx, ( g.y - y ) * 0.75 ); float r = 0.0042 * k * ( 0.8 + 0.5 * q.y ), l = length( d ) / r; if ( t * T > age ) { if ( g.y > y ) return vec4( 0.0 ); }
  float aa = fwidth( g.x ); if ( l < 1.0 ) return vec4( d / r, smoothstep( 1.0, 0.75, l ), r );
  float up = g.y - y; float w = r * 0.45 * smoothstep( 0.45, 0.0, up ), tr = up > 0.0 ? smoothstep( w + aa, w - aa * 0.5, abs( d.x ) ) * smoothstep( 0.45, 0.1, up ) * step( 0.42, fract( g.y * 71.0 + sin( g.y * 23.0 ) ) + 0.5 * smoothstep( 0.12, 0.0, up ) ) : 0.0;
  return vec4( d.x / max( w, 1e-4 ), 0.2, tr * 0.8, w );
}
void main() {
  vec2 su = gl_FragCoord.xy / uRes; vec3 V = normalize( cameraPosition - vP ); bool side = abs( vN.x ) > 0.5; vec2 g; float age = 99.0;
  if ( side ) g = vec2( vP.z, vP.y - 0.95 ); else { vec3 q = vP - GB; g = vec2( q.x, dot( q, GU ) ); age = wiped( g ); }
  vec2 gf = g; if ( side ) { /* на ходу вода по бокам уходит назад */ gf = vec2( g.x * 0.96 - g.y * uFlow.y, g.y + g.x * uFlow.y ); }
  float R = uGl.x; vec4 n = vec4( 0.0 ), q;
  q = beads( gf, 0.015, 0.08 + 0.26 * R, age, 17.0 ); n = q;
  q = beads( gf + 3.1, 0.026, 0.05 + 0.42 * R, age, 13.0 ); if ( q.z > n.z ) n = q;
  #if LEVEL > 1
    q = beads( gf + 7.7, 0.0085, 0.05 + 0.20 * R, age, 9.0 ); if ( q.z > n.z ) n = q;
    q = beads( gf + 1.7, 0.041, 0.24 * R, age, 7.0 ); if ( q.z > n.z ) n = q;
  #endif
  q = runner( gf, 0.052, 0.55 * R, age, 1.0 ); if ( q.z > n.z ) n = q;
  #if LEVEL > 1
    q = runner( gf + vec2( 0.021, 0.3 ), 0.091, 0.7 * R, age, 1.35 ); if ( q.z > n.z ) n = q;
  #endif
  n.z *= uGl.y;
  /* испарина по краям и мелкая водяная пыль там, где щётка не бывает */
  vec2 e = side ? vec2( 1.0 ) : vec2( ( 0.62 - abs( g.x ) - 0.08 * g.y ), min( g.y, 0.76 - g.y ) ); float mist = ( smoothstep( 0.13, 0.0, min( e.x, e.y ) ) * 0.22 + 0.10 * R * smoothstep( 2.0, 20.0, age ) ) * uGl.y + 0.025;
  vec3 soft = textureLod( tCity, su, 4.0 ).rgb; vec4 o = vec4( soft * 0.92 + aAVG * 0.012, 1.0 ) * mist;
  /* свежий след щётки: тонкие дуги воды */
  if ( age < 0.5 && R > 0.05 ) { float w = ( 1.0 - age / 0.5 ) * 0.22 * smoothstep( 0.45, 0.7, texture2D( tN, vec2( length( g - uPiv.xy ) * 9.0, 0.3 ) ).b ); o = o * ( 1.0 - w ) + vec4( textureLod( tCity, su + vec2( 0.0, 0.03 ), 2.5 ).rgb, 1.0 ) * w; }
  if ( n.z > 0.003 ) {
    float l = clamp( length( n.xy ), 0.0, 1.0 ), bend = l * ( 0.55 + 0.45 * l * l ); vec2 dn = n.xy / max( l, 1e-3 ) * bend;
    /* в капле город перевёрнут и мельче */
    vec2 at = su - dn * vec2( 0.13, 0.24 ) + vec2( 0.0, 0.02 ); at = 0.5 + ( at - 0.5 ) * 0.98; at = clamp( at, vec2( 0.02, 0.05 ), vec2( 0.98 ) );
    vec3 c = textureLod( tCity, at, LEVEL > 1 ? 1.6 : 1.2 ).rgb * 1.15 + soft * 0.12; c *= 1.0 - 0.80 * smoothstep( 0.45, 1.0, l ) * ( 0.65 + 0.35 * dn.y );
    /* блик ближайшей лампы */
    for ( int i = 0; i < 2; i ++ ) { vec3 L = normalize( uLP[ i ].xyz - vP ); vec2 lp = side ? vec2( L.z, L.y ) : vec2( L.x, dot( L, GU ) ); c += uLC[ i ].rgb * smoothstep( 0.34, 0.05, length( n.xy - lp * 0.75 ) ) * 0.7 * smoothstep( 0.0012, 0.0035, n.w ); }
    o = o * ( 1.0 - n.z ) + vec4( c, 1.0 ) * n.z;
  }
  /* в стекле чуть видны приборы */
  if ( ! side ) { vec2 m = ( g - vec2( ${f(CABIN.dials[0])}, 0.17 ) ) / vec2( 0.16, 0.055 ); o.rgb += aDIAL * 0.010 * exp( -dot( m, m ) ); }
  gl_FragColor = o;
}`;
