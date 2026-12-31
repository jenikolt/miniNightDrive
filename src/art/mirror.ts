// Отражения: мокрая дорога (настоящая зеркальная камера, потом размытие в вертикальные столбы) и зеркало заднего вида.
// Телефон отражает только крупное и светящееся в маленькую картинку; компьютер — всю улицу в половину размера.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { CABIN } from '../core/layout';
import { ART, A, T, mirrorMatrix } from './shared';
import { Pass } from './pass';
/** Слои камеры: 1 — видно в дороге, 2 — видно в зеркале. */
const ROADL = 1,
  REARL = 2,
  GLOW = /^(sign|shopfront|glow\w+|vendingFace|facade|facadeGlass|halo|sky)$/,
  /** Телефон: только крупное, остальное в мазках не разглядеть. */
  LITE = /^(sign|shopfront|facade|facadeGlass|halo|sky)$/,
  RICH = /^(sign|shopfront|glow\w+|vendingFace|facade|facadeGlass|halo|sky|signFrame|brick|concrete|cloth|carPaint|plasticCity)$/;
export class Mirror {
  private rt: THREE.WebGLRenderTarget;
  private s1: THREE.WebGLRenderTarget;
  private s2: THREE.WebGLRenderTarget;
  private rear: THREE.WebGLRenderTarget;
  private cam = new THREE.PerspectiveCamera();
  private back = new THREE.PerspectiveCamera(17, CABIN.mirror.w / CABIN.mirror.h, 1.5, 300);
  private flip = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  private plane = new THREE.Plane();
  private clip = new THREE.Vector4();
  private k = new THREE.Vector4();
  private v = new THREE.Vector3();
  private n = 0;
  private blur: Pass;
  private w = 8;
  private h = 8;
  private fx = 0;
  constructor(private ctx: Ctx) {
    const lv = ctx.quality.level,
      mk = (mips: boolean, depthBuffer = false) =>
        new THREE.WebGLRenderTarget(8, 8, { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, depthBuffer });
    this.rt = mk(lv > 1, true);
    this.s1 = mk(false);
    this.s2 = mk(true);
    this.rear = new THREE.WebGLRenderTarget(lv > 1 ? 420 : 200, lv > 1 ? 110 : 52, { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type, samples: lv > 1 ? 4 : 0 });
    T.mirror.value = this.rt.texture;
    T.streak.value = this.s2.texture;
    T.rear.value = this.rear.texture;
    this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false;
    this.back.matrixAutoUpdate = this.back.matrixWorldAutoUpdate = false;
    this.cam.layers.set(ROADL);
    this.back.layers.set(REARL);
    this.back.updateProjectionMatrix();
    // столб: острая середина и длинный хвост; второй проход шагает шире и сглаживает первый
    this.blur = new Pass(
      'streak',
      { tMap: { value: null }, uSt: { value: new THREE.Vector2() }, uFar: { value: 0 } },
      /* glsl */ `uniform sampler2D tMap; uniform vec2 uSt; uniform float uFar; void main() { vec3 s = vec3( 0.0 ); float w = 0.0;
        for ( int i = -6; i <= 6; i ++ ) { float k = float( i ), g = uFar > 0.5 ? exp( -abs( k ) * 0.42 ) : exp( -k * k * 0.055 ); s += min( textureLod( tMap, vUv + uSt * k, 0.0 ).rgb, 6.0 ) * g; w += g; }
        gl_FragColor = vec4( s / w, 1.0 ); }`,
    );
  }
  resize(w: number, h: number) {
    const lv = this.ctx.quality.level,
      k = lv > 2 ? (this.ctx.quality.fx > 0.6 ? 0.5 : 0.33) : lv > 1 ? 0.36 : 0.3;
    this.fx = this.ctx.quality.fx;
    this.w = Math.max(16, Math.round(w * k));
    this.h = Math.max(16, Math.round(h * k * 0.8));
    this.rt.setSize(this.w, this.h);
    const a = Math.max(8, Math.round(this.w / (lv > 1 ? 2 : 1.5))),
      b = Math.max(8, Math.round(this.h / 2));
    this.s1.setSize(a, b);
    this.s2.setSize(a, b);
  }
  /** Раз в секунду: новые предметы получают слои. */
  private tag() {
    const lv = this.ctx.quality.level,
      re = lv > 2 ? RICH : lv > 1 ? GLOW : LITE;
    this.ctx.scene.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const n = (Array.isArray(m.material) ? m.material[0] : m.material).name,
        on = !o.userData.noMirror && re.test(n);
      if (on) o.layers.enable(ROADL);
      if ((!o.userData.noMirror && (lv > 1 ? GLOW : LITE).test(n) && (lv > 1 || !/^facade/.test(n))) || n === 'road') o.layers.enable(REARL);
    });
  }
  render(size: { w: number; h: number }) {
    const { ctx, cam } = this,
      r = ctx.renderer,
      main = ctx.camera,
      P = ART[A.PASS];
    if (this.n++ % 60 === 0) this.tag();
    if (ctx.quality.rich && this.fx !== ctx.quality.fx) this.resize(size.w, size.h);
    P.x = 1;
    P.y = 0;
    // зеркальная камера: отражение взгляда относительно дороги, второе отражение по экрану возвращает обход граней
    cam.matrixWorld.multiplyMatrices(this.flip, main.matrixWorld);
    const e = cam.matrixWorld.elements;
    e[4] *= -1;
    e[5] *= -1;
    e[6] *= -1;
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    cam.projectionMatrix.copy(main.projectionMatrix);
    const p = cam.projectionMatrix.elements,
      v = this.v.set(-e[8], 0, -e[10]).normalize().transformDirection(cam.matrixWorldInverse),
      hor = v.z < -0.05 ? (p[5] * v.y + p[9] * v.z) / -v.z : -1,
      a = THREE.MathUtils.clamp(hor - 0.06, -1, 0.7),
      top = a + 1.65,
      mid = (a + top) / 2,
      half = (top - a) / 2;
    p[5] /= half;
    p[9] = (p[9] + mid) / half;
    P.z = 1 / half;
    // ближняя плоскость срезает то, что под дорогой
    this.plane.normal.set(0, 1, 0);
    this.plane.constant = -0.02;
    this.plane.applyMatrix4(cam.matrixWorldInverse);
    const c = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant),
      k = this.k.set((Math.sign(c.x) + p[8]) / p[0], (Math.sign(c.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    c.multiplyScalar(2 / c.dot(k));
    p[2] = c.x;
    p[6] = c.y;
    p[10] = c.z + 1;
    p[14] = c.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    mirrorMatrix.value.copy(this.bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const mt = T.mirror.value,
      st = T.streak.value;
    T.mirror.value = T.streak.value = null;
    r.setRenderTarget(this.rt);
    r.render(ctx.scene, cam);
    // зеркало заднего вида: видно маленьким, хватает каждого третьего кадра (телефон — каждого четвёртого: он зовёт отражение через кадр)
    if (ctx.env.outside < 0.5 && this.n % (ctx.quality.level > 1 ? 3 : 2) === 1) {
      const b = this.back,
        m = b.matrixWorld;
      m.makeRotationY(Math.PI - 0.02).setPosition(0, 1.32, 1.9).premultiply(ctx.car.matrix);
      b.matrixWorldInverse.copy(m).invert();
      r.setRenderTarget(this.rear);
      r.render(ctx.scene, b);
    }
    T.mirror.value = mt;
    T.streak.value = st;
    const u = this.blur.u;
    u.tMap.value = this.rt.texture;
    u.uFar.value = 0;
    u.uSt.value.set(0, 0.0052 / half);
    this.blur.render(r, this.s1);
    u.tMap.value = this.s1.texture;
    u.uFar.value = 1;
    u.uSt.value.set(0, 0.03 / half);
    this.blur.render(r, this.s2);
    P.x = 0;
    P.y = 1;
  }
}
