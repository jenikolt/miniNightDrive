// Стенд витрин и фасадов: все лавки рядом, все стили домов рядом, проезд мимо витрины с измерением сдвига слоёв.
// node qa/shopfront.mjs --sheet [--quality=3] [--w=4]           — 12 лавок и особые этажи, снимок спереди и сбоку
// node qa/shopfront.mjs --sheet=office                         — семь комнат контор, погашенные окна, два магазинчика, глухая стена, роллета
// node qa/shopfront.mjs --styles [--seed=0] [--lit=0.4]         — 11 стилей домов
// node qa/shopfront.mjs --pass [--shop=2] [--quality=3]         — серия мимо одной витрины и сдвиг ближнего предмета против стены (строка 26)
import path from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { bundle, ROOT } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
const a = Object.fromEntries(process.argv.slice(2).map(s => (m => [m[1], m[2] || '1'])(s.match(/^--([^=]+)=?(.*)$/)))),
  q = a.quality ?? 3,
  [W, H] = (a.size ?? '1280x720').split('x').map(Number),
  name = a.name ?? 'artc-stand',
  fract = x => x - Math.floor(x),
  /** h23 из общего шейдера: по нему выбирается лавка. */
  h23 = (x, y) => {
    let v = [fract(x * 0.1031), fract(y * 0.103), fract(x * 0.0973)];
    const d = v[0] * (v[1] + 33.33) + v[1] * (v[0] + 33.33) + v[2] * (v[2] + 33.33);
    v = v.map(e => e + d);
    return [fract((v[0] + v[1]) * v[2]), fract((v[0] + v[2]) * v[1]), fract((v[1] + v[2]) * v[0])];
  },
  /** Зерно дома, у которого один отдел — нужная лавка и она открыта. */
  seedOf = (i, from = 0) => {
    for (let s = from; s < 997; s++) {
      const x = h23(s * 0.017, s * 0.0031 + 4)[0] * 11.99;
      if (Math.floor(x) === i && Math.abs(fract(x) - 0.5) < 0.4 && h23(s * 0.37, s * 0.11 + 1.7)[2] > 0.4) return s;
    }
    return 0;
  },
  /** Сдвиг слоёв между кадрами против расчёта по метрам: участки снимка берутся по карте глубины, ищутся на кадрах сравнением картинки. */
  shifts = async (shop, shots, xs, fov) => {
    const cell = shop < 4 ? shop : shop + 3; // клетки 4–6 заняты особыми первыми этажами
    const o = Object.values(JSON.parse(readFileSync(path.join(ROOT, 'src/art/rooms.json'), 'utf8')).shops)[cell],
      grey = f => sharp(f).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true }),
      dep = await sharp(path.join(ROOT, 'assets/textures/hi/shops_d.webp')).raw().toBuffer({ resolveWithObject: true }),
      cw = dep.info.width / 4,
      ch = dep.info.height / 4,
      k = 1 / Math.min(1.4, Math.max(0.95, 3.15 / (o.floor + o.ceil))),
      kq = 1 / (1 / o.near - 1 / o.back),
      at = (u, v) => dep.data[((Math.floor(cell / 4) * ch + Math.floor((1 - v) * ch)) * dep.info.width + (cell % 4) * cw + Math.floor(u * cw)) * dep.info.channels] / 255,
      f = H / 2 / Math.tan((fov * Math.PI) / 360),
      tilt = Math.atan2(0.45, 8),
      /** Точка улицы → точка кадра при камере в x. */
      proj = (p, x) => {
        const dy = p[1] - 1.25,
          dz = 8 - p[2],
          z = dz * Math.cos(tilt) + dy * Math.sin(tilt);
        return [W / 2 + ((p[0] - x) * f) / z, H / 2 - ((dy * Math.cos(tilt) - dz * Math.sin(tilt)) * f) / z];
      },
      ims = await Promise.all(shots.map(grey)),
      R = 9,
      patch = (im, x, y) => {
        const l = [];
        for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) l.push(im.data[(y + j) * W + x + i]);
        const m = l.reduce((q, e) => q + e, 0) / l.length,
          d = Math.sqrt(l.reduce((q, e) => q + (e - m) ** 2, 0));
        return { l: l.map(e => (e - m) / (d || 1)), d: d / l.length ** 0.5 };
      },
      out = { near: [], wall: [] };
    for (let u = 0.1; u < 0.9; u += 0.02)
      for (let v = 0.15; v < 0.9; v += 0.025) {
        const near = [];
        for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) near.push(at(u + i * 0.018, v + j * 0.026));
        const lo = Math.min(...near),
          hi = Math.max(...near);
        if (hi - lo > 0.05) continue;
        const kind = lo > 0.55 ? 'near' : hi < 0.02 ? 'wall' : null;
        if (!kind) continue;
        const z = 1 / (at(u, v) / kq + 1 / o.back),
          p = [(((u - o.u0) / o.ku) * z - ((0.5 - o.u0) / o.ku) * o.glass) / k, (((v - o.v0) / o.kv) * z + o.floor) / k + 0.1, -(0.13 + (z - o.glass) / k)],
          c = proj(p, 0).map(Math.round),
          t = patch(ims[2], ...c);
        if (t.d < 9) continue;
        for (const i of [1, 3]) {
          const e = proj(p, xs[i]);
          let best = [0, 0];
          for (let x = Math.round(e[0]) - 40; x <= e[0] + 40; x++) {
            if (x < R || x > W - R - 1) continue;
            const s = patch(ims[i], x, Math.round(e[1])).l.reduce((q, w, n) => q + w * t.l[n], 0);
            if (s > best[0]) best = [s, x];
          }
          if (best[0] > 0.9) out[kind].push({ z: z - o.glass, got: Math.abs(best[1] - c[0]), calc: Math.abs(e[0] - proj(p, 0)[0]) });
        }
      }
    const med = l => l.sort((x, y) => x - y)[l.length >> 1],
      r = Object.fromEntries(Object.entries(out).map(([n, l]) => [n, { n: l.length, z: med(l.map(e => e.z)), got: med(l.map(e => e.got)), calc: med(l.map(e => e.calc)), off: med(l.map(e => Math.abs(e.got - e.calc))) }]));
    for (const [n, e] of Object.entries(r)) console.log(`${n === 'near' ? 'ближний предмет' : 'задняя стена'}: участков ${e.n}, ${e.z?.toFixed(2)} м за стеклом, сдвиг ${e.got} пикс., по метрам ${e.calc?.toFixed(1)}, обычная ошибка ${e.off?.toFixed(1)}`);
    console.log(`проезд 1,5 м: предмет обогнал стену на ${r.near.got - r.wall.got} пикс., по расчёту ${(r.near.calc - r.wall.calc).toFixed(1)}`);
  },
  free = await slot(),
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
try {
  const p = await b.newPage({ viewport: { width: W, height: H } });
  p.on('pageerror', e => console.log('ОШИБКА', e.message));
  p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 900)));
  await attach(p, await bundle({ only: ['none'] }));
  await p.goto(`http://qa.local/?qa&quality=${q}&film=clean&weather=${a.weather ?? 'wet'}`);
  await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 });
  await p.evaluate(() => {
    for (const id of ['intro', 'hud', 'fade']) document.getElementById(id).style.display = 'none';
    const P = __drive,
      { THREE } = P,
      c = P.ctx,
      box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      flat = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    c.scene.updateMatrixWorld(true);
    window.put = (mat, shape, list, attrs) => {
      const g = (shape === 'box' ? box : flat).clone(),
        m = new THREE.InstancedMesh(g, c.mats.get(mat), list.length);
      for (const k of attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(e => e[k])), 4));
      list.forEach((e, i) => m.setMatrixAt(i, new THREE.Matrix4().makeScale(...e.s).setPosition(...e.p)));
      m.frustumCulled = false;
      c.scene.add(m);
      return m;
    };
    window.lamp = (x, y, z, hex = '#ffa552', k = 1.6) => {
      const l = c.world.lamps.take('stand');
      l.pos.set(x, y, z);
      l.color.set(hex);
      l.power = k;
      l.range = 20;
      l.hw = l.hh = l.nx = l.nz = 0;
    };
    window.floor = () => put('walk', 'box', [{ s: [160, 0.1, 60], p: [0, -0.1, 20], aRoad: [0, 0, 3, 0], aEnds: [0, 0, 0, 0], aTan: [0, 0, 0, 0] }], ['aRoad', 'aEnds', 'aTan']);
    window.look = (e, t, fov) => {
      c.env.outside = 1;
      P.rig.free = { space: 'scene', eye: new THREE.Vector3(...e), at: new THREE.Vector3(...t), fov };
      for (let i = 0; i < 4; i++) P.step(1 / 60, 1);
    };
  });
  mkdirSync(path.join(ROOT, 'qa/shots'), { recursive: true });
  const shoot = async (tag, eye, at, fov) => {
      await p.evaluate(([e, t, f]) => look(e, t, f), [eye, at, fov]);
      const f = path.join(ROOT, 'qa/shots', `${name}-${tag}.png`);
      await p.screenshot({ path: f });
      console.log(f);
      return f;
    },
    row = (list, w, h) =>
      p.evaluate(
        ([list, w, h]) => {
          let x = (-list.length * (w + 0.4)) / 2;
          const at = list.map(e => ({ s: [e.w ?? w, h, 1], p: [(x += w + 0.4) - w / 2 - 0.4, 0, 0], aSize: [e.w ?? w, h, 0, e.seed], aLook: [e.kind, 0.5, 1, 0] }));
          put('shopfront', 'flat', at, ['aSize', 'aLook']);
          floor();
          for (let i = -4; i < 5; i++) lamp(i * 14, 7, 7);
        },
        [list, w, h],
      );
  if (a.sheet) {
    const w = +(a.w ?? 4.2),
      H2 = s => h23(s * 0.017, s * 0.0031 + 4),
      off = (i, dark, from = 0) => { for (let s = from; s < 997; s++) { const h = H2(s), b = h23(s * 0.37, s * 0.11 + 1.7); if (Math.floor(h[0] * 6.99) === i && (h[1] < 0.42 || b[2] < 0.17) === dark) return s; } return 0; },
      pick = f => { for (let s = 0; s < 997; s++) if (f(H2(s))) return s; return 0; },
      list = a.sheet === 'office' ? [...Array.from({ length: 7 }, (_, i) => ({ kind: 3, seed: off(i, false, +(a.from ?? 0)) })), ...[1, 2, 5, 6].map(i => ({ kind: 3, seed: off(i, true) })), { kind: 1, seed: pick(h => h[0] < 0.5) }, { kind: 1, seed: pick(h => h[0] > 0.5) }, { kind: 8, seed: pick(h => h[2] > 0.5) }, { kind: 6, seed: 20 }, { kind: 6, seed: 41 }] : [...Array.from({ length: 12 }, (_, i) => ({ kind: 0, seed: seedOf(i, +(a.from ?? 0)) })), { kind: 1, seed: 5 }, { kind: 2, seed: 11 }, { kind: 3, seed: 20 }, { kind: 7, seed: 9 }];
    await row(list, w, 3.8);
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 4 * (w + 0.4);
      await shoot(`${q}-${i}`, [x + +(a.dx ?? 0), 1.25, +(a.dz ?? 11)], [x, 1.7, 0], 52);
    }
  }
  if (a.styles) {
    await p.evaluate(
      ([s0, lit]) => {
        const shells = [];
        let x = -92;
        for (let st = 0; st < 11; st++)
          for (let k = 0; k < 2; k++) {
            const w = [8, 11][k] + (st === 7 ? 6 : 0),
              fl = st === 7 ? 1 : st === 6 ? 2 : [5, 7][k],
              hf = 3.1,
              h0 = st === 7 ? 5.4 : 3.8,
              h = h0 + hf * (fl - 1) + 0.55,
              seed = s0 + st * 7 + k * 5;
            x += w / 2 + 0.6;
            shells.push({ s: [w, h, 10], p: [x, 0, -5], aSize: [w, h, 10, seed], aLook: [st, k ? 0.9 : 0.1, lit, 0], aFloor: [h0, hf, fl, 0] });
            x += w / 2;
          }
        put('facade', 'box', shells, ['aSize', 'aLook', 'aFloor']);
        floor();
        for (let i = -9; i < 10; i++) lamp(i * 22, 7, 8, i % 2 ? '#ffa552' : '#e8ffe0');
      },
      [+(a.seed ?? 0), +(a.lit ?? 0.4)],
    );
    for (let i = 0; i < 4; i++) await shoot(`style-${i}`, [-68 + i * 58, 6, 40], [-68 + i * 58, 9, 0], 50);
  }
  if (a.pass) {
    const cell = +(a.shop ?? 2);
    await row([{ kind: 0, seed: seedOf(cell) }], 4.2, 3.8);
    const shots = [];
    for (const [i, x] of [-3, -1.5, 0, 1.5, 3].entries()) shots.push(await shoot(`pass${q}-${i}`, [x, 1.25, 8], [x, 1.7, 0], +(a.fov ?? 34)));
    await shifts(cell, shots, [-3, -1.5, 0, 1.5, 3], +(a.fov ?? 34));
    const S = 640;
    await sharp({ create: { width: S * shots.length, height: 360, channels: 3, background: '#000' } })
      .composite(await Promise.all(shots.map(async (f, i) => ({ input: await sharp(f).resize(S, 360).toBuffer(), left: i * S, top: 0 }))))
      .png()
      .toFile(path.join(ROOT, 'qa/shots', `${name}-pass${q}.png`));
  }
} finally {
  await b.close();
  free();
}
