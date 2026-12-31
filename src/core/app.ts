import * as THREE from 'three';
import type { Ctx, Env, Events, Part, Settings } from './types';
import { Emitter } from './events';
import { Stage, pickQuality } from './stage';
import { Assets } from './assets';
import { Car } from './car';
import { Rig } from './rig';
import { bindInput } from './input';
import { loadSettings, save } from './settings';
import { stubAudio, stubHands, stubMats, stubPost, stubWorld, type Post } from './stubs';
import { active, damp, tick } from './anim';
import type { DistrictId, SimOptions, Turn, WeatherId } from '../sim/schema';
import { createSim } from '../sim';
import { createUI } from '../ui';
import { createArt } from '../art';
import { createPost } from '../art/post';
import { createWorld } from '../world';
import { createDecor } from '../decor';
import { createCar } from '../entities/car';
import { createHands } from '../entities/hands';
import { createAudio } from '../audio';
import { createGame } from '../game';
declare const __TEXTURES__: string[];
/** Сдвиг начала координат: дальше этого от машины числа в шейдерах начинают дрожать. */
const REBASE = 900;
export async function boot(canvas: HTMLCanvasElement) {
  const params = new URLSearchParams(location.search),
    qa = params.has('qa'),
    settings: Settings = loadSettings(),
    quality = pickQuality(settings.gfx),
    events = new Emitter<Events>();
  if (params.has('film')) settings.film = params.get('film') as Settings['film'];
  document.body.classList.toggle('qa', qa);
  const stage = new Stage(canvas, quality, qa),
    assets = new Assets(),
    seed = params.has('seed') ? +params.get('seed')! : qa ? 7 : Math.floor(Math.random() * 2 ** 31),
    opts: SimOptions = {
      seed,
      district: (params.get('district') as DistrictId) ?? undefined,
      weather: (params.get('weather') as WeatherId) ?? undefined,
    },
    sim = createSim(opts),
    origin = { x: Math.round(sim.car.x), z: Math.round(sim.car.z) },
    car = new Car(sim, settings, origin),
    env: Env = {
      rain: sim.weather.rain,
      wet: sim.weather.wet,
      haze: sim.weather.haze,
      cover: 0,
      outside: 0,
      mood: { neon: 0, lanes: 0, downtown: 0, plain: 0 },
    };
  const moodOf = (d: DistrictId) => (d in env.mood ? d : 'plain') as keyof Env['mood'];
  env.mood[moodOf(sim.car.district)] = 1;
  const ctx: Ctx = {
    scene: stage.scene,
    cabin: stage.cabin,
    camera: stage.camera,
    eye: stage.eye,
    renderer: stage.renderer,
    origin,
    sim,
    car: car.view,
    env,
    quality,
    settings,
    mats: stubMats(),
    assets,
    world: stubWorld(),
    hands: stubHands(),
    audio: stubAudio(),
    ui: null!,
    events,
    save,
    qa,
  };
  const ui = createUI(ctx);
  ctx.ui = ui;
  await assets.load(__TEXTURES__, k => ui.loading(k * 0.7), quality.rich);
  const rig = new Rig(ctx, stage),
    parts: { name: string; part: Part; ms: number }[] = [];
  car.update(0, 0);
  for (const [name, make] of [
    ['art', createArt],
    ['decor', createDecor],
    ['world', createWorld],
    ['car', createCar],
    ['hands', createHands],
    ['audio', createAudio],
    ['game', (c: Ctx) => createGame(c, rig, ui)],
  ] as [string, (c: Ctx) => Part][]) {
    const t0 = performance.now();
    try {
      const part = make(ctx);
      parts.push({ name, part, ms: Math.round(performance.now() - t0) });
    } catch (e) {
      console.error('Модуль', name, 'не собрался:', e);
    }
    if (name === 'art') assets.bind(ctx.mats);
    ui.loading(0.7 + 0.035 * parts.length);
    await new Promise(r => setTimeout(r));
  }
  let post: Post;
  try {
    post = createPost(ctx) ?? stubPost(ctx);
  } catch (e) {
    console.error('Обработка кадра не собралась:', e);
    post = stubPost(ctx);
  }
  stage.onResize = (w, h, W, H) => post.resize(w, h, W, H);
  stage.resize();
  const failed = new Set<string>(),
    guard = (name: string, f: () => void) => {
      try {
        f();
      } catch (e) {
        if (!failed.has(name)) {
          failed.add(name);
          console.error('Модуль', name, 'update:', e);
        }
      }
    };
  let time = 0;
  function rebase() {
    const dx = car.view.x - origin.x,
      dz = car.view.z - origin.z;
    if (Math.abs(dx) < REBASE && Math.abs(dz) < REBASE) return;
    const mx = Math.round(dx),
      mz = Math.round(dz);
    origin.x += mx;
    origin.z += mz;
    car.place();
    events.emit('shift', { dx: mx, dz: mz });
  }
  function step(dt: number) {
    time += dt;
    tick(dt);
    car.update(dt, time);
    rebase();
    const w = sim.weather;
    env.rain = damp(env.rain, w.rain, 1.5, dt);
    env.wet = damp(env.wet, w.wet, 1.5, dt);
    env.haze = damp(env.haze, w.haze, 1.5, dt);
    const here = moodOf(car.view.district);
    let sum = 0;
    for (const k in env.mood) sum += env.mood[k as 'neon'] = damp(env.mood[k as 'neon'], k === here ? 1 : 0, 0.25, dt);
    for (const k in env.mood) env.mood[k as 'neon'] /= sum;
    rig.update(dt, time);
    for (const { name, part } of parts) if (part.update) guard(name, () => part.update!(dt, time));
  }
  const draw = (dt: number) => {
    stage.scene.updateMatrixWorld();
    stage.cabin.updateMatrixWorld();
    stage.renderer.info.reset();
    post.render(dt);
  };
  // едем — полный ход; телефон, который не тянет 60, держит ровные 30; стоим без касаний — 24, долго — 12; в фоне пауза
  let raf = 0,
    prev = 0,
    avg = 16,
    idle = 0,
    half = false,
    first = true;
  const perf = { cpu: 0, frames: 0, worst: 0 };
  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    const gap = now - prev,
      still = car.view.mode === 'parked' && !active();
    idle = still ? idle + gap : 0;
    const want = ui.panelOpen || !ui.started ? 41 : still && quality.mobile ? (idle > 60e3 ? 83 : 41) : half ? 33 : 15;
    if (gap < want - 2.5) return;
    prev = now;
    const a = performance.now(),
      dt = Math.min(0.1, gap / 1000);
    step(dt);
    draw(dt);
    const ms = performance.now() - a;
    perf.frames++;
    perf.cpu += ms;
    if (!first) perf.worst = Math.max(perf.worst, ms);
    if (!first && want < 40) {
      avg += (Math.min(gap, 100) - avg) * 0.04;
      stage.adapt(avg, gap / 1000, half ? 33 : 16.7);
      if (!half && quality.mobile && stage.scale <= 0.61 && avg > 22) half = true;
    }
    first = false;
  }
  const run = () => {
    cancelAnimationFrame(raf);
    first = true;
    prev = performance.now();
    if (!document.hidden && !(qa && !params.has('live'))) raf = requestAnimationFrame(loop);
  };
  document.addEventListener('visibilitychange', run);
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    stage.resize();
    run();
  });
  bindInput(canvas, rig, ui.hooks);
  (window as any).__drive = {
    ctx,
    stage,
    rig,
    parts,
    ui,
    THREE,
    perf,
    get time() {
      return time;
    },
    /** Правила вперёд без картинки, секунды. */
    skip(sec: number) {
      for (let i = 0; i < sec * 60; i++) sim.step();
      car.update(0.2, time);
      rebase();
      ctx.world.flush();
    },
    tick: step,
    step(dt = 1 / 30, n = 1) {
      for (let i = 0; i < n; i++) step(dt);
      draw(dt);
      const { render, programs, memory } = stage.renderer.info;
      return { calls: render.calls, tris: render.triangles, programs: programs?.length, geo: memory.geometries, tex: memory.textures };
    },
    turn: (t: Turn) => sim.command({ do: 'turn', to: t }),
  };
  ctx.world.flush();
  step(1 / 30);
  draw(1 / 30); // один кадр до прогрева: иначе шейдеры собираются дважды
  await Promise.race([
    Promise.all([stage.renderer.compileAsync(stage.scene, stage.camera), stage.renderer.compileAsync(stage.cabin, stage.eye)]),
    new Promise(r => setTimeout(r, 9000)),
  ]).catch(e => console.warn('Прогрев шейдеров', e));
  step(1 / 30);
  draw(1 / 30);
  ui.loading(1);
  ui.ready();
  run();
  document.body.dataset.ready = 'true';
}
