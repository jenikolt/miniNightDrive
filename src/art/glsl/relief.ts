// Комната из снимка и карты глубины: луч идёт внутрь и встречает настоящие предметы, стены, пол и потолок сходятся по метрам.
// Снимок сделан камерой в начале координат; стекло стоит перед ней на glass метров. Размеры — src/art/rooms.json (tools/textures/rooms.py).
import * as THREE from 'three';
import data from '../rooms.json';
type Cell = { u0: number; v0: number; ku: number; kv: number; near: number; glass: number; back: number; left: number; right: number; floor: number; ceil: number };
const pack = (o: Record<string, Cell>) =>
  Object.values(o).flatMap(c => [new THREE.Vector4(c.u0, c.v0, c.ku, c.kv), new THREE.Vector4(c.near, c.back, c.left, c.right), new THREE.Vector4(c.floor, c.ceil, c.glass, 0)]);
export const SHOP_CELLS = pack(data.shops),
  ROOM_CELLS = pack(data.rooms);
export const SHOP_ID = Object.fromEntries(Object.keys(data.shops).map((k, i) => [k, i])) as Record<keyof typeof data.shops, number>;
const SHOP_N = SHOP_CELLS.length / 3,
  ROOM_N = ROOM_CELLS.length / 3;
/** which — какой атлас читает материал. */
export const relief = (which: 'shops' | 'rooms') => {
  const n = which === 'shops' ? SHOP_N : ROOM_N,
    rows = Math.ceil(n / 4);
  return /* glsl */ `
uniform sampler2D tRoom, tRoomD, tRoomB; uniform vec4 uRoom[ ${n * 3} ];
vec2 cellUv( float id, vec2 u ) { return ( vec2( mod( id, 4.0 ), ${rows}.0 - 1.0 - floor( id / 4.0 ) ) + clamp( u, 0.004, 0.996 ) ) / vec2( 4.0, ${rows}.0 ); }
/* id — клетка; o — точка на стекле: x от середины проёма, y от пола комнаты; r — луч (z внутрь); wide — ширина проёма; k — метров комнаты в метре улицы;
   px — точка экрана на стекле, м; far — расстояние до стекла, м; N — шагов, 0 — только сдвиг. Ответ в линейном свете. */
vec3 room3( float id, vec2 o, vec3 r, float wide, float k, float px, float far, int N ) {
  int j = int( id + 0.5 ) * 3; vec4 a = uRoom[ j ], b = uRoom[ j + 1 ], c = uRoom[ j + 2 ];
  float z0 = c.z; r /= r.z; r.xy /= sqrt( 1.0 + dot( r.xy, r.xy ) * 0.30 ); /* почти вдоль стены снимку нечего показать */
  vec3 p = vec3( ( 0.5 - a.x ) / a.z * z0 + o.x * k, o.y * k - c.x, z0 );
  p.x = clamp( p.x, -b.z + 0.01, b.w - 0.01 ); p.y = clamp( p.y, -c.x + 0.01, c.y - 0.01 );
  vec2 t2 = ( mix( vec2( -b.z, -c.x ), vec2( b.w, c.y ), step( 0.0, r.xy ) ) - p.xy ) / ( r.xy + sign( r.xy ) * 1e-4 + 1e-5 ); float t = min( min( t2.x, t2.y ), b.y - z0 );
  /* по w = 1 / z и место на снимке, и глубина меняются ровно: шаг — это сдвиг на снимке */
  float w0 = 1.0 / z0, w1 = 1.0 / ( z0 + t ), wb = 1.0 / b.y, K = 1.0 / ( 1.0 / b.x - wb ); vec2 A = a.xy + r.xy * a.zw, B = ( p.xy - r.xy * z0 ) * a.zw;
  vec3 h = p + r * t; vec2 u; float back = 0.0, w = w1;
  /* стена вне кадра снимка: берём её же, но отражённую вглубь */
  vec2 lim = max( h.xy * a.zw / ( step( 0.0, h.xy ) - a.xy ), 0.0 ); float zv = max( lim.x, lim.y ); u = a.xy + h.xy * a.zw / min( h.z < zv ? 2.0 * zv - h.z : h.z, b.y );
  /* вход луча в кадр снимка */
  vec2 s = A + B * w0, we = mix( vec2( w0 ), ( step( 0.5, s ) - A ) / ( B + sign( B ) * 1e-5 + 1e-6 ), vec2( step( 0.5, abs( s - 0.5 ) ) ) ); float ws = min( w0, min( we.x, we.y ) );
  if ( ws > w1 && zv <= h.z + 0.001 ) {
    float g = ws, gp = ws; bool hit = false, front = false; vec2 d = textureLod( tRoomD, cellUv( id, A + B * ws ), 0.0 ).rg, dl = d; bool in0 = ( ws - wb ) * K < d.r;
    if ( N > 0 ) {
      vec2 cs = vec2( textureSize( tRoomD, 0 ) ) / vec2( 4.0, ${rows}.0 ), inn = -1.6 * B / max( max( abs( B.x ) * cs.x, abs( B.y ) * cs.y ), 1e-4 );
      for ( int i = 1; i <= N; i ++ ) {
        float st = float( i ) / float( N ); g = ws + ( w1 - ws ) * st * ( 0.4 + 0.6 * st ); /* у стекла шаги чаще: там стоят предметы */ d = textureLod( tRoomD, cellUv( id, A + B * g ), 0.0 ).rg; float q = ( g - wb ) * K;
        bool deep = q <= d.g, edge = q <= d.r && ( ! in0 || abs( d.r - dl.r ) > 0.06 );
        if ( deep || edge ) { /* уточняем место входа: без этого видны ступени шагов */
          float hi = gp, lo = g; for ( int j = 0; j < REFINE; j ++ ) { float m = 0.5 * ( hi + lo ); vec2 e = textureLod( tRoomD, cellUv( id, A + B * m ), 0.0 ).rg; if ( ( m - wb ) * K <= ( edge ? e.r : e.g ) ) lo = m; else hi = m; }
          vec2 e = max( textureLod( tRoomD, cellUv( id, A + B * lo + inn ), 0.0 ).rg, textureLod( tRoomD, cellUv( id, A + B * lo + inn * 2.2 ), 0.0 ).rg ); /* край предмета на карте размыт на точку: глубину берём чуть дальше него */
          /* предмет не бесконечен вглубь: луч, вошедший за ним дальше 4 см, идёт к стене */
          front = edge && ( lo - wb ) * K > e.r - 0.04 * lo * lo * K - 0.004 - ( hi - lo ) * K * 1.5; if ( front || deep ) { hit = true; w = lo; u = A + B * w + ( front && abs( d.r - dl.r ) > 0.06 ? inn : vec2( 0.0 ) ); d = e; break; }
        }
        in0 = q <= d.r; dl = d; gp = g;
      }
      if ( hit ) { if ( ! front ) { vec2 m = textureLod( tRoomD, cellUv( id, u ), 2.0 ).rg; back = max( smoothstep( 0.02, 0.05, d.r - d.g ), smoothstep( 0.005, 0.03, m.r - m.g ) ); } /* и вплотную к силуэту цвет чистый, из заднего слоя */ }
      else { d = textureLod( tRoomD, cellUv( id, u ), 0.0 ).rg; back = smoothstep( 0.8, 1.2, 1.0 / w1 - 1.0 / ( d.r / K + wb ) ); } /* дошёл до стены мимо предмета, стоящего далеко от неё: без этого он виден дважды; полка у стены остаётся на ней */
    } else { /* издали: два приближения к глубине в точке */
      w = w1; for ( int i = 0; i < 2; i ++ ) w = clamp( textureLod( tRoomD, cellUv( id, A + B * w ), 1.0 ).r / K + wb, w1, ws ); u = A + B * w;
    }
  }
  vec2 e = px * k * a.zw * w * ( 1.0 + ( 1.0 / w - z0 ) / ( far * k ) ) / vec2( 4.0, ${rows}.0 ); vec2 uv = cellUv( id, u );
  vec3 col = textureGrad( tRoom, uv, vec2( e.x, 0.0 ), vec2( 0.0, e.y ) ).rgb;
  if ( back > 0.0 ) col = mix( col, textureGrad( tRoomB, uv, vec2( e.x, 0.0 ), vec2( 0.0, e.y ) ).rgb, back );
  return col * col;
}
/* Огни улицы в стекле: где отражённый луч проходит на высоте лампы, там пятно */
vec3 inGlass( vec3 p, vec3 rd ) {
  vec3 c = skyTone( vec3( rd.x, abs( rd.y ), rd.z ) ); float hz = max( length( rd.xz ), 0.05 );
  for ( int i = 0; i < 3; i ++ ) { float t = i == 0 ? 7.0 : i == 1 ? 14.0 : 26.0; vec2 q = p.xz + rd.xz / hz * t, u = ( q - aFIELD.xy ) * aFIELD.w + 0.5; vec4 f = textureLod( tF0, u, 1.0 ), g = textureLod( tF1, u, 1.0 );
    float y = p.y + rd.y / hz * t, h = g.y / max( g.w, 1e-3 ), v = ( y - h ) / ( 0.7 + t * 0.05 ); vec2 e = abs( u - 0.5 ); c += f.rgb * step( max( e.x, e.y ), 0.48 ) * ( 0.05 + 0.75 * exp( -v * v ) ) * 0.33; }
  return c;
}`;
};
