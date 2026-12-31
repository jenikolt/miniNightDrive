// Договор между модулями сцены. Меняет только ведущий. Правила поездки — src/sim/schema.ts, музыка — src/music/schema.ts.
import type * as THREE from 'three';
import type { Emitter } from './events';
import type { Lamps } from './lamps';
import type { ViewId } from './layout';
import type { Seen } from './pool';
import type { Block, Command, DistrictId, Drive, Sim, StreetKind, Turn, Upcoming, WeatherId } from '../sim/schema';
import type { Beat, TapeId } from '../music/schema';
export type { Beat, TapeId, ViewId, Block, Command, DistrictId, Drive, Sim, StreetKind, Turn, Upcoming, WeatherId };

/** Модуль сцены. update — каждый кадр: dt секунды, t время сцены. */
export interface Part {
  update?(dt: number, t: number): void;
}
/** Два вида графики. Телефон: 0 простая, 1 обычная. Компьютер: 2 обычная, 3 полная. */
export interface Quality {
  mobile: boolean;
  level: 0 | 1 | 2 | 3;
  /** level 3: тяжёлые приёмы, файлы из assets/{models,textures}/hi. */
  rich: boolean;
  /** Живой множитель тяжёлых приёмов уровня 3: 1 → 0.5 → 0. Снижает ядро, читать каждый кадр; на 0 проход не рисовать вовсе. */
  fx: number;
  /** Видимость, м: 250 на телефоне, 400 на компьютере. Дымка обязана закрывать всё, что дальше. */
  see: number;
}
/** Что видно и слышно вокруг. Плавно ведёт ядро из правил. */
export interface Env {
  /** 0..1: дождь, мокрый асфальт, дымка. */
  rain: number;
  wet: number;
  haze: number;
  /** Машина под крышей 0..1 (тоннель, эстакада): дождь по стеклу стихает. */
  cover: number;
  /** Район под колёсами: доли, в сумме 1. */
  mood: Record<'neon' | 'lanes' | 'downtown' | 'plain', number>;
  /** 0..1: камера снаружи. Больше 0.5 — салон и стёкла не рисуются, в ctx.scene стоит кузов машины; звук города открыт. */
  outside: number;
  /** Насколько мы у воды и в парке, 0..1, плавно. */
  river: number;
  park: number;
  /** На мосту, 0..1, плавно. */
  bridge: number;
}
/** Машина для сцены: состояние правил, сглаженное между шагами, и подвеска поверх. Только чтение. */
export interface CarView extends Omit<Drive, 'upcoming'> {
  upcoming: readonly Upcoming[];
  /** Крен (+ вправо вниз), клевок (+ нос вверх), ход подвески м: уже внутри matrix. Для рук и брелока. */
  roll: number;
  pitch: number;
  heave: number;
  /** Салон → координаты сцены города. */
  matrix: THREE.Matrix4;
  inverse: THREE.Matrix4;
  wipers: boolean;
  /** Фаза щётки: 0 внизу, 1 вверху; идёт туда и обратно. Ведёт аниматор машины. */
  wiper: number;
}
/** Лампа города: фонарь, вывеска, витрина. Из них художник берёт ближайшие и освещает дорогу, дома и салон. */
export interface Lamp {
  /** Координаты сцены (мировые минус origin). */
  pos: THREE.Vector3;
  color: THREE.Color;
  /** Яркость 0..~3 и дальность, м. power 0 — место свободно. */
  power: number;
  range: number;
  /** Половина ширины и высоты светящегося прямоугольника, м, и его нормаль: для отсветов на мокром. 0 — точка. */
  hw: number;
  hh: number;
  nx: number;
  nz: number;
}
export const LAMPS = 1024;
/** Слой города: дома, дорога, вывески, мелочь. Мир зовёт build по очереди, не больше 2 мс за кадр. */
export interface BlockLayer {
  /** Поставить всё своё для квартала. Генератор отдаёт управление (yield) не реже чем через ~0.3 мс работы. */
  build(b: Block): Generator<void, void, void>;
  /** Убрать всё своё; может прийти раньше, чем build закончился. */
  drop(key: string): void;
  /** Видимые кварталы сменились (расстояния — до ближнего края). */
  show(seen: readonly Seen[]): void;
  shift(dx: number, dz: number): void;
}
export interface World {
  /** Постоянный запас LAMPS штук; занятые — в любых местах. */
  lamps: Lamps;
  /** Слои регистрируются при создании модулей, до первого flush. */
  layers: BlockLayer[];
  /** Кварталов в очереди стройки; самый близкий недостроенный, м (Infinity — всё построено). */
  pending: number;
  nearestPending: number;
  /** Сколько раз что-либо появилось или исчезло ближе видимости. Должно оставаться 0. */
  pops: number;
  /** Достроить всё сразу: старт, съёмка. */
  flush(): void;
  /** Сцена остановки: точка и направление камеры снаружи, координаты сцены. */
  stopView(): { eye: THREE.Vector3; at: THREE.Vector3; fov: number };
}
export type MatName =
  // салон
  | 'dash' // мягкий пластик панели, тёмный
  | 'dashHard' // жёсткий гладкий пластик, кнопки, рычажки
  | 'dashTrim' // алюминиевая или деревянная полоска
  | 'rimLeather' // обод руля, чехол рычага
  | 'chrome'
  | 'fabricSeat'
  | 'headliner'
  | 'carpet'
  | 'rubber'
  | 'dialFace' // текстура циферблатов, светится
  | 'dialNeedle' // светится
  | 'stereoFace'
  | 'stereoGlow' // шкала и окошко кассеты, светится
  | 'lampGreen' // стрелки поворотника на приборах: яркость ставит аниматор через clone()
  | 'lampRed'
  | 'cassette'
  | 'mirrorGlass'
  | 'carGlass'
  | 'carPaint' // капот, рамы дверей снаружи
  | 'paperTag'
  // водитель
  | 'skin'
  | 'nail'
  | 'sleeve'
  | 'cuff'
  | 'denim' // джинсы водителя
  | 'watchCase'
  | 'watchFace'
  | 'watchStrap'
  // город: дорога, фасады, вывески — свои шейдеры художника
  | 'road'
  | 'walk'
  | 'curb'
  | 'facade'
  | 'facadeGlass'
  | 'shopfront'
  | 'roofTop'
  | 'sign'
  | 'signFrame'
  | 'metalDark'
  | 'metalPaint'
  | 'metalRust'
  | 'concrete'
  | 'brick'
  | 'plasticCity'
  | 'wire'
  | 'glowWarm'
  | 'glowCold'
  | 'glowRed'
  | 'vendingFace' // UV 0..1 на лицо автомата; раскладка — docs/MODELS-CITY.md
  | 'glassCity' // прозрачное стекло города без атрибутов экземпляра: будка, магазинчик, козырёк
  | 'foliage'
  | 'cloth'
  // открытые места
  | 'water' // плоскость воды: чёрная, рябь, дрожащие отсветы огней берега
  | 'grass'
  | 'ground' // земля двора, стоянки, пустыря: асфальт без разметки, лужи
  | 'bark'
  | 'mesh'; // сетка забора: непрозрачные прутья через alphaTest
export interface Mats {
  /** Общий материал. Не изменять; нужна особая версия — clone(), освещение и дымка в клоне сохраняются. */
  get(name: MatName): THREE.Material;
}
export interface Assets {
  /** Копия модели Blender (геометрия общая, материалы библиотечные). Нет модели — коробка и предупреждение. */
  model(name: string): THREE.Group;
  has(name: string): boolean;
  /** Текстура assets/textures/<имя> без расширения, или null. */
  texture(name: string): THREE.Texture | null;
  /** Адрес файла для fetch (в автономной сборке — data:). path от корня assets, например 'audio/rain.mp3'. */
  url(path: string): string;
}
/** Просьбы игрока и заботы, которые выполняет рука. Повороты, передачи, ручник она берёт сама из car.upcoming. */
export type Chore = 'volume' | 'tape' | 'wipers' | 'handbrake' | 'key';
/** Занятия рук в покое. */
export type IdleId =
  | 'tap' // пальцем по ободу в такт
  | 'stretch' // размять пальцы
  | 'stroke' // большим пальцем по ободу
  | 'regrip' // переложить хват
  | 'rest' // правая на рычаге, левая снизу руля
  | 'elbow' // локоть на дверь
  | 'mirror' // поправить зеркало
  | 'wipe' // протереть стекло
  | 'watch' // взглянуть на часы
  | 'knee'; // рука на колено (стоим)
export interface Hands {
  /** Попросить руку. Обещание выполняется в миг касания предмета (щелчок, звук), а не в конце движения. Занята важным — сделает после. */
  ask(c: Chore): Promise<void>;
  /** Съёмка и проверки: начать занятие сейчас. */
  idle(id: IdleId): void;
  /** Что делает сейчас каждая рука, для проверок. onWheel — пальцы на ободе. */
  state(): { left: string; right: string; leftOnWheel: boolean; rightOnWheel: boolean };
  /** Точка внимания для лёгкого поворота головы, координаты салона; null — дорога. */
  attention(): { at: THREE.Vector3; k: number } | null;
}
export type SoundName =
  // салон: звучат в миг касания, зовёт аниматор
  | 'signalOn'
  | 'signalOff'
  | 'signalTick'
  | 'signalTock'
  | 'shiftOut'
  | 'shiftIn'
  | 'handbrakeUp'
  | 'handbrakeDown'
  | 'keyOff'
  | 'keyOn' // со стартёром, около 2 с
  | 'wiperLever'
  | 'knob'
  | 'cassetteOut'
  | 'cassetteIn'
  | 'wheelRub' // ладонь по ободу
  | 'cloth' // рукав
  | 'glassWipe'
  | 'mirrorMove'
  | 'tapRim' // палец по ободу
  // двери и улица: зовёт игра
  | 'doorOpen'
  | 'doorClose'
  | 'steps' // готовая фраза из четырёх шагов, около 2 с
  // интерфейс
  | 'click'
  | 'tapeStart'; // звук играет сам в next() и tape()
export type Bus = 'all' | 'music' | 'city';
export interface AudioApi {
  /** По первому касанию: iOS. */
  unlock(): void;
  setVolume(kind: Bus, v: number): void;
  /** pos — координаты салона. */
  play(n: SoundName, o?: { pos?: readonly [number, number, number]; gain?: number; rate?: number }): void;
  /** Место в песне; playing=false — тишина. */
  beat(): Beat;
  /** Следующая песня; сменить кассету; тишина с дождём. */
  next(): void;
  tape(t: TapeId | null): void;
}
export type FilmId = 'vhs' | 'film' | 'clean';
export interface Settings {
  film: FilmId;
  /** Сила плёнки 0..1. */
  filmK: number;
  /** Меньше вспышек: срывов строк и мигания вывесок нет. */
  calm: boolean;
  /** Меньше качки: крен, клевок и наклон головы почти убраны. */
  steady: boolean;
  volume: number;
  music: number;
  city: number;
  tape: TapeId | null;
  gfx: 0 | 1 | 2 | 3 | null;
}
export interface UI {
  toast(text: string, ms?: number): void;
  readonly panelOpen: boolean;
  readonly started: boolean;
}
export interface Events {
  /** Мир сдвинулся: все координаты сцены уменьшились на (dx, dz). Пересчитать своё до следующего кадра. */
  shift: { dx: number; dz: number };
  command: Command;
  settings: Settings;
  /** Вышли из машины или вернулись. */
  outside: { on: boolean };
  /** Новая песня. */
  song: { title: string; tape: TapeId };
}
export interface Ctx {
  /** Город. Координаты сцены = абсолютные − origin, y вверх. */
  scene: THREE.Scene;
  /** Салон, руки, стёкла. Координаты машины (layout.ts). Рисуется вторым проходом поверх города. */
  cabin: THREE.Scene;
  /** Камера города и та же камера в координатах салона: угол обзора общий, ближняя плоскость разная. */
  camera: THREE.PerspectiveCamera;
  eye: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  /** Начало координат сцены, абсолютные метры. Сдвигается примерно раз в километр (событие shift). */
  origin: { x: number; z: number };
  sim: Sim;
  car: CarView;
  env: Env;
  quality: Quality;
  settings: Settings;
  mats: Mats;
  assets: Assets;
  world: World;
  hands: Hands;
  audio: AudioApi;
  ui: UI;
  events: Emitter<Events>;
  save: { get<T>(k: string, d: T): T; set(k: string, v: unknown): void };
  qa: boolean;
}
