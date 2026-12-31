# Откуда звуки

Файл пишет `node tools/audio.mjs`. Все записи ниже — [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/deed.ru), общественное достояние: авторов называть не обязательно, мы называем из благодарности. Ноты и запись музыки описаны отдельно, в `SOURCES-MUSIC.md`.

Где проверена лицензия:

- **Freesound** — клипы взяты из датасета [FSD50K](https://zenodo.org/records/4060432): в его `dev_clips_info_FSD50K.json` и `eval_clips_info_FSD50K.json` у каждого клипа указана своя лицензия, у всех здешних — `creativecommons.org/publicdomain/zero/1.0`. Файлы скачаны с зеркала датасета на [Hugging Face](https://huggingface.co/datasets/Fhrozen/FSD50k).
- **Собрание USC** — эффекты старых киностудий из архива школы кино Университета Южной Калифорнии, выложенные на archive.org; у каждого набора на его странице стоит CC0 1.0.
- **Kenney** — License.txt (CC0) внутри архивов [Impact Sounds](https://kenney.nl/assets/impact-sounds), [RPG Audio](https://kenney.nl/assets/rpg-audio), [UI Audio](https://kenney.nl/assets/ui-audio).

Что сделано со всеми: вырезка, подстройка высоты, фильтры, огибающая, сведение слоёв, выравнивание громкости, MP3. Точный рецепт каждого звука — `tools/audio/recipes*.mjs`.

## Звук игры → записи

| Звук | Что это | Из чего |
|---|---|---|
| `click` | нажатие в интерфейсе | [switch15](https://kenney.nl/assets/ui-audio), [impactSoft_medium_000](https://kenney.nl/assets/impact-sounds), [impactSoft_medium_001](https://kenney.nl/assets/impact-sounds), [impactSoft_medium_002](https://kenney.nl/assets/impact-sounds) |
| `signalOn` | рычажок поворотника | [switch18](https://kenney.nl/assets/ui-audio), [impactSoft_medium_000](https://kenney.nl/assets/impact-sounds), [handleSmallLeather](https://kenney.nl/assets/rpg-audio), [switch27](https://kenney.nl/assets/ui-audio), [impactSoft_medium_001](https://kenney.nl/assets/impact-sounds), [handleSmallLeather2](https://kenney.nl/assets/rpg-audio), [switch36](https://kenney.nl/assets/ui-audio), [impactSoft_medium_002](https://kenney.nl/assets/impact-sounds) |
| `signalOff` | поворотник вернулся | [blinkr1.wav](https://freesound.org/s/377286/), [switch21](https://kenney.nl/assets/ui-audio), [impactSoft_medium_001](https://kenney.nl/assets/impact-sounds), [switch24](https://kenney.nl/assets/ui-audio), [impactSoft_medium_002](https://kenney.nl/assets/impact-sounds), [switch30](https://kenney.nl/assets/ui-audio), [impactSoft_medium_003](https://kenney.nl/assets/impact-sounds) |
| `signalTick` | реле, включение | [blinkr1.wav](https://freesound.org/s/377286/), [switch27](https://kenney.nl/assets/ui-audio) |
| `signalTock` | реле, отпускание | [blinkr1.wav](https://freesound.org/s/377286/), [switch27](https://kenney.nl/assets/ui-audio) |
| `shiftOut` | рычаг из передачи | [handleSmallLeather](https://kenney.nl/assets/rpg-audio), [Car_Starting_GearShift.wav](https://freesound.org/s/344574/), [switch15](https://kenney.nl/assets/ui-audio), [impactSoft_medium_000](https://kenney.nl/assets/impact-sounds), [handleSmallLeather2](https://kenney.nl/assets/rpg-audio), [switch24](https://kenney.nl/assets/ui-audio), [impactSoft_medium_001](https://kenney.nl/assets/impact-sounds), [switch33](https://kenney.nl/assets/ui-audio), [impactSoft_medium_002](https://kenney.nl/assets/impact-sounds), [switch21](https://kenney.nl/assets/ui-audio), [impactSoft_medium_003](https://kenney.nl/assets/impact-sounds) |
| `shiftIn` | рычаг в передачу | [Car_BackingUp_Gear_Shifting .wav](https://freesound.org/s/344567/), [Hand Brake](https://freesound.org/s/126043/), [switch18](https://kenney.nl/assets/ui-audio), [impactSoft_heavy_000](https://kenney.nl/assets/impact-sounds), [switch30](https://kenney.nl/assets/ui-audio), [impactSoft_heavy_001](https://kenney.nl/assets/impact-sounds), [switch36](https://kenney.nl/assets/ui-audio), [impactSoft_heavy_002](https://kenney.nl/assets/impact-sounds), [switch24](https://kenney.nl/assets/ui-audio), [impactSoft_heavy_003](https://kenney.nl/assets/impact-sounds), [switch15](https://kenney.nl/assets/ui-audio), [impactSoft_heavy_004](https://kenney.nl/assets/impact-sounds) |
| `handbrakeUp` | ручник затянут | [Handbrake.wav](https://freesound.org/s/173007/), [handleSmallLeather](https://kenney.nl/assets/rpg-audio), [impactSoft_heavy_000](https://kenney.nl/assets/impact-sounds), [Handbrake On.wav](https://freesound.org/s/200974/), [handleSmallLeather2](https://kenney.nl/assets/rpg-audio), [impactSoft_heavy_001](https://kenney.nl/assets/impact-sounds), [car hand brake slow and fast](https://freesound.org/s/250008/), [impactSoft_heavy_002](https://kenney.nl/assets/impact-sounds) |
| `handbrakeDown` | ручник отпущен | [switch21](https://kenney.nl/assets/ui-audio), [car hand brake slow and fast](https://freesound.org/s/250008/), [impactSoft_heavy_000](https://kenney.nl/assets/impact-sounds), [handleSmallLeather2](https://kenney.nl/assets/rpg-audio), [switch33](https://kenney.nl/assets/ui-audio), [impactSoft_heavy_001](https://kenney.nl/assets/impact-sounds), [handleSmallLeather](https://kenney.nl/assets/rpg-audio), [switch24](https://kenney.nl/assets/ui-audio), [impactSoft_heavy_002](https://kenney.nl/assets/impact-sounds) |
| `keyOff` | ключ: мотор выключен | [carstart.wav](https://freesound.org/s/123022/), [impactSoft_medium_000](https://kenney.nl/assets/impact-sounds), [Car Keys Tinkling.wav](https://freesound.org/s/50912/), [impactSoft_medium_001](https://kenney.nl/assets/impact-sounds) |
| `keyOn` | ключ, стартёр | [Car Keys Tinkling.wav](https://freesound.org/s/50912/), [carstart.wav](https://freesound.org/s/123022/) |
| `wiperLever` | рычажок дворников | [switch24](https://kenney.nl/assets/ui-audio), [impactSoft_medium_002](https://kenney.nl/assets/impact-sounds), [handleSmallLeather](https://kenney.nl/assets/rpg-audio), [switch33](https://kenney.nl/assets/ui-audio), [impactSoft_medium_003](https://kenney.nl/assets/impact-sounds), [handleSmallLeather2](https://kenney.nl/assets/rpg-audio), [switch18](https://kenney.nl/assets/ui-audio), [impactSoft_medium_004](https://kenney.nl/assets/impact-sounds) |
| `knob` | ручка магнитолы | [handleSmallLeather](https://kenney.nl/assets/rpg-audio), [Analog Stopwatch Winding](https://freesound.org/s/353108/), [switch15](https://kenney.nl/assets/ui-audio), [handleSmallLeather2](https://kenney.nl/assets/rpg-audio) |
| `cassetteOut` | кассета выехала | [switch30](https://kenney.nl/assets/ui-audio), [impactSoft_medium_000](https://kenney.nl/assets/impact-sounds), [Polaroid Taking Picture](https://freesound.org/s/345906/), [Car Door Lock.mp3](https://freesound.org/s/415296/), [switch24](https://kenney.nl/assets/ui-audio), [switch36](https://kenney.nl/assets/ui-audio), [impactSoft_medium_001](https://kenney.nl/assets/impact-sounds), [switch18](https://kenney.nl/assets/ui-audio), [impactSoft_medium_002](https://kenney.nl/assets/impact-sounds) |
| `cassetteIn` | кассета встала | [Car Door Lock.mp3](https://freesound.org/s/415296/), [handleSmallLeather](https://kenney.nl/assets/rpg-audio), [switch15](https://kenney.nl/assets/ui-audio), [impactSoft_heavy_000](https://kenney.nl/assets/impact-sounds), [Analog Stopwatch Winding](https://freesound.org/s/353108/), [handleSmallLeather2](https://kenney.nl/assets/rpg-audio), [switch24](https://kenney.nl/assets/ui-audio), [impactSoft_heavy_001](https://kenney.nl/assets/impact-sounds), [switch21](https://kenney.nl/assets/ui-audio), [impactSoft_heavy_002](https://kenney.nl/assets/impact-sounds) |
| `tapeStart` | лента пошла | [switch33](https://kenney.nl/assets/ui-audio), [impactSoft_medium_001](https://kenney.nl/assets/impact-sounds), [0101 DVW500_int_idle.wav](https://freesound.org/s/91986/), [switch27](https://kenney.nl/assets/ui-audio), [impactSoft_medium_002](https://kenney.nl/assets/impact-sounds) |
| `wheelRub` | ладонь по ободу | [Leather.wav](https://freesound.org/s/127555/), [Vårjacka.wav](https://freesound.org/s/97171/), [handleSmallLeather](https://kenney.nl/assets/rpg-audio), [oblékání a svlékání bundy - dressing and undressing jackets.wav](https://freesound.org/s/381656/), [handleSmallLeather2](https://kenney.nl/assets/rpg-audio), [cloth3](https://kenney.nl/assets/rpg-audio) |
| `cloth` | рукав | [Vårjacka.wav](https://freesound.org/s/97171/), [oblékání a svlékání bundy - dressing and undressing jackets.wav](https://freesound.org/s/381656/), [cloth3](https://kenney.nl/assets/rpg-audio) |
| `glassWipe` | рукавом по стеклу | [Vårjacka.wav](https://freesound.org/s/97171/), [Leather.wav](https://freesound.org/s/127555/), [oblékání a svlékání bundy - dressing and undressing jackets.wav](https://freesound.org/s/381656/), [cloth3](https://kenney.nl/assets/rpg-audio) |
| `mirrorMove` | зеркало поправлено | [handleSmallLeather](https://kenney.nl/assets/rpg-audio), [Car Door Lock.mp3](https://freesound.org/s/415296/), [switch21](https://kenney.nl/assets/ui-audio), [handleSmallLeather2](https://kenney.nl/assets/rpg-audio) |
| `tapRim` | палец по ободу | [Tapping.wav](https://freesound.org/s/276554/), [impactSoft_medium_000](https://kenney.nl/assets/impact-sounds), [Finger Tap](https://freesound.org/s/204605/), [impactSoft_medium_001](https://kenney.nl/assets/impact-sounds), [impactSoft_medium_002](https://kenney.nl/assets/impact-sounds), [impactSoft_medium_003](https://kenney.nl/assets/impact-sounds), [impactSoft_medium_004](https://kenney.nl/assets/impact-sounds) |
| `doorOpen` | дверь открылась | [Car door open & close from inside](https://freesound.org/s/349846/), [Car Door Handle.wav](https://freesound.org/s/50697/), [Car door open shut.wav](https://freesound.org/s/260861/) |
| `doorClose` | дверь закрылась | [Car door open & close from inside](https://freesound.org/s/349846/), [Car door open shut.wav](https://freesound.org/s/260861/) |
| `steps` | четыре шага по мокрому | [Footsteps on concrete](https://freesound.org/s/431902/), [walking on wet road.wav](https://freesound.org/s/404472/) |
| `engLow` | мотор на малых, петля | [car_idle_loop.wav](https://freesound.org/s/369053/) |
| `engMid` | мотор на средних, петля | [Car Acceleration Inside Car.wav](https://freesound.org/s/152661/) |
| `engHigh` | мотор на высоких, петля | [Car Acceleration Inside Car.wav](https://freesound.org/s/152661/) |
| `cabin` | воздух салона, петля | [Chevrolet_Lacetti_1.4_driving_161018_0280.wav](https://freesound.org/s/362939/) |
| `wipeUp` | щётка вверх | [Car Windshield Wipers](https://freesound.org/s/349188/) |
| `wipeDown` | щётка вниз | [Car Windshield Wipers](https://freesound.org/s/349188/) |
| `bump` | стык дороги | [impactSoft_heavy_000](https://kenney.nl/assets/impact-sounds), [Car Door Opening and Closing](https://freesound.org/s/170575/), [impactSoft_heavy_001](https://kenney.nl/assets/impact-sounds), [impactSoft_heavy_002](https://kenney.nl/assets/impact-sounds), [impactSoft_heavy_003](https://kenney.nl/assets/impact-sounds) |
| `drip` | капля по крыше | [Rain from Inside a Car](https://freesound.org/s/369492/) |
| `tyreDry` | шины по сухому, петля | [Driving.WAV](https://freesound.org/s/369245/) |
| `tyreWet` | мокрое шипение шин, петля | [Cars driving on a wet road (3).MP3](https://freesound.org/s/396488/), [Cars driving on a wet road (2).MP3](https://freesound.org/s/396489/), [G54-05-Varied Slosh](https://archive.org/details/GOLD_TAPE_53_54_Water) |
| `tyreFilm` | тонкая плёнка воды под шинами, петля | [G54-01-Water Splash and Splosh](https://archive.org/details/GOLD_TAPE_53_54_Water), [EXT_RainInPuddle.wav](https://freesound.org/s/202898/), [Cars driving on a wet road (2).MP3](https://freesound.org/s/396489/) |
| `tyreSpray` | брызги в арках, петля | [G13.1-30-Car on Wet Road](https://archive.org/details/GOLD_TAPE_13_13.1_Cars), [G54-05-Varied Slosh](https://archive.org/details/GOLD_TAPE_53_54_Water), [R27-12-Heavy Splashing in Water](https://archive.org/details/Red_Library_Water_2) |
| `puddle` | въезд в лужу | [R27-12-Heavy Splashing in Water](https://archive.org/details/Red_Library_Water_2), [Splash-eau-goudron3.wav](https://freesound.org/s/186746/), [Splash-eau-goudron2.wav](https://freesound.org/s/186747/), [G54-01-Water Splash and Splosh](https://archive.org/details/GOLD_TAPE_53_54_Water), [Splash-eau-goudron1.wav](https://freesound.org/s/186748/), [G13.1-30-Car on Wet Road](https://archive.org/details/GOLD_TAPE_13_13.1_Cars) |
| `arch` | вода бьёт по днищу | [R27-12-Heavy Splashing in Water](https://archive.org/details/Red_Library_Water_2), [impactSoft_heavy_000](https://kenney.nl/assets/impact-sounds), [G54-01-Water Splash and Splosh](https://archive.org/details/GOLD_TAPE_53_54_Water), [impactSoft_heavy_001](https://kenney.nl/assets/impact-sounds), [impactSoft_heavy_002](https://kenney.nl/assets/impact-sounds), [impactSoft_heavy_003](https://kenney.nl/assets/impact-sounds), [impactSoft_heavy_004](https://kenney.nl/assets/impact-sounds) |
| `rainRoof` | дождь по крыше, петля | [Rain.wav](https://freesound.org/s/420469/) |
| `rainDrops` | капли рядом, петля | [Rain from Inside a Car](https://freesound.org/s/369492/) |
| `hum` | ночной город, петля | [120307_ManhattanWide01.wav](https://freesound.org/s/212146/) |
| `busy` | улица рядом, петля | [120308_TimesSquareOp02.wav](https://freesound.org/s/212194/), [Busy Intersection.wav](https://freesound.org/s/341556/) |
| `voices` | гомон из дверей, петля | [restaurant.wav](https://freesound.org/s/174229/), [Indoor adult murmur, medium group.wav](https://freesound.org/s/260122/) |
| `rainOut` | дождь снаружи, петля | [rain - outside window.wav](https://freesound.org/s/398741/) |
| `neon` | вывеска гудит, петля | синтез |
| `pass` | машина на соседней улице | [Car Passing Suburb](https://freesound.org/s/275164/), [Vorbeifahrendes Auto links nach rechts](https://freesound.org/s/371201/), [Vorbeifahrendes Auto von rechts nach links](https://freesound.org/s/371200/), [Car drives by](https://freesound.org/s/258002/) |
| `passWet` | то же по мокрому | [Car Passing Suburb](https://freesound.org/s/275164/), [Cars driving on a wet road (3).MP3](https://freesound.org/s/396488/), [Vorbeifahrendes Auto links nach rechts](https://freesound.org/s/371201/), [Cars driving on a wet road (2).MP3](https://freesound.org/s/396489/), [Vorbeifahrendes Auto von rechts nach links](https://freesound.org/s/371200/) |
| `siren` | далёкая сирена | [city_street_distant_siren.wav](https://freesound.org/s/93110/) |
| `train` | поезд по эстакаде | [Tram going over a bridge (recorded from below)](https://freesound.org/s/398683/), [Train passing on the bridge overhead.MP3](https://freesound.org/s/396983/) |
| `horn` | гудок поезда | [distant_train.wav](https://freesound.org/s/434714/) |
| `dog` | собака в переулке | [Dog barking in the street (Chile)](https://freesound.org/s/411664/) |
| `doorFar` | дверь вдалеке | [doorClose_1](https://kenney.nl/assets/rpg-audio), [doorClose_3](https://kenney.nl/assets/rpg-audio), [doorClose_4](https://kenney.nl/assets/rpg-audio) |
| `thunder` | дальний гром | [thunder - thunder roll 02.wav](https://freesound.org/s/399326/), [Thunder_in_the_distance.wav](https://freesound.org/s/360297/) |
| `dishes` | посуда в закусочной | [Asian Restaurant. wav](https://freesound.org/s/414297/) |
| `sliding` | двери магазинчика | [0101 DVW500_int_idle.wav](https://freesound.org/s/91986/), [impactSoft_heavy_001](https://kenney.nl/assets/impact-sounds), [switch33](https://kenney.nl/assets/ui-audio) |
| `joint` | стык плит моста | [cars over segmented roadway.wav](https://freesound.org/s/84909/), [impactSoft_heavy_000](https://kenney.nl/assets/impact-sounds), [impactSoft_heavy_001](https://kenney.nl/assets/impact-sounds), [impactSoft_heavy_002](https://kenney.nl/assets/impact-sounds), [impactSoft_heavy_003](https://kenney.nl/assets/impact-sounds), [impactSoft_heavy_004](https://kenney.nl/assets/impact-sounds) |
| `under` | вода под мостом, петля | [G54-04-Pier Lap](https://archive.org/details/GOLD_TAPE_53_54_Water), [G54-05-Varied Slosh](https://archive.org/details/GOLD_TAPE_53_54_Water) |
| `lap` | волна у набережной | [G54-04-Pier Lap](https://archive.org/details/GOLD_TAPE_53_54_Water) |
| `leaves` | дождь в листве, петля | [Rain in Discovery Park Seattle WA USA Nov 2015.ogg](https://freesound.org/s/328995/) |

## Записи

| Запись | Автор |
|---|---|
| Наборы Kenney: 24 файлов, перечислены выше | Kenney |
| [Dog barking in the street (Chile)](https://freesound.org/s/411664/) | felix.blume |
| [R27-12-Heavy Splashing in Water](https://archive.org/details/Red_Library_Water_2) | собрание USC, Red Library Water 2 |
| [blinkr1.wav](https://freesound.org/s/377286/) | 13GPanska_Sekera_Krystof |
| [Hand Brake](https://freesound.org/s/126043/) | mhtaylor67 |
| [Handbrake On.wav](https://freesound.org/s/200974/) | NHumphrey |
| [Handbrake.wav](https://freesound.org/s/173007/) | ninebilly |
| [car hand brake slow and fast](https://freesound.org/s/250008/) | hintringer |
| [oblékání a svlékání bundy - dressing and undressing jackets.wav](https://freesound.org/s/381656/) | 13FPanska_Prochazkova_Lucie |
| [Vårjacka.wav](https://freesound.org/s/97171/) | Ryding |
| [Footsteps on concrete](https://freesound.org/s/431902/) | callumgrgbrrgbrvb |
| [Busy Intersection.wav](https://freesound.org/s/341556/) | dggrunzweig |
| [0101 DVW500_int_idle.wav](https://freesound.org/s/91986/) | blaukreuz |
| [restaurant.wav](https://freesound.org/s/174229/) | cognito perceptu |
| [Car Door Opening and Closing](https://freesound.org/s/170575/) | agnelowayne |
| [Car door open & close from inside](https://freesound.org/s/349846/) | simonjeffery13 |
| [Car door open shut.wav](https://freesound.org/s/260861/) | arightwizard |
| [Chevrolet_Lacetti_1.4_driving_161018_0280.wav](https://freesound.org/s/362939/) | AlexanderChe |
| [Driving.WAV](https://freesound.org/s/369245/) | gabirel |
| [Finger Tap](https://freesound.org/s/204605/) | pikachu09 |
| [Car Door Handle.wav](https://freesound.org/s/50697/) | RutgerMuller |
| [distant_train.wav](https://freesound.org/s/434714/) | goinon |
| [car_idle_loop.wav](https://freesound.org/s/369053/) | AndrewAlexander |
| [Car Keys Tinkling.wav](https://freesound.org/s/50912/) | RutgerMuller |
| [Asian Restaurant. wav](https://freesound.org/s/414297/) | gusgus26 |
| [Tapping.wav](https://freesound.org/s/276554/) | GageThornton43 |
| [Car Door Lock.mp3](https://freesound.org/s/415296/) | Yin_Yang_Jake007 |
| [120307_ManhattanWide01.wav](https://freesound.org/s/212146/) | blaukreuz |
| [Indoor adult murmur, medium group.wav](https://freesound.org/s/260122/) | SpliceSound |
| [Car Passing Suburb](https://freesound.org/s/275164/) | robotjay |
| [Vorbeifahrendes Auto links nach rechts](https://freesound.org/s/371201/) | jonasschoen |
| [Vorbeifahrendes Auto von rechts nach links](https://freesound.org/s/371200/) | jonasschoen |
| [Car drives by](https://freesound.org/s/258002/) | DallasBass |
| [G54-04-Pier Lap](https://archive.org/details/GOLD_TAPE_53_54_Water) | собрание USC, GOLD TAPE 53 54 Water |
| [Rain from Inside a Car](https://freesound.org/s/369492/) | blewis20 |
| [rain - outside window.wav](https://freesound.org/s/398741/) | Anthousai |
| [EXT_RainInPuddle.wav](https://freesound.org/s/202898/) | jongrubbs |
| [Rain.wav](https://freesound.org/s/420469/) | glitterglass |
| [Car Acceleration Inside Car.wav](https://freesound.org/s/152661/) | alexftw123 |
| [Thunder_in_the_distance.wav](https://freesound.org/s/360297/) | ivolipa |
| [Car_Starting_GearShift.wav](https://freesound.org/s/344574/) | kmyers1316 |
| [Car_BackingUp_Gear_Shifting .wav](https://freesound.org/s/344567/) | kmyers1316 |
| [Leather.wav](https://freesound.org/s/127555/) | romulofs |
| [cars over segmented roadway.wav](https://freesound.org/s/84909/) | cognito perceptu |
| [G54-05-Varied Slosh](https://archive.org/details/GOLD_TAPE_53_54_Water) | собрание USC, GOLD TAPE 53 54 Water |
| [G54-01-Water Splash and Splosh](https://archive.org/details/GOLD_TAPE_53_54_Water) | собрание USC, GOLD TAPE 53 54 Water |
| [Analog Stopwatch Winding](https://freesound.org/s/353108/) | Kinoton |
| [Polaroid Taking Picture](https://freesound.org/s/345906/) | satanicupsman |
| [thunder - thunder roll 02.wav](https://freesound.org/s/399326/) | Anthousai |
| [120308_TimesSquareOp02.wav](https://freesound.org/s/212194/) | blaukreuz |
| [Tram going over a bridge (recorded from below)](https://freesound.org/s/398683/) | Dominik_W |
| [Train passing on the bridge overhead.MP3](https://freesound.org/s/396983/) | macdaddyno1 |
| [carstart.wav](https://freesound.org/s/123022/) | j1987 |
| [city_street_distant_siren.wav](https://freesound.org/s/93110/) | Tgruber |
| [Splash-eau-goudron3.wav](https://freesound.org/s/186746/) | rombart |
| [Splash-eau-goudron2.wav](https://freesound.org/s/186747/) | rombart |
| [Splash-eau-goudron1.wav](https://freesound.org/s/186748/) | rombart |
| [Cars driving on a wet road (3).MP3](https://freesound.org/s/396488/) | macdaddyno1 |
| [Cars driving on a wet road (2).MP3](https://freesound.org/s/396489/) | macdaddyno1 |
| [G13.1-30-Car on Wet Road](https://archive.org/details/GOLD_TAPE_13_13.1_Cars) | собрание USC, GOLD TAPE 13 13.1 Cars |
| [walking on wet road.wav](https://freesound.org/s/404472/) | Ethanred1 |
| [Car Windshield Wipers](https://freesound.org/s/349188/) | weaveofk |
| [Rain in Discovery Park Seattle WA USA Nov 2015.ogg](https://freesound.org/s/328995/) | davenatale |
