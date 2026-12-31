// Правила: город, водитель, погода. Без three.js, DOM, часов и Math.random: одно зерно и одни команды дают одну поездку.
// Плоскость (x, z), метры, абсолютные координаты. Курс yaw: 0 — в сторону −z, растёт против часовой (как rotation.y в three.js);
// вперёд = (−sin yaw, −cos yaw), вправо = (cos yaw, −sin yaw). Движение правостороннее.

/** Районы. Живые: neon, lanes, downtown, river (вода по сторонам, мосты и набережная), park; plain — запасная «обычная улица», сочетается со всеми. */
export type DistrictId = 'neon' | 'lanes' | 'downtown' | 'plain' | 'rail' | 'river' | 'port' | 'park';
/** Вид улицы: проспект (4 полосы), улица (2 полосы), переулок (2 узкие полосы, провода, почти без тротуара). */
export type StreetKind = 'avenue' | 'street' | 'lane';
/** Погода: ясно, морось, дождь, мокро после дождя, туман. */
export type WeatherId = 'clear' | 'drizzle' | 'rain' | 'wet' | 'fog';
/** Первый этаж дома. */
export type BaseKind = 'shop' | 'konbini' | 'bar' | 'office' | 'lobby' | 'house' | 'garage' | 'hotel' | 'blank';
/** Стиль дома: кирпич с пожарной лестницей, узкий «карандаш» с вывесками, стеклянная башня, бетон, жилой с балконами, плитка. */
export type HouseStyle =
  | 'brick'
  | 'pencil'
  | 'glass'
  | 'concrete'
  | 'flats'
  | 'tile'
  /** Двухэтажный деревянный дом со скатной крышей. */
  | 'wood'
  /** Склад или мастерская: низкая, длинная, почти без окон, профлист. */
  | 'shed'
  /** Многоэтажная стоянка: открытые ярусы, холодные трубки света, пандус. */
  | 'deck'
  /** Длинный жилой корпус с открытыми галереями и рядом одинаковых дверей. */
  | 'slab'
  /** Каменный нью-йоркский дом с уступами к вершине. */
  | 'deco';
/** Застройка квартала. Вокруг дороги должно быть видно небо: плотный ряд — лишь один из видов. */
export type BlockPlan =
  /** Дома стеной, щели до 2 м. */
  | 'row'
  /** Дома порознь: просветы 3–14 м, в них дворы, деревья, заборы, видно дома за ними. */
  | 'loose'
  /** Дома отступили от тротуара 6–25 м, впереди площадь или сквер. */
  | 'court'
  /** Открытая земля: стоянка, заправка, пустырь, стройка; домов 0–3 у дальнего края. */
  | 'lot'
  | 'park'
  /** Вода от набережной до набережной. */
  | 'water';
/** Характер улицы. Держится вдоль линии несколько кварталов, меняется реже района. */
export type StreetMood =
  /** Почти темно: редкие фонари, спящие дома. */
  | 'dark'
  /** Ровный ряд фонарей, вывесок почти нет. */
  | 'quiet'
  /** Деревья вдоль тротуара. */
  | 'trees'
  /** Лавки и бары внизу, вывески умеренно. */
  | 'shops'
  /** Яркая полоса: единственный вид улицы, где вывесок много. */
  | 'strip';
/** Уступ дома: выше этажа from коробка уже на столько метров с каждой стороны (смотрим с улицы). */
export interface Step {
  from: number;
  left: number;
  right: number;
  front: number;
  back: number;
}
/** Открытое место: выпуклый многоугольник на земле, абсолютные координаты, по часовой стрелке при виде сверху. */
export interface Area {
  kind: 'plaza' | 'parking' | 'yard' | 'grass' | 'site' | 'water';
  pts: { x: number; z: number }[];
  seed: number;
}
export type RoofKind = 'flat' | 'tank' | 'aircon' | 'antenna' | 'billboard' | 'pitched';
/** Место для сцены остановки. */
export type SceneId = 'hotel' | 'konbini' | 'street';

/** Перекрёсток сетки: точка и направления двух линий улиц в ней. */
export interface CityNode {
  key: string;
  i: number;
  j: number;
  x: number;
  z: number;
  /** Единичная касательная линии вдоль i (улица a→b при i+1). */
  ix: number;
  iz: number;
  /** Единичная касательная линии вдоль j. */
  jx: number;
  jz: number;
  /** Уровень: 0 земля. 1 — эстакада (итерация 3). */
  level: 0 | 1;
}
/** Отрезок улицы между соседними перекрёстками: кубическая кривая Эрмита от a к b. Формулы — curve.ts. */
export interface Street {
  key: string;
  /** 0 — вдоль i, 1 — вдоль j. */
  axis: 0 | 1;
  a: CityNode;
  b: CityNode;
  kind: StreetKind;
  /** Ширина проезжей части и одного тротуара, м. */
  road: number;
  walk: number;
  /** Полос в каждую сторону. */
  lanes: 1 | 2;
  /** Провода и столбы над головой. */
  wires: boolean;
  mood: StreetMood;
  /** Свет фонарей линии: 0 натриевый янтарный, 1 ртутный зеленоватый, 2 холодный белый. */
  lamp: 0 | 1 | 2;
  /** Улица идёт мостом над водой: перила, под ней вода. */
  bridge: boolean;
  /** Длина по оси, м. */
  len: number;
}
/** Вывеска. text — номер надписи в списке своего вида; выбирает signText() из src/decor/signs.ts (чистые данные, правилам можно). */
export interface SignSpec {
  /** Вертикальная торцом к улице, плоская над входом, большая на крыше, штендер у двери, фонарик. */
  kind: 'blade' | 'fascia' | 'roof' | 'stand' | 'lantern';
  text: number;
  /** Высота середины, м от земли; размер, м. */
  y: number;
  w: number;
  h: number;
  /** Сдвиг вдоль фасада от середины дома, м (+ вправо, если смотреть на фасад с улицы). */
  at: number;
  /** Цвет неона, порядок src/art/palette.json: 0 розовый, 1 красный, 2 янтарный, 3 бирюза, 4 синий, 5 кремовый, 6 лиловый, 7 зелёный. */
  hue: number;
  /** 0 горит ровно, 1 изредка мигает, 2 бежит. */
  blink: 0 | 1 | 2;
}
/** Дом: повёрнутый прямоугольник. Локальная ось +z — к улице: фасад смотрит в сторону (sin yaw, cos yaw). */
export interface House {
  key: string;
  /** Середина основания. */
  x: number;
  z: number;
  yaw: number;
  w: number;
  d: number;
  floors: number;
  /** Высота первого этажа и остальных, м. */
  h0: number;
  hf: number;
  style: HouseStyle;
  base: BaseKind;
  roof: RoofKind;
  /** Оттенок внутри стиля 0..1 и зерно для рисунка окон. */
  tint: number;
  seed: number;
  /** Доля горящих окон 0..1. */
  lit: number;
  stairs: boolean;
  /** Уступы снизу вверх, 0–3. Пусто — простая коробка. */
  steps: Step[];
  signs: SignSpec[];
  /** Дом — место особой остановки. */
  scene: SceneId | null;
}
/** Мелочь на тротуаре. */
export type PropKind =
  | 'lamp'
  | 'pole'
  | 'vending'
  | 'hydrant'
  | 'manhole'
  | 'steam'
  | 'bin'
  | 'crates'
  | 'bike'
  | 'car'
  | 'phone'
  | 'planter'
  | 'mailbox'
  | 'cone'
  | 'bench'
  | 'signal'
  /** Дерево: v 0 голое, 1 круглая крона, 2 хвойное, 3 плакучее у воды. */
  | 'tree'
  /** Секции длиной 2 м вдоль местной x: сетка, бетонный забор, живая изгородь, перила набережной. v — вид 0..3. */
  | 'fence'
  /** Навес заправки 9×6 м с двумя колонками. */
  | 'pump'
  /** Будка стоянки со шлагбаумом. */
  | 'booth'
  /** Низкий парковый светильник. */
  | 'glow'
  /** Рекламный щит на ногах, один на открытое место. */
  | 'board'
  /** Козловой кран, водонапорная башня, радиомачта: ориентир издали. v 0..2. */
  | 'mark';
export interface Prop {
  kind: PropKind;
  x: number;
  z: number;
  yaw: number;
  /** Вариант модели или цвета. */
  v: number;
}
export interface Block {
  key: string;
  i: number;
  j: number;
  /** Номер постройки: после забывания на том же месте другой квартал. */
  gen: number;
  district: DistrictId;
  /** Углы: (i,j), (i+1,j), (i+1,j+1), (i,j+1). */
  nodes: [CityNode, CityNode, CityNode, CityNode];
  /** Улицы вокруг: сторона j, сторона i+1, сторона j+1, сторона i. Общие с соседями — один и тот же объект. */
  streets: [Street, Street, Street, Street];
  plan: BlockPlan;
  /** Открытая земля и вода квартала; под домами и тротуаром её нет. */
  areas: Area[];
  houses: House[];
  props: Prop[];
  seed: number;
}
/** Числа памяти города, м. */
export const MEMORY = { build: 550, forget: 650, seeHi: 400, seeLo: 250 } as const;

export interface CityView {
  blocks: ReadonlyMap<string, Block>;
  streets: ReadonlyMap<string, Street>;
  nodes: ReadonlyMap<string, CityNode>;
  /** Забрать накопленные изменения (сцена зовёт раз в кадр). added отсортированы: сначала ближние по ходу машины. */
  drain(): { added: Block[]; removed: Block[] };
  /** Район в точке; null — там ещё ничего нет. */
  district(x: number, z: number): DistrictId | null;
}

export type Turn = 'left' | 'right' | 'straight' | 'back';
export type DriveMode =
  | 'drive'
  /** Ищет место и паркуется. */
  | 'stopping'
  /** Стоит на ручнике. */
  | 'parked'
  /** Трогается. */
  | 'starting';
/** Что скоро случится: по этому списку руки опережают машину. */
export interface Upcoming {
  kind:
    | 'signal'
    /** dir: −1 налево, 1 направо, 0 выключить. */
    | 'turn'
    /** Пологий изгиб. */
    | 'bend'
    /** Переключение: gear — новая передача. */
    | 'shift'
    /** Остановка у тротуара, трогание. */
    | 'halt'
    | 'go'
    | 'wipers';
  /** Через сколько секунд начнётся; может стать отрицательным, пока действие идёт. */
  in: number;
  /** Сколько длится, с. */
  sec: number;
  dir: -1 | 0 | 1;
  gear?: number;
  /** Наибольший угол руля за действие, радианы (+ влево). */
  steer?: number;
  /** Свой номер у каждого события: одно событие — одно движение руки. */
  id: number;
}
/** Состояние машины. Меняется шагом 1/60; ядро отдаёт сцене сглаженную копию (CarView). */
export interface Drive {
  mode: DriveMode;
  /** Точка на дороге под серединой машины, абсолютные метры. */
  x: number;
  z: number;
  yaw: number;
  /** м/с; ускорение вдоль и поперёк, м/с² (поперечное + влево). */
  speed: number;
  accel: number;
  lateral: number;
  /** Угол руля, радианы, + влево (против часовой для водителя). Перекрёсток ±4..7, изгиб до ±0.6. */
  steer: number;
  /** 0 нейтраль, 1..5. shifting 0..1 — выжато сцепление и рычаг в пути. */
  gear: number;
  shifting: number;
  /** Обороты 0..1 (холостой 0.12). */
  rpm: number;
  brake: number;
  handbrake: boolean;
  signal: -1 | 0 | 1;
  /** Что выбрано на ближайший подходящий перекрёсток; null — едет, как хочет. */
  wish: Turn | null;
  /** Куда машина поедет на ближайшем перекрёстке и сколько до него метров. */
  next: Turn;
  nextIn: number;
  upcoming: Upcoming[];
  /** Пройдено за поездку, м. */
  odo: number;
  street: StreetKind;
  district: DistrictId;
  /** Где стоим: сцена остановки и дом, если он особый. */
  stop: { scene: SceneId; house: House | null; block: string } | null;
}
export interface Weather {
  id: WeatherId;
  /** Плавные величины 0..1: дождь, мокрый асфальт, дымка. */
  rain: number;
  wet: number;
  haze: number;
}
export type Command = { do: 'turn'; to: Turn } | { do: 'stop' } | { do: 'go' };
export interface Sim {
  readonly seed: number;
  city: CityView;
  car: Drive;
  weather: Weather;
  /** Секунды поездки. */
  time: number;
  /** Принимается всегда; ответ видно по car.wish, car.mode и upcoming. */
  command(c: Command): void;
  /** Один шаг 1/60 с. */
  step(): void;
}
export interface SimOptions {
  seed: number;
  /** Съёмка и проверки: удержать один район, одну погоду. */
  district?: DistrictId;
  weather?: WeatherId;
}
export const STEP = 1 / 60;
