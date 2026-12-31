// Свет улицы: все лампы города раз в кадр рисуются пятнами на карту сверху, материалы читают её одной выборкой.
// Здесь же выбираются ближайшие лампы для салона.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { CABIN } from '../core/layout';
import { ART, A, CABIN_LAMPS, LAMP_COL, LAMP_POS, T } from './shared';
import { LAMPS } from '../core/types';
export class Field {
  rt: THREE.WebGLRenderTarget;
  /** Общие данные экземпляров: пятна карты, ореолы, прямоугольники в отражении. */
  geo = new THREE.InstancedBufferGeometry();
  private a = new THREE.InstancedBufferAttribute(new Float32Array(LAMPS * 4), 4);
  private b = new THREE.InstancedBufferAttribute(new Float32Array(LAMPS * 4), 4);
  private c = new THREE.InstancedBufferAttribute(new Float32Array(LAMPS * 4), 4);
  private scene = new THREE.Scene();
  private cam = new THREE.Camera();
  private size: number;
  private texel: number;
  private best = new Float32Array(CABIN_LAMPS + 1);
  private who = new Int32Array(CABIN_LAMPS + 1);
  private v = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private avg = new THREE.Vector3();
  constructor(private ctx: Ctx) {
    const q = ctx.quality,
      n = q.level > 1 ? 384 : 256;
    this.size = 310; // лампы есть только ближе 150 м
    this.texel = this.size / n;
    this.rt = new THREE.WebGLRenderTarget(n, n, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    T.field0.value = this.rt.textures[0];
    T.field1.value = this.rt.textures[1];
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.attributes.position);
    for (const [k, v] of [['iA', this.a], ['iB', this.b], ['iC', this.c]] as const) this.geo.setAttribute(k, v.setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      name: 'field',
      glslVersion: THREE.GLSL3,
      uniforms: { uA: { value: ART } },
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `in vec4 iA, iB, iC; uniform vec4 uA[ 20 ]; flat out vec4 a, b, c; out vec2 q;
        void main() { a = iA; b = iB; c = iC; q = position.xy * iA.w; vec2 p = ( iA.xz + q - uA[ ${A.FIELD} ].xy ) * uA[ ${A.FIELD} ].w * 2.0; gl_Position = vec4( p, 0.0, 1.0 ); }`,
      fragmentShader: /* glsl */ `flat in vec4 a, b, c; in vec2 q; layout( location = 0 ) out vec4 o0; layout( location = 1 ) out vec4 o1;
        void main() { float d2 = dot( q, q ), h = max( a.y, 1.0 ), w = max( 1.0 - d2 / ( a.w * a.w ), 0.0 ); w = w * w * 13.0 / ( d2 + h * h + 2.0 );
          /* вывеска светит от стены, а не сквозь неё */
          if ( b.w > 0.0 ) w *= smoothstep( -0.6, 1.2, dot( q, c.xy ) / ( 0.35 + b.w ) ) * 1.1;
          vec3 e = b.rgb * w; float l = dot( e, vec3( 0.4, 0.45, 0.15 ) ); o0 = vec4( e, l ); o1 = vec4( -q.x, a.y, -q.y, 1.0 ) * l; }`,
    });
    const mesh = new THREE.Mesh(this.geo, m);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.scene.matrixWorldAutoUpdate = false;
  }
  /** Собрать лампы рядом с машиной. Без выделения памяти. */
  update(dt: number, move = true) {
    const { ctx } = this,
      m = ctx.car.matrix.elements,
      f = ART[A.FIELD],
      // карта сдвинута вперёд; шаг по целым точкам, иначе пятна дрожат
      ahead = this.size * 0.3,
      cam = ctx.camera.matrixWorld.elements,
      out = ctx.env.outside > 0.5,
      cx = out ? cam[12] : m[12] - m[8] * ahead,
      cz = out ? cam[14] : m[14] - m[10] * ahead,
      ex = this.eye.set(CABIN.eye[0], CABIN.eye[1], CABIN.eye[2] - 0.4).applyMatrix4(ctx.car.matrix).x,
      { y: ey, z: ez } = this.eye;
    // карта этого кадра не перерисуется — её место остаётся прежним
    if (move) f.set(Math.round(cx / this.texel) * this.texel, Math.round(cz / this.texel) * this.texel, this.size, 1 / this.size);
    const half = this.size / 2,
      list = ctx.world.lamps.list,
      { best, who } = this,
      A0 = this.a.array as Float32Array,
      B0 = this.b.array as Float32Array,
      C0 = this.c.array as Float32Array;
    best.fill(0);
    who.fill(-1);
    let n = 0,
      r = 0,
      g = 0,
      bl = 0;
    for (let i = 0; i < list.length; i++) {
      const l = list[i],
        x = l.pos.x,
        y = l.pos.y,
        z = l.pos.z;
      if (l.power <= 0) continue;
      // лампы занимают ближе 150 м и отдают дальше 175: к этому месту свет уже сошёл на нет
      const far = Math.hypot(x - ex, z - ez);
      if (far > 145) continue;
      const fade = Math.min(1, (145 - far) / 45),
        p = l.power * fade * fade * (3 - 2 * fade);
      if (Math.abs(x - f.x) > half + l.range || Math.abs(z - f.y) > half + l.range) continue;
      const o = n * 4;
      A0[o] = x;
      A0[o + 1] = y;
      A0[o + 2] = z;
      A0[o + 3] = l.range;
      B0[o] = l.color.r * p;
      B0[o + 1] = l.color.g * p;
      B0[o + 2] = l.color.b * p;
      B0[o + 3] = l.hw;
      C0[o] = l.nx;
      C0[o + 1] = l.nz;
      C0[o + 2] = l.hh;
      C0[o + 3] = (i * 0.618) % 1;
      n++;
      const dx = x - ex,
        dy = y - ey,
        dz = z - ez,
        d2 = dx * dx + dy * dy + dz * dz,
        R = l.range * 1.35,
        w = Math.max(0, 1 - d2 / (R * R));
      if (w <= 0) continue;
      let s = (p * w * w * 24) / (d2 + 8);
      if (l.hw > 0) {
        const k = (-dx * l.nx - dz * l.nz) / Math.sqrt(d2);
        s *= Math.max(0, Math.min(1, k * 1.4 + 0.25));
      }
      r += l.color.r * s;
      g += l.color.g * s;
      bl += l.color.b * s;
      if (s <= best[CABIN_LAMPS]) continue;
      let k = CABIN_LAMPS;
      while (k > 0 && best[k - 1] < s) {
        best[k] = best[k - 1];
        who[k] = who[k - 1];
        k--;
      }
      best[k] = s;
      who[k] = i;
    }
    this.geo.instanceCount = n;
    for (const q of [this.a, this.b, this.c]) {
      q.clearUpdateRanges();
      q.addUpdateRange(0, n * 4);
      q.needsUpdate = true;
    }
    // последняя в списке гаснет плавно: смена ламп не видна
    const cut = best[CABIN_LAMPS];
    for (let k = 0; k < CABIN_LAMPS; k++) {
      const P = LAMP_POS[k],
        C = LAMP_COL[k];
      if (who[k] < 0) {
        C.set(0, 0, 0, 0);
        continue;
      }
      const l = list[who[k]],
        s = best[k] - cut;
      this.v.copy(l.pos).applyMatrix4(ctx.car.inverse);
      P.set(this.v.x, this.v.y, this.v.z, 0.012 + Math.min(0.12, (l.hw + l.hh) / Math.max(4, this.v.length())));
      // натрий в салоне чуть бледнее: иначе кожа становится оранжевой
      const w = (l.color.r + l.color.g + l.color.b) * 0.12;
      C.set((l.color.r * 0.64 + w) * s, (l.color.g * 0.64 + w) * s, (l.color.b * 0.64 + w) * s, s);
    }
    const e = 1 - Math.exp(-6 * dt),
      G = ART[A.GLOW];
    this.avg.x += (r + G.x * 1.1 - this.avg.x) * e;
    this.avg.y += (g + G.y * 1.1 - this.avg.y) * e;
    this.avg.z += (bl + G.z * 1.1 - this.avg.z) * e;
    ART[A.AVG].set(this.avg.x, this.avg.y, this.avg.z, ctx.env.cover);
  }
  render() {
    const r = this.ctx.renderer;
    r.setRenderTarget(this.rt);
    r.clear(true, false, false);
    r.render(this.scene, this.cam);
  }
}
