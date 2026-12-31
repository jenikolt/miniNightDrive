import * as THREE from 'three';
import type { Quality } from './types';
import { MEMORY } from '../sim/schema';

export function pickQuality(saved: number | null): Quality {
  const mobile = matchMedia('(pointer: coarse)').matches || /iPhone|iPad|Android/.test(navigator.userAgent),
    q = new URLSearchParams(location.search).get('quality') ?? saved,
    level = Math.max(0, Math.min(3, q !== null && q !== '' ? +q || 0 : mobile ? 1 : 3)) as Quality['level'];
  return { mobile, level, rich: level === 3, fx: level === 3 ? 1 : 0, see: level > 1 ? MEMORY.seeHi : MEMORY.seeLo };
}
/** Точек в кадре до плёнки: видеоплёнка мягкая, телефону хватает примерно 540 строк. Растягивает последний проход. */
const PIXELS = [0.36e6, 0.56e6, 1.6e6, 4.2e6],
  CAP = [1, 1.5, 1.5, 2];
/** Рендерер, две сцены, две камеры, подстройка разрешения. Свет, стёкла и плёнка — у художника (src/art). */
export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cabin = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(58, 1, 0.6, 1200);
  eye = new THREE.PerspectiveCamera(58, 1, 0.02, 12);
  /** w×h — кадр города и салона, W×H — холст. */
  onResize: ((w: number, h: number, W: number, H: number) => void) | null = null;
  scale = 1;
  /** Вертикальный угол для широкого экрана; на узком расширяется. */
  fov = 58;
  size = { w: 16, h: 16, W: 16, H: 16 };
  private slow = 0;
  private fast = 0;
  constructor(
    canvas: HTMLCanvasElement,
    public quality: Quality,
    qa: boolean,
  ) {
    const r = (this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false, // сглаживание — в цели кадра
      powerPreference: quality.mobile ? 'default' : 'high-performance',
      preserveDrawingBuffer: qa,
    }));
    r.debug.checkShaderErrors = qa;
    r.info.autoReset = false;
    r.setPixelRatio(1);
    this.scene.background = new THREE.Color(0x0b0a16);
    this.scene.matrixWorldAutoUpdate = false;
    this.cabin.matrixWorldAutoUpdate = false;
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
    this.eye.matrixWorldAutoUpdate = false;
    addEventListener('resize', () => this.resize());
    visualViewport?.addEventListener('resize', () => this.resize());
  }
  resize() {
    const cw = innerWidth,
      ch = innerHeight,
      l = this.quality.level,
      pr = Math.min(devicePixelRatio, CAP[l]),
      W = Math.max(16, Math.round(cw * pr)),
      H = Math.max(16, Math.round(ch * pr)),
      k = Math.min(1, Math.sqrt(PIXELS[l] / (W * H))) * this.scale,
      w = Math.max(16, Math.round(W * k)),
      h = Math.max(16, Math.round(H * k));
    this.size = { w, h, W, H };
    this.renderer.setSize(W, H, false);
    this.applyFov();
    this.onResize?.(w, h, W, H);
  }
  applyFov() {
    const aspect = innerWidth / innerHeight,
      base = Math.tan((this.fov * Math.PI) / 360),
      // узкому экрану больше высоты, но не до рыбьего глаза
      half = aspect >= 1.2 ? base : Math.min((base * 1.2) / aspect, Math.max(base, Math.tan((39 * Math.PI) / 180)));
    for (const c of [this.camera, this.eye]) {
      c.aspect = aspect;
      c.fov = (Math.atan(half) * 360) / Math.PI;
      c.updateProjectionMatrix();
    }
  }
  /** ms — сглаженное время кадра. Сначала убавляем тяжёлое, потом точки. */
  adapt(ms: number, dt: number, target: number) {
    const q = this.quality;
    if (ms > target * 1.35) {
      this.slow += dt;
      this.fast = 0;
    } else if (ms < target * 1.1) {
      this.fast += dt;
      this.slow = 0;
    } else this.slow = this.fast = 0;
    if (this.slow > 2.5 && q.fx) {
      q.fx = q.fx > 0.5 ? 0.5 : 0;
      this.slow = 0;
    } else if (this.slow > 2.5 && this.scale > 0.6) {
      this.scale = Math.max(0.6, this.scale - 0.1);
      this.slow = 0;
      this.resize();
    } else if (this.fast > 25 && this.scale < 1) {
      this.scale = Math.min(1, this.scale + 0.1);
      this.fast = 0;
      this.resize();
    }
  }
}
