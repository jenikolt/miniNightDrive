// Простые модели из кода: дальние виды и замены, пока в city.glb нет своих. Метры, низ на y = 0, лицо +z.
import { Sketch, type P3, type Shape } from './lo';
interface Stand {
  shape: Shape;
  at?: Record<string, P3>;
}
const make = (f: (s: Sketch) => Record<string, P3> | void): Stand => {
  const s = new Sketch(),
    at = f(s) ?? undefined;
  return { shape: s.done(), at };
};
/** Фонарь на столбе: высота, вылет кронштейна к +z, размеры головы. */
const post = (h: number, out: number, w: number, t: number, d: number) =>
  make(s => {
    s.box('metalDark', 0, 0, 0, 0.17, h, 0.17, 0.6);
    if (out > 0.1) s.box('metalDark', 0, h - 0.1, out / 2, 0.08, 0.08, out);
    s.box('metalDark', 0, h - 0.06, out, w, t, d, 0.8);
    return { bulb: [0, h - 0.1, out] };
  });
export const LAMPS = {
  lampPost: (h = 7.46, out = 2.2, d = 0.7) => post(h, out, 0.3, 0.16, d),
  /** Ртутный: колпак-тарелка на коротком кронштейне. */
  lampPost1: () => post(6.6, 1.3, 0.62, 0.2, 0.62),
  /** Холодный белый: плоская голова на прямом столбе. */
  lampPost2: () => post(8.6, 0.8, 0.34, 0.08, 1.1),
  lampCobra: () => post(10, 2.6, 0.34, 0.16, 0.85),
  /** Шар на невысоком столбе: набережная, мост, парк. */
  lampGlobe: () =>
    make(s => {
      s.box('metalDark', 0, 0, 0, 0.26, 0.5, 0.26, 0.6);
      s.box('metalDark', 0, 0.5, 0, 0.1, 3.0, 0.1, 0.8);
      s.box('metalDark', 0, 3.5, 0, 0.24, 0.08, 0.24);
      return { bulb: [0, 3.78, 0] };
    }),
} as const;
export const FENCES: Record<string, (lo: boolean) => Stand> = {
  fenceMesh: lo =>
    make(s => {
      s.quad('mesh', [-1, 0.05, 0], [1, 0.05, 0], [1, 1.8, 0], [-1, 1.8, 0]);
      s.box('metalDark', -1, 0, 0, 0.06, 1.85, 0.06);
      s.box('metalDark', 0, 1.78, 0, 2, 0.04, 0.04);
      if (!lo) s.box('metalDark', 0, 0.06, 0, 2, 0.03, 0.03);
    }),
  fenceWall: () =>
    make(s => {
      s.box('concrete', 0, 0, 0, 2, 1.7, 0.12);
      s.box('concrete', 0, 1.7, 0, 2, 0.08, 0.2);
    }),
  hedge: () =>
    make(s => {
      s.box('foliage', 0, 0, 0, 2, 1.1, 0.7, 1);
    }),
  /** Тонкие перила: между прутьями видна вода. */
  railQuay: lo =>
    make(s => {
      s.box('metalDark', -1, 0, 0, 0.07, 1.02, 0.07, 0.8);
      s.box('metalDark', 0, 1.02, 0, 2, 0.05, 0.08);
      if (lo) s.box('metalDark', 0, 0.45, 0, 2, 0.03, 0.03);
      else for (const y of [0.18, 0.46, 0.74]) s.box('metalDark', 0, y, 0, 2, 0.022, 0.022);
    }),
};
export const PLACES = {
  pumpRoof: () =>
    make(s => {
      s.box('metalPaint', 0, 4.5, 0, 9, 0.5, 6);
      s.quad('glowCold', [-4.2, 4.49, -2.7], [4.2, 4.49, -2.7], [4.2, 4.49, 2.7], [-4.2, 4.49, 2.7]);
      for (const x of [-2.6, 2.6]) {
        s.box('metalPaint', x, 0, 0, 0.3, 4.5, 0.3);
        s.box('concrete', x, 0, 0, 1.2, 0.14, 2.6);
        s.box('plasticCity', x, 0.14, 0.8, 0.75, 1.5, 0.5);
        s.quad('glowCold', [x - 0.28, 1.05, 1.06], [x + 0.28, 1.05, 1.06], [x + 0.28, 1.45, 1.06], [x - 0.28, 1.45, 1.06]);
      }
    }),
  pylon: () =>
    make(s => {
      for (const x of [-0.42, 0.42]) s.box('metalDark', x, 0, 0, 0.12, 6.7, 0.12);
      s.box('concrete', 0, 0, 0, 1.5, 0.22, 0.6);
      s.box('metalDark', 0, 6.82, 0, 1.4, 0.08, 0.4);
    }),
  booth: () =>
    make(s => {
      s.box('metalPaint', 0, 0, 0, 1.3, 0.95, 1.3);
      s.box('glowWarm', 0, 0.95, 0, 1.16, 0.95, 1.16);
      for (const x of [-0.6, 0.6]) for (const z of [-0.6, 0.6]) s.box('metalPaint', x, 0.95, z, 0.1, 0.95, 0.1);
      s.box('metalPaint', 0, 1.9, 0, 1.7, 0.18, 1.7);
      s.box('metalDark', 1.1, 0, 0.7, 0.24, 1.0, 0.24);
      s.box('plasticCity', 2.7, 0.92, 0.7, 3.2, 0.08, 0.05);
      return { sign: [0, 2.35, 0.6] };
    }),
  parkGlow: () =>
    make(s => {
      s.box('metalDark', 0, 0, 0, 0.12, 0.72, 0.12);
      s.box('metalDark', 0, 0.9, 0, 0.26, 0.05, 0.26);
      return { bulb: [0, 0.81, 0] };
    }),
  boardLegs: () =>
    make(s => {
      for (const x of [-2.2, 2.2]) s.box('metalDark', x, 0, -0.1, 0.2, 6.4, 0.2);
      s.box('metalDark', 0, 3.4, -0.02, 6.1, 3.1, 0.12);
      return { sign: [0, 4.95, 0.15] };
    }),
} as const;
const lattice = (s: Sketch, h: number, w: number, k: number, n: number) => {
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      const a = 0.16;
      s.quad('metalDark', [i * w - a, 0, j * w], [i * w + a, 0, j * w], [i * w * k + a, h, j * w * k], [i * w * k - a, h, j * w * k]);
      s.quad('metalDark', [i * w, 0, j * w - a], [i * w, 0, j * w + a], [i * w * k, h, j * w * k + a], [i * w * k, h, j * w * k - a]);
    }
  for (let q = 1; q <= n; q++) {
    const y = (h * q) / n,
      r = w * (1 + ((k - 1) * q) / n);
    for (const z of [-r, r]) s.box('metalDark', 0, y - 0.08, z, 2 * r, 0.12, 0.1);
    for (const x of [-r, r]) s.box('metalDark', x, y - 0.08, 0, 0.1, 0.12, 2 * r);
  }
};
export const MARKS = {
  craneYard: () =>
    make(s => {
      for (const x of [-9, 9]) for (const z of [-3, 3]) s.box('metalRust', x, 0, z, 0.7, 20, 0.7, 0.7);
      for (const x of [-9, 9]) s.box('metalRust', x, 19.4, 0, 0.7, 0.8, 7);
      s.box('metalRust', 4, 20, 0, 34, 1.4, 1.6);
      s.box('metalRust', 6, 17.6, 0, 2.4, 2.2, 2.2);
      return { red1: [-13, 21.7, 0], red2: [21, 21.7, 0] };
    }),
  waterTower: () =>
    make(s => {
      lattice(s, 16, 3, 0.75, 4);
      s.turn('metalRust', [[0.4, 14.5], [3.4, 16], [3.4, 20], [0.01, 22]], 12);
      return { red1: [0, 22.3, 0] };
    }),
  radioMast: () =>
    make(s => {
      lattice(s, 42, 1.6, 0.18, 9);
      return { red1: [0, 42.4, 0], red2: [0, 28, 0.9], red3: [0, 14, 1.3] };
    }),
} as const;
