// Дорога и тротуар: лента изгибается по кривой улицы, мокрый асфальт отражает вытянутые огни.
import { FRAG_HEAD, vert } from './common';
export const ROAD_VERT = vert(
  /* glsl */ `attribute vec4 aEnds, aTan, aRoad; uniform vec4 uA[ 20 ]; varying vec4 vR; varying vec2 vS;`,
  '',
  /* glsl */ `
  vR = aRoad;
  if ( aRoad.z < 2.5 ) {
    float t = position.z, t2 = t * t, t3 = t2 * t;
    vec2 a = aEnds.xy, b = aEnds.zw, ta = aTan.xy, tb = aTan.zw;
    vec2 c = ( 2.0 * t3 - 3.0 * t2 + 1.0 ) * a + ( t3 - 2.0 * t2 + t ) * ta + ( 3.0 * t2 - 2.0 * t3 ) * b + ( t3 - t2 ) * tb;
    vec2 d = normalize( ( 6.0 * t2 - 6.0 * t ) * ( a - b ) + ( 3.0 * t2 - 4.0 * t + 1.0 ) * ta + ( 3.0 * t2 - 2.0 * t ) * tb ), r = vec2( -d.y, d.x );
    float s = position.x * aRoad.x + aRoad.y;
    wp = vec4( c.x + r.x * s, position.y, c.y + r.y * s, 1.0 );
    wn = vec3( r.x * objectNormal.x + d.x * objectNormal.z, objectNormal.y, r.y * objectNormal.x + d.y * objectNormal.z );
    vS = vec2( position.x * aRoad.x, t * aRoad.w );
  } else {
    #ifdef USE_INSTANCING
      wp = instanceMatrix * wp;
    #endif
    vS = wp.xz + uA[ 16 ].xy;
  }`,
);
/** Зеркало улицы: резкое для луж и длинные столбы для мокрого асфальта. */
export const MIRROR = /* glsl */ `
uniform sampler2D tMirror, tStreak; uniform mat4 uMirrorM;
/* w — доля глади; n — наклон поверхности */
vec3 wetMirror( vec3 p, vec2 n, vec3 V, float calm, float d ) {
  vec3 st = skyTone( vec3( 0.0, 0.1, 1.0 ) ) + streetHue( p.xz + V.xz * -14.0, 2.0 ) * 0.22, mr = st;
  if ( aPASS.y > 0.5 ) {
  vec4 c = uMirrorM * vec4( p.x, 0.0, p.z, 1.0 ); vec2 u = c.xy / c.w;
  /* наклон вдоль взгляда сдвигает картинку по высоте, поперёк — вбок и слабее */
  vec2 vh = normalize( V.xz ); float al = dot( n, vh ), ac = dot( n, vec2( -vh.y, vh.x ) );
  vec2 o = vec2( ac * ( 0.25 + V.y * 1.6 ), al * 1.5 * aPASS.z );
  st = textureLod( tStreak, u + o * 0.55, clamp( 2.6 - d * 0.14, 0.0, 2.6 ) ).rgb;
  mr = textureLod( tMirror, u + o * 0.30, LOD_M ).rgb;
  }
  return mix( st, mr, calm );
}`;
export const ROAD_FRAG = /* glsl */ `${FRAG_HEAD}
varying vec4 vR; varying vec2 vS; uniform sampler2D tAsphalt; uniform vec4 uKind; /* x: 0 дорога, 1 тротуар, 2 бордюр */
${MIRROR}
float line( float x, float w, float a ) { return smoothstep( w + a, w - a, abs( x ) ); }
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( vN + 1e-6 );
  float up = smoothstep( 0.5, 0.9, N.y ), fw = max( fwidth( vP.x ), fwidth( vP.z ) );
  vec4 big = texture2D( tN, gP( vP ) * SC( 22 ) ), mid = texture2D( tN, gP( vP ) * SC( 133 ) + 0.3 );
  vec4 as = texture2D( tAsphalt, gP( vP ) * SC( 563 ) );
  vec2 bump = ( as.xy - 0.5 ) * 2.0;
  vec3 alb = baseColor().rgb; float wet = aWET, pud = 0.0, paint = 0.0, calm = 0.0, dirt = 0.0; vec2 nn = vec2( 0.0 );
  if ( uKind.x < 0.5 ) {
    alb *= 0.62 + 0.5 * mid.r + 0.55 * ( as.z - 0.5 );
    /* заплаты и швы ремонта */
    vec2 pc = floor( vS / vec2( 3.1, 7.3 ) ); float ph = h21( pc + floor( vR.w ) ); vec2 pf = fract( vS / vec2( 3.1, 7.3 ) );
    if ( vR.z < 2.5 && ph > 0.86 ) { vec2 e = abs( pf - 0.5 ) * vec2( 3.1, 7.3 ), s = vec2( 0.7 + ph * 0.6, 1.6 + 1.4 * fract( ph * 17.0 ) ); float in0 = step( e.x, s.x ) * step( e.y, s.y ); alb *= 1.0 - 0.35 * in0; bump *= 1.0 + 0.4 * in0; }
    float hw = vR.x * 0.5, x = vS.x, a = max( fwidth( vS.x ), 0.004 );
    /* разметка: жёлтая осевая, белые края, пунктир полос проспекта */
    if ( vR.z < 2.5 ) {
      float worn = smoothstep( 0.18, 0.5, mid.g + ( as.z - 0.5 ) * 0.7 ), k = 0.0; vec3 pcx = vec3( 0.62, 0.62, 0.60 );
      if ( vR.z > 0.5 ) k = line( abs( x ) - hw + 0.42, 0.07, a );
      if ( vR.z > 1.5 ) { float dash = step( fract( vS.y / 9.0 ), 0.45 ); k = max( k, line( abs( x ) - ( hw - 0.4 ) * 0.5, 0.07, a ) * dash ); }
      float c = vR.z > 1.5 ? line( abs( x ) - 0.16, 0.06, a ) : vR.z > 0.5 ? line( x, 0.07, a ) * step( fract( vS.y / 8.0 ), 0.55 ) : 0.0;
      /* зебра и стоп-линия у концов ленты; едем по правой стороне */
      float e = min( vS.y, vR.w - vS.y ), own = step( 0.0, vS.y < vR.w * 0.5 ? -x : x ), av = max( fwidth( vS.y ), 0.004 );
      k *= step( 4.0, e ); c *= step( 5.2, e );
      if ( vR.z > 0.5 ) k = max( k, smoothstep( 0.25 + a, 0.25 - a, abs( fract( x / 1.0 ) - 0.5 ) ) * line( e - 2.1, 1.5, av ) * step( abs( x ), hw - 0.3 ) );
      k = max( k, line( e - 4.8, 0.2, av ) * own * step( abs( x ), hw - 0.3 ) );
      paint = max( k, c ) * worn; alb = mix( alb, c > k ? vec3( 0.60, 0.36, 0.06 ) : pcx, paint * 0.8 );
      /* колеи: вода стоит в двух полосах под колёсами */
      float ln = vR.z > 1.5 ? hw * 0.5 : hw; float lx = abs( mod( abs( x ), ln ) - ln * 0.5 );
      dirt = smoothstep( 0.45, 0.0, abs( lx - 0.72 ) );
    }
    float gut = smoothstep( 1.1, 0.0, hw - abs( x ) ) * step( vR.z, 2.5 );
    pud = smoothstep( 0.63, 0.72, big.r * 0.72 + mid.g * 0.28 + gut * 0.16 + dirt * 0.045 + ( wet - 0.95 ) * 0.4 ) * step( 0.25, wet );
    calm = clamp( 0.08 + 0.74 * pud, 0.0, 1.0 );
    nn = bump * mix( 0.115, 0.004, pud ) * ( 1.0 - 0.5 * paint );
  } else {
    /* плитка тротуара и камень бордюра */
    vec2 q = uKind.x > 1.5 ? vec2( vS.y / 1.0, 0.5 ) : vS / vec2( 0.42, 0.42 ); if ( uKind.x < 1.5 ) q.x += 0.5 * mod( floor( q.y ), 2.0 );
    vec2 f = abs( fract( q ) - 0.5 ), id = floor( q ); float e = 0.5 - ( uKind.x > 1.5 ? f.x : max( f.x, f.y ) ), aa = fw / 0.42;
    float seam = smoothstep( 0.012 + aa, 0.012 - aa * 0.5, e ) / ( 1.0 + aa * 6.0 );
    alb *= ( 0.75 + 0.45 * mix( h21( id ), 0.5, clamp( aa * 2.0, 0.0, 1.0 ) ) ) * ( 0.7 + 0.6 * mid.r ) * ( 1.0 - 0.45 * seam );
    pud = smoothstep( 0.57, 0.70, big.g * 0.6 + mid.b * 0.4 ) * step( 0.25, wet ) * up;
    calm = 0.12 + 0.7 * pud; nn = bump * mix( 0.10, 0.01, pud ) + ( h22( id ) - 0.5 ) * 0.03 * ( 1.0 - aa );
  }
  /* издали рельеф сливается: иначе рябит */
  nn /= 1.0 + fw * 26.0;
  #if LEVEL > 2
    /* капли дождя бьют по воде: круги расходятся */
    if ( aRAIN > 0.02 && d < 16.0 ) { for ( int i = 0; i < 2; i ++ ) { vec2 q = gP( vP ) * ( 2.5 + float( i ) * 1.5 ) + float( i ) * 7.7, id = floor( q ), f = fract( q ) - 0.5; vec3 h = h23( id ); float t = fract( aTIME * ( 1.0 + h.x * 0.6 ) + h.y ); id += floor( aTIME * ( 1.0 + h.x * 0.6 ) + h.y ); h = h23( id );
      vec2 o = f - ( h.xy - 0.5 ) * 0.5; float r = length( o ), w = sin( ( r - t * 0.45 ) * 42.0 ) * smoothstep( 0.10, 0.0, abs( r - t * 0.42 ) ) * ( 1.0 - t ) * step( h.z, aRAIN * 0.8 ); nn += o / max( r, 0.02 ) * w * 0.05 * ( 0.3 + pud ) * smoothstep( 16.0, 6.0, d ); } }
  #endif
  vec3 Ng = normalize( N + vec3( nn.x, 0.0, nn.y ) * up );
  float NV = clamp( dot( Ng, V ), 0.02, 1.0 );
  alb *= mix( 1.0, 0.55, wet );
  vec3 c = alb * ( streetLight( vP, Ng, 0.15 ) + headlight( vP, Ng ) * vec3( 1.0, 0.86, 0.70 ) * mix( 11.0, 15.0, wet ) + skyTone( vec3( 0.0, 0.4, 0.0 ) ) * 0.5 );
  float rough = mix( 0.42, 0.05, pud ), F = 0.055 + 0.945 * pow( 1.0 - NV, 3.7 ) / ( 1.0 + 1.1 * rough ); /* чуть сильнее настоящего: мазки тянутся до машины */
  F *= mix( 0.05, 1.0, wet ) * mix( 0.5, 1.0, up ) * ( uKind.x > 0.5 ? 0.75 : 1.0 ) * ( 1.0 - 0.35 * paint );
  if ( up > 0.01 ) {
    vec3 r = wetMirror( vP, nn, V, calm * mix( 0.4, 1.0, wet ), d );
    r = max( mix( vec3( dot( r, vec3( 0.3, 0.55, 0.15 ) ) ), r, 1.1 + 0.35 * smoothstep( 0.12, 0.6, max( r.r, max( r.g, r.b ) ) ) ), 0.0 ); /* мазки цветнее самих вывесок */
    c += r * F * WETK;
    /* зерно мокрого камня ловит огни искрами */
    c += r * smoothstep( 0.62, 0.95, as.z ) * 0.10 * wet * ( 1.0 - pud ) / ( 1.0 + fw * 60.0 );
  }
  /* тень под своей машиной: лампы сверху, под днищем темно */
  if ( d < 40.0 ) { vec3 w = vP - aHLP.xyz; vec2 q = abs( vec2( dot( w, vec3( -aHLD.z, 0.0, aHLD.x ) ), dot( w, aHLD ) + 2.1 ) ) - vec2( 0.62, 1.95 ); c *= mix( 0.10, 1.0, smoothstep( -0.10, 0.55, length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) ) ); }
  c = fogged( c, vP );
  gl_FragColor = vec4( c, 1.0 );
}`;
/** Асфальт: rg — наклон, b — высота зерна. Рисуется один раз при запуске, повтор 1.8 м. */
export const ASPHALT_BAKE = /* glsl */ `
vec2 cell( vec2 p, float s ) { vec2 i = floor( p * s ), f = fract( p * s ); float d = 9.0, id = 0.0;
  for ( int y = -1; y < 2; y ++ ) for ( int x = -1; x < 2; x ++ ) { vec2 g = vec2( float( x ), float( y ) ), c = mod( i + g, s ), o = h22( c + s ); float l = length( g + o - f ); if ( l < d ) { d = l; id = h21( c * 1.7 + 3.0 ); } }
  return vec2( d, id ); }
float height( vec2 p ) { vec2 a = cell( p, 46.0 ), b = cell( p + 0.37, 90.0 ); return ( 1.0 - smoothstep( 0.1, 0.62, a.x ) ) * ( 0.35 + 0.65 * a.y ) * 0.75 + ( 1.0 - smoothstep( 0.1, 0.6, b.x ) ) * b.y * 0.35; }
void main() { float e = 1.0 / 512.0, h = height( vUv ), x = height( vUv + vec2( e, 0.0 ) ) - height( vUv - vec2( e, 0.0 ) ), y = height( vUv + vec2( 0.0, e ) ) - height( vUv - vec2( 0.0, e ) );
  gl_FragColor = vec4( 0.5 - vec2( x, y ) * 0.55, h, 1.0 ); }`;
/** Шум с повтором: r, g — облака, b — мелкий, a — белый. */
export const NOISE_BAKE = /* glsl */ `
float vn( vec2 p, float s, float k ) { vec2 q = p * s, i = floor( q ), f = fract( q ); f = f * f * ( 3.0 - 2.0 * f );
  #define V( o ) h21( mod( i + o, s ) + k )
  return mix( mix( V( vec2( 0, 0 ) ), V( vec2( 1, 0 ) ), f.x ), mix( V( vec2( 0, 1 ) ), V( vec2( 1, 1 ) ), f.x ), f.y ); }
float fb( vec2 p, float s, float k ) { float a = 0.0, w = 0.5; for ( int i = 0; i < 5; i ++ ) { a += vn( p, s, k ) * w; s *= 2.0; k += 17.3; w *= 0.5; } return a / 0.97; }
void main() { gl_FragColor = vec4( clamp( ( fb( vUv, 4.0, 3.0 ) - 0.5 ) * 1.5 + 0.5, 0.0, 1.0 ), clamp( ( fb( vUv, 5.0, 91.0 ) - 0.5 ) * 1.5 + 0.5, 0.0, 1.0 ), fb( vUv, 32.0, 47.0 ), h21( gl_FragCoord.xy + 0.7 ) ); }`;
