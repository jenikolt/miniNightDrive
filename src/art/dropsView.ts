// Капли на видеокарте: у каждого стекла своя картинка — наклон поверхности и толщина воды. Один вызов отрисовки на видимое стекло.
// Сам счёт — drops.ts, преломление города — GLASS_FRAG.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { Drops, RECT, type Ride } from './drops';
import { glassU } from './materials';
/** Запас капель (лобовое, боковое) и размер точки картинки, м. */
const LEVEL = [
    { front: 2500, side: 1800, f: 0.0016, s: 0.0013 },
    { front: 4500, side: 3600, f: 0.0013, s: 0.0010 },
    { front: 11000, side: 9000, f: 0.0008, s: 0.0007 },
    { front: 15000, side: 12000, f: 0.0007, s: 0.0006 },
  ],
  /** Наибольшие числа упаковки, м. */
  RMAX = 0.004,
  TMAX = 0.04;
interface Pane {
  sim: Drops;
  rt: THREE.WebGLRenderTarget;
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  scene: THREE.Scene;
  a: THREE.InstancedBufferAttribute;
  b: THREE.InstancedBufferAttribute;
  box: THREE.Box3;
  empty: boolean;
  /** Сколько прожито с прошлого шага, с; виден ли; пора ли перерисовать. */
  due: number;
  seen: boolean;
  fresh: boolean;
}
export class Water {
  panes: Pane[] = [];
  private cam = new THREE.Camera();
  private fr = new THREE.Frustum();
  private m = new THREE.Matrix4();
  private ride: Ride = { rain: 0, speed: 0, accel: 0, lateral: 0, wiper: 0 };
  private clear = new THREE.Color();
  constructor(private ctx: Ctx) {
    const lv = LEVEL[ctx.quality.level],
      quad = new THREE.PlaneGeometry(2, 2),
      rain = ctx.env.rain * (1 - ctx.env.cover);
    for (const [i, kind] of (['front', 'side', 'side'] as const).entries()) {
      const cap = lv[kind],
        px = kind === 'front' ? lv.f : lv.s,
        q = RECT[kind],
        w = Math.round(q.w / px),
        h = Math.round(q.h / px),
        rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }),
        g = new THREE.InstancedBufferGeometry(),
        a = new THREE.InstancedBufferAttribute(new Uint16Array(cap * 4), 4, true),
        b = new THREE.InstancedBufferAttribute(new Uint8Array(cap * 4), 4, true);
      g.index = quad.index;
      g.setAttribute('position', quad.attributes.position);
      g.setAttribute('iA', a.setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('iB', b.setUsage(THREE.DynamicDrawUsage));
      g.instanceCount = 0;
      const mesh = new THREE.Mesh(
          g,
          new THREE.ShaderMaterial({
            name: 'drops',
            uniforms: { uR: { value: new THREE.Vector4(q.w, q.h, px, 0) } },
            depthTest: false,
            depthWrite: false,
            transparent: true,
            blending: THREE.CustomBlending,
            blendSrc: THREE.OneFactor,
            blendDst: THREE.OneMinusSrcAlphaFactor,
            vertexShader: VERT,
            fragmentShader: FRAG,
          }),
        ),
        scene = new THREE.Scene(),
        s = i === 1 ? -1 : 1,
        sim = new Drops(kind, cap, 11 + i);
      mesh.frustumCulled = false;
      scene.add(mesh);
      scene.matrixWorldAutoUpdate = false;
      sim.fill(rain);
      this.panes.push({
        sim, rt, mesh, scene, a, b, empty: false, due: 0, seen: true, fresh: true,
        box: i ? new THREE.Box3(new THREE.Vector3(Math.min(s * 0.77, s * 0.58), 0.96, -0.87), new THREE.Vector3(Math.max(s * 0.77, s * 0.58), 1.35, 0.25)) : new THREE.Box3(new THREE.Vector3(-0.7, 0.97, -0.99), new THREE.Vector3(0.7, 1.37, -0.24)),
      });
    }
    glassU.tDropF.value = this.panes[0].rt.texture;
    glassU.tDropL.value = this.panes[1].rt.texture;
    glassU.tDropR.value = this.panes[2].rt.texture;
    // первый кадр сразу: программа собирается при запуске, а не на первом дожде
    for (const p of this.panes) this.draw(p);
  }
  update(dt: number) {
    const { env, car } = this.ctx,
      o = this.ride;
    o.rain = env.rain * (1 - env.cover);
    o.speed = car.speed;
    o.accel = car.accel;
    o.lateral = car.lateral;
    o.wiper = THREE.MathUtils.clamp(car.wiper, 0, 1);
    // стёкла считаются по очереди: видимые через кадр, невидимые изредка — вода на них живёт, но видеть её некому
    let near = -1;
    for (const p of this.panes) p.due = Math.min(0.2, p.due + dt);
    for (const [i, p] of this.panes.entries()) if (p.due > (p.seen ? 0.025 : 0.13) && (near < 0 || p.due > this.panes[near].due)) near = i;
    if (near < 0) return;
    const p = this.panes[near];
    p.sim.step(p.due, o);
    p.due = 0;
    p.fresh = true;
  }
  render() {
    const e = this.ctx.eye;
    this.fr.setFromProjectionMatrix(this.m.multiplyMatrices(e.projectionMatrix, e.matrixWorldInverse));
    for (const p of this.panes) {
      const was = p.seen;
      p.seen = this.fr.intersectsBox(p.box);
      if (!p.seen || (was && !p.fresh) || (!p.sim.count && p.empty)) continue;
      p.fresh = false;
      this.draw(p);
    }
  }
  private draw(p: Pane) {
    const r = this.ctx.renderer,
      n = this.pack(p);
    p.empty = n === 0;
    p.mesh.geometry.instanceCount = n;
    for (const q of [p.a, p.b]) {
      q.clearUpdateRanges();
      q.addUpdateRange(0, n * 4);
      q.needsUpdate = n > 0;
    }
    r.getClearColor(this.clear);
    const alpha = r.getClearAlpha(),
      was = r.autoClear;
    r.setRenderTarget(p.rt);
    r.setClearColor(0, 0);
    r.clear(true, false, false);
    r.autoClear = false;
    if (n) r.render(p.scene, this.cam);
    r.autoClear = was;
    r.setClearColor(this.clear, alpha);
  }
  private pack({ sim: s, a, b }: Pane) {
    const A = a.array as Uint16Array,
      B = b.array as Uint8Array,
      { x, y, r, mode, age, seed, tail, vx, vy, rect: q } = s,
      lean = Math.round(((s.lean / (Math.PI * 2) + 2) % 1) * 255),
      kx = 65535 / q.w,
      ky = 65535 / q.h;
    let o = 0;
    for (let i = 0; i < s.top; i++) {
      const m = mode[i];
      if (!m) continue;
      A[o] = Math.min(65535, Math.max(0, (x[i] - q.x) * kx));
      A[o + 1] = Math.min(65535, Math.max(0, (y[i] - q.y) * ky));
      // упавшая расплывается за сотую долю секунды
      A[o + 2] = (r[i] / RMAX) * 65535 * (age[i] < 0.06 ? 0.55 + 7.5 * age[i] : 1);
      A[o + 3] = (Math.min(TMAX, tail[i]) / TMAX) * 65535;
      B[o] = m === 2 ? Math.round(((Math.atan2(vy[i], vx[i]) / (Math.PI * 2) + 1) % 1) * 255) : lean;
      B[o + 1] = seed[i] * 255;
      B[o + 2] = m === 2 ? 255 : 0;
      o += 4;
    }
    return o / 4;
  }
}
const VERT = /* glsl */ `attribute vec4 iA, iB; uniform vec4 uR; varying vec2 q; varying vec4 k; varying vec2 ax;
void main() { float r = iA.z * ${RMAX.toFixed(4)}, t = iA.w * ${TMAX.toFixed(4)}, px = uR.z, R = max( r, px * 0.8 ), an = iB.x * 6.2831853; ax = vec2( cos( an ), sin( an ) );
  /* ось x капли — туда, куда её тянет; хвост позади */
  float e = R * 1.3 + px, back = e + t; vec2 p = vec2( position.x > 0.0 ? e : -back, position.y * e ); q = p / R; k = vec4( t / R, iB.y, ( r * r ) / ( R * R ), r / ${RMAX.toFixed(4)} ); q.y = p.y / R;
  vec2 at = iA.xy * uR.xy + ax * p.x + vec2( -ax.y, ax.x ) * p.y; gl_Position = vec4( at / uR.xy * 2.0 - 1.0, 0.0, 1.0 ); }`,
  FRAG = /* glsl */ `varying vec2 q; varying vec4 k; varying vec2 ax;
void main() { float an = atan( q.y, q.x ), run = step( 0.2, k.x );
  /* сидячая — неровный кружок, бегущая — слеза, вытянутая назад */
  vec2 d = vec2( q.x < 0.0 ? q.x / ( 1.0 + 0.28 * run ) : q.x, q.y ); float w = 1.0 + ( 0.11 * sin( an * 2.0 + k.y * 40.0 ) + 0.06 * sin( an * 3.0 + k.y * 90.0 ) ) * ( 1.0 - 0.6 * run ) + 0.05 * cos( an ); d /= w;
  float l = length( d ), e = clamp( fwidth( l ), 0.03, 0.7 ), a = smoothstep( 1.0 + e * 0.6, 1.0 - e * 0.6, l ) * k.z; vec2 n = d; float h = k.w;
  if ( run > 0.5 && a < 0.5 && q.x < 0.0 ) { float s = -q.x / ( k.x + 1.0 ), wt = 0.62 * ( 1.0 - s ) * ( 1.0 - s ) * ( 0.8 + 0.2 * sin( q.x * 2.3 + k.y * 50.0 ) ), et = fwidth( q.y ), at = smoothstep( wt + et, wt - et, abs( q.y ) ) * ( 1.0 - s ) * 0.55 * step( s, 1.0 ); if ( at > a ) { a = at; n = vec2( 0.0, q.y / max( wt, 0.05 ) * 0.9 ); h *= 0.4; } }
  if ( a < 0.004 ) discard;
  n = clamp( n, -1.0, 1.0 ); n = ax * n.x + vec2( -ax.y, ax.x ) * n.y; gl_FragColor = vec4( ( n * 0.5 + 0.5 ) * a, h * a, a ); }`;
