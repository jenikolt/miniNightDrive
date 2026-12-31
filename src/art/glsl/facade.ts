// Дома: коробка со стеной, окнами и жизнью в них. Рисунок считается от метров фасада, поэтому растяжение коробки не видно.
import palette from '../palette.json';
import * as THREE from 'three';
import { FRAG_HEAD, vert } from './common';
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
varying vec3 vL, vF; flat varying vec4 vSz, vLk, vFl; uniform sampler2D tRooms; uniform float uRooms;
vec3 wallTone( float s, float t ) {
  ${W.map((w, i) => `${i ? 'else ' : ''}${i < W.length - 1 ? `if ( s < ${i}.5 ) ` : ''}return mix( ${col(w[0])}, ${col(w[1])}, t );`).join('\n  ')}
}
vec3 lampTone( float h ) {
  ${palette.window.map((c, i) => `${i ? 'else ' : ''}${i < 7 ? `if ( h < ${[0.3, 0.52, 0.68, 0.82, 0.9, 0.95, 0.975][i]} ) ` : ''}return ${col(c)};`).join('\n  ')}
}
/* Комната за стеклом: q — точка на стекле в долях окна, sz — размер, м, r — луч (x вправо, y вверх, z внутрь) */
vec3 room( vec2 q, vec2 sz, vec3 r, vec3 h, vec3 lamp ) {
  float D = 2.4 + h.x * 2.0; vec3 p = vec3( ( q - 0.5 ) * sz, 0.0 ), hi = vec3( 0.5 * sz.x + 0.5 + h.y, 0.5 * sz.y + 0.35, D ), lo = vec3( -0.5 * sz.x - 0.5 - h.z, -0.5 * sz.y - 0.8, 0.0 );
  vec3 t3 = ( mix( lo, hi, step( 0.0, r ) ) - p ) / ( r + sign( r ) * 1e-4 + 1e-5 ); float t = min( t3.x, min( t3.y, t3.z ) ); vec3 w = p + r * t;
  vec3 L = vec3( ( h.y - 0.5 ) * sz.x * 0.5, hi.y - 0.35, D * 0.55 ), dl = L - w; float e = 1.5 / ( 0.7 + dot( dl, dl ) );
  vec3 paper = mix( vec3( 0.75, 0.66, 0.54 ), vec3( 0.55, 0.60, 0.58 ), step( 0.6, h.z ) );
  if ( t == t3.z ) { /* задняя стена: шкаф, картина, дверь */
    float x = ( w.x - lo.x ) / ( hi.x - lo.x ), y = w.y - lo.y; float s = step( x, 0.25 + 0.3 * h.x ) * step( y, 1.7 + 0.5 * h.y ); paper *= mix( 1.0, 0.35 + 0.3 * h21( floor( vec2( x * 14.0, y * 3.0 ) ) + h.xy * 9.0 ), s );
    float f = step( abs( x - 0.72 ), 0.08 ) * step( abs( y - 1.75 ), 0.28 ); paper *= 1.0 - 0.6 * f;
  } else if ( t == t3.y ) paper *= r.y > 0.0 ? vec3( 1.0 ) : vec3( 0.35, 0.24, 0.16 );
  else paper *= 0.85;
  /* сама лампа */
  vec3 q3 = L - p; float b = max( dot( q3, r ) / dot( r, r ), 0.0 ), dd = length( q3 - r * b );
  return lamp * ( paper * e + 3.0 * smoothstep( 0.17, 0.11, dd ) );
}
void main() {
  vec3 toV = cameraPosition - vP; float d = length( toV ); vec3 V = toV / d, N = normalize( vN ), F = normalize( vF );
  float st = floor( vLk.x + 0.5 ), seed = vSz.w, lit = clamp( vLk.z * 1.25 + 0.06, 0.0, 0.9 );
  vec3 c;
  if ( abs( F.y ) > 0.5 ) { /* крыша */
    vec3 alb = vec3( 0.055, 0.055, 0.065 ) * ( 0.6 + 0.9 * texture2D( tN, gP( vP ) * SC( 113 ) ).r );
    c = alb * ( streetLight( vP, N, 0.6 ) + aGLOW * 0.35 ) + skyTone( reflect( -V, N ) ) * 0.05 * aWET;
  } else {
    bool front = abs( F.z ) > 0.5; float side = front ? ( F.z > 0.0 ? 0.0 : 1.0 ) : ( F.x > 0.0 ? 2.0 : 3.0 );
    float W = front ? vSz.x : vSz.z, x = front ? vL.x * sign( F.z ) : -vL.z * sign( F.x ), u = x + W * 0.5, y = vL.y; vec3 Tx = front ? vec3( 1.0, 0.0, 0.0 ) : vec3( 0.0, 0.0, 1.0 );
    /* касательная в сцене: вправо, если смотреть на стену снаружи */
    vec3 R3 = normalize( cross( vec3( 0.0, 1.0, 0.0 ), N ) );
    float fwx = fwidth( u ), fwy = fwidth( y ), fw = max( fwx, fwy );
    vec3 alb = wallTone( st, vLk.y ); float n1 = texture2D( tN, vec2( u * 0.05 + seed * 0.013, y * 0.021 ) ).r, n2 = texture2D( tN, vec2( u * 0.31, y * 0.045 ) + seed * 0.07 ).g;
    alb *= ( 0.72 + 0.5 * n1 ) * ( 0.78 + 0.44 * n2 );
    float gloss = 0.0;
    if ( st < 0.5 ) { /* кирпич */
      vec2 q = vec2( u / 0.24, y / 0.085 ); q.x += 0.5 * mod( floor( q.y ), 2.0 ); vec2 f = abs( fract( q ) - 0.5 ); float k = clamp( fw / 0.085, 0.0, 1.0 );
      float m = smoothstep( 0.40, 0.46, max( f.y, f.x * 1.0 + 0.02 ) ); alb *= mix( ( 0.7 + 0.6 * h21( floor( q ) ) ) * ( 1.0 + 0.5 * m ), 1.05, k );
    } else if ( st > 4.5 || st > 0.5 && st < 1.5 ) { /* плитка */
      vec2 q = vec2( u / 0.23, y / 0.075 ), f = abs( fract( q ) - 0.5 ); float k = clamp( fw / 0.075, 0.0, 1.0 ); alb *= mix( ( 0.85 + 0.3 * h21( floor( q ) ) ) * ( 1.0 - 0.3 * step( 0.44, max( f.x, f.y ) ) ), 0.96, k ); gloss = 0.25;
    } else if ( st > 2.5 && st < 3.5 ) { /* бетон: швы опалубки */
      vec2 f = abs( fract( vec2( u / 1.8, y / 0.9 ) ) - 0.5 ); alb *= 1.0 - 0.18 * smoothstep( 0.5 - 0.012 - fw, 0.5, max( f.x, f.y ) );
    }
    float h0 = vFl.x, hf = max( vFl.y, 2.0 ), fl = floor( ( y - h0 ) / hf ), v = ( y - h0 ) - fl * hf; vec3 emi = vec3( 0.0 );
    float above = step( h0, y ) * step( fl, vFl.z - ( h0 > 0.1 ? 1.5 : 0.5 ) );
    if ( y > vSz.y - 0.5 ) above = 0.0;
    /* глухие боковые стены у части домов */
    float blind = side > 0.5 && h21( vec2( seed, side ) ) < ( st > 1.5 && st < 2.5 ? 0.0 : 0.45 ) ? 0.0 : 1.0;
    /* окно: шаг по фасаду, ширина, высота, подоконник */
    vec4 g = st < 0.5 ? vec4( 2.1, 1.05, 1.75, 0.75 ) : st < 1.5 ? vec4( 2.7, 2.15, 1.7, 0.85 ) : st < 2.5 ? vec4( 1.6, 1.5, hf - 0.55, 0.45 ) : st < 3.5 ? vec4( 3.1, 2.4, 1.55, 0.95 ) : st < 4.5 ? vec4( 3.3, 2.0, 2.1, 0.25 ) : vec4( 2.4, 1.35, 1.5, 0.9 );
    float cnt = max( floor( ( W - 0.5 ) / g.x ), 1.0 ), step0 = ( W - 0.5 ) / cnt, cx = ( u - 0.25 ) / step0, col = floor( cx ), wu = ( fract( cx ) - 0.5 ) * step0;
    float wv = v - g.w, aa = fw * 0.75, inx = smoothstep( g.y * 0.5 + aa, g.y * 0.5 - aa, abs( wu ) ), iny = smoothstep( -aa, aa, wv ) * smoothstep( g.z + aa, g.z - aa, wv ), win = inx * iny * above * blind * step( 0.0, col ) * step( col, cnt - 0.5 );
    /* швы этажей, козырьки, затенение проёма */
    alb *= 1.0 - 0.35 * smoothstep( 0.10 + aa, 0.0, abs( v - 0.02 ) ) * step( h0, y );
    float sill = smoothstep( 0.09 + aa, 0.05, abs( wv + 0.05 ) ) * smoothstep( g.y * 0.5 + 0.1 + aa, g.y * 0.5 + 0.1, abs( wu ) ) * above * blind; alb *= 1.0 + 0.8 * sill;
    /* потёки под окнами */
    alb *= 1.0 - 0.3 * above * blind * smoothstep( 0.9, 0.0, -wv ) * step( wv, 0.0 ) * step( abs( wu ), g.y * 0.5 ) * texture2D( tN, vec2( u * 0.9, 0.2 ) ).g;
    vec3 E = streetLight( vP + N * 0.05, N, 0.12 ) + ( aGLOW * 0.12 + aHOR * 0.28 ) + headlight( vP, N );
    c = alb * E;
    if ( gloss > 0.0 ) c += streetHue( vP.xz + N.xz * 5.0, 1.5 ) * gloss * 0.05 * ( 0.4 + aWET );
    if ( win > 0.002 ) {
      vec2 id = vec2( col + side * 37.0, fl + vFl.w ), q = vec2( wu / g.y + 0.5, wv / g.z );
      vec3 h = h23( id * 1.31 + seed * 0.0137 + 0.5 ), h2 = h23( id.yx * 2.17 + seed * 0.0071 + 9.1 ); float hf0 = h21( vec2( fl + vFl.w, side + seed * 0.031 ) );
      /* конторы горят этажами, жилые дома — вразнобой */
      float office = st > 1.5 && st < 3.5 ? 1.0 : 0.0, on = mix( step( h.x, lit ), step( hf0, lit * 1.1 ) * step( h.x, 0.86 ) + step( h.x, lit * 0.12 ), office ); on = min( on, 1.0 );
      vec3 lamp = lampTone( office > 0.5 ? 0.6 + hf0 * 0.29 : h.y ); float pw = 0.65 + 1.25 * h.z * h.z + 0.25 * h2.x;
      vec3 r = vec3( dot( -V, R3 ), -V.y, max( dot( V, N ), 0.03 ) ); vec3 in0;
      if ( uRooms > 0.5 ) { /* снимок комнаты за стеклом: сдвигается при движении */
        float ix = office > 0.5 ? 4.0 : floor( h2.x * 6.99 ); if ( office < 0.5 && ix > 3.5 ) ix += 1.0; vec2 f = 0.5 + ( q - 0.5 ) * vec2( 0.62, 0.72 ) + clamp( r.xy / r.z, -1.5, 1.5 ) * vec2( 0.17, 0.13 ); if ( h2.y > 0.5 ) f.x = 1.0 - f.x; f = clamp( f, 0.012, 0.988 );
        vec3 al = textureGrad( tRooms, ( vec2( mod( ix, 4.0 ), 1.0 - floor( ix / 4.0 ) ) + f ) / vec2( 4.0, 2.0 ), vec2( fw * 0.16 / g.y, 0.0 ), vec2( 0.0, fw * 0.36 / g.z ) ).rgb; in0 = al * al * mix( vec3( 1.0 ), lamp, 0.55 ) * 2.0;
      } else {
      #if LEVEL > 2
        in0 = room( q, g.yz, r, h2, lamp ) * 0.9;
      #else
        /* потолок светлее, внизу мебель */
        float py = clamp( q.y + r.y / r.z * 0.35, 0.0, 1.0 ), px = q.x + r.x / r.z * 0.25; in0 = lamp * ( 0.18 + 0.75 * py * py ) * ( 0.8 + 0.35 * h21( floor( vec2( px * 5.0 + h2.x * 9.0, 1.0 ) ) + id ) ); in0 *= mix( 1.0, 0.35, step( q.y, 0.18 + 0.35 * h2.y * step( 0.5, fract( px * 1.7 + h2.x ) ) ) );
        in0 += lamp * 2.0 * smoothstep( 0.11, 0.05, length( ( vec2( px, py ) - vec2( 0.3 + 0.4 * h2.x, 0.86 ) ) * vec2( g.y, g.z ) ) );
      #endif
      }
      /* шторы: тюль, половинки, жалюзи, рулон */
      float ct = h2.z, cu = 0.0; vec3 cl = lamp * vec3( 0.75, 0.55, 0.42 );
      if ( ct < 0.32 ) { cu = 0.72; cl = lamp * vec3( 0.72, 0.56, 0.40 ) * ( 0.75 + 0.25 * sin( q.x * 60.0 + h.x * 9.0 ) / ( 1.0 + fw * 30.0 ) ); }
      else if ( ct < 0.55 ) { float w = 0.20 + 0.16 * h2.x; cu = smoothstep( w + 0.02, w, min( q.x, 1.0 - q.x ) ); cl = lamp * mix( vec3( 0.60, 0.24, 0.15 ), vec3( 0.62, 0.50, 0.32 ), h2.y ) * ( 0.75 + 0.25 * sin( q.x * 90.0 ) / ( 1.0 + fw * 40.0 ) ); }
      else if ( ct < 0.72 ) { cu = mix( smoothstep( 0.35, 0.5, abs( fract( q.y * 17.0 ) - 0.5 ) ) , 0.55, clamp( fw * 14.0, 0.0, 1.0 ) ) * step( h2.x * 0.5, q.y ); cl = lamp * 0.5; }
      else if ( ct < 0.84 ) { cu = step( 0.35 + 0.4 * h2.x, q.y ); cl = lamp * vec3( 0.55, 0.45, 0.34 ); }
      if ( office > 0.5 ) cu *= step( 0.7, h2.y );
      in0 = mix( in0, cl, cu * 0.95 );
      /* телевизор в тёмной комнате */
      float tv = step( 0.965, h2.y ) * ( 1.0 - on ); vec3 tvc = vec3( 0.25, 0.40, 0.75 ) * ( 0.35 + 0.25 * mix( sin( aTIME * 5.0 + h.x * 40.0 ) * sin( aTIME * 2.3 + h.y * 9.0 ), 0.0, aCALM ) );
      vec3 glass = in0 * pw * on + tvc * tv * ( 0.4 + 0.6 * q.y );
      /* стекло отражает небо и свет напротив */
      float NV = max( dot( N, V ), 0.0 ), fr = 0.05 + 0.75 * pow( 1.0 - NV, 4.0 ); vec3 rd = reflect( -V, N ); rd.y = abs( rd.y );
      vec3 rf = skyTone( rd ) * 1.2 + streetHue( vP.xz + rd.xz * 14.0, 2.0 ) * ( 0.10 + 0.25 * smoothstep( 0.55, 0.8, texture2D( tN, vec2( u * 0.13, y * 0.05 ) + rd.xy * 0.4 ).r ) ) * exp( -y * 0.03 );
      glass = mix( glass, rf, fr ) + rf * 0.04;
      /* рама и импост, тень откоса */
      float mu = st < 0.5 ? min( abs( wv - g.z * 0.5 ), g.y ) : st > 1.5 && st < 2.5 ? 9.0 : abs( wu ); float fr2 = smoothstep( 0.035 + aa, 0.035 - aa, min( mu, min( g.y * 0.5 - abs( wu ), min( wv, g.z - wv ) ) ) ) / ( 1.0 + fw * 9.0 );
      glass = mix( glass, alb * E * 0.6 + glass * 0.12, fr2 ); glass *= mix( 0.55, 1.0, smoothstep( 0.0, 0.14, g.z - wv ) );
      c = mix( c, glass, win );
    }
    /* тень у земли и под карнизом */
    c *= vFl.w > 0.5 ? 1.0 : 0.65 + 0.35 * smoothstep( 0.0, 1.6, y );
  }
  gl_FragColor = vec4( fogged( c, vP ), 1.0 );
}`;
