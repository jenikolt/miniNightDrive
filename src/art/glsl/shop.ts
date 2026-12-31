// Первый этаж: проёмы с откосом, рамы, дверь, наклейки на стекле, за стеклом объёмная комната (relief.ts), на стекле — огни улицы.
import { FRAG_HEAD, vert } from './common';
import { relief, SHOP_ID as S } from './relief';
export const SHOP_VERT = vert(/* glsl */ `attribute vec4 aSize, aLook; varying vec2 vQ; flat varying vec4 vSz, vLk;`, /* glsl */ `vSz = aSize; vLk = aLook; vQ = vec2( uv.x * aSize.x, uv.y * aSize.y );`);
export const SHOP_FRAG = /* glsl */ `${FRAG_HEAD}
#define REFINE ${'( LEVEL > 1 ? 5 : 3 )'}
varying vec2 vQ; flat varying vec4 vSz, vLk; uniform float uShops;
${relief('shops')}
float box( vec2 p, vec2 c, vec2 h, float a ) { vec2 q = abs( p - c ) - h; return smoothstep( a, -a, max( q.x, q.y ) ); }
vec3 paint( float h ) { return h < 0.2 ? vec3( 0.115, 0.022, 0.020 ) : h < 0.4 ? vec3( 0.016, 0.055, 0.042 ) : h < 0.55 ? vec3( 0.020, 0.035, 0.085 ) : h < 0.7 ? vec3( 0.20, 0.17, 0.12 ) : h < 0.85 ? vec3( 0.065, 0.038, 0.022 ) : vec3( 0.045, 0.047, 0.052 ); }
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( vN + 1e-6 ), R3 = normalize( cross( vec3( 0.0, 1.0, 0.0 ), N ) );
  float W = vSz.x, H = vSz.y, kind = floor( vLk.x + 0.5 ), on = vLk.z, s = vSz.w, a = max( max( fwidth( vQ.x ), fwidth( vQ.y ) ) * 0.8, 1e-4 ); vec3 h = h23( vec2( s * 0.017, s * 0.0031 + 4.0 ) );
  vec3 r = vec3( dot( -V, R3 ), -V.y, max( dot( V, N ), 0.04 ) ), E = streetLight( vP + N * 0.05, N, 0.12 ) + aGLOW * 0.10 + aHOR * 0.2 + headlight( vP, N );
  /* отделка стены: штукатурка, плитка, доска */
  float nz = texture2D( tN, vQ * 0.3 + h.xy ).r; vec3 wall = mix( vec3( 0.15, 0.115, 0.095 ), vec3( 0.18, 0.19, 0.22 ), step( 0.5, h.x ) ) * ( 0.45 + 0.6 * vLk.y ) * ( 0.65 + 0.6 * nz );
  if ( h.z < 0.35 ) { vec2 q = vQ / vec2( 0.30, 0.10 ); q.x += 0.5 * mod( floor( q.y ), 2.0 ); vec2 f = abs( fract( q ) - 0.5 ); wall *= mix( ( 0.8 + 0.4 * h21( floor( q ) ) ) * ( 1.0 - 0.4 * step( 0.45, max( f.x * 0.98, f.y ) ) ), 0.9, clamp( a / 0.05, 0.0, 1.0 ) ); }
  else if ( h.z > 0.8 ) { float f = abs( fract( vQ.x / 0.16 ) - 0.5 ); wall = wall * vec3( 0.75, 0.55, 0.40 ) * mix( 1.0 - 0.5 * smoothstep( 0.44, 0.5, f ), 0.9, clamp( a / 0.05, 0.0, 1.0 ) ); }
  vec3 c = wall * E;
  /* проём: поля слева, справа, низ, верх; ширина отдела, свет внутри */
  vec4 o = vec4( 0.35, 0.35, 0.45, H - 0.75 ); float unit = 3.5, pw = 1.0, frost = 0.0, roll = 0.0, id = 0.0, flipX = 0.0, door = 1.0, thin = 0.05; vec3 lamp = vec3( 1.0, 0.82, 0.58 );
  if ( kind < 0.5 ) unit = 3.2 + 1.3 * h.y;
  else if ( kind < 1.5 ) { o = vec4( 0.15, 0.15, 0.12, H - 0.7 ); lamp = vec3( 0.90, 1.0, 0.96 ); pw = 1.35; unit = 4.4; id = ${S.konbini}.0; }
  else if ( kind < 2.5 ) { o = vec4( 0.5, W * 0.42, 0.85, 2.25 ); lamp = mix( vec3( 1.0, 0.60, 0.30 ), vec3( 1.0, 0.36, 0.34 ), step( 0.75, h.y ) ); pw = 0.8; id = h.z < 0.5 ? ${S.bar}.0 : ${S.ramen}.0; frost = h.x < 0.35 ? 0.75 : 0.0; door = 0.0; unit = 9.0; }
  else if ( kind < 3.5 ) { pw = 0.60; unit = 4.6; }
  else if ( kind < 4.5 ) { o = vec4( W * 0.26, W * 0.26, 0.02, 2.8 ); pw = 0.75; unit = 6.0; }
  else if ( kind < 5.5 ) { o = vec4( W * 0.55, 0.8, 1.0, 2.1 ); lamp = vec3( 1.0, 0.70, 0.40 ); pw = 0.45; frost = 0.9; door = 0.0; unit = 9.0; }
  else if ( kind < 6.5 ) { o = vec4( 0.4, 0.4, 0.02, H - 0.8 ); roll = 1.0; door = 0.0; }
  else if ( kind < 7.5 ) { o = vec4( 0.6, 0.6, 0.05, H - 0.6 ); lamp = vec3( 1.0, 0.72, 0.42 ); pw = 1.1; id = ${S.hotel}.0; unit = 4.4; }
  else if ( h.z < 0.5 ) { o = vec4( 0.5, 0.5, 0.05, H - 0.9 ); roll = 1.0; door = 0.0; } else o.w = -1.0;
  float ow = W - o.x - o.y, n = max( 1.0, floor( ow / unit + 0.35 ) ), wt = ow / n, bay = clamp( floor( ( vQ.x - o.x ) / wt ), 0.0, n - 1.0 ), bc = o.x + ( bay + 0.5 ) * wt, pier = kind < 0.5 && n > 1.5 ? 0.16 : 0.0, hw = wt * 0.5 - pier; vec3 hb = h23( vec2( bay * 3.7 + s * 0.37, s * 0.11 + 1.7 ) );
  vec3 frame = paint( hb.y );
  if ( kind < 0.5 ) { /* соседние отделы — разные лавки; часть закрыта: роллета или дежурный свет */
    float i = mod( floor( h.x * 11.99 ) + bay * 5.0, 12.0 ); id = i < 3.5 ? i : i + 3.0; lamp = mix( vec3( 1.0, 0.86, 0.66 ), vec3( 0.95, 0.97, 0.92 ), step( 0.6, hb.x ) ); pw = 1.05;
    if ( on < 0.05 || hb.z < 0.16 ) roll = 1.0; else if ( hb.z < 0.34 ) pw = 0.10;
  } else { flipX = mod( bay, 2.0 ); if ( kind < 1.5 || kind > 6.5 ) frame = vec3( 0.10, 0.10, 0.105 ); else if ( kind > 1.5 && kind < 2.5 ) frame = vec3( 0.060, 0.032, 0.018 ); if ( on < 0.05 && kind < 2.5 ) roll = 1.0; }
  /* контора и вестибюль: семь комнат, в соседних окнах всегда разные; около половины ночью погашено — остаётся дежурная лампа */
  float dark = 0.0; if ( kind > 2.5 && kind < 4.5 ) {
    id = ${S.lobby}.0 + mod( floor( h.x * 6.99 ) + bay * 3.0, 7.0 ); flipX = step( 0.5, hb.y ); dark = h.y < 0.42 || hb.z < 0.17 ? 1.0 : 0.0; if ( dark > 0.5 ) pw *= 0.055;
    lamp = hb.x < 0.36 ? vec3( 0.78, 0.92, 1.0 ) : hb.x < 0.70 ? vec3( 1.0, 0.84, 0.62 ) : vec3( 0.92, 1.0, 0.90 ); frame = mix( vec3( 0.10, 0.10, 0.105 ), vec3( 0.16, 0.12, 0.065 ), step( 0.6, h.z ) ); }
  float x = vQ.x - bc, y = vQ.y, win = step( 0.0, o.w ) * smoothstep( -a, a, hw - abs( x ) ) * smoothstep( -a, a, y - o.z ) * smoothstep( a, -a, y - o.w );
  /* дверь в крайней трети отдела спускается до порога */
  float ds = hb.x < 0.5 ? -1.0 : 1.0, dx = ds * ( hw - 0.62 ), isD = door * step( 2.6, wt ) * step( roll, 0.5 ), inD = isD * smoothstep( 0.56 + a, 0.56 - a, abs( x - dx ) ); win = max( win, inD * smoothstep( -a, a, y - 0.04 ) * smoothstep( a, -a, y - o.w ) );
  /* доска над витриной */
  if ( kind < 0.5 && y > o.w ) c = mix( c, frame * E * ( 0.8 + 0.4 * nz ), box( vec2( x, y ), vec2( 0.0, o.w + 0.33 ), vec2( hw + 0.06, 0.26 ), a ) );
  if ( kind > 7.5 && o.w < 0.0 ) { /* глухая стена: панели, цоколь, потёки, служебная дверь под лампой, решётки, обрывки афиш */
    float np = max( 1.0, floor( W / 3.2 + 0.5 ) ), pw0 = W / np, pi0 = floor( vQ.x / pw0 ), pu = ( fract( vQ.x / pw0 ) - 0.5 ) * pw0; vec3 e = h23( vec2( pi0 * 3.3 + s * 0.19, s * 0.05 + 2.2 ) ); vec4 dn = texture2D( tN, vec2( vQ.x * 0.45 + s * 0.1, y * 0.03 ) ), dm = texture2D( tN, vQ * 0.55 + h.xy * 5.0 );
    vec3 al = mix( vec3( 0.105, 0.095, 0.085 ), vec3( 0.080, 0.090, 0.100 ), step( 0.5, h.x ) ) * ( 0.88 + 0.24 * e.y ) * ( 0.45 + 0.75 * dn.b + 0.35 * dm.r ); al *= 1.0 - 0.5 * smoothstep( 0.60, 0.80, dn.r );
    al *= 1.0 - 0.6 * smoothstep( 0.035 + a, 0.02, pw0 * 0.5 - abs( pu ) ); al = mix( al, vec3( 0.040, 0.042, 0.046 ) * ( 0.7 + 0.6 * dm.g ), smoothstep( a, -a, y - 0.85 ) ); al = mix( al, vec3( 0.13 ), box( vQ, vec2( W * 0.5, 0.88 ), vec2( W, 0.03 ), a ) );
    float dk = step( abs( pi0 - floor( h.y * np ) ), 0.1 ); vec3 L = E;
    { float ld = length( vec2( pu, y - 2.55 ) ); L += dk * vec3( 1.0, 0.72, 0.42 ) * 1.1 / ( 1.0 + ld * ld * 1.8 ); al = mix( al, vec3( 0.040, 0.060, 0.062 ) * ( 0.8 + 0.4 * dm.r ), dk * box( vec2( pu, y ), vec2( 0.0, 1.05 ), vec2( 0.48, 1.05 ), a ) ); al *= 1.0 - 0.6 * dk * smoothstep( 0.03 + a, 0.01, abs( max( abs( pu ) - 0.50, y - 2.12 ) ) ); }
    { vec2 q = vec2( pu - ( e.x - 0.5 ) * 0.8, y - 2.65 ); float v = ( 1.0 - dk ) * step( e.z, 0.45 ) * box( q, vec2( 0.0 ), vec2( 0.45, 0.22 ), a ); al = mix( al, vec3( 0.055 ) * mix( 0.4 + 1.2 * step( 0.5, fract( q.y * 14.0 ) ), 1.0, clamp( a * 12.0, 0.0, 1.0 ) ), v ); }
    if ( e.z > 0.5 && dk < 0.5 ) for ( int i = 0; i < 3; i ++ ) { vec3 f = h23( vec2( pi0 + float( i ) * 7.7, s * 0.13 ) ); vec2 pc = vec2( ( float( i ) - 1.0 ) * 0.66, 1.62 + 0.30 * ( f.x - 0.5 ) ), q = ( vec2( pu, y ) - pc ) / vec2( 0.29, 0.41 ); float m = box( vec2( pu, y ), pc, vec2( 0.29, 0.41 ), a ) * step( f.y, 0.72 ) * step( f.z * 0.55, texture2D( tN, vec2( pu, y ) * 0.9 + f.xy * 3.0 ).g + 0.12 ); vec3 ink = mix( vec3( 0.42 ), 0.40 + 0.34 * cos( 6.283 * ( f.y * 3.0 + vec3( 0.0, 0.33, 0.67 ) ) ), 0.38 ) * ( 0.5 + 0.6 * f.x ); al = mix( al, mix( vec3( 0.17, 0.155, 0.13 ), ink * ink * 0.30 * ( 0.5 + dm.g ), step( abs( q.x ), 0.8 ) * step( abs( q.y + 0.15 * f.x ), 0.55 ) ) * ( 0.7 + 0.5 * dm.b ), m * 0.9 ); }
    c = al * L + dk * vec3( 1.0, 0.78, 0.5 ) * 2.2 * box( vec2( pu, y ), vec2( 0.0, 2.45 ), vec2( 0.14, 0.05 ), a ) + streetHue( vP.xz + N.xz * 4.0, 1.0 ) * 0.03 * aWET * smoothstep( 0.45, 0.75, dn.g );
  }
  if ( win > 0.002 ) {
    vec3 g; vec2 sl = r.xy / r.z;
    if ( roll > 0.5 ) { /* роллета: ворот шириной около 3 м, между ними стойки; вдали рёбра сливаются, остаются секции, потёки и нижний брус */
      float rx = vQ.x - o.x, nr = max( 1.0, floor( ow / 3.1 + 0.5 ) ), rw = ow / nr, ri = floor( rx / rw ), ru = ( fract( rx / rw ) - 0.5 ) * rw, rt = rw * 0.5 - abs( ru ), ry = y - o.z, rh = o.w - o.z; vec3 rb = h23( vec2( ri * 5.1 + s * 0.23, s * 0.07 + 6.3 ) );
      float w = abs( fract( y / 0.085 ) - 0.5 ), fa = 1.0 / ( 1.0 + a * 9.0 ); vec4 dn = texture2D( tN, vec2( ru * 0.42 + rb.x * 7.0, y * 0.035 ) );
      vec3 tone = mix( vec3( 0.105, 0.115, 0.130 ), rb.z < 0.35 ? vec3( 0.050, 0.075, 0.070 ) : rb.z < 0.6 ? vec3( 0.125, 0.100, 0.075 ) : vec3( 0.085, 0.090, 0.105 ), 0.85 );
      g = tone * mix( 0.55 + 0.9 * w, 1.0, clamp( a * 12.0, 0.0, 1.0 ) ) * ( 1.0 - 0.18 * step( 0.5, fract( ry / 0.68 + rb.x ) ) ) * ( 0.55 + 0.75 * dn.g );
      g = mix( g, vec3( 0.10, 0.045, 0.022 ), smoothstep( 0.58, 0.80, dn.r ) * smoothstep( 1.4, 0.0, ry ) * 0.7 ); /* ржавчина снизу */
      if ( rb.y > 0.62 ) { vec2 q = vec2( ru + ( rb.x - 0.5 ) * 0.9, ry - 1.05 ); float t = abs( q.y - 0.16 * sin( q.x * 7.0 + rb.z * 20.0 ) - 0.10 * sin( q.x * 17.0 ) ); g = mix( g, 0.10 + 0.20 * cos( 6.283 * ( rb.z * 5.0 + vec3( 0.0, 0.33, 0.67 ) ) ), smoothstep( 0.05 + a, 0.03, t ) * step( abs( q.x ), 0.75 ) * 0.7 ); } /* росчерк баллончиком */
      g = mix( g, vec3( 0.045 ), box( vec2( ru, ry ), vec2( 0.0, 0.05 ), vec2( rw, 0.055 ), a ) ); g = mix( g, vec3( 0.16 ), box( vec2( ru, ry ), vec2( 0.0, 0.14 ), vec2( 0.16, 0.03 ), a ) * fa );
      g *= mix( 0.35, 1.0, smoothstep( 0.0, 0.25, o.w - y ) ) * mix( 0.5, 1.0, smoothstep( 0.05, 0.16, rt ) ); g = mix( g, wall * 0.8, smoothstep( 0.055 + a, 0.055 - a, rt ) );
      g = g * E + streetHue( vP.xz + N.xz * 4.0, 1.5 ) * 0.020 * aWET * ( 0.3 + w * fa );
    }
    else {
      float shine = pw * max( on, kind > 2.5 ? 0.6 : 0.0 ); vec2 p = vec2( x, y ) + sl * 0.13; float low = mix( o.z, 0.04, inD );
      vec3 ro = vec3( p.x, p.y - 0.10, 0.0 ), rr = r; if ( flipX > 0.5 ) { ro.x = -ro.x; rr.x = -rr.x; }
      int N3 = aPASS.x > 0.5 || dark > 0.5 && d > 9.0 ? 0 :
      #if LEVEL > 1
        d < 16.0 ? 26 : d < 42.0 ? 13 : 0;
      #else
        d < 13.0 ? 14 : d < 26.0 ? 7 : 0;
      #endif
      int j = int( id + 0.5 ) * 3; float tall = uRoom[ j + 2 ].x + uRoom[ j + 2 ].y, k = 1.0 / clamp( ( o.w + 0.10 ) / tall, 0.95, 1.4 ); if ( kind > 2.5 && kind < 4.5 ) k *= 0.82 + 0.36 * hb.y;
      if ( uShops > 0.5 && frost < 0.8 ) g = room3( id, ro.xy, rr, wt, k, a * 1.25, d, N3 ); else g = vec3( 0.3 );
      g *= mix( vec3( 1.0 ), lamp, 0.45 ) * ( aPASS.x > 0.5 ? 2.6 : 1.45 );
      g = mix( g, lamp * ( 0.30 + 0.24 * y / H ), frost );
      if ( dark > 0.5 ) { /* дежурный свет: пятно в глубине, остальное — силуэты */
        vec2 q = p + sl * 2.6 - vec2( ( hb.x - 0.5 ) * wt * 0.7, 1.75 ); float lum = dot( g, vec3( 0.3, 0.55, 0.15 ) ); g = mix( g, vec3( lum ) * vec3( 0.55, 0.75, 1.1 ), 0.6 ) + g * 16.0 * mix( vec3( 1.0, 0.62, 0.28 ), vec3( 0.35, 1.0, 0.62 ), step( 0.7, hb.z * 1.4 ) ) * exp( -dot( q, q ) * 1.2 ); }
      g = g * shine + vec3( 0.012 ) * E;
      /* на самом стекле: объявления, часы работы, полоса плёнки */
      if ( kind < 1.5 && d < 60.0 ) {
        float bt = 1.0 / ( 1.0 + a * 10.0 ); vec3 back = E * 0.5 + lamp * shine * 0.16;
        vec2 q = p - vec2( dx - ds * 0.86, 1.38 ); float pl = box( q, vec2( 0.0 ), vec2( 0.13, 0.19 ), a ) * isD, tx = step( 0.5, fract( q.y * 21.0 ) ) * step( abs( q.x ), 0.09 * ( 0.6 + 0.4 * h11( floor( q.y * 21.0 ) + s ) ) ) * bt; g = mix( g, mix( vec3( 0.55, 0.52, 0.46 ), vec3( 0.06 ), tx * 0.8 ) * back, pl * 0.95 );
        for ( int i = 0; i < 2; i ++ ) { vec3 e = h23( vec2( s * 0.7 + bay * 13.0, float( i ) * 5.3 + 0.4 ) ); if ( e.z < 0.45 ) continue; vec2 hs = i == 0 ? vec2( 0.21, 0.29 ) : vec2( 0.15, 0.20 ), pc = vec2( -ds * ( hw * ( 0.35 + 0.55 * e.x ) - 0.2 ), o.z + 0.42 + 0.75 * e.y ), f = ( p - pc ) / hs; float m0 = box( p, pc, hs, a );
          vec3 ink = 0.42 + 0.36 * cos( 6.283 * ( e.x * 3.0 + vec3( 0.0, 0.33, 0.67 ) ) ); vec3 pa = mix( vec3( 0.60, 0.55, 0.45 ), ink * ink * 0.34, step( f.y, 0.35 + 0.4 * e.y ) * step( abs( f.x ), 0.82 ) * step( -0.85, f.y ) ); pa = mix( pa, vec3( 0.5, 0.46, 0.4 ), smoothstep( 0.42, 0.38, length( f - vec2( 0.1, -0.2 ) ) ) * bt ); g = mix( g, pa * back, m0 * 0.96 ); }
        if ( hb.y > 0.5 ) g = mix( g, frame * 3.0 * back, box( p, vec2( 0.0, 1.02 ), vec2( hw, 0.035 ), a ) * 0.75 * ( 1.0 - inD ) );
      }
      /* отражение улицы */
      float NV = clamp( dot( N, V ), 0.0, 1.0 ), fr = 0.045 + 0.75 * pow( 1.0 - NV, 4.0 ); vec3 rd = reflect( -V, N ); vec3 rf = inGlass( vP, rd ); g = g * ( 1.0 - fr ) + rf * ( fr + 0.02 + 0.07 * dark );
      /* капли и потёки на стекле */
      g += rf * 0.10 * aWET * smoothstep( 0.70, 0.78, texture2D( tN, p * vec2( 1.9, 0.9 ) + s ).b ) / ( 1.0 + a * 30.0 );
      /* рамы */
      float m = min( hw - abs( p.x ), min( p.y - low, o.w - p.y ) ); if ( isD > 0.5 ) { m = min( m, abs( abs( p.x - dx ) - 0.56 ) ); if ( abs( p.x - dx ) < 0.56 ) m = min( m, min( abs( p.y - 2.16 ), p.y - 0.24 ) ); }
      if ( kind > 1.5 && kind < 2.5 || kind > 4.5 && kind < 5.5 ) m = min( m, min( abs( mod( p.y - o.z + 0.2, 0.46 ) - 0.2 ), abs( mod( p.x + 9.0, 0.5 ) - 0.25 ) ) + ( id > 9.0 ? 0.02 : 0.0 ) );
      else if ( wt > 3.4 || kind > 0.5 ) m = min( m, abs( p.x + ( isD > 0.5 ? ds * 0.56 : 0.0 ) ) );
      g = mix( g, frame * ( E * 1.4 + lamp * shine * 0.08 ), smoothstep( thin + a, thin - a, m ) / ( 1.0 + a * 5.0 ) );
      /* ручка двери */
      if ( isD > 0.5 ) g = mix( g, vec3( 0.30, 0.27, 0.20 ) * ( E * 2.0 + lamp * shine * 0.3 ), box( p, vec2( dx - ds * 0.44, 1.08 ), vec2( 0.018, 0.20 ), a ) / ( 1.0 + a * 20.0 ) );
      /* откос: стекло утоплено в стену */
      vec2 q = vec2( hw - abs( p.x ), min( p.y - low, o.w - p.y ) ); float rv = 1.0 - smoothstep( -a, a, min( q.x, q.y ) ); g = mix( g, wall * E * 0.55 + wall * lamp * shine * 0.35, rv );
    }
    c = mix( c, g, win );
    /* свет витрины ложится на подоконник и стену под ней */
  }
  if ( ( kind < 1.5 || kind > 6.5 && kind < 7.5 ) && roll < 0.5 ) c += wall * lamp * pw * on * 0.10 * ( 1.0 - win ) * exp( -abs( y - o.z ) * 3.0 );
  /* дверь бара и дома */
  if ( kind > 1.5 && kind < 2.5 || kind > 4.5 && kind < 5.5 ) { vec2 dc = vec2( kind < 3.0 ? W * 0.78 : W * 0.24, 1.08 ); float k = box( vQ, dc, vec2( 0.50, 1.06 ), a ), g = box( vQ, dc + vec2( 0.0, 0.35 ), vec2( 0.26, 0.45 ), a ); vec3 dr = mix( vec3( 0.10, 0.035, 0.03 ), vec3( 0.03, 0.05, 0.07 ), h.z ) * E * 1.6; dr = mix( dr, lamp * 0.6 * pw, g * step( 0.05, on + step( 4.0, kind ) ) ); c = mix( c, dr, k ); }
  c *= 0.7 + 0.3 * smoothstep( 0.0, 0.5, y );
  gl_FragColor = vec4( fogged( c, vP ), 1.0 );
}`;
