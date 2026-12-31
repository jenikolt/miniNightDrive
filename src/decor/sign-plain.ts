// Простой материал вывесок на случай, когда модуль художника не собрался: те же роли каналов, без дымки и мокрого.
import * as THREE from 'three';
import palette from '../art/palette.json';
import type { Ctx } from '../core/types';
export function signMaterial(ctx: Ctx): THREE.Material {
  const own = ctx.mats.get('sign');
  if ((own as THREE.ShaderMaterial).isShaderMaterial) return own;
  const list = (j: number) =>
      palette.neon
        .map((c, i) => {
          const { r, g, b } = new THREE.Color(c[j]);
          return `${i < 7 ? `h < ${i}.5 ? ` : ''}vec3( ${r.toFixed(3)}, ${g.toFixed(3)}, ${b.toFixed(3)} )`;
        })
        .join(' : '),
    map = ctx.assets.texture('signs');
  return new THREE.ShaderMaterial({
    uniforms: { tSign: { value: map } },
    vertexShader: `attribute vec4 aUv, aGlow; varying vec2 vT; flat varying vec4 vG;
void main() { vT = mix( aUv.xy, aUv.zw, uv ); vG = aGlow; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }`,
    fragmentShader: `uniform sampler2D tSign; varying vec2 vT; flat varying vec4 vG;
void main() { vec3 m = texture2D( tSign, vT ).rgb; float h = vG.x; vec3 a = ${list(0)}, b = ${list(1)};
  gl_FragColor = vec4( ( a * m.r * 2.0 + m.g * 1.2 + b * m.b ) * vG.y + 0.01, 1.0 );
  #include <colorspace_fragment>
}`,
  });
}
