// Воздух: небо с далёким силуэтом города, ореолы ламп во влажном воздухе, дождь.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { COMMON } from './glsl/common';
import type { Field } from './field';
import { U } from './shared';
const fract = (x: number) => x - Math.floor(x);
export function createAir(ctx: Ctx, field: Field) {
  const lv = ctx.quality.level;
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      name: 'sky',
      uniforms: { ...U },
      depthWrite: false,
      vertexShader: /* glsl */ `varying vec3 vD; void main() { vec3 v = vec3( ( position.x + projectionMatrix[ 2 ][ 0 ] ) / projectionMatrix[ 0 ][ 0 ], ( position.y + projectionMatrix[ 2 ][ 1 ] ) / projectionMatrix[ 1 ][ 1 ], -1.0 ); vD = transpose( mat3( viewMatrix ) ) * v; gl_Position = vec4( position.xy, 1.0, 1.0 ); }`,
      fragmentShader: /* glsl */ `varying vec3 vD; ${COMMON}
        /* ряд далёких башен: высота по углу, редкие окна, красные огни на крышах */
        vec4 towers( float az, float y, float cells, float top, float s, float dim, inout float red ) {
          float q = az * cells, i = floor( q ), f = fract( q ); vec3 h = h23( vec2( i, s ) ); float w = 0.55 + 0.45 * h.x, H = top * ( 0.25 + 0.75 * h.y * h.y ); H *= h.z > 0.6 && abs( f - 0.5 ) > w * 0.28 ? 0.86 : 1.0;
          float in0 = step( abs( f - 0.5 ), w * 0.5 ) * smoothstep( H + 0.001, H - 0.001, y ); vec2 g = vec2( q * 9.0, y * 330.0 ), gi = floor( g ), gf = fract( g ); vec3 r = h23( gi + s * 3.0 );
          float win = step( 0.80 - 0.25 * h.z * h.z, r.x ) * smoothstep( 0.42, 0.28, abs( gf.x - 0.5 ) ) * smoothstep( 0.40, 0.25, abs( gf.y - 0.5 ) );
          vec3 c = mix( vec3( 1.0, 0.66, 0.36 ), vec3( 0.75, 0.86, 1.0 ), step( 0.7, r.y ) ) * win * dim * ( 0.3 + r.z );
          vec2 e = vec2( ( f - 0.5 ) / cells, y - H - 0.0015 ); float bl = step( 0.72, h.x ) * mix( smoothstep( -0.2, 0.5, sin( aTIME * 1.7 + h.y * 40.0 ) ), 0.7, aCALM );
          red += bl * smoothstep( 0.0024, 0.0006, length( e ) ); return vec4( c, in0 ); }
        void main() { vec3 d = normalize( vD ); float az = atan( d.x, d.z ), h = max( d.y, 0.0 );
          vec3 c = skyTone( vec3( d.x, h, d.z ) );
          /* низкие тучи, подсвеченные снизу */
          vec2 cu = d.xz / ( h + 0.16 ) * 0.09 + vec2( aTIME * 0.0011, 0.0 ); float n = texture2D( tN, cu ).r * 0.65 + texture2D( tN, cu * 2.7 + 0.3 ).g * 0.35;
          c += ( aGLOW * 0.32 + aHOR * 0.10 ) * smoothstep( 0.40, 0.78, n ) * smoothstep( 0.0, 0.18, h ) * exp( -h * 1.4 );
          if ( aPASS.x < 0.5 ) { float y = d.y / max( length( d.xz ), 1e-3 );
            float r0 = 0.0, r1 = 0.0; vec4 a = towers( az, y, 16.0, 0.20, 3.0, 0.30, r0 ), b = towers( az + 0.13, y, 27.0, 0.12, 8.0, 0.22, r1 );
            vec3 fog = skyTone( vec3( d.x, 0.02, d.z ) ); float up = smoothstep( 0.0, 0.16, y );
            c = mix( c, mix( fog, c * 0.72, 0.30 ) + b.rgb * ( 0.35 + up ), b.a * 0.7 ); c = mix( c, mix( fog, aZEN, 0.30 + 0.3 * up ) + a.rgb * ( 0.4 + up ), a.a * 0.8 ); c += vec3( 1.0, 0.09, 0.05 ) * ( r0 * 0.8 + r1 * 0.35 * ( 1.0 - a.a ) ); }
          gl_FragColor = vec4( c, 1.0 ); }`,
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
          vC = iB.rgb * ( 0.020 + 0.050 * aHAZE + 0.030 * aRAIN ) * side * ( 1.0 - k ) * smoothstep( 2.5, 9.0, d ) * ( aPASS.x > 0.5 ? 1.6 : 1.0 ) / ( 1.0 + ( iB.w + iC.z ) * 0.5 );
          q = position.xy; vec3 p = iA.xyz + ( r * q.x * sz.x + u * q.y * sz.y ) - dir * min( 0.6 + iB.w, d * 0.3 );
          gl_Position = max( vC.r, max( vC.g, vC.b ) ) < 0.0006 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
      fragmentShader: /* glsl */ `varying vec2 q; varying vec3 vC; void main() { float r = dot( q, q ); if ( r > 1.0 ) discard; float f = 1.0 - r; gl_FragColor = vec4( vC * f * f * ( 0.35 + 1.6 * exp( -r * 9.0 ) + 3.0 * exp( -r * 60.0 ) ), 0.0 ); }`,
    }),
  );
  halo.name = 'halo';
  halo.frustumCulled = false;
  halo.renderOrder = 910;
  // дождь: полоски в коробке вокруг взгляда, наклон — от скорости машины
  const N = [350, 600, 1400, 3600][lv],
    g = new THREE.InstancedBufferGeometry(),
    quad = new THREE.PlaneGeometry(2, 1),
    seed = new Float32Array(N * 4);
  for (let i = 0; i < N * 4; i++) seed[i] = fract(Math.sin((i + 1) * 12.9898) * 43758.5453);
  g.index = quad.index;
  g.setAttribute('position', quad.attributes.position);
  g.setAttribute('iS', new THREE.InstancedBufferAttribute(seed, 4));
  g.instanceCount = N;
  const uO = { value: new THREE.Vector3() },
    uC = { value: new THREE.Vector3() },
    fall = new THREE.Vector3(),
    BOX = new THREE.Vector3(26, 13, 26);
  const rain = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      name: 'rain',
      uniforms: { ...U, uO, uC },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `attribute vec4 iS; uniform vec3 uO, uC; varying vec3 vC; varying vec2 q; ${COMMON}
        void main() { vec3 B = vec3( 26.0, 13.0, 26.0 ), p = uC + ( fract( iS.xyz + uO / B ) - 0.5 ) * B; float sp = 0.85 + 0.3 * iS.w; vec3 v = vec3( 0.6, -8.5 * sp, 0.3 ) - aVEL; float vl = length( v ); vec3 ax = v / vl, to = cameraPosition - p; float d = length( to );
          vec3 s = normalize( cross( ax, to ) ); float w = max( 0.0016, d * 0.00075 ); q = position.xy; p += s * q.x * w + ax * q.y * vl * 0.020;
          vec3 L = streetHue( p.xz, 0.0 ) * 0.055 + aGLOW * 0.012; vec3 h = p - aHLP.xyz; L += vec3( 1.0, 0.80, 0.55 ) * aHLP.w * ( beam( h, -0.6 ) + beam( h, 0.6 ) ) * 0.16;
          vC = L * smoothstep( 0.0, 1.0, aRAIN * 1.3 - iS.w * 0.5 ) * ( 1.0 - aCOVER ) * smoothstep( 1.6, 3.5, d ) * smoothstep( 15.0, 9.0, d ) * min( 1.0, 0.0016 * 900.0 / d );
          gl_Position = aRAIN < 0.01 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
      fragmentShader: /* glsl */ `varying vec3 vC; varying vec2 q; void main() { gl_FragColor = vec4( vC * ( 1.0 - q.x * q.x ) * ( 0.25 - q.y * q.y ) * 4.0, 0.0 ); }`,
    }),
  );
  rain.name = 'rain';
  rain.frustumCulled = false;
  rain.renderOrder = 920;
  ctx.scene.add(sky, halo, rain);
  return {
    sky,
    halo,
    rain,
    update(dt: number) {
      const e = ctx.camera.matrixWorld.elements;
      rain.visible = ctx.env.rain > 0.01;
      fall.x = (fall.x + 0.6 * dt) % BOX.x;
      fall.y = (fall.y - 8.5 * dt) % BOX.y;
      fall.z = (fall.z + 0.3 * dt) % BOX.z;
      // коробка едет с камерой, капли в ней стоят в координатах сцены
      const c = uC.value.set(e[12] - e[8] * 7, e[13] + 1.5, e[14] - e[10] * 7);
      uO.value.set(fract((fall.x - c.x) / BOX.x) * BOX.x, fract((fall.y - c.y) / BOX.y) * BOX.y, fract((fall.z - c.z) / BOX.z) * BOX.z);
    },
  };
}
