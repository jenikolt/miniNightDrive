// Художник: материалы, свет улицы, воздух. Кадр собирает post.ts.
import * as THREE from 'three';
import type { Ctx, Part } from '../core/types';
import palette from './palette.json';
import { ART, A, T } from './shared';
import { createMats } from './materials';
import { Field } from './field';
import { createAir } from './air';
import { Mirror } from './mirror';
import { bakeTexture } from './pass';
import { NOISE } from './glsl/common';
import { ASPHALT_BAKE, NOISE_BAKE } from './glsl/road';
import { Wipe } from './wipe';
import { Water } from './dropsView';
export interface Art extends Part {
  field: Field;
  air: ReturnType<typeof createAir>;
  mirror: Mirror;
  water: Water;
}
const made = new WeakMap<Ctx, Art>();
export const artOf = (ctx: Ctx) => made.get(ctx)!;
export function createArt(ctx: Ctx): Art {
  const r = ctx.renderer;
  // весь свет считается линейно, в экранный цвет переводит плёнка; так же прогрев собирает те же программы
  r.outputColorSpace = THREE.LinearSRGBColorSpace;
  r.toneMapping = THREE.NoToneMapping;
  r.setClearColor(0x000000, 0);
  ctx.scene.background = null;
  ctx.scene.fog = null;
  T.noise.value = bakeTexture(r, 256, NOISE + NOISE_BAKE);
  T.asphalt.value = bakeTexture(r, 512, NOISE + ASPHALT_BAKE);
  ctx.mats = createMats(ctx);
  const field = new Field(ctx),
    air = createAir(ctx, field),
    mirror = new Mirror(ctx),
    wipe = new Wipe(ctx),
    water = new Water(ctx),
    MOOD = Object.entries(palette.mood).map(([k, v]) => ({ k: k as keyof typeof palette.mood, zen: new THREE.Color(v.zen), hor: new THREE.Color(v.hor), glow: new THREE.Color(v.glow) })),
    dial = new THREE.Color(palette.light.dial),
    scale = new THREE.Color(palette.light.scale),
    v = new THREE.Vector3(),
    mix = (cell: number, key: 'zen' | 'hor' | 'glow', k: number) => {
      const c = ART[cell];
      let x = 0,
        y = 0,
        z = 0;
      for (const m of MOOD) {
        const { mood, river, park } = ctx.env,
          // вода и парк ложатся поверх района: у них свой воздух
          w = m.k === 'river' ? river : m.k === 'park' ? park : mood[m.k] * (1 - Math.min(1, river + park));
        x += m[key].r * w;
        y += m[key].g * w;
        z += m[key].b * w;
      }
      c.x = x * k;
      c.y = y * k;
      c.z = z * k;
    };
  const art: Art = {
    field,
    air,
    mirror,
    water,
    update(dt, t) {
      const { env, car, origin, quality, camera } = ctx,
        m = car.matrix;
      ART[A.TIME].set(t % 3600, env.rain, env.wet, env.haze);
      mix(A.ZEN, 'zen', 1);
      mix(A.HOR, 'hor', 0.62 + 0.4 * env.haze);
      mix(A.GLOW, 'glow', 0.48 + 0.24 * env.haze);
      ART[A.ZEN].w = ctx.settings.calm ? 1 : 0;
      // на границе видимости дымка закрывает всё: exp(−x^1.5) при x = 2.7 — около процента
      ART[A.HOR].w = (2.7 + env.haze) / quality.see;
      ART[A.GLOW].w = 1;
      v.set(0, 0.62, -2.15).applyMatrix4(m);
      ART[A.HLP].set(v.x, v.y, v.z, car.rpm > 0.01 ? 1.15 : 0);
      v.set(0, 0, -1).transformDirection(m);
      ART[A.HLD].set(v.x, v.y, v.z, 0);
      ART[A.VEL].set(v.x * car.speed, v.y * car.speed, v.z * car.speed, car.odo % 4096);
      const on = car.rpm > 0.01 ? 1 : 0.3;
      ART[A.DIAL].set(dial.r * 0.42 * on, dial.g * 0.42 * on, dial.b * 0.42 * on, 0);
      ART[A.SCALE].set(scale.r * 0.3, scale.g * 0.3, scale.b * 0.3, 0);
      const e = camera.matrixWorld.elements;
      ART[A.EYE].set(e[12], e[13], e[14], env.outside);
      ART[A.ORG].set(((origin.x % 1024) + 1024) % 1024, ((origin.z % 1024) + 1024) % 1024, 0, 0);
      wipe.update(dt);
      water.update(dt);
    },
  };
  made.set(ctx, art);
  return art;
}
