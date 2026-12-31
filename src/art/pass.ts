// Проход на весь кадр: один треугольник, свой шейдер.
import * as THREE from 'three';
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam = new THREE.Camera();
export class Pass {
  scene = new THREE.Scene();
  mat: THREE.ShaderMaterial;
  constructor(
    name: string,
    public u: Record<string, THREE.IUniform>,
    frag: string,
    o: Partial<THREE.ShaderMaterialParameters> = {},
  ) {
    this.mat = new THREE.ShaderMaterial({
      name,
      uniforms: u,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: 'varying vec2 vUv;\n' + frag,
      ...o,
    });
    const m = new THREE.Mesh(geo, this.mat);
    m.frustumCulled = false;
    this.scene.add(m);
    this.scene.matrixWorldAutoUpdate = false;
  }
  render(r: THREE.WebGLRenderer, to: THREE.WebGLRenderTarget | null) {
    r.setRenderTarget(to);
    const was = r.autoClear;
    r.autoClear = false;
    r.render(this.scene, cam);
    r.autoClear = was;
  }
}
/** Нарисовать текстуру один раз при запуске: шум, асфальт. */
export function bakeTexture(r: THREE.WebGLRenderer, size: number, frag: string): THREE.Texture {
  const rt = new THREE.WebGLRenderTarget(size, size, {
      generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, anisotropy: 8,
    }),
    p = new Pass('bake', {}, frag);
  p.render(r, rt);
  r.setRenderTarget(null);
  p.mat.dispose();
  return rt.texture;
}
