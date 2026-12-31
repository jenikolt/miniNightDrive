// Откуда взяты записи. Все — CC0 1.0; лицензия каждой указана в сведениях о клипе (см. assets/audio/SOURCES.md).
// Исходники лежат в qa/tmp/audio и в репозиторий не входят; node tools/audio.mjs --fetch скачает всё, кроме архивов Kenney.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../bundle.mjs';
import { decode } from './dsp.mjs';
const DIR = path.join(ROOT, 'qa/tmp/audio');
/** Freesound, клипы датасета FSD50K: [номер, часть датасета, автор, название]. */
const FS = {
  blink: [377286, 'dev', "13GPanska_Sekera_Krystof", "blinkr1.wav"],
  brake1: [126043, 'eval', "mhtaylor67", "Hand Brake"],
  brake2: [200974, 'dev', "NHumphrey", "Handbrake On.wav"],
  brake3: [173007, 'dev', "ninebilly", "Handbrake.wav"],
  brake4: [250008, 'dev', "hintringer", "car hand brake slow and fast"],
  shiftA: [344574, 'eval', "kmyers1316", "Car_Starting_GearShift.wav"],
  shiftB: [344567, 'eval', "kmyers1316", "Car_BackingUp_Gear_Shifting .wav"],
  keys: [50912, 'dev', "RutgerMuller", "Car Keys Tinkling.wav"],
  volvo: [123022, 'dev', "j1987", "carstart.wav"],
  keysB: [50899, 'dev', "RutgerMuller", "Car Keys Electrical Window Opening Switches.wav"],
  lock: [415296, 'eval', "Yin_Yang_Jake007", "Car Door Lock.mp3"],
  stopwatch: [353108, 'eval', "Kinoton", "Analog Stopwatch Winding"],
  belt: [379037, 'dev', "13FPanska_Stewart_Gerron", "Odepnuti pasu v aute.wav"],
  rollei: [404845, 'dev', "hmilleo", "Rolleiflex 02a.wav"],
  focal: [151791, 'dev', "JamesMontour", "Focal TLR 35mm Camera - Film Advancer (WAV)"],
  sun600: [345906, 'eval', "satanicupsman", "Polaroid Taking Picture"],
  flash: [337230, 'dev', "Anthousai", "vivitar 2800d flash - moving parts.wav"],
  rewind: [14117, 'dev', "adcbicycle", "30.wav"],
  shoe: [127555, 'dev', "romulofs", "Leather.wav"],
  hands: [94775, 'eval', "автор без псевдонима", "Hands Wiping.wav"],
  coat: [97171, 'dev', "Ryding", "Vårjacka.wav"],
  coat2: [97167, 'dev', "Ryding", "Skinnjacka.wav"],
  parka: [208689, 'dev', "Ownederd", "jacket zipping and rustling"],
  bunda: [381656, 'dev', "13FPanska_Prochazkova_Lucie", "oblékání a svlékání bundy - dressing and undressing jackets.wav"],
  slide: [14186, 'dev', "adcbicycle", "38.wav"],
  leg: [276554, 'dev', "GageThornton43", "Tapping.wav"],
  finger: [204605, 'eval', "pikachu09", "Finger Tap"],
  deck: [91986, 'dev', "blaukreuz", "0101 DVW500_int_idle.wav"],
  doorIn: [349846, 'eval', "simonjeffery13", "Car door open & close from inside"],
  doorShut: [260861, 'eval', "arightwizard", "Car door open shut.wav"],
  doorBang: [170575, 'dev', "agnelowayne", "Car Door Opening and Closing"],
  handle: [50697, 'dev', "RutgerMuller", "Car Door Handle.wav"],
  concrete: [431902, 'dev', "callumgrgbrrgbrvb", "Footsteps on concrete"],
  pavement: [219673, 'eval', "harrietniamh", "Footsteps on Concrete.mp3"],
  sidewalk: [272380, 'eval', "danhelbling", "Footsteps On Sidewalk.wav"],
  wetwalk: [404472, 'dev', "Ethanred1", "walking on wet road.wav"],
  rainCabin: [369492, 'dev', "blewis20", "Rain from Inside a Car"],
  rainRoof: [420469, 'dev', "glitterglass", "Rain.wav"],
  rainOn: [73260, 'eval', "jakobhandersen", "Rain on car roof.wav"],
  rainPane: [243774, 'dev', "bastipictures", "rain against window"],
  rainFar: [134957, 'dev', "jjastr1", "rainurban.WAV"],
  drops: [395415, 'dev', "mosvane", "heavy raindrops.wav"],
  wetRoad1: [396488, 'eval', "macdaddyno1", "Cars driving on a wet road (3).MP3"],
  wetRoad2: [396489, 'eval', "macdaddyno1", "Cars driving on a wet road (2).MP3"],
  drive1: [362939, 'dev', "AlexanderChe", "Chevrolet_Lacetti_1.4_driving_161018_0280.wav"],
  drive2: [369245, 'dev', "gabirel", "Driving.WAV"],
  idle: [369053, 'dev', "AndrewAlexander", "car_idle_loop.wav"],
  rev: [152661, 'dev', "alexftw123", "Car Acceleration Inside Car.wav"],
  wiper: [349188, 'dev', "weaveofk", "Car Windshield Wipers"],
  manhattan: [212146, 'dev', "blaukreuz", "120307_ManhattanWide01.wav"],
  cityCars: [344573, 'eval', "kmyers1316", "City_Ambience_Cars_Night.wav"],
  cars: [429397, 'eval', "jacklmurr27", "Ambient Street Noise Cars Passing"],
  times: [212194, 'dev', "blaukreuz", "120308_TimesSquareOp02.wav"],
  wail: [93110, 'dev', "Tgruber", "city_street_distant_siren.wav"],
  riverside: [378258, 'eval', "13GPanska_Kubinova_Karolina", "riverside traffic ambient noise.wav"],
  crossing: [341556, 'eval', "dggrunzweig", "Busy Intersection.wav"],
  murmur: [260122, 'dev', "SpliceSound", "Indoor adult murmur, medium group.wav"],
  couple: [260121, 'dev', "SpliceSound", "Indoor adult murmur, small group.wav"],
  diner: [174229, 'eval', "cognito perceptu", "restaurant.wav"],
  kitchen: [414297, 'eval', "gusgus26", "Asian Restaurant. wav"],
  horn: [434714, 'dev', "goinon", "distant_train.wav"],
  train1: [398683, 'dev', "Dominik_W", "Tram going over a bridge (recorded from below)"],
  train2: [396983, 'eval', "macdaddyno1", "Train passing on the bridge overhead.MP3"],
  bark: [411664, 'eval', "felix.blume", "Dog barking in the street (Chile)"],
  pass1: [275164, 'dev', "robotjay", "Car Passing Suburb"],
  pass2: [371201, 'dev', "jonasschoen", "Vorbeifahrendes Auto links nach rechts"],
  pass3: [371200, 'dev', "jonasschoen", "Vorbeifahrendes Auto von rechts nach links"],
  pass4: [258002, 'dev', "DallasBass", "Car drives by"],
  pass5: [336205, 'dev', "Anthousai", "Vehicle Drive-By.wav"],
  rainPaneB: [398741, 'dev', "Anthousai", "rain - outside window.wav"],
  thunder: [399326, 'dev', "Anthousai", "thunder - thunder roll 02.wav"],
  roll: [360297, 'dev', "ivolipa", "Thunder_in_the_distance.wav"],
  waterA: [186746, 'dev', "rombart", "Splash-eau-goudron3.wav"],
  waterB: [186747, 'dev', "rombart", "Splash-eau-goudron2.wav"],
  waterC: [186748, 'dev', "rombart", "Splash-eau-goudron1.wav"],
  rainPuddle: [202898, 'dev', "jongrubbs", "EXT_RainInPuddle.wav"],
  slabs: [84909, 'eval', "cognito perceptu", "cars over segmented roadway.wav"],
  woods: [328995, 'dev', "davenatale", "Rain in Discovery Park Seattle WA USA Nov 2015.ogg"],
};
/** Эффекты старых киностудий из собрания USC (CC0 на странице каждого набора): [набор на archive.org, файл]. */
const USC = {
  wetRoadA: ['GOLD_TAPE_13_13.1_Cars', 'G13.1-30-Car on Wet Road.wav'],
  splosh: ['GOLD_TAPE_53_54_Water', 'G54-01-Water Splash and Splosh.wav'],
  slosh: ['GOLD_TAPE_53_54_Water', 'G54-05-Varied Slosh.wav'],
  pierLap: ['GOLD_TAPE_53_54_Water', 'G54-04-Pier Lap.wav'],
  bathHeavy: ['Red_Library_Water_2', 'R27-12-Heavy Splashing in Water.wav'],
};
const KENNEY = {
  impact: ['impact-sounds', 'Impact Sounds'],
  rpg: ['rpg-audio', 'RPG Audio'],
  ui: ['ui-audio', 'UI Audio'],
  iface: ['interface-sounds', 'Interface Sounds'],
};
/** Всё о записи: файл, адрес, подпись. */
export function about(name) {
  if (FS[name]) {
    const [id, part, author, title] = FS[name];
    return {
      file: `clips/${id}.wav`,
      get: `https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/${part}/${id}.wav`,
      title,
      author,
      page: `https://freesound.org/s/${id}/`,
    };
  }
  if (USC[name]) {
    const [set, f] = USC[name],
      page = `https://archive.org/details/${set}`;
    return { file: `usc/${name}.wav`, get: `https://archive.org/download/${set}/${encodeURIComponent(f)}`, title: f.slice(0, -4), author: 'собрание USC, ' + set.replaceAll('_', ' '), page };
  }
  const [set, f] = name.split('/'),
    [dir, title] = KENNEY[set] ?? [];
  if (!dir) throw new Error(`нет такой записи: ${name}`);
  return { file: `k/kenney-${dir}/Audio/${f}.ogg`, title: f, author: `Kenney, ${title}`, page: `https://kenney.nl/assets/${dir}` };
}
const cache = new Map();
/** Кто брал записи: собирает список источников каждого звука. */
export const used = new Set();
export function read(name) {
  used.add(name);
  if (!cache.has(name)) cache.set(name, decode(path.join(DIR, about(name).file)));
  return cache.get(name);
}
export async function fetchAll() {
  for (const n of [...Object.keys(FS), ...Object.keys(USC)]) {
    const { file, get } = about(n),
      to = path.join(DIR, file);
    if (existsSync(to)) continue;
    const res = await fetch(get);
    if (!res.ok) throw new Error(`${res.status} ${get}`);
    mkdirSync(path.dirname(to), { recursive: true });
    writeFileSync(to, Buffer.from(await res.arrayBuffer()));
    console.log('скачано', file);
  }
  for (const [dir] of Object.values(KENNEY))
    if (!existsSync(path.join(DIR, `k/kenney-${dir}/Audio`)))
      console.log(`вручную: https://kenney.nl/assets/${dir} → Download, распаковать в ${DIR}/k/kenney-${dir}`);
}
