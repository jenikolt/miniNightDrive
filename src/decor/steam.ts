// Пар из люков: один стоячий лист на люк, клубы рисует шейдер, цвет берётся от огней улицы вокруг.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { Pool } from '../core/pool';
import { COMMON } from '../art/glsl/common';
import { U } from '../art/shared';
export function steamPool(ctx: Ctx) {
  const mat = new THREE.ShaderMaterial({
    name: 'steam',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { ...U },
    vertexShader: /* glsl */ `attribute vec4 aPuff; varying vec2 vU; varying vec3 vP; flat varying float vS;
void main() {
  vec4 c = modelMatrix * ( instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ); vec2 t = normalize( cameraPosition.xz - c.xz + 1e-4 );
  vU = uv; vS = aPuff.x; vP = c.xyz + vec3( t.y, 0.0, -t.x ) * position.x * aPuff.y + vec3( 0.0, position.y * aPuff.z, 0.0 );
  gl_Position = projectionMatrix * viewMatrix * vec4( vP, 1.0 );
}`,
    fragmentShader: /* glsl */ `varying vec2 vU; varying vec3 vP; flat varying float vS;
${COMMON}
void main() {
  float y = vU.y, t = aTIME + vS * 40.0, x = ( vU.x - 0.5 ) * 2.0 - ( 0.35 * y * y * sin( t * 0.35 + y * 2.0 ) );
  /* у люка узко и плотно, выше расходится и тает */
  float w = 0.22 + 0.70 * pow( y, 0.55 ), body = smoothstep( 1.0, 0.1, abs( x ) / w );
  float n = texture2D( tN, vec2( x * 0.16 / ( 0.5 + y ) + vS, y * 0.30 - t * 0.115 ) ).r, n2 = texture2D( tN, vec2( x * 0.33 + vS * 3.0, y * 0.62 - t * 0.19 ) ).g;
  float a = body * smoothstep( 0.36, 0.72, n * 0.65 + n2 * 0.35 + 0.16 * ( 1.0 - y ) ) * smoothstep( 1.0, 0.35, y ) * smoothstep( 0.0, 0.05, y );
  vec3 V = cameraPosition - vP; float d = length( V );
  a *= 0.5 * smoothstep( 3.0, 13.0, d ) * ( 1.0 - 0.7 * aCOVER );
  /* пар белёсый: огни его только подкрашивают, иначе издали похож на костёр */
  vec3 s = streetHue( vP.xz, 3.0 ); s = mix( vec3( dot( s, vec3( 0.3, 0.5, 0.2 ) ) ) * vec3( 0.95, 0.97, 1.08 ), s, 0.3 );
  /* под фонарём яркость растёт корнем, иначе клуб встаёт белым столбом */
  s /= sqrt( max( max( s.r, max( s.g, s.b ) ) * 2.0, 1.0 ) );
  vec3 c = s * ( 0.50 - 0.15 * y ) + aGLOW * 0.35 + headlight( vP, V / d ) * 0.15;
  gl_FragColor = vec4( fogged( c, vP ), a );
}`,
  });
  const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0),
    pool = new Pool(g, mat, { max: 1200, range: ctx.quality.level < 2 ? 80 : 150, attrs: { aPuff: 4 } });
  pool.mesh.name = 'decor:steam';
  pool.mesh.renderOrder = 5;
  pool.mesh.userData.noMirror = true;
  return pool;
}
