// Снимок игры в Chrome на видеокарте. Цикл не крутится: кадры считает step(). Не больше двух браузеров на проект (очередь в page.mjs).
// node tools/shot.mjs --name=art-road [--size=1280x720] [--quality=3] [--touch] [--only=world,decor,car,hands,audio]
// Поездка: --seed=7 --skip=40 (секунд правил до снимка) --district=neon --weather=rain --film=clean|vhs|film --k=0.6
// Взгляд: --view=road (или wheel;shifter;stereo;left;right;mirror — несколько через ;) — позы VIEWS из layout.ts
//   --in=x,y,z,tx,ty,tz   — свободная камера в салоне (координаты машины); --out=x,y,z,tx,ty,tz — снаружи, относительно машины; --fov=45
// Действия: --turn=left --stop --idle=tap --chore=volume; --js=код (async; P=__drive, c=ctx)
// Время: --t=0.5 — прожить до снимка; --frames="0.2;0.2;0.2" — серия через столько секунд; --strip — серия одной картинкой
// --hud — виден интерфейс (игра начата); --title — заставка; --eval=выражение
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { bundle, ROOT } from './bundle.mjs';
import { attach, slot } from './page.mjs';
const a = Object.fromEntries(
    process.argv.slice(2).map(s => {
      const m = s.match(/^--([^=]+)=?([\s\S]*)$/);
      return [m[1], m[2] || '1'];
    }),
  ),
  [w, h] = (a.size ?? (a.touch ? '844x390' : '1280x720')).split('x').map(Number),
  name = a.name ?? 'shot',
  built = await bundle({ only: a.only?.split(',') }),
  free = await slot();
let b;
try {
  b = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
  });
  const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: !!a.touch, isMobile: !!a.touch });
  p.on('pageerror', e => console.log('ОШИБКА', e.stack?.slice(0, 900)));
  p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 700)));
  await attach(p, built);
  const q = new URLSearchParams({ quality: a.quality ?? (a.touch ? 1 : 3), seed: a.seed ?? 7 });
  for (const k of ['district', 'weather', 'film']) if (a[k]) q.set(k, a[k]);
  await p.goto(`http://qa.local/?qa&${q}`);
  await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 });
  await p.evaluate(
    ({ hud, title, k, skip }) => {
      const P = __drive;
      if (k) P.ctx.settings.filmK = +k;
      if (hud) document.getElementById('go').click();
      else if (!title) for (const id of ['intro', 'hud', 'fade']) document.getElementById(id).style.display = 'none';
      if (skip) P.skip(+skip);
    },
    { hud: a.hud, title: a.title, k: a.k, skip: a.skip },
  );
  if (a.turn) await p.evaluate(t => __drive.turn(t), a.turn);
  if (a.stop) await p.evaluate(() => __drive.ctx.sim.command({ do: 'stop' }));
  if (a.idle) await p.evaluate(t => __drive.ctx.hands.idle(t), a.idle);
  if (a.chore) await p.evaluate(t => void __drive.ctx.hands.ask(t), a.chore);
  if (a.js) await p.evaluate(`(async()=>{const P=__drive,c=P.ctx;${a.js}})()`);
  const cams = a.in ? [{ in: a.in }] : a.out ? a.out.split(';').map(out => ({ out })) : (a.view ?? 'road').split(';').map(view => ({ view }));
  mkdirSync(path.join(ROOT, 'qa/shots'), { recursive: true });
  const times = a.frames ? a.frames.split(';').map(Number) : [+(a.t ?? 0.7)],
    strip = [];
  for (const [ci, cam] of cams.entries()) {
    // камера снаружи едет вместе с машиной: ставим её заново перед каждым кадром
    await p.evaluate(
      ({ cam, fov }) => {
        const P = __drive,
          V = P.THREE.Vector3;
        P.ctx.env.outside = cam.out ? 1 : 0;
        if (cam.view) return P.rig.view(cam.view === 'road' ? null : cam.view);
        const n = (cam.in ?? cam.out).split(',').map(Number),
          eye = new V(n[0], n[1], n[2]),
          at = new V(n[3], n[4], n[5]);
        P.rig.free = { space: cam.in ? 'car' : 'scene', eye: eye.clone(), at: at.clone(), fov: fov || 50 };
        window.__aim = cam.out && (() => (P.rig.free.eye.copy(eye).applyMatrix4(P.ctx.car.matrix), P.rig.free.at.copy(at).applyMatrix4(P.ctx.car.matrix)));
      },
      { cam, fov: +(a.fov ?? 0) },
    );
    for (const [i, t] of times.entries()) {
      const info = await p.evaluate(async t => {
        const n = Math.max(1, Math.round(t * 60));
        for (let k = 0; k < n - 1; k += 20) {
          for (let j = 0; j < Math.min(20, n - 1 - k); j++) __drive.tick(1 / 60);
          await new Promise(r => setTimeout(r)); // обещания игры успевают выполниться
        }
        window.__aim?.();
        return __drive.step(1 / 60, 1);
      }, t);
      const out = path.join(ROOT, 'qa/shots', `${name}${cams.length > 1 ? '-' + (cam.view ?? ci + 1) : ''}${times.length > 1 ? '-f' + (i + 1) : ''}.png`),
        buf = await p.screenshot(a.strip ? {} : { path: out });
      if (a.strip) strip.push(buf);
      else console.log(out, JSON.stringify(info));
    }
  }
  if (a.strip) {
    const cols = Math.min(4, strip.length),
      W = Math.min(w, Math.floor(1920 / cols)),
      H = Math.round((W * h) / w),
      out = path.join(ROOT, 'qa/shots', name + '.png');
    await sharp({ create: { width: W * cols, height: H * Math.ceil(strip.length / cols), channels: 3, background: '#000' } })
      .composite(await Promise.all(strip.map(async (s, i) => ({ input: await sharp(s).resize(W, H).toBuffer(), left: (i % cols) * W, top: Math.floor(i / cols) * H }))))
      .png()
      .toFile(out);
    console.log(out, `кадров ${strip.length}`);
  }
  if (a.eval) console.log('eval →', JSON.stringify(await p.evaluate(a.eval)));
} catch (e) {
  console.log('СБОЙ', e.message.slice(0, 900));
  process.exitCode = 1;
} finally {
  await b?.close();
  free();
}
