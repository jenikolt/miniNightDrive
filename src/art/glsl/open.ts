// Открытые места одним шейдером: площадь, стоянка, двор, трава, стройка, вода. Вид — aRoad.x, uv — метры участка (u вдоль переднего края, v вглубь).
import { FRAG_HEAD, vert } from './common';
import { MIRROR } from './road';
export const OPEN_VERT = vert(/* glsl */ `attribute vec4 aRoad; varying vec4 vR;`, /* glsl */ `vR = aRoad;`);
export const OPEN_FRAG = /* glsl */ `${FRAG_HEAD}
varying vec4 vR; uniform sampler2D tAsphalt; uniform vec4 uKind; /* x: 0 земля (вид из aRoad), 3 трава, 5 вода */
${MIRROR}
float line( float x, float w, float a ) { return smoothstep( w + a, w - a, abs( x ) ) * min( 1.0, 2.0 * w / ( w + a ) ); }
/* Что видно в воде по лучу r из точки p: зеркало дороги снято с другой высоты, поэтому ищем далёкую точку луча */
vec3 inWater( vec3 p, vec3 r, float far, float sharp ) {
  r.y = max( r.y, 0.015 ); vec3 back = skyTone( r ) + streetHue( p.xz + r.xz * 30.0, 3.0 ) * 0.16;
  if ( aPASS.y < 0.5 ) return back;
  vec4 c = uMirrorM * vec4( p + r * far, 1.0 ); if ( c.w < 0.1 ) return back; vec2 u = c.xy / c.w, e = abs( u - 0.5 );
  vec3 m = mix( textureLod( tStreak, u, 0.5 ).rgb, textureLod( tMirror, u, 0.0 ).rgb, sharp );
  return mix( back, m, smoothstep( 0.5, 0.46, e.x ) * smoothstep( 0.5, 0.46, e.y ) );
}
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = vec3( 0.0, 1.0, 0.0 ), c;
  vec2 g = gP( vP ); float fw = max( fwidth( g.x ), fwidth( g.y ) ), kind = uKind.x > 0.5 ? uKind.x : floor( vR.x + 0.5 );
  if ( kind > 4.5 ) {
    /* рябь: две волны ползут навстречу, мелочь видна только рядом */
    vec2 t = vec2( aTIME, -aTIME );
    vec2 w1 = texture2D( tN, g * SC( 41 ) + t * vec2( 0.011, 0.006 ) ).rg - 0.5, w2 = texture2D( tN, g.yx * SC( 97 ) + t.yx * vec2( 0.017, 0.012 ) ).gr - 0.5, w3 = texture2D( tN, g * SC( 331 ) + t * vec2( -0.045, 0.030 ) ).rg - 0.5;
    float near = 1.0 / ( 1.0 + fw * 7.0 ); vec2 s = w1 * 0.055 + w2 * 0.075 + w3 * 0.085 * near;
    #if LEVEL > 1
      if ( aRAIN > 0.02 && d < 30.0 ) { for ( int i = 0; i < 2; i ++ ) { vec2 q = g * ( 1.6 + float( i ) * 0.9 ) + float( i ) * 7.7, id = floor( q ), f = fract( q ) - 0.5; vec3 h = h23( id ); float k = aTIME * ( 0.8 + h.x * 0.5 ) + h.y, tt = fract( k ); h = h23( id + floor( k ) );
        vec2 o = f - ( h.xy - 0.5 ) * 0.5; float r = length( o ); s += o / max( r, 0.02 ) * sin( ( r - tt * 0.45 ) * 40.0 ) * smoothstep( 0.10, 0.0, abs( r - tt * 0.42 ) ) * ( 1.0 - tt ) * step( h.z, aRAIN * 0.8 ) * 0.10 * smoothstep( 30.0, 8.0, d ); } }
    #endif
    vec3 n = normalize( vec3( s.x, 1.0, s.y ) ), r = reflect( -V, n ); float NV = clamp( V.y, 0.02, 1.0 );
    /* огни берега дрожат длинными столбами: несколько наклонов волны вдоль взгляда */
    vec2 vh = normalize( V.xz ); vec3 m = inWater( vP, r, 60.0, 0.55 * near + 0.15 );
    vec3 a = inWater( vP, reflect( -V, normalize( vec3( s.x + vh.x * 0.030 + w3.x * 0.05, 1.0, s.y + vh.y * 0.030 + w3.y * 0.05 ) ) ), 60.0, 0.0 );
    vec3 b = inWater( vP, reflect( -V, normalize( vec3( s.x - vh.x * 0.022 - w3.y * 0.05, 1.0, s.y - vh.y * 0.022 + w3.x * 0.05 ) ) ), 60.0, 0.0 );
    m = m * 0.46 + a * 0.30 + b * 0.24;
    m = max( mix( vec3( dot( m, vec3( 0.3, 0.55, 0.15 ) ) ), m, 1.3 ), 0.0 );
    float F = 0.03 + 0.97 * pow( 1.0 - NV, 4.2 ) / 1.25;
    c = vec3( 0.0035, 0.0055, 0.0105 ) + streetHue( vP.xz, 3.0 ) * 0.006 + m * F * 1.15;
    /* гребни ловят небо */
    c += aGLOW * 0.10 * smoothstep( 0.05, 0.11, dot( s, -vh ) ) * near;
  } else {
    vec4 big = texture2D( tN, g * SC( 19 ) ), mid = texture2D( tN, g * SC( 141 ) + 0.3 ), as = texture2D( tAsphalt, g * SC( 563 ) ); vec2 bump = ( as.xy - 0.5 ) * 2.0, u = vU, nn; float a = max( fwidth( u.x ), fwidth( u.y ) );
    vec3 alb = baseColor().rgb; float pud = 0.0, rough = 0.42;
    if ( kind > 2.5 && kind < 3.5 ) { /* трава: клочья, протоптанная земля, мокрый блеск на стеблях */
      /* три слоя повёрнуты друг к другу (целые числа при 1/1024 переживают сдвиг мира) и уведены крупным шумом: повтор не складывается в плетёнку */
      vec2 warp = ( big.rg - 0.5 ) * 1.6 + ( mid.gb - 0.5 ) * 0.25, q1 = vec2( dot( g, vec2( 613.0, 347.0 ) ), dot( g, vec2( -347.0, 613.0 ) ) ) / 1024.0 + warp, q2 = vec2( dot( g, vec2( 811.0, -1493.0 ) ), dot( g, vec2( 1493.0, 811.0 ) ) ) / 1024.0 + warp.yx * 1.7, q3 = vec2( dot( g, vec2( 223.0, 131.0 ) ), dot( g, vec2( -131.0, 223.0 ) ) ) / 1024.0 - warp * 0.4;
      vec4 f1 = texture2D( tN, q1 ), f2 = texture2D( tN, q2 ), f3 = texture2D( tN, q3 ); float k = 1.0 / ( 1.0 + fw * 9.0 ), tuft = f3.b * 0.55 + f1.b * 0.45, blade = mix( 0.5, tuft * 0.55 + f2.g * 0.45, k );
      float bare = smoothstep( 0.60, 0.72, big.g * 0.7 + mid.r * 0.3 );
      alb = mix( vec3( 0.034, 0.072, 0.026 ), vec3( 0.074, 0.094, 0.032 ), mix( mid.g, f3.r, 0.5 ) ) * ( 0.35 + 2.1 * blade * blade ); alb = mix( alb, vec3( 0.050, 0.040, 0.032 ) * ( 0.6 + 0.8 * as.z ), bare * 0.8 );
      nn = ( vec2( f1.r + f3.g, f2.r + f3.r ) - 1.0 ) * 0.55 * k; vec3 n = normalize( vec3( nn.x, 1.0, nn.y ) );
      vec3 E = streetLight( vP, n, 0.55 ) * 1.25 + headlight( vP, n ) * 3.0 + skyTone( vec3( 0.0, 0.5, 0.0 ) ) * 0.7; c = leafTint( alb, E ) * E;
      c += streetHue( vP.xz - V.xz * 4.0, 1.0 ) * smoothstep( 0.62, 0.85, f2.b ) * aWET * 0.05 * k;
    } else {
      if ( kind < 0.5 ) { /* площадь: крупные плиты, каждая четвёртая полоса темнее */
        vec2 q = u / 0.9, id = floor( q ), f = abs( fract( q ) - 0.5 ); float e = 0.5 - max( f.x, f.y ), aa = a / 0.9, seam = smoothstep( 0.012 + aa, 0.012 - aa * 0.5, e ) / ( 1.0 + aa * 6.0 ), band = step( abs( mod( id.y, 6.0 ) - 0.5 ), 0.1 );
        alb = mix( vec3( 0.115, 0.108, 0.104 ), vec3( 0.055, 0.052, 0.060 ), band ) * ( 0.75 + 0.45 * mix( h21( id ), 0.5, clamp( aa * 2.0, 0.0, 1.0 ) ) ) * ( 0.65 + 0.7 * mid.r ) * ( 1.0 - 0.5 * seam );
        pud = smoothstep( 0.58, 0.70, big.g * 0.65 + mid.b * 0.35 ); nn = bump * mix( 0.07, 0.005, pud ) + ( h22( id ) - 0.5 ) * 0.022 * ( 1.0 - min( aa, 1.0 ) );
      } else if ( kind > 3.5 ) { /* стройка: щебень, глина, колеи с водой */
        vec4 st = texture2D( tAsphalt, g * SC( 190 ) ); alb = mix( vec3( 0.095, 0.080, 0.066 ), vec3( 0.10, 0.10, 0.105 ), smoothstep( 0.4, 0.6, mid.g ) ) * ( 0.45 + 1.1 * st.z ) * ( 0.6 + 0.8 * big.r );
        float rut = smoothstep( 0.35, 0.05, abs( abs( u.x + 1.2 * ( big.b - 0.5 ) * 6.0 ) - 0.85 ) ); pud = smoothstep( 0.60, 0.68, big.r * 0.62 + mid.r * 0.30 + rut * 0.10 ); nn = mix( ( st.xy - 0.5 ) * 0.7, bump * 0.006, pud ); rough = 0.7;
      } else { /* асфальт стоянки и двора */
        alb *= ( 0.55 + 0.6 * mid.r + 0.5 * ( as.z - 0.5 ) ) * ( kind > 1.5 ? 0.85 + 0.5 * big.b : 1.0 );
        /* трещины, залитые швы */
        float cr = abs( texture2D( tN, g * SC( 29 ) + 0.7 ).r - 0.5 ); alb *= 1.0 - 0.5 * smoothstep( 0.006 + fw * 0.05, 0.0, cr ) / ( 1.0 + fw * 9.0 );
        if ( kind < 1.5 ) { /* места: 0.6–5.6 и 11.6–16.6 по глубине, проезд посередине, въезд без линий */
          float worn = smoothstep( 0.20, 0.52, mid.g + ( as.z - 0.5 ) * 0.7 ), v = mod( u.y - 0.6, 16.0 ), in0 = u.y < 0.6 ? 0.0 : 1.0, bay = max( smoothstep( 5.0 + a, 5.0 - a, v ), smoothstep( 11.0 - a, 11.0 + a, v ) ) * in0;
          float k = line( mod( u.x + 1.25, 2.5 ) - 1.25, 0.05, a ) * bay; k = max( k, ( line( v - 5.0, 0.05, a ) + line( v - 11.0, 0.05, a ) ) * 0.0 ); float gate = step( abs( u.x ), 3.0 ) * step( u.y, 5.7 );
          k *= 1.0 - gate; alb = mix( alb, vec3( 0.50, 0.50, 0.48 ), k * worn * 0.8 );
          /* масло под моторами */
          vec2 oc = vec2( mod( u.x, 2.5 ) - 1.25, v < 5.5 ? v - 1.4 : v - 14.6 ); alb *= 1.0 - 0.45 * bay * smoothstep( 0.9, 0.1, length( oc ) + ( mid.b - 0.5 ) );
        }
        pud = smoothstep( 0.60, 0.70, big.r * 0.70 + mid.g * 0.30 + ( aWET - 0.95 ) * 0.4 ); nn = bump * mix( 0.115, 0.004, pud );
      }
      pud *= step( 0.25, aWET ); nn /= 1.0 + fw * 26.0;
      vec3 n = normalize( vec3( nn.x, 1.0, nn.y ) ); float NV = clamp( dot( n, V ), 0.02, 1.0 );
      alb *= mix( 1.0, 0.55, aWET );
      c = alb * ( streetLight( vP, n, 0.15 ) + headlight( vP, n ) * vec3( 1.0, 0.86, 0.70 ) * 12.0 + skyTone( vec3( 0.0, 0.4, 0.0 ) ) * 0.5 );
      float F = ( 0.055 + 0.945 * pow( 1.0 - NV, 3.7 ) / ( 1.0 + 1.1 * mix( rough, 0.05, pud ) ) ) * mix( 0.05, 1.0, aWET );
      vec3 r = wetMirror( vP, nn, V, clamp( 0.10 + 0.74 * pud, 0.0, 1.0 ), d );
      c += r * F * WETK * mix( 0.6, 1.0, pud );
    }
  }
  gl_FragColor = vec4( fogged( c, vP ), 1.0 );
}`;
/** Сетка-рабица: uv в метрах, ячейка 6 см. Вдали прутья тоньше точки, вместо них ровная вуаль. */
export const MESH_FRAG = /* glsl */ `${FRAG_HEAD}
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( ( gl_FrontFacing ? vN : -vN ) + 1e-6 );
  vec2 q = vec2( vU.x + vU.y, vU.x - vU.y ) / 0.085, f = abs( fract( q ) - 0.5 ); vec2 a = fwidth( q );
  float w = 0.045, k = max( smoothstep( w + a.x, w - a.x, f.x ), smoothstep( w + a.y, w - a.y, f.y ) ), far = smoothstep( 0.30, 0.70, max( a.x, a.y ) );
  /* верхняя и нижняя проволока держится дальше ячеек */
  k = mix( k, 0.20, far );
  #if LEVEL > 0
    if ( k < 0.12 ) discard;
  #else
    if ( k < mix( 0.5, 0.05 + 0.5 * step( 0.5, fract( dot( floor( gl_FragCoord.xy ), vec2( 0.25, 0.5 ) ) ) ), far ) ) discard;
  #endif
  vec3 alb = baseColor().rgb, c = alb * ( streetLight( vP, N, 0.5 ) + headlight( vP, N ) + aGLOW * 0.1 ) + streetHue( vP.xz - V.xz * 5.0, 1.0 ) * 0.05 * ( 0.4 + aWET );
  gl_FragColor = vec4( fogged( c, vP ), clamp( k, 0.0, 1.0 ) );
}`;
