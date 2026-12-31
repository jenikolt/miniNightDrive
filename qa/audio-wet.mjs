// Вода под колёсами: громкость слоя шин по скорости и погоде и короткие записи сцен для прослушивания в qa/tmp/audio-*.wav.
// node qa/audio-wet.mjs [--music=песня.mp3 [--at=секунда]]   — с музыкой записи получают хвост «-музыка»
import { execFileSync } from 'node:child_process';
import { hp, loud, lp } from '../tools/audio/dsp.mjs';
import { open, render, SR, wav } from './audio-kit.mjs';
const song = process.argv.find(a => a.startsWith('--music='))?.slice(8),
  from = +(process.argv.find(a => a.startsWith('--at='))?.slice(5) ?? 60),
  vol = [0.85, 0.7, 0.8],
  mood = { neon: 1, lanes: 0, downtown: 0, plain: 0 },
  WEATHER = { сухо: { rain: 0, wet: 0.12 }, морось: { rain: 0.35, wet: 0.75 }, дождь: { rain: 0.85, wet: 1 }, 'после дождя': { rain: 0, wet: 0.85 } },
  wiper = `const x=t%2.4;car.wiper=x<.8?.5-.5*Math.cos(x/.8*Math.PI):x<1.6?.5+.5*Math.cos((x-.8)/.8*Math.PI):0;`,
  /** Машина стоит перед лужей по карте и в назначенный миг проезжает её: настоящий счёт луж, без часа езды. */
  puddles = `(t,car,env,audio)=>{${wiper}
    const P=audio.car.tyres.puddles,C=audio.ctx.sim.city,W=window.PUD;
    const k=Math.floor(t/8.6),u=t-k*8.6;
    if(k!==W.n){W.n=k;W.go=false;P.on=null;P.look=0;
      const want=[1,-1,0,1][k%4],size=[.6,.75,.85,1][k%4];let best=null,d=9;
      for(const s of W.list){P.on=null;P.look=0;W.at(s,.05,car);P.step(1/30,car,0,C);const q=P.spot;if(!q||P.on!==s||q.side!==want)continue;const e=Math.abs(q.size-size)+(q.at<20||q.at>s.len-3?.5:0);if(e<d)d=e,best=s}
      W.s=best;P.on=null;P.look=0;W.at(best,.05,car)}
    if(u>8.1){const q=P.spot;if(q){W.at(W.s,(q.at+(u-8.45)*12)/W.s.len,car);}}
  }`;
await open(async p => {
  if (song) {
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(from), '-t', '40', '-i', song, '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-'], { maxBuffer: 1 << 28 });
    await p.evaluate(b => {
      const u = Uint8Array.from(atob(b), c => c.charCodeAt(0)),
        f = new Float32Array(u.buffer);
      window.TAPE = [0, 1].map(c => Float32Array.from({ length: f.length / 2 }, (_, i) => f[i * 2 + c]));
    }, raw.toString('base64'));
  }
  const tail = song ? '-музыка' : '',
    tape = song ? {} : null;
  if (!song) {
    console.log('слой шин, дБ на слух (общая громкость 0,85)\nкм/ч'.padEnd(62) + Object.keys(WEATHER).map(n => n.padStart(12)).join(''));
    for (const k of [5, 10, 20, 30, 45, 60]) {
      const row = [];
      for (const w of Object.values(WEATHER)) row.push(loud((await render(p, { sec: Math.max(12, Math.min(40, 1500 / k)), vol, car: { speed: k / 3.6, rpm: 0.5 }, env: { ...w, mood }, only: ['road'] })).m.subarray(SR), true));
      console.log(String(k).padEnd(14) + row.map(x => x.toFixed(1).padStart(12)).join(''));
    }
  }
  const ride = { car: { speed: 12.5, rpm: 0.55 }, vol, tape },
    SCENES = {
      'сухо-45': { ...ride, sec: 16, env: { ...WEATHER.сухо, mood } },
      'мокро-45': { ...ride, sec: 45, env: { ...WEATHER.дождь, mood }, step: `(t,car)=>{${wiper}}` },
      'после-дождя-45': { ...ride, sec: 45, env: { ...WEATHER['после дождя'], mood } },
      лужи: { ...ride, sec: 35, env: { ...WEATHER.дождь, mood }, step: puddles },
      мост: { ...ride, sec: 18, env: { ...WEATHER['после дождя'], river: 1, mood: { ...mood, neon: 0, plain: 1 } }, step: `(t,car,env)=>{env.bridge=t>4&&t<13?1:0}` },
      'погода-подряд': { ...ride, sec: 36, env: { ...WEATHER.сухо, mood }, step: `(t,car,env)=>{const k=[[0,0,.12],[8,.35,.75],[18,.85,1],[28,0,.85],[36,0,.85]];let i=0;while(i<3&&t>=k[i+1][0])i++;const f=Math.min(1,(t-k[i][0])/3),a=k[Math.max(0,i-1)],b=k[i];env.rain=a[1]+(b[1]-a[1])*f;env.wet=a[2]+(b[2]-a[2])*f}` },
    };
  await p.evaluate(() => {
    /** Поставить машину на долю пути t улицы s, по ходу a → b. */
    window.PUD = {
      n: -1,
      list: [...__drive.ctx.sim.city.streets.values()].filter(s => s.len > 50),
      at(s, t, car) {
        const f = x => {
            const { a, b, axis } = s,
              l = Math.hypot(b.x - a.x, b.z - a.z),
              h = [2 * x ** 3 - 3 * x * x + 1, x ** 3 - 2 * x * x + x, 3 * x * x - 2 * x ** 3, x ** 3 - x * x];
            return ['x', 'z'].map(q => h[0] * a[q] + h[1] * a[(axis ? 'j' : 'i') + q] * l + h[2] * b[q] + h[3] * b[(axis ? 'j' : 'i') + q] * l);
          },
          [x, z] = f(t),
          [X, Z] = f(t + 0.002);
        Object.assign(car, { x, z, yaw: Math.atan2(x - X, z - Z) });
      },
    };
  });
  console.log('\nзапись                 всё   пик   полоса 400–2500 Гц');
  for (const [n, s] of Object.entries(SCENES)) {
    const r = await render(p, s);
    wav(n + tail, r);
    console.log(`audio-${n + tail}.wav`.padEnd(34), loud(r.m, true).toFixed(1), (20 * Math.log10(r.top)).toFixed(1), loud(lp(hp(r.m, 400), 2500), true).toFixed(1));
    if (n === 'лужи' && !song) {
      // удар против ровного шипения вокруг, по окнам 60 мс
      const x = [0, 1, 2, 3].map(k => {
        const at = k * 8.6 + 8.45,
          w = (a, z, whole) => loud(r.m.subarray(a * SR, z * SR), whole);
        return `${(w(at - 0.1, at + 0.5) - w(at - 3, at - 1, true)).toFixed(0)} дБ, справа−слева ${(loud(r.r.subarray(at * SR, (at + 0.3) * SR), true) - loud(r.l.subarray(at * SR, (at + 0.3) * SR), true)).toFixed(1)}`;
      });
      console.log('  удары над шипением:', x.join(' | '));
    }
  }
});
