// Заглушки: модуль, который не собрался или отключён при съёмке, не роняет игру.
import * as THREE from 'three';
import { Lamps } from './lamps';
import type { Ctx, Hands, AudioApi, Mats, World } from './types';
export function stubHands(): Hands {
  return {
    ask: async () => {},
    idle() {},
    state: () => ({ left: '', right: '', leftOnWheel: true, rightOnWheel: true }),
    attention: () => null,
  };
}
export function stubAudio(): AudioApi {
  return {
    unlock() {},
    setVolume() {},
    play() {},
    beat: () => ({ playing: false, beat: 0, bar: 0, bpm: 96, section: 'intro', title: '', tape: 'evening' }),
    next() {},
    tape() {},
  };
}
export function stubWorld(): World {
  return {
    lamps: new Lamps(), layers: [], pending: 0, nearestPending: Infinity, pops: 0, flush() {},
    stopView: () => ({ eye: new THREE.Vector3(4, 1.6, 6), at: new THREE.Vector3(0, 1, 0), fov: 45 }),
  };
}
/** Серые материалы, пока художник не дал свои. */
export function stubMats(): Mats {
  const m = new Map<string, THREE.Material>();
  return {
    get(n) {
      let r = m.get(n);
      if (!r) {
        const glow = /glow|sign$|needle|dialFace|stereo|vending|lamp/i.test(n);
        r = glow ? new THREE.MeshBasicMaterial({ color: 0xffb070 }) : new THREE.MeshLambertMaterial({ color: 0x55525c });
        r.name = n;
        m.set(n, r);
      }
      return r;
    },
  };
}
export interface Post {
  /** w×h — кадр сцены, W×H — холст. */
  resize(w: number, h: number, W: number, H: number): void;
  /** Город → стёкла и салон → плёнка → холст. */
  render(dt: number): void;
}
export function stubPost(ctx: Ctx): Post {
  const r = ctx.renderer;
  ctx.scene.add(new THREE.HemisphereLight(0x8088c0, 0x302830, 2));
  ctx.cabin.add(new THREE.HemisphereLight(0x8088c0, 0x302830, 2));
  ctx.scene.fog = new THREE.Fog(0x0b0a16, 40, ctx.quality.see);
  return {
    resize() {},
    render() {
      r.setRenderTarget(null);
      r.autoClear = true;
      r.render(ctx.scene, ctx.camera);
      r.autoClear = false;
      r.clearDepth();
      if (ctx.env.outside < 0.5) r.render(ctx.cabin, ctx.eye);
      r.autoClear = true;
    },
  };
}
