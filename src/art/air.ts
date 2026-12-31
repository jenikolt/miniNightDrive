// Воздух: небо с далёким силуэтом города, ореолы ламп во влажном воздухе, дождь.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { COMMON } from './glsl/common';
import { SKY_FRAG } from './glsl/sky';
import type { Field } from './field';
import { createRain } from './dropsAir';
import { U } from './shared';
export function createAir(ctx: Ctx, field: Field) {
  const lv = ctx.quality.level;
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      name: 'sky',
      uniforms: { ...U },
      depthWrite: false,
      vertexShader: /* glsl */ `varying vec3 vD; void main() { vec3 v = vec3( ( position.x + projectionMatrix[ 2 ][ 0 ] ) / projectionMatrix[ 0 ][ 0 ], ( position.y + projectionMatrix[ 2 ][ 1 ] ) / projectionMatrix[ 1 ][ 1 ], -1.0 ); vD = transpose( mat3( viewMatrix ) ) * v; gl_Position = vec4( position.xy, 1.0, 1.0 ); }`,
      fragmentShader: `#define LEVEL ${lv}\n` + SKY_FRAG,
    }),
  );
  sky.name = 'sky';
  sky.frustumCulled = false;
  sky.renderOrder = 900;
  // ореолы: один вызов на все лампы
  const halo = new THREE.Mesh(
    field.geo,
    new THREE.ShaderMaterial({
      name: 'halo',
      uniforms: { ...U },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `attribute vec4 iA, iB, iC; varying vec2 q; varying vec3 vC; ${COMMON}
        void main() { vec3 v = iA.xyz - cameraPosition; float d = length( v ); vec3 dir = v / d; float big = 0.9 + 1.5 * ( 0.35 + aHAZE ) + 0.9 * min( iB.w + iC.z, 5.0 );
          vec3 r = normalize( cross( dir, vec3( 0.0, 1.0, 0.0 ) ) ), u = cross( r, dir ); vec2 sz = vec2( big ) + vec2( iB.w, iC.z ) * 0.8;
          float side = iB.w > 0.0 ? smoothstep( -0.35, 0.35, dot( -dir.xz, iC.xy ) ) : 1.0, k = fogK( d );
          vC = iB.rgb / sqrt( max( max( iB.r, max( iB.g, iB.b ) ), 1.0 ) ) * ( 0.010 + 0.022 * aHAZE + 0.012 * aRAIN ) * side * ( 1.0 - k ) * smoothstep( 2.5, 9.0, d ) * ( aPASS.x > 0.5 ? ${lv > 1 ? '1.6' : '6.0'} : 1.0 ) / ( 1.0 + ( iB.w + iC.z ) * 0.5 );
          q = position.xy; vec3 p = iA.xyz + ( r * q.x * sz.x + u * q.y * sz.y ) - dir * min( 0.6 + iB.w, d * 0.3 );
          gl_Position = max( vC.r, max( vC.g, vC.b ) ) < 0.0006 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
      fragmentShader: /* glsl */ `varying vec2 q; varying vec3 vC; void main() { float r = dot( q, q ); if ( r > 1.0 ) discard; float f = 1.0 - r; gl_FragColor = vec4( vC * f * f * ( 0.35 + 1.6 * exp( -r * 9.0 ) + 3.0 * exp( -r * 60.0 ) ), 0.0 ); }`,
    }),
  );
  halo.name = 'halo';
  halo.frustumCulled = false;
  halo.renderOrder = 910;
  const rain = createRain(ctx);
  ctx.scene.add(sky, halo);
  return {
    sky,
    halo,
    rain: rain.rain,
    update: rain.update,
  };
}
