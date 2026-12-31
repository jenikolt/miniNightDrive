// Погода и город: дождь по крыше и на улице, гул района, редкие далёкие события с долгими паузами.
import { clamp } from '../core/anim';
import type { CarView, Env } from '../core/types';
import type { Bank } from './bank';
import { type Engine, Loop } from './engine';
type Mood = keyof Env['mood'];
/** Сила слоёв по районам. */
const BEDS: Record<'hum' | 'busy' | 'voices', Record<Mood, number>> = {
  hum: { neon: 0.75, lanes: 0.55, downtown: 1.25, plain: 0.7 },
  busy: { neon: 0.8, lanes: 0.05, downtown: 0.62, plain: 0.25 },
  voices: { neon: 1, lanes: 0.35, downtown: 0.12, plain: 0.08 },
};
interface Far {
  /** Пауза от и до, с. */
  gap: [number, number];
  /** Насколько уместно в районе: 0 — не бывает. */
  mood: Record<Mood, number>;
  gain: [number, number];
  /** Нужный дождь от и до. */
  rain?: [number, number];
}
/** Редкие события. Паузы считаются в среднем по району: там, где место 0.5, событие вдвое реже. */
export const FAR: Record<string, Far> = {
  pass: { gap: [16, 46], mood: { neon: 1, lanes: 0.25, downtown: 1, plain: 0.6 }, gain: [0.45, 1] },
  siren: { gap: [240, 480], mood: { neon: 0.7, lanes: 0.35, downtown: 1, plain: 0.5 }, gain: [0.6, 1] },
  train: { gap: [170, 380], mood: { neon: 0.8, lanes: 1, downtown: 0.6, plain: 0.8 }, gain: [0.6, 1] },
  horn: { gap: [400, 800], mood: { neon: 0.3, lanes: 1, downtown: 0.6, plain: 1 }, gain: [0.6, 1] },
  dog: { gap: [80, 200], mood: { neon: 0.08, lanes: 1, downtown: 0, plain: 0.45 }, gain: [0.5, 1], rain: [0, 0.7] },
  doorFar: { gap: [50, 140], mood: { neon: 0.4, lanes: 1, downtown: 0.12, plain: 0.5 }, gain: [0.5, 1] },
  thunder: { gap: [150, 420], mood: { neon: 1, lanes: 1, downtown: 1, plain: 1 }, gain: [0.6, 1], rain: [0.75, 1.01] },
};
const MOODS: Mood[] = ['neon', 'lanes', 'downtown', 'plain'],
  span = (a: number, b: number) => a + (b - a) * Math.random();
export class CitySound {
  private l: Record<'hum' | 'busy' | 'voices' | 'neon' | 'rainOut' | 'rainRoof' | 'rainDrops', Loop>;
  private left: Record<string, number> = {};
  private wait = 0;
  private t = 0;
  private quiet = 12;
  private drip = 2;
  private scene = 6;
  private entered = false;
  constructor(
    private e: Engine,
    bank: Bank,
  ) {
    const C = (n: string, w = true) => new Loop(e, bank, n, 'city', false, w);
    this.l = {
      hum: C('hum'),
      busy: C('busy'),
      voices: C('voices'),
      neon: C('neon', false),
      rainOut: C('rainOut'),
      rainRoof: new Loop(e, bank, 'rainRoof', 'roof', true, true),
      rainDrops: new Loop(e, bank, 'rainDrops', 'roof', true, true),
    };
    // первые события — не сразу: сначала слышны дождь и музыка
    for (const n in FAR) this.left[n] = span(0.35, 0.9) * FAR[n].gap[0];
  }
  update(dt: number, car: CarView, env: Env) {
    this.t += dt;
    this.events(dt, env);
    this.drips(dt, car, env);
    this.stop(dt, car, env);
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.2;
    const { l, t } = this,
      { mood, rain, cover, outside } = env,
      k = (n: keyof typeof BEDS) => MOODS.reduce((s, m) => s + BEDS[n][m] * mood[m], 0),
      // сила медленно плавает: петля в четырнадцать секунд не выдаёт себя
      sway = (a: number, p: number) => 1 + a * (0.6 * Math.sin(t / p) + 0.4 * Math.sin(t / (p * 0.37) + 1.3)),
      hush = 1 - 0.3 * rain;
    l.hum.set(k('hum') * sway(0.16, 23), 1.2, 1);
    l.busy.set(k('busy') * sway(0.3, 17) * hush, 1.2, 0.97);
    l.voices.set(k('voices') * sway(0.45, 13) * (1 - 0.55 * rain) * (0.35 + 0.65 * outside), 1.2, 0.94);
    // дождь: морось — отдельные капли, ливень — сплошной шум; громкость растёт медленнее силы
    const under = 1 - cover,
      wash = clamp((rain - 0.15) / 0.85, 0, 1) ** 0.8,
      drops = clamp(rain * 2.4, 0, 1) * (1 - 0.35 * wash);
    l.rainRoof.set(wash * under * sway(0.12, 19), 0.8, 0.98, 2200 + 3200 * rain);
    l.rainDrops.set(drops * under * sway(0.18, 11), 0.8, 1, 2600 + 2600 * rain);
    l.rainOut.set(clamp(rain * 1.15, 0, 1) ** 0.75 * (0.35 + 0.65 * outside) * (0.6 + 0.4 * under), 0.8, 1);
    const scene = car.stop?.scene;
    l.neon.set(outside > 0.3 && car.mode === 'parked' ? outside * (scene === 'hotel' ? 1 : scene === 'konbini' ? 0.6 : 0.25 * mood.neon) : 0, 0.6, 1);
  }
  /** Одно событие за раз, между любыми двумя — тишина. */
  private events(dt: number, env: Env) {
    this.quiet -= dt;
    for (const n in FAR) {
      const f = FAR[n],
        here = MOODS.reduce((s, m) => s + f.mood[m] * env.mood[m], 0);
      if (f.rain && (env.rain < f.rain[0] || env.rain > f.rain[1])) continue;
      this.left[n] -= dt * here;
      if (this.left[n] > 0 || this.quiet > 0) continue;
      this.left[n] = span(...f.gap);
      const side = (Math.random() < 0.5 ? -1 : 1) * span(0.25, 0.75),
        name = n === 'pass' && env.wet > 0.35 ? 'passWet' : n;
      if (this.e.shot(name, 'city', { gain: span(...f.gain), rate: span(0.94, 1.05), pan: side })) this.quiet = n === 'pass' ? span(7, 14) : span(14, 30);
    }
  }
  /** Стоим: с фонаря и проводов капает на крышу, реже и слышнее, когда дождь кончился. */
  private drips(dt: number, car: CarView, env: Env) {
    if ((this.drip -= dt) > 0) return;
    this.drip = span(0.7, 4.5);
    if (car.speed > 0.5 || env.outside > 0.6 || env.wet < 0.3 || env.rain > 0.6) return;
    this.e.shot('drip', 'roof', { gain: span(0.25, 0.8), rate: span(0.8, 1.15), pan: span(-0.6, 0.6) });
  }
  /** Сцена остановки снаружи: посуда за дверью, двери магазинчика. */
  private stop(dt: number, car: CarView, env: Env) {
    const out = env.outside > 0.6 && car.mode === 'parked';
    if (out !== this.entered) {
      this.entered = out;
      this.scene = span(5, 9);
    }
    if (!out || (this.scene -= dt) > 0) return;
    this.scene = span(18, 48);
    if (car.stop?.scene === 'konbini') this.e.shot('sliding', 'city', { gain: span(0.4, 0.7), pan: 0.2 });
    else if (env.mood.neon + env.mood.lanes > 0.5) this.e.shot('dishes', 'city', { gain: span(0.5, 1), rate: span(0.95, 1.05), pan: span(-0.4, 0.4) });
  }
}
