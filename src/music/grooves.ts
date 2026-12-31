// Рисунки: один на песню, два такта по шестнадцать шагов. Бас начинает ноту там, где бьёт бочка.
export interface Groove {
  id: string;
  bpm: [number, number];
  /** Качание: насколько опаздывают чётные шестнадцатые, доля шага. */
  swing: number;
  /** x удар, o слабее. */
  kick: string;
  /** x удар, g едва слышно. */
  snare: string;
  /** x сильный, h слабый, o открытый: куплет и припев. */
  hat: [string, string];
  /** R основа, r коротко, O октава, 5 квинта, 7 септима (секста у мажора), 3 терция, g глухо, a подход к следующему аккорду, N следующая основа раньше срока, «-» тянется. */
  bass: string;
  /** Гитара: C аккорд, c коротко, x по приглушённым. */
  chank: string;
  /** Гитара перебором: 1..4 — голоса аккорда снизу. */
  arp: string;
  /** Электропиано: C тянется, c коротко. */
  keys: string;
  /** Чем ещё стучат: кабаса, конги. */
  extra: 'shaker' | 'conga' | 'both' | 'none';
  clap: boolean;
}
const H8 = 'x.h.x.h.x.h.x.h.',
  H16 = 'xhhhxhhhxhhhxhhh',
  HO = 'xhhhxhhhxhhhxhoh';
const two = (a: string, b = a) => (a + b).replace(/\s/g, '');
export const GROOVES: Groove[] = [
  {
    id: 'avenue',
    bpm: [97, 105],
    swing: 0.03,
    kick: two('x... ..x. ..x. ....', 'x... ..x. x... ..x.'),
    snare: two('.... x..g .... x...', '.... x..g .g.. x...'),
    hat: [two(H8), two(HO)],
    bass: two('R-.g ..O- ..R- .g5.', 'R-.g ..O. R-.. 5.a.'),
    chank: two('x.cx ..cx ..cx x.c.', 'x.cx ..cx x.c. xxc.'),
    arp: two('1.3. 2.4. ..3. 2.3.', '1.3. 2.4. 3... ....'),
    keys: two('C--- --c. ..C- ----', '.... ..C- ---- --c.'),
    extra: 'shaker',
    clap: true,
  },
  {
    id: 'harbour',
    bpm: [87, 95],
    swing: 0.08,
    kick: two('x... ...x x... ....', 'x... ...x x... ..x.'),
    snare: two('.... x... .... x..g', '.... x... ..g. x...'),
    hat: [two(H8), two(H16, HO)],
    bass: two('R--- -.gR R--. .O.5', 'R--- -.gR R-.5 .7a.'),
    chank: two('..c. ..c. .xc. ..c.', '..c. ..c. .xc. xxc.'),
    arp: two('..1. 2.3. ..4. 3.2.', '..1. 2.3. 4... ....'),
    keys: two('C--- ---- ..c. C---', 'C--- --.. C--- ----'),
    extra: 'conga',
    clap: false,
  },
  {
    id: 'neon',
    bpm: [99, 105],
    swing: 0,
    kick: two('x... x... x... x...'),
    snare: two('.... x... .... x...', '.... x... .... x..g'),
    hat: [two('h.o. h.o. h.o. h.o.'), two('hhoh hhoh hhoh hhoh')],
    bass: two('R.O. r.Og R.O. 5.7.', 'R.O. r.Og R.O. a.a.'),
    chank: two('x.c. x.cx x.c. x.cx', 'x.c. x.cx x.cc x.c.'),
    arp: two('1.2. 3.2. 4.3. 2.3.', '1.2. 3.2. 4... ....'),
    keys: two('C--- ---- C--c ....', 'C--- ---- ..C- ----'),
    extra: 'both',
    clap: true,
  },
  {
    id: 'midnight',
    bpm: [85, 91],
    swing: 0.1,
    kick: two('x... .... ..x. ....', 'x... .... x.x. ....'),
    snare: two('.... x... .... x...', '.... x..g .... x...'),
    hat: [two(H8), two(H16)],
    bass: two('R--- ---. ..R- ..5-', 'R--- --.g R-R- ..a.'),
    chank: two('.... c... .... c.x.', '.... c... ..x. c...'),
    arp: two('1.2. 3.4. 3.2. 3...', '1.2. 3.4. ..3. ....'),
    keys: two('C--- ---- --C- ----', 'C--- ---- c.C- ----'),
    extra: 'shaker',
    clap: false,
  },
  {
    id: 'bayside',
    bpm: [91, 99],
    swing: 0.2,
    kick: two('x..x .... ..x. ....', 'x..x ...x ..x. .x..'),
    snare: two('.... x... .... x...', '.... x... .g.. x...'),
    hat: [two('x.hh x.hh x.hh x.hh'), two(H16, HO)],
    bass: two('R-.R -..g ..R- 5-..', 'R-.R -..R ..O. .5a.'),
    chank: two('..c. .xc. ..c. .xc.', '..c. .xc. ..cx xxc.'),
    arp: two('1..2 ..3. 4..3 ..2.', '1..2 ..3. 4... ....'),
    keys: two('C--c .... ..C- ----', 'C--C ---- ---- c...'),
    extra: 'conga',
    clap: false,
  },
  {
    id: 'signal',
    bpm: [93, 101],
    swing: 0.02,
    kick: two('x..x ..x. x..x ..x.', 'x..x ..x. x..x ..x.'),
    snare: two('.... x... .... x...', '.... x..g .... x...'),
    hat: [two(H8), two(H16, HO)],
    bass: two('R--5 --O- R--5 --N-', '---5 --O- R-.7 .5N-'),
    chank: two('..cx ..c. .xc. x.C-', '..cx ..c. .xc. xxC-'),
    arp: two('1..3 ..2. 4..3 ..2.', '1..3 ..4. 3... ....'),
    keys: two('C--- --C- ---- --C-', '---- --c. ..c. --C-'),
    extra: 'both',
    clap: false,
  },
  {
    id: 'boogie',
    bpm: [95, 103],
    swing: 0.12,
    kick: two('x..x .... ..x. ....', 'x..x .... x.x. ....'),
    snare: two('.... x... .... x...'),
    hat: [two('h.x. h.x. h.x. h.x.'), two('h.xh h.xh h.xh h.oh')],
    bass: two('R-.R ..O. g.R. 7.O.', 'R-.R ..O. R.R. 5.a.'),
    chank: two('.... c..x .... c.xc', '.... c..x ..x. c...'),
    arp: two('..1. ..3. ..2. ..4.', '..1. ..3. ..4. 3...'),
    keys: two('...c ..c. ..C- ----', '...c ..c. C--- --..'),
    extra: 'shaker',
    clap: true,
  },
  {
    id: 'taxi',
    bpm: [89, 97],
    swing: 0.06,
    kick: two('x.x. ...x ..x. ....', 'x.x. .... x.x. ....'),
    snare: two('.... x... .... x..g', '.... x... .... x...'),
    hat: [two(H8), two(H16, HO)],
    bass: two('R.R- ..gR ..R- .O7.', 'R.R- ..g. O.R- 5.a.'),
    chank: two('x.c. .xc. xxc. ..cx', 'x.c. .xc. xxc. c...'),
    arp: two('1.2. ..3. ..4. 3.2.', '1.2. ..3. 4... ....'),
    keys: two('..C- ---- ..c. ....', '..C- ---- C--- ----'),
    extra: 'both',
    clap: false,
  },
  {
    id: 'rooftop',
    bpm: [94, 102],
    swing: 0.04,
    kick: two('x... ..xx ..x. ....', 'x... ..x. ..x. ..x.'),
    snare: two('.... x... .... x...', '.... x..g .g.. x..g'),
    hat: [two(H8), two(H16, HO)],
    bass: two('R-.. g.5O ..R- 7.5.', 'R-.. g.5. ..O- 7.a.'),
    chank: two('.xc. c..x .xc. c.x.', '.xc. c..x .xc. xxc.'),
    arp: two('1.4. 3.2. ..3. 4.3.', '1.4. 3.2. 3... ....'),
    keys: two('C--- --.. ..c. ..C-', '---- ---- ..C- ----'),
    extra: 'conga',
    clap: true,
  },
  {
    id: 'pier',
    bpm: [85, 93],
    swing: 0.05,
    kick: two('x..x ..x. .... ..x.', 'x..x ..x. .... x...'),
    snare: two('.... .... x... ....', '.... .... x... ...g'),
    hat: [two(H8), two(H16)],
    bass: two('R--5 --O- ---. ..7.', 'R--5 --O- --.. a.a.'),
    chank: two('...c ..c. .... ..cx', '...c ..c. ..x. c...'),
    arp: two('1.2. 3.4. ..3. 2.3.', '1.2. 3.4. 3... ....'),
    keys: two('C--- ---- C--- ----', 'C--- --C- ---- ----'),
    extra: 'shaker',
    clap: false,
  },
];
for (const g of GROOVES)
  for (const s of [g.kick, g.snare, ...g.hat, g.bass, g.chank, g.arp, g.keys]) if (s.length !== 32) throw new Error(`рисунок ${g.id}: ${s.length} ${s}`);
/** Сбивки: последние восемь шестнадцатых части. s снейр, h/m/l томы, k бочка, c хлопок. */
export const FILLS = ['..s.s.ss', 's.sshhml', '....s.ss', 'hhmm.l.s', 's..s..ss', '..s.hmml', 's.h.m.l.', '......ss', 'sshhmmll'];
/** Маленькая сбивка в середине части. */
export const TICKS = ['......s.', '.....g.s', '....s..s', '...g..ss'];
