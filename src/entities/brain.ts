// Мозг рук: что делать и какой рукой. Чистый код: без three.js, часов и Math.random.
// Важность: вождение 3 > просьба игрока 2 > забота о машине 1 > занятия покоя 0. Важное прерывает неважное.
// На ходу руку отпускают от руля, только когда вторая на нём держится.
import type { Chore, IdleId, Upcoming } from '../core/types';
export type Side = 'left' | 'right';
export type JobKind = 'shift' | 'signal' | 'wipers' | 'brake' | 'volume' | 'tape' | 'key' | 'home' | IdleId;
export interface Job {
  kind: JobKind;
  hand: Side;
  pri: 0 | 1 | 2 | 3;
  /** Рука уходит с обода. */
  off: boolean;
  /** Новая передача, сторона поворотника, 1/0 для дворников, ручника и ключа. */
  arg: number;
  /** Событие правил, под которое подгоняется движение. */
  id: number;
  done?: () => void;
  /** Дело сделано, рука уже возвращается: можно начинать следующее. */
  over?: boolean;
}
export interface Look {
  time: number;
  upcoming: readonly Upcoming[];
  moving: boolean;
  steer: number;
  gear: number;
  handbrake: boolean;
  rain: number;
  music: boolean;
  /** Что уже сделано руками. */
  stickGear: number;
  brakeOn: boolean;
  wipersOn: boolean;
  onWheel: Record<Side, boolean>;
  /** Руки не скрещены и стоят на обычных местах. */
  settled: boolean;
}
/** Паузы покоя, с, и наименьший промежуток между одинаковыми занятиями. */
export const PAUSE = [15, 60] as const,
  REPEAT = 300;
export const IDLES: Record<IdleId, { hand: Side; off: boolean; moving: boolean; still: boolean; weight: number }> = {
  tap: { hand: 'right', off: false, moving: true, still: true, weight: 1.5 },
  stretch: { hand: 'right', off: true, moving: true, still: true, weight: 1 },
  stroke: { hand: 'left', off: false, moving: true, still: true, weight: 1.1 },
  regrip: { hand: 'left', off: false, moving: true, still: true, weight: 1.2 },
  rest: { hand: 'right', off: true, moving: true, still: false, weight: 1.3 },
  elbow: { hand: 'left', off: false, moving: true, still: true, weight: 1.1 },
  mirror: { hand: 'right', off: true, moving: true, still: true, weight: 0.8 },
  wipe: { hand: 'right', off: true, moving: true, still: true, weight: 0.35 },
  watch: { hand: 'left', off: true, moving: true, still: true, weight: 0.8 },
  knee: { hand: 'left', off: true, moving: false, still: true, weight: 1.6 },
};
/** Цепь: после чего что охотнее. Не названное — 1. */
const NEXT: Partial<Record<IdleId, Partial<Record<IdleId, number>>>> = {
  tap: { stroke: 1.6, rest: 1.5, watch: 0.5, regrip: 1.4 },
  stretch: { regrip: 2, rest: 1.6, tap: 0.6 },
  stroke: { tap: 1.8, elbow: 1.6, mirror: 0.7 },
  regrip: { tap: 1.7, elbow: 1.5, stretch: 0.5 },
  rest: { stretch: 1.7, mirror: 1.4, wipe: 1.2, elbow: 0.6 },
  elbow: { regrip: 1.8, stroke: 1.4, rest: 0.6 },
  mirror: { watch: 0.4, rest: 1.6, tap: 1.3 },
  wipe: { stretch: 1.6, mirror: 0.5, tap: 1.2 },
  watch: { tap: 1.4, stretch: 1.5, wipe: 0.6 },
  knee: { tap: 1.5, watch: 1.4 },
};
const CHORES: Record<Chore, { hand: Side; off: boolean }> = {
  volume: { hand: 'right', off: true },
  tape: { hand: 'right', off: true },
  wipers: { hand: 'right', off: false },
  handbrake: { hand: 'right', off: true },
  key: { hand: 'right', off: true },
};
/** За сколько секунд до события рука трогается с места. */
export const LEAD = { shift: 0.72, signal: 0.42, wipers: 0.5, go: 1.5 };
/** Сколько рука занята делом, с: на столько вперёд должен быть свободен руль. */
const BUSY: Partial<Record<JobKind, number>> = { tape: 3.3, volume: 2.3, wipers: 1.1, brake: 2.2, key: 2, stretch: 4.4, mirror: 3.8, wipe: 2.8, watch: 3.4 };
const SIDES = ['left', 'right'] as const;
export class Brain {
  current: Record<Side, Job | null> = { left: null, right: null };
  queue: Job[] = [];
  /** Скоро или уже поворот: обе руки нужны рулю. */
  turning = false;
  /** Секунд до ближайшего поворота. */
  bend = 99;
  /** Что уже было: занятие → время. */
  history = new Map<IdleId, number>();
  /** Занятия подряд и число прерванных дел, для проверок. */
  log: { id: IdleId; t: number }[] = [];
  cut = 0;
  /** Дворниками распорядился игрок: водитель не спорит, пока погода не сменится. */
  private own: { wet: boolean } | null = null;
  private wet = false;
  private last: IdleId | null = null;
  private quiet = 8;
  private seen: number[] = [];
  private bad = { gear: 0, brake: 0, wipers: 0 };
  constructor(private rnd: () => number) {}
  private add(kind: JobKind, hand: Side, pri: Job['pri'], off: boolean, arg = 0, id = 0, done?: () => void) {
    this.queue.push({ kind, hand, pri, off, arg, id, done });
    this.queue.sort((a, b) => b.pri - a.pri);
  }
  private has(kind: JobKind) {
    return this.current.left?.kind === kind || this.current.right?.kind === kind || this.queue.some(j => j.kind === kind);
  }
  ask(c: Chore, arg: number, done: () => void) {
    // то же самое уже ждёт очереди или рука как раз тянется — просьбы сливаются
    const kind = c === 'handbrake' ? 'brake' : c,
      same = this.queue.find(j => j.kind === kind) ?? [this.current.left, this.current.right].find(j => j?.kind === kind && j.done);
    if (c === 'wipers') this.own = { wet: this.wet };
    if (same) {
      const old = same.done;
      same.done = () => {
        old?.();
        done();
      };
      if (c !== 'wipers' || this.queue.includes(same)) same.arg = arg;
      same.pri = Math.max(same.pri, 2) as Job['pri'];
      this.queue.sort((a, b) => b.pri - a.pri);
      return;
    }
    this.add(c === 'handbrake' ? 'brake' : c, CHORES[c].hand, 2, CHORES[c].off, arg, 0, done);
  }
  /** Просьба больше не ждёт. */
  drop(done: () => void) {
    this.queue = this.queue.filter(j => j.done !== done);
  }
  /** Начать занятие сейчас (съёмка). */
  force(id: IdleId, t: number) {
    const d = IDLES[id];
    for (const s of SIDES) if (this.current[s]?.pri === 0) this.current[s] = null;
    this.queue = this.queue.filter(j => j.pri > 0);
    this.add(id, d.hand, 0, d.off);
    this.note(id, t);
  }
  private note(id: IdleId, t: number) {
    this.history.set(id, t);
    this.log.push({ id, t });
    if (this.log.length > 400) this.log.shift();
    this.last = id;
  }
  finish(side: Side) {
    this.current[side] = null;
  }
  /** Решить, что начать в этом кадре. start получает дело руки; прежнее дело этой руки прервано. */
  update(dt: number, l: Look, start: (j: Job) => void) {
    this.plan(dt, l);
    const { current } = this,
      home = (s: Side) => {
        current[s] = null;
        this.cut++;
        start({ kind: 'home', hand: s, pri: 0, off: false, arg: 0, id: 0 });
      };
    // поворот забирает руки у неважного
    if (this.turning) for (const s of SIDES) if (current[s]?.pri === 0) home(s);
    for (let i = 0; i < this.queue.length; i++) {
      const j = this.queue[i],
        was = current[j.hand],
        other: Side = j.hand === 'left' ? 'right' : 'left',
        o = current[other];
      if (was && was.pri >= j.pri && !(was.over && j.pri > 0)) continue;
      if ((this.turning || !l.settled || (l.moving && this.bend < (BUSY[j.kind] ?? 0))) && j.pri < 3) {
        if (j.pri === 0) this.queue.splice(i--, 1);
        continue;
      }
      if (j.off && l.moving && (!l.onWheel[other] || o?.off)) {
        // вторая рука занята неважным — вернуть её на руль и подождать
        if (o?.off && o.pri < j.pri) home(other);
        continue;
      }
      this.queue.splice(i--, 1);
      if (was && !was.over) this.cut++;
      current[j.hand] = j;
      start(j);
    }
  }
  private plan(dt: number, l: Look) {
    let soon = false;
    this.bend = 99;
    for (const u of l.upcoming) {
      if (u.kind === 'turn' && u.in > -u.sec) this.bend = Math.min(this.bend, Math.max(0, u.in));
      if (u.kind === 'turn' && u.in < 1.3 && u.in > -u.sec) soon = true;
      if (this.seen.includes(u.id)) continue;
      const take = (lead: number) => {
        if (u.in > lead) return false;
        this.seen.push(u.id);
        if (this.seen.length > 40) this.seen.shift();
        return true;
      };
      if (u.kind === 'shift' && take(LEAD.shift)) {
        const old = this.queue.findIndex(j => j.kind === 'shift');
        if (old >= 0) this.queue.splice(old, 1);
        this.add('shift', 'right', 3, true, u.gear ?? l.gear, u.id);
      } else if (u.kind === 'signal' && take(LEAD.signal)) {
        if (u.dir) this.add('signal', 'left', 3, false, u.dir, u.id);
      } else if (u.kind === 'wipers' && take(LEAD.wipers)) {
        if (!this.has('wipers') && !!u.dir !== l.wipersOn && !this.own) this.add('wipers', 'right', 1, false, u.dir ? 1 : 0, u.id);
      } else if (u.kind === 'go' && l.brakeOn && take(LEAD.go)) this.add('brake', 'right', 3, true, 0, u.id);
    }
    this.turning = l.moving && (soon || Math.abs(l.steer) > 0.75);
    if (this.wet ? l.rain < 0.04 : l.rain > 0.1) this.wet = !this.wet;
    if (this.own && this.own.wet !== this.wet) this.own = null;
    // расхождение с машиной: событие пропущено или время прокрутили
    const late = (k: 'gear' | 'brake' | 'wipers', bad: boolean, sec: number) => {
      this.bad[k] = bad ? this.bad[k] + dt : 0;
      return this.bad[k] > sec;
    };
    if (late('gear', l.stickGear !== l.gear && !this.has('shift'), 0.25)) this.add('shift', 'right', 3, true, l.gear);
    if (late('brake', l.brakeOn !== l.handbrake && !this.has('brake'), l.handbrake ? 0.1 : 0.4)) this.add('brake', 'right', 3, true, l.handbrake ? 1 : 0);
    if (late('wipers', !this.own && (l.wipersOn ? l.rain < 0.04 : l.rain > 0.1) && !this.has('wipers'), 1.5)) this.add('wipers', 'right', 1, false, l.wipersOn ? 0 : 1);
    // покой
    if (this.current.left || this.current.right || this.queue.length || this.turning) return;
    if ((this.quiet -= dt) > 0) return;
    this.quiet = PAUSE[0] + (PAUSE[1] - PAUSE[0]) * this.rnd() * (0.35 + 0.65 * this.rnd());
    const id = this.pick(l);
    if (!id) return;
    this.note(id, l.time);
    this.add(id, IDLES[id].hand, 0, IDLES[id].off);
  }
  pick(l: Look): IdleId | null {
    let sum = 0;
    const w: [IdleId, number][] = [];
    for (const id in IDLES) {
      const k = id as IdleId,
        d = IDLES[k],
        ago = l.time - (this.history.get(k) ?? -1e9);
      if (l.moving ? !d.moving : !d.still) continue;
      if (k === 'tap' && !l.music) continue;
      if (k === 'wipe' && l.rain < 0.05) continue;
      if (ago < REPEAT) continue;
      // давно не было — охотнее
      const v = d.weight * (this.last ? (NEXT[this.last]?.[k] ?? 1) : 1) * Math.min(2, 0.6 + ago / 900);
      w.push([k, v]);
      sum += v;
    }
    let r = this.rnd() * sum;
    for (const [k, v] of w) if ((r -= v) <= 0) return k;
    return null;
  }
}
