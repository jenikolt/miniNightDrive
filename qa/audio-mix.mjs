// Сведение: сцены часа езды считаются офлайн настоящим движком, печатается громкость каждого слоя, пики и цена.
// node qa/audio-mix.mjs [имя сцены] [--wav]   — wav кладёт в qa/tmp/audio-<сцена>.wav, чтобы послушать
import { loud } from '../tools/audio/dsp.mjs';
import { open, render, SR, wav } from './audio-kit.mjs';
const want = process.argv[2]?.startsWith('--') ? null : process.argv[2],
  WAV = process.argv.includes('--wav'),
  only = m => ({ neon: 0, lanes: 0, downtown: 0, plain: 0, [m]: 1 }),
  /** Дворники: ход 0.8 с, пауза pause с. */
  wiper = pause => `const T=${1.6 + pause},x=t%T;car.wiper=x<.8?.5-.5*Math.cos(x/.8*Math.PI):x<1.6?.5+.5*Math.cos((x-.8)/.8*Math.PI):0;`;
export const SCENES = {
  'неон-дождь': { car: { speed: 11, rpm: 0.55, wipers: true }, env: { rain: 0.7, wet: 1, mood: only('neon') }, step: `(t,car)=>{${wiper(0.8)}}` },
  'ливень-центр': { car: { speed: 15, rpm: 0.56, wipers: true }, env: { rain: 1, wet: 1, mood: only('downtown') }, step: `(t,car)=>{${wiper(0)}}` },
  'морось-окраина': { car: { speed: 9.5, rpm: 0.48, wipers: true }, env: { rain: 0.25, wet: 0.8, mood: only('lanes') }, step: `(t,car)=>{${wiper(3)}}` },
  'сухо-окраина': { car: { speed: 9.5, rpm: 0.48 }, env: { mood: only('lanes') } },
  'сухо-набережная': { car: { speed: 16, rpm: 0.6 }, env: { mood: only('plain') } },
  'под-мостом': { car: { speed: 11, rpm: 0.55 }, env: { rain: 0.8, wet: 0.7, cover: 1, mood: only('plain') } },
  разгон: { car: { speed: 2, rpm: 0.2 }, env: { rain: 0.4, wet: 1, mood: only('neon') }, step: `(t,car)=>{const g=(t%4)/4;car.accel=g<.85?1.6:0;car.shifting=g>.85?1:0;car.rpm=g<.85?.35+g*.55:.82-(g-.85)*2.6;car.speed=2+t*1.1}` },
  светофор: { car: { speed: 0, rpm: 0.12 }, env: { rain: 0.5, wet: 1, mood: only('neon') } },
  'стоим-в-салоне': { car: { rpm: 0.12, mode: 'parked', stop: { scene: 'street' } }, env: { rain: 0.6, wet: 1, mood: only('lanes') } },
  'снаружи-гостиница': { car: { rpm: 0.12, mode: 'parked', stop: { scene: 'hotel' } }, env: { rain: 0.5, wet: 1, outside: 1, mood: only('neon') } },
  'снаружи-сухо': { car: { rpm: 0.12, mode: 'parked', stop: { scene: 'konbini' } }, env: { outside: 1, mood: only('lanes') } },
};
/** Среднее и самое громкое окно 0.4 с, дБ на слух. */
const bed = d => loud(d.subarray(SR), true),
  top = d => {
    let m = -99;
    for (let i = SR; i + SR * 0.4 < d.length; i += SR * 0.2) m = Math.max(m, loud(d.subarray(i, i + SR * 0.4), true));
    return m;
  },
  f = x => (x < -90 ? '   —' : x.toFixed(0).padStart(4));
if (import.meta.url.endsWith('audio-mix.mjs') && process.argv[1]?.endsWith('audio-mix.mjs'))
  await open(async p => {
    // громкости игрока — заводские, как услышит он; музыка — ровный сигнал силой с настоящую песню
    const vol = [0.85, 0.7, 0.8];
    await p.evaluate(() => (window.TAPE = null));
    console.log('сцена                 всё  макс  машина дождь город  пик    узлов  счёт мс/с');
    for (const [n, s] of Object.entries(SCENES)) {
      if (want && n !== want) continue;
      const sec = 14,
        all = await render(p, { ...s, vol, sec }),
        part = {};
      for (const o of ['car', 'roof', 'city']) part[o] = bed((await render(p, { ...s, vol, sec, only: [o] })).m);
      if (WAV) wav(n, all);
      console.log(n.padEnd(20), f(bed(all.m)), f(top(all.m)), '  ', f(part.car), ' ', f(part.roof), ' ', f(part.city), ' ', (20 * Math.log10(all.top + 1e-9)).toFixed(0).padStart(4), ' ', String(all.voices).padStart(3), '  ', (all.load * 1000).toFixed(1), ' js', all.js.toFixed(3));
    }
  });
