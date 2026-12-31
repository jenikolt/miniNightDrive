// Проверка рук без браузера: настоящие правила, машина, мозг, движение и кожа модели. node qa/hands.mjs [--min=10] [--seed=7] [--trace=ось] [--break=…]
// Две поездки: спокойная (занятия покоя) и с просьбами в случайный миг. Каждый кадр: рука на ободе, кожа против обода и набалдашника,
// ладони друг против друга, скорость и ускорение запястья.
// Просьба, до которой рука не дошла за 12 с (повороты, очередь), закрывается сама; просьбы здесь идут впятеро чаще
// живых, поэтому таких допускается до 15 %. --break=grip|jerk|off|idle ломает одно место: проверка обязана упасть.
import esbuild from 'esbuild';
import path from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../tools/bundle.mjs';
const a = Object.fromEntries(process.argv.slice(2).map(s => (m => [m[1], m[2] || '1'])(s.match(/^--([^=]+)=?(.*)$/)))),
  out = path.join(ROOT, 'qa/tmp/anim');
mkdirSync(out, { recursive: true });
const built = await esbuild.build({
  absWorkingDir: ROOT, bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'error',
  stdin: {
    resolveDir: ROOT, loader: 'ts',
    contents: `export * as THREE from 'three'; export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'; export { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
      export { createSim } from './src/sim'; export { Car } from './src/core/car'; export { CABIN } from './src/core/layout'; export { stubAudio, stubMats, stubWorld } from './src/core/stubs';
      export { rng } from './src/core/anim'; export { createCar } from './src/entities/car'; export { createHands } from './src/entities/hands'; export { controls, knobAt } from './src/entities/controls';
      export { WheelGrip } from './src/entities/wheel-grip'; export { Arm } from './src/entities/arm'; export { Touch } from './src/entities/touch'; export { POSES } from './src/entities/skeleton'; export { REPEAT, PAUSE } from './src/entities/brain';`,
  },
});
const file = path.join(out, `hands-qa-${process.pid}.mjs`);
writeFileSync(file, built.outputFiles[0].text);
globalThis.self ??= globalThis;
const M = await import(pathToFileURL(file).href);
(await import('node:fs')).rmSync(file);
const { THREE, CABIN } = M;
// ---------- модели ----------
const models = new Map();
for (const n of ['cabin', 'hands']) {
  try {
    let b = readFileSync(path.join(ROOT, `assets/models/${n}.glb`));
    if (b[0] === 0x1f && b[1] === 0x8b) b = gunzipSync(b);
    const g = await new M.GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
    for (const o of [...g.scene.children]) {
      o.traverse(q => q.userData.name && (q.name = q.userData.name));
      models.set(o.name, o);
    }
  } catch (e) {
    console.log('нет набора', n, e.message);
  }
}
const mats = M.stubMats(),
  assets = {
    has: n => models.has(n),
    model(n) {
      const g = new THREE.Group(), c = M.clone(models.get(n));
      c.position.set(0, 0, 0);
      g.add(c);
      return g;
    },
    texture: () => null,
    url: p => p,
  };
if (a.break === 'grip') M.WheelGrip.prototype.pose = (_p, _l, o) => (o.set(M.POSES.fist), o);
if (a.break === 'grip') M.Touch.prototype.step = function (_c, p) { this.s.set(p); };
if (a.break === 'jerk') {
  const go = M.Arm.prototype.go;
  M.Arm.prototype.go = function (x, o) { go.call(this, x, { ...o, T: 0.05 }); };
}
// ---------- кожа: линейная смесь костей, в координатах салона ----------
function skinOf(model) {
  return model.meshes.filter(m => m.skeleton.bones.some(b => b.name === 'wrist')).map(m => {
    const p = m.geometry.attributes.position, si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight, idx = [];
    for (let i = 0; i < p.count; i += 2) idx.push(i);
    const names = m.skeleton.bones.map(b => b.name), own = idx.map(i => { let k = 0; for (let j = 1; j < 4; j++) if (sw.getComponent(i, j) > sw.getComponent(i, k)) k = j; return names[si.getComponent(i, k)]; });
    return { m, idx, own, pos: idx.flatMap(i => [p.getX(i), p.getY(i), p.getZ(i)]), si: idx.flatMap(i => [0, 1, 2, 3].map(j => si.getComponent(i, j))), sw: idx.flatMap(i => [0, 1, 2, 3].map(j => sw.getComponent(i, j))), out: new Float32Array(idx.length * 3), e: names.map(() => new Float32Array(16)) };
  });
}
const T4 = new THREE.Matrix4();
function skin(s, root) {
  s.m.skeleton.bones.forEach((b, i) => T4.multiplyMatrices(root.matrix, b.matrix).multiply(s.m.skeleton.boneInverses[i]).toArray(s.e[i]));
  const { pos, si, sw, out } = s;
  for (let v = 0, n = out.length / 3; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    let X = 0, Y = 0, Z = 0;
    for (let j = 0; j < 4; j++) {
      const w = sw[v * 4 + j];
      if (!w) continue;
      const e = s.e[si[v * 4 + j]];
      X += w * (e[0] * x + e[4] * y + e[8] * z + e[12]);
      Y += w * (e[1] * x + e[5] * y + e[9] * z + e[13]);
      Z += w * (e[2] * x + e[6] * y + e[10] * z + e[14]);
    }
    out[v * 3] = X; out[v * 3 + 1] = Y; out[v * 3 + 2] = Z;
  }
}
const W = CABIN.wheel, ct = Math.cos(W.tilt), st = Math.sin(W.tilt);
/** До поверхности обода. */
const rim = (x, y, z) => {
  x -= W.at[0]; y -= W.at[1]; z -= W.at[2];
  const Y = y * ct - z * st, Z = y * st + z * ct; // обратный наклон
  return Math.hypot(Math.hypot(x, Y) - W.radius, Z) - W.rim;
};
/** Пределы. Обод обтянут кожей, подушечки мягкие: 3 мм — ещё нажим, а не дыра. */
const LIMIT = { rim: 3.2, knob: 3.5, speed: 3.2, accel: 60, hands: -9, contact: 5, flash: 3, late: 0.15 };
async function drive(minutes, seed, asks) {
  const sim = M.createSim({ seed, weather: 'rain' }),
    settings = { steady: false, music: 0.7, volume: 1 },
    origin = { x: 0, z: 0 },
    car = new M.Car(sim, settings, origin),
    audio = M.stubAudio(),
    env = { rain: 0.6, wet: 1, haze: 0.4, cover: 0, outside: 0, mood: {} },
    ctx = { cabin: new THREE.Scene(), scene: new THREE.Scene(), sim, car: car.view, env, settings, assets, mats, audio, world: M.stubWorld(), quality: { rich: false, level: 1 }, origin, qa: true };
  let now = 0;
  audio.beat = () => ({ playing: true, beat: now * 1.6, bar: 0, bpm: 96, section: 'verse', title: 'проба', tape: 'evening' });
  const heard = {};
  audio.play = n => (heard[n] = (heard[n] ?? 0) + 1);
  const t1 = performance.now(), cp = M.createCar(ctx), t2 = performance.now(), h = M.createHands(ctx), t3 = performance.now(), c = M.controls(ctx), rnd = M.rng(seed * 31 + 5);
  if (a.break === 'off') Object.defineProperty(h.brain, 'update', { value: (up => function (dt, l, s) { return up.call(this, dt, { ...l, onWheel: { left: true, right: true }, moving: false }, s); })(h.brain.update) });
  if (a.break === 'idle') h.brain.pick = () => 'tap';
  const roots = h.models.map(m => m.root),
    arms = [h.R, h.L],
    skins = roots.map(r => (r.updateMatrix(), { r, s: skinOf(h.models.find(m => m.root === r)) })),
    r = { frames: 0, moving: 0, both: 0, none: 0, rim: 0, rimAt: '', deep: 0, knob: 0, knobAt: '', gap: 1, gapAt: '', close: 0, v: 0, vAt: '', acc: 0, accAt: '', swaps: 0, asks: 0, answered: 0, ms: 0, late: 0, held: 0, lone: 0, bend: 0, wait: 0, turns: 0, slips: 0, trace: [] },
    K = new THREE.Vector3(), prev = arms.map(() => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), n: 0 })), v = new THREE.Vector3(), d = new THREE.Vector3(),
    list = ['volume', 'tape', 'wipers', 'key', 'handbrake'], pending = new Set(), worst = { rim: [], acc: [], by: {}, ev: [] };
  // подряд идущие плохие кадры — один случай
  const note = (k, tag) => {
    const l = worst.ev[worst.ev.length - 1], arm = x => `${x.anchor.id} θ${(x.theta * 57.3).toFixed(0)} ${Math.min(9, x.t / x.T).toFixed(2)}${x.lift ? '' : ''}`;
    if (l && l.k === k && now - l.end < 0.15) { l.n++; l.end = now; } else worst.ev.push({ k, n: 1, end: now, at: `${tag} R ${arm(h.R)} L ${arm(h.L)} ω ${c.omega.toFixed(1)}` });
  };
  if (a.pose) { const D = 57.3, q = new M.WheelGrip(h.R.skel); for (const p of [-60, -30, 0, 20, 32, 50, 80, 110]) console.log(p, [...q.pose(p / D, 0, new Float32Array(20))].slice(0, 8).map(x => (x * D).toFixed(0)).join(' '), 'крен', q.roll.map(x => x * D)[Math.round((p + 110) / 10)]?.toFixed(0)); console.log(h.R.skel.joints.map(f => f.map(v => v.toArray().map(x => x.toFixed(3)).join(',')).join(' | ')).join('\n')); }
  let next = 5, spin = false;
  const N = minutes * 3600;
  for (let i = 0; i < N; i++) {
    const dt = 1 / 60;
    now += dt;
    car.update(dt, now);
    const t4 = performance.now();
    cp.update?.(dt, now);
    h.update(dt, now);
    r.ms += performance.now() - t4;
    if (asks && now > next) {
      next = now + 0.4 + rnd() * rnd() * 30; // в среднем раз в 8 с, бывают очередями
      const w = list[Math.floor(rnd() * (car.view.speed > 0.5 ? 3 : 5))], p = { t: now, w };
      r.asks++;
      pending.add(p);
      h.ask(w).then(() => { r.answered++; pending.delete(p); if (now - p.t > 11.9) { r.late++; note('поздно', `${w} ${h.state().left}/${h.state().right}`); } r.wait = Math.max(r.wait, now - p.t); });
    }
    r.frames++;
    const state = h.state(), mv = car.view.speed > 0.5, tag = `${now.toFixed(1)}с ${state.left}/${state.right} руль ${car.view.steer.toFixed(2)}`;
    if (Math.abs(car.view.steer) > 1.6 !== spin) { spin = !spin; if (spin) r.turns++; }
    const touch = [];
    // кожа каждый второй кадр: шов быстрее 1/30 с не заметен
    if (i % 2 === 0) {
      M.knobAt(c.now, K);
      const pts = [];
      skins.forEach(({ r: root, s }, hi) => {
        let near = 1, kn = 1, who = '', kw = '';
        const f = [];
        for (const m of s) {
          skin(m, root);
          const o = m.out;
          for (let q = 0; q < o.length; q += 3) {
            const x = o[q], y = o[q + 1], z = o[q + 2], g = rim(x, y, z);
            if (g < near) { near = g; who = m.own[q / 3]; }
            const k = Math.hypot(x - K.x, (y - K.y + 0.0075) / 1.2, z - K.z) - 0.0245;
            if (k < kn) { kn = k; kw = m.own[q / 3]; }
            if (q % 24 === 0 && m.own[q / 3] !== 'arm') f.push(x, y, z);
          }
        }
        pts.push(f);
        touch.push(near * 1000 < LIMIT.contact);
        if (a.near && Math.abs(now - +a.near) < 0.6) console.log(now.toFixed(2), root.name, 'зазор', (near * 1000).toFixed(1), who, arms[hi].anchor.id, (arms[hi].t).toFixed(2), 'T', arms[hi].T.toFixed(2), 'θ', (arms[hi].theta * 57.3).toFixed(0), 'loose', arms[hi].loose.toFixed(2), 'k', [...arms[hi].touch.k].map(x => x.toFixed(1)).join(' '));
        if (-near > r.rim) { r.rim = -near; r.rimAt = tag + ' ' + root.name + ' ' + who; }
        if (-near * 1000 > LIMIT.rim) { r.deep++; if (arms[hi].arrived) r.held++; note('rim', `${tag} ${who} ${(-near * 1000).toFixed(0)} мм`);
          const A = arms[hi], q = A.t / A.T, b = `${hi ? 'L' : 'R'} ${A.prevId ?? ''}→${A.anchor.id}${A.soft ? ' soft' : ''} ${q >= 1 ? 'стоит' : (Math.floor(q * 10) / 10).toFixed(1)}${A.loose > 0.3 ? ' скользит' : ''}`;
          const e = (worst.by[b] ??= { n: 0, mm: 0, who: {} }); e.n++; e.mm = Math.max(e.mm, -near * 1000); e.who[who] = (e.who[who] ?? 0) + 1; worst.rim.push([(-near * 1000).toFixed(1), tag, root.name, who]); }
        if (-kn > r.knob) { r.knob = -kn; r.knobAt = tag + ' ' + kw; }
        if (-kn * 1000 > LIMIT.knob) note('knob', `${tag} ${kw} ${(-kn * 1000).toFixed(0)} мм запястье ${arms[hi].cur.p.toArray().map(x => x.toFixed(2))} шар ${K.toArray().map(x => x.toFixed(2))}`);
      });
      if (mv && Math.abs(car.view.steer) > 1.2 && !(h.R.anchor.rim && h.L.anchor.rim)) { r.lone++; note('одна', tag); }
      if (mv && Math.abs(car.view.steer) > 1.2) r.bend++;
      if (mv) {
        r.moving++;
        if (touch[0] && touch[1]) r.both++;
        if (!touch[0] && !touch[1]) { r.none++; note('none', tag); }
      }
      // ладони: грубо, по редким точкам — только когда кисти рядом
      if (arms[0].cur.p.distanceTo(d.set(-0.72 - arms[1].cur.p.x, arms[1].cur.p.y, arms[1].cur.p.z)) < 0.34) {
        let m = 1;
        const [A, B] = pts;
        for (let x = 0; x < A.length; x += 3) for (let y = 0; y < B.length; y += 3) { const q = (A[x] - B[y]) ** 2 + (A[x + 1] - B[y + 1]) ** 2 + (A[x + 2] - B[y + 2]) ** 2; if (q < m) m = q; }
        m = Math.sqrt(m);
        if (m < r.gap) { r.gap = m; r.gapAt = tag; }
        if (m < 0.004) { r.close++; note('close', tag); }
      }
    }
    arms.forEach((arm, k) => {
      const q = prev[k];
      v.copy(arm.cur.p).sub(q.p).multiplyScalar(60);
      if (q.n > 1) {
        const sp = v.length(), ac = d.copy(v).sub(q.v).length() * 60;
        if (sp > r.v) { r.v = sp; r.vAt = tag; }
        if (ac > r.acc) { r.acc = ac; r.accAt = tag + (k ? ' левая' : ' правая'); }
        if (ac > LIMIT.accel) worst.acc.push([ac.toFixed(0), tag, k ? 'левая' : 'правая']);
      }
      q.v.copy(v); q.p.copy(arm.cur.p); q.n++;
    });
    if (h.st.rub > 1 && car.view.steer * c.omega > 0) r.slips++;
    if (a.k && i % 600 === 0) console.log(tag, 'R', [...h.R.touch.k].map(x => x.toFixed(2)).join(' '), 'L', [...h.L.touch.k].map(x => x.toFixed(2)).join(' '));
    if (a.trace && i % 3 === 0 && Math.abs(now - +a.trace) < 1.2) console.log(tag, 'R', (h.R.theta * 57).toFixed(0), h.R.onWheel, (h.R.t / h.R.T).toFixed(2), 'L', (h.L.theta * 57).toFixed(0), h.L.onWheel, (h.L.t / h.L.T).toFixed(2), 'ω', c.omega.toFixed(1), car.view.upcoming.map(u => `${u.kind}${u.dir}@${u.in.toFixed(1)}/${u.sec.toFixed(1)}${u.steer ? ' ' + u.steer.toFixed(1) : ''}`).join(' '));
    // обещания исполняются между кадрами, как в браузере
    if (i % 10 === 9) await null;
  }
  r.swaps = h.st.swaps;
  r.start = [t2 - t1, t3 - t2];
  r.kinds = {};
  for (const x of h.brain.log) r.kinds[x.id] = (r.kinds[x.id] ?? 0) + 1;
  r.log = h.brain.log;
  r.cut = h.brain.cut;
  r.left = [...pending].map(p => p.w + ' ' + (now - p.t).toFixed(1)).join(', ');
  r.lost = [...pending].filter(p => now - p.t > 13).length;
  r.heard = heard;
  r.worst = worst;
  return r;
}
let bad = 0;
const ok = (name, good, text) => { console.log(good ? '  да ' : '  НЕТ', name, '—', text); if (!good) bad++; };
const t0 = Date.now(), min = +(a.min ?? 10), seed = +(a.seed ?? 7);
for (const [title, asks] of [['Спокойная езда', false], ['Просьбы в случайный миг', true]]) {
  const r = await drive(min, seed + +asks, asks);
  await new Promise(q => setTimeout(q));
  console.log(`${title}: ${min} мин, поворотов ${r.turns}, перекладываний ${r.swaps}, прервано дел ${r.cut}; кадр рук и машины ${(r.ms / r.frames).toFixed(3)} мс, сборка машины ${r.start[0].toFixed(0)} мс, рук ${r.start[1].toFixed(0)} мс`);
  ok('рука на руле', r.none === 0, `на ходу обе ${((r.both / r.moving) * 100).toFixed(0)} % времени, ни одной — ${r.none} кадров`);
  ok('поворот в две руки', r.lone <= r.bend * 0.06, `в поворотах одной рукой ${((r.lone / r.bend) * 100).toFixed(0)} % времени`);
  // держит обод — ни одного кадра; в быстром перелёте кончик пальца может задеть обод на 1/30 с: до 3 кадров из 18000
  ok('обод', r.held === 0 && r.deep <= LIMIT.flash * (min / 10), `глубже ${LIMIT.rim} мм: пока держит ${r.held} кадров, в перелёте ${r.deep - r.held} из ${r.frames / 2} (предел ${LIMIT.flash} на 10 мин), самое глубокое ${(r.rim * 1000).toFixed(1)} мм; ${r.rimAt}`);
  ok('набалдашник', r.knob * 1000 <= LIMIT.knob, `не глубже ${(r.knob * 1000).toFixed(1)} мм; ${r.knobAt}`);
  ok('ладони врозь', r.close === 0, `ближе всего ${(r.gap * 1000).toFixed(0)} мм, кадров впритык ${r.close}; ${r.gapAt}`);
  ok('скорость', r.v <= LIMIT.speed, `запястье до ${r.v.toFixed(2)} м/с (предел ${LIMIT.speed}); ${r.vAt}`);
  ok('ускорение', r.acc <= LIMIT.accel, `до ${r.acc.toFixed(0)} м/с² (предел ${LIMIT.accel}); ${r.accAt}`);
  if (!asks) {
    ok('занятия', Object.keys(r.kinds).length >= 5, `разных ${Object.keys(r.kinds).length}: ${Object.entries(r.kinds).map(x => x.join(' ')).join(', ')}`);
    let soon = 0;
    r.log.forEach((x, i) => { const p = r.log.slice(0, i).reverse().find(y => y.id === x.id); if (p && x.t - p.t < M.REPEAT - 0.1) soon++; });
    ok('без повторов', soon === 0, `одно и то же раньше чем через ${M.REPEAT} с: ${soon}`);
  } else {
    r.answered ||= 0;
    ok('обещания', r.lost === 0 && r.late <= r.asks * LIMIT.late, `просьб ${r.asks}, выполнено ${r.answered}, ещё в очереди ${r.asks - r.answered}, дольше всего ждали ${r.wait.toFixed(1)} с, по терпению, а не по делу ${r.late}, без ответа ${r.lost}; ${r.left}`);
  }
  if (a.worst) console.log(Object.entries(r.worst.by).sort((x, y) => y[1].n - x[1].n).slice(0, 45).map(([k, e]) => `${e.n}  ${k}  ${e.mm.toFixed(1)} мм  ${Object.entries(e.who).sort((x, y) => y[1] - x[1]).slice(0, 3).map(x => x[0]).join(',')}`).join('\n'));
  if (a.worst) console.log(r.worst.ev.slice(0, 40).map(e => `* ${e.k} ×${e.n} ${e.at}`).join('\n'));
  if (a.list) console.log(r.worst.rim.filter((_, i, l) => i % Math.ceil(l.length / 25) === 0), r.worst.acc.slice(0, 25));
  if (a.heard) console.log(r.heard);
}
console.log(`${bad ? 'ПЛОХО: ' + bad : 'всё хорошо'}, ${((Date.now() - t0) / 1000).toFixed(0)} с`);
process.exitCode = bad ? 1 : 0;
