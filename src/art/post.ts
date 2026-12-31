// Кадр: карта света → отражение дороги → город → стёкла и салон → плёнка → холст.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { Post } from '../core/stubs';
import { artOf } from './index';
import { glassU } from './materials';
import { Pass } from './pass';
import { ART, A, T } from './shared';
import { CHROMA_FRAG, COPY_FRAG, DOWN_FRAG, FILM_FRAG, FILM_ID, UP_FRAG } from './glsl/film';
import { CABIN } from '../core/layout';
type RT = THREE.WebGLRenderTarget;
export function createPost(ctx: Ctx): Post | null {
  const art = artOf(ctx);
  if (!art) return null;
  const { renderer: r, quality: q } = ctx,
    lv = q.level,
    SIGNED = { format: THREE.RGBAFormat, type: THREE.HalfFloatType } as const,
    // свет без прозрачности: 11-11-10 бит, вдвое легче половинной точности
    rt = (o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(8, 8, { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type, depthBuffer: false, ...o }),
    samples = lv ? 4 : 0,
    city = rt({ depthBuffer: true, samples }),
    frame = rt({ depthBuffer: true, samples }),
    soft = rt({ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }),
    chain: RT[] = Array.from({ length: lv > 1 ? 5 : 2 }, () => rt()),
    ups: RT[] = chain.slice(1).map(() => rt()),
    chroma = lv > 1 ? [rt(SIGNED), rt(SIGNED)] : null,
    px = () => ({ value: new THREE.Vector2() });
  T.city.value = soft.texture;
  const copy = new Pass('copy', { tMap: { value: city.texture } }, COPY_FRAG),
    down = new Pass('down', { tMap: { value: null }, uPx: px(), uFirst: { value: 0 } }, DOWN_FRAG),
    up = new Pass('up', { tMap: { value: null }, tAdd: { value: null }, uPx: px() }, UP_FRAG),
    chr = chroma ? new Pass('chroma', { tMap: { value: null }, uSt: px(), uGo: { value: 0 } }, CHROMA_FRAG) : null,
    size = { w: 8, h: 8, W: 8, H: 8 },
    film = new Pass(
      'film',
      {
        tFrame: { value: frame.texture },
        tBloom: { value: ups[0].texture },
        tWide: { value: ups[ups.length - 1].texture },
        tChroma: { value: chroma ? chroma[0].texture : chain[0].texture },
        uRes: { value: new THREE.Vector4() },
        uFilm: { value: new THREE.Vector4() },
        uSlip: { value: new THREE.Vector4() },
      },
      `#define LEVEL ${lv}\n` + FILM_FRAG,
    ),
    corner = new THREE.Vector3(),
    PANES: [number, number, number][] = [];
  // видимая часть города — проёмы стёкол; остальное закрывает салон, там не рисуем
  const g = CABIN.glass;
  for (const s of [-1, 1]) {
    PANES.push([s * (g.half[0] + 0.08), g.top[1] + 0.03, g.top[2]], [s * (g.half[1] + 0.06), g.bottom[1] - 0.05, g.bottom[2]]);
    for (const z of [-0.95, 0.35, 1.1]) PANES.push([s * 0.8, 1.38, z], [s * 0.8, 0.9, z]);
  }
  const last = { n: 0, x: 1e9, z: 0, ox: 0, oz: 0, inside: true };
  let time = 0,
    slipAt = 140,
    slip = 0;
  const box = new THREE.Vector4();
  function window0() {
    let x0 = 1,
      y0 = 1,
      x1 = -1,
      y1 = -1;
    const e = ctx.eye;
    for (const p of PANES) {
      corner.set(p[0], p[1], p[2]).applyMatrix4(e.matrixWorldInverse);
      if (corner.z > -0.05) {
        // угол стекла сбоку или за головой: край кадра с этой стороны открыт
        if (corner.x < 0) x0 = -1;
        else x1 = 1;
        if (corner.y < 0) y0 = -1;
        else y1 = 1;
        continue;
      }
      corner.applyMatrix4(e.projectionMatrix);
      x0 = Math.min(x0, corner.x);
      x1 = Math.max(x1, corner.x);
      y0 = Math.min(y0, corner.y);
      y1 = Math.max(y1, corner.y);
    }
    if (x1 < x0 || y1 < y0) return box.set(0, 0, 1, 1);
    const c = (v: number, n: number) => Math.round((Math.max(-1, Math.min(1, v)) * 0.5 + 0.5) * n),
      X = c(x0, size.w),
      Y = c(y0, size.h);
    return box.set(X, Y, Math.max(1, c(x1, size.w) - X), Math.max(1, c(y1, size.h) - Y));
  }
  function step(p: Pass, from: RT, to: RT) {
    p.u.tMap.value = from.texture;
    p.u.uPx.value.set(1 / from.width, 1 / from.height);
    p.render(r, to);
  }
  return {
    resize(w, h, W, Hh) {
      Object.assign(size, { w, h, W, H: Hh });
      city.setSize(w, h);
      frame.setSize(w, h);
      const s = lv > 1 ? 2 : 3;
      soft.setSize(Math.ceil(w / s), Math.ceil(h / s));
      // телефон: две ступени через три вместо трёх через две — на два прохода меньше
      chain.forEach((c, i) => {
        const k = lv > 1 ? 4 << i : 4 * 3 ** i;
        c.setSize(Math.max(2, Math.ceil(w / k)), Math.max(2, Math.ceil(h / k)));
      });
      ups.forEach((c, i) => c.setSize(chain[i].width, chain[i].height));
      chroma?.forEach(c => c.setSize(Math.max(8, Math.ceil(w / 4)), Math.max(8, Math.ceil(h / 2))));
      art.mirror.resize(w, h);
      glassU.uRes.value.set(w, h);
      film.u.uRes.value.set(w, h, W, Hh);
    },
    render(dt) {
      time += dt;
      const inside = ctx.env.outside < 0.5,
        P = ART[A.PASS];
      P.w = 0;
      // телефон: кадр — отражение, кадр — карта света. Обе помнят свои матрицы, поэтому старая картинка ложится на место; после скачка камеры или сдвига мира обновляем обе
      const e = ctx.camera.matrixWorld.elements,
        jump = lv > 1 || Math.abs(e[12] - last.x) + Math.abs(e[14] - last.z) > 3 || ctx.origin.x !== last.ox || ctx.origin.z !== last.oz || inside !== last.inside,
        odd = (last.n++ & 1) === 1;
      last.x = e[12];
      last.z = e[14];
      last.ox = ctx.origin.x;
      last.oz = ctx.origin.z;
      last.inside = inside;
      art.field.update(dt, jump || odd);
      art.air.update(dt);
      if (jump || odd) art.field.render();
      if (inside) art.water.render();
      if (jump || !odd) art.mirror.render(size);
      const b = inside ? window0() : box.set(0, 0, size.w, size.h);
      city.scissorTest = inside;
      city.scissor.copy(b);
      r.setRenderTarget(city);
      r.render(ctx.scene, ctx.camera);
      if (inside) {
        down.u.uFirst.value = 0;
        step(down, city, soft);
        // салон поверх города; вне стёкол его закроет сам салон
        frame.scissorTest = true;
        frame.scissor.copy(b);
        copy.render(r, frame);
        frame.scissorTest = false;
        r.autoClear = false;
        r.clear(false, true, false);
        P.w = 1;
        r.render(ctx.cabin, ctx.eye);
        P.w = 0;
        r.autoClear = true;
      }
      const src = inside ? frame : city;
      down.u.uFirst.value = 1;
      step(down, src, chain[0]);
      down.u.uFirst.value = 0;
      for (let i = 1; i < chain.length; i++) step(down, chain[i - 1], chain[i]);
      for (let i = chain.length - 2; i >= 0; i--) {
        up.u.tAdd.value = chain[i].texture;
        step(up, i === chain.length - 2 ? chain[i + 1] : ups[i + 1], ups[i]);
      }
      const s = ctx.settings,
        id = FILM_ID[s.film],
        f = film.u;
      if (chroma && chr && id === 1) {
        chr.u.tMap.value = src.texture;
        chr.u.uSt.value.set(1 / size.w, 0);
        chr.u.uGo.value = 0;
        chr.render(r, chroma[1]);
        chr.u.tMap.value = chroma[1].texture;
        chr.u.uSt.value.set(1 / chroma[1].width, 0);
        chr.u.uGo.value = 1;
        chr.render(r, chroma[0]);
      }
      // срыв строк: раз в несколько минут, треть секунды
      if (id === 1 && !s.calm && time > slipAt) {
        slip = 0.34;
        slipAt = time + 200 + ((time * 7919) % 160);
      }
      slip = s.calm ? 0 : Math.max(0, slip - dt);
      f.tFrame.value = src.texture;
      f.uFilm.value.set(id, s.film === 'clean' ? 0 : s.filmK, time % 600, s.calm ? 1 : 0);
      f.uSlip.value.set(Math.min(1, slip * 6), (time * 1.7) % 1, 0, 0);
      film.render(r, null);
    },
  };
}
