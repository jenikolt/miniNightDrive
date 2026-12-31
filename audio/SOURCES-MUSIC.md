# Записанные ноты музыки

Лицензия каждого набора прочитана 31.12.2026 в файле LICENSE его репозитория. Обработка: вырезка, выравнивание громкости и начала ноты, срез низа, упаковка в mp3 (`tools/music-notes.mjs`).

| Набор | Автор | Лицензия | Источник |
|---|---|---|---|
| Black And Blue Basses: бас-гитара, глухие удары (`notes/bass.mp3`) | Karoryfer Samples | CC0 1.0 | https://github.com/sfzinstruments/karoryfer.black-and-blue-basses |
| Black And Green Guitars: чистая электрогитара (`notes/guitar.mp3`) | Karoryfer Samples, запись Brian Wood | CC0 1.0 | https://github.com/sfzinstruments/karoryfer.black-and-green-guitars |
| Shinyguitar: приглушённые струны (`notes/guitar.mp3`) | Karoryfer Samples, D. Smolken | CC0 1.0 | https://github.com/sfzinstruments/karoryfer.shinyguitar |
| VCSL: электропиано Yamaha TX81Z, вибрафон, конги, кабаса, хлопки (`notes/ep.mp3`, `notes/vibes.mp3`, `notes/perc.mp3`) | Versilian Studios LLC и участники | CC0 1.0 | https://github.com/sgossner/VCSL |

К нотам электропиано добавлен синтезированный звон язычка. Барабаны, струнные, медь, соло-синтезатор и колокольчик синтезирует `src/music/synth.ts`.
