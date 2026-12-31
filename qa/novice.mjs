// Новичок: знает только то, что видно на экране. Начинает, жмёт видимую кнопку поворота, ждёт ответа; потом останавливается, выходит и возвращается.
// node tools/build.mjs && node qa/novice.mjs. Снимки qa/shots/novice-*.png.
import { chromium } from 'playwright-core';
import { serve } from '../tools/serve.mjs';
const s = await serve();
let bad = 0;
async function run([name, opts, side]) {
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] }),
    p = await (await b.newContext(opts)).newPage(),
    out = [],
    check = (n, ok, x = '') => (out.push(`${ok ? '✓' : '✗'} ${name}: ${n} ${x}`), ok || bad++),
    // то, что человек видит и может нажать: не спрятано, не за краем, не закрыто
    seen = () =>
      p.evaluate(() =>
        [...document.querySelectorAll('button')]
          .filter(e => {
            const r = e.getBoundingClientRect(),
              x = r.x + r.width / 2,
              y = r.y + r.height / 2;
            let k = 1;
            for (let q = e; q; q = q.parentElement) k *= +getComputedStyle(q).opacity;
            return r.width > 0 && k > 0.6 && x > 0 && y > 0 && x < innerWidth && y < innerHeight && e.contains(document.elementFromPoint(x, y));
          })
          .map(e => {
            const r = e.getBoundingClientRect();
            return { text: e.textContent.trim() || e.getAttribute('aria-label'), x: r.x + r.width / 2, y: r.y + r.height / 2, size: Math.min(r.width, r.height) };
          }),
      ),
    // не видно кнопок — человек трогает экран или двигает мышь
    press = async re => {
      for (let i = 0; i < 4; i++) {
        const e = (await seen()).find(q => re.test(q.text));
        if (e) {
          opts.hasTouch ? await p.touchscreen.tap(e.x, e.y) : await p.mouse.click(e.x, e.y);
          return e;
        }
        opts.hasTouch ? await p.touchscreen.tap(opts.viewport.width / 2, opts.viewport.height * 0.35) : await p.mouse.move(300 + i * 40, 260);
        await p.waitForTimeout(500);
      }
      return null;
    },
    car = f => p.evaluate(`(c=>${f})(__drive.ctx.car)`),
    until = async (f, sec) => {
      const t = Date.now();
      while (Date.now() - t < sec * 1000) {
        const v = await car(f);
        if (v) return { sec: (Date.now() - t) / 1000, v };
        await p.waitForTimeout(120);
      }
      return null;
    },
    word = side < 0 ? 'налево' : 'направо';
  await p.goto(`http://127.0.0.1:${s.address().port}/`);
  await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
  await p.waitForTimeout(600);
  const t0 = Date.now();
  check('видно, как начать', !!(await press(/^Поехали$/)));
  await p.waitForTimeout(700);
  if ((await seen()).some(q => q.text === 'Закрыть')) {
    await p.screenshot({ path: `qa/shots/novice-${name}-help.png` });
    // ни одна строка подсказки не лежит под кнопкой
    const under = await p.evaluate(() => {
      const f = document.querySelector('.foot').getBoundingClientRect(),
        w = document.querySelector('.panel .inner').getBoundingClientRect();
      return [...document.querySelectorAll('.help dt, .help dd')].filter(e => {
        const r = e.getBoundingClientRect(),
          top = Math.max(r.top, w.top),
          low = Math.min(r.bottom, w.bottom);
        return low > top && top < f.bottom && low > f.top && r.left < f.right && r.right > f.left;
      }).length;
    });
    check('подсказку ничто не закрывает', !under, under ? `закрыто строк: ${under}` : '');
    check('подсказка закрывается кнопкой «Поехали»', !!(await press(/^Поехали$/)));
  }
  await until('c.speed > 4', 20);
  const btn = await press(new RegExp(word));
  check('нашёл кнопку поворота', !!btn, btn ? `«${btn.text}», ${Math.round(btn.size)} px, через ${((Date.now() - t0) / 1000).toFixed(0)} с` : '');
  await p.waitForTimeout(500);
  const answer = await p.evaluate(() => (document.getElementById('answer').classList.contains('on') ? document.getElementById('answer').textContent : ''));
  check('ответ словами', answer.includes(word), `«${answer}»`);
  const sig = await until(`c.signal === ${side}`, 75);
  check('поворотник в нужную сторону', !!sig, sig ? `через ${sig.sec.toFixed(0)} с` : '');
  await p.screenshot({ path: `qa/shots/novice-${name}-signal.png` });
  const yaw = await car('c.yaw'),
    turned = await until(`Math.abs(c.yaw - ${yaw}) > 1.1 ? c.yaw - ${yaw} : 0`, 25);
  check('машина повернула туда', !!turned && Math.sign(turned.v) === -side, turned ? `на ${((Math.abs(turned.v) * 180) / Math.PI).toFixed(0)}° ${turned.v > 0 ? 'налево' : 'направо'}` : '');
  // музыка: кнопка, ответ сразу, звук не позже чем через 3 с, даже если рука занята
  check('нашёл музыку', !!(await press(/^Магнитола$/)));
  await p.waitForTimeout(300);
  await p.screenshot({ path: `qa/shots/novice-${name}-music.png` });
  const loud = await p.evaluate(() => __drive.ctx.settings.music);
  check('нажал «Тише»', !!(await press(/^Тише$/)));
  await p.waitForTimeout(250);
  check('ответ сразу', (await p.textContent('#answer')) === 'Делаем тише');
  const t1 = Date.now();
  let quiet = false;
  while (!quiet && Date.now() - t1 < 3000) quiet = await p.evaluate(v => __drive.ctx.settings.music < v, loud);
  check('стало тише', quiet, `через ${((Date.now() - t1) / 1000 + 0.25).toFixed(1)} с`);
  check('нашёл, как остановиться', !!(await press(/^Остановиться$/)));
  const stop = await until("c.mode === 'parked'", 20);
  check('встали', !!stop, stop ? stop.sec.toFixed(1) + ' с' : '');
  await p.waitForTimeout(400);
  check('нашёл, как выйти', !!(await press(/^Выйти$/)));
  await p.waitForTimeout(2200);
  await p.screenshot({ path: `qa/shots/novice-${name}-out.png` });
  check('снаружи', await p.evaluate(() => __drive.ctx.env.outside > 0.5));
  check('нашёл, как вернуться', !!(await press(/^Сесть в машину$/)));
  await p.waitForTimeout(1800);
  check('нашёл, как поехать', !!(await press(/^Поехали$/)));
  const go = await until('c.speed > 3', 15);
  check('едем дальше', !!go && (await p.evaluate(() => __drive.ctx.env.outside < 0.5)));
  await b.close();
  return out;
}
const touch = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
for (const o of await Promise.all(
  [
    ['pc', { viewport: { width: 1280, height: 720 } }, -1],
    ['phone', { viewport: { width: 390, height: 844 }, ...touch }, 1],
    ['land', { viewport: { width: 844, height: 390 }, ...touch }, -1],
  ].map(run),
))
  console.log(o.join('\n'));
s.close();
console.log(bad ? `плохо: ${bad}` : 'всё хорошо');
process.exit(bad ? 1 : 0);
