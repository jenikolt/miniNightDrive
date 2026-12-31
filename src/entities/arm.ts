// Одна рука. Запястье закреплено на точке предмета; при смене предмета старое движение плавно гаснет, скачка скорости нет.
// Левая рука живёт в отражённом пространстве (x → 2·xруля − x), поэтому весь код пишется для правой.
import * as THREE from 'three';
import { CABIN } from '../core/layout';
import type { Controls, State } from './controls';
import { Fade, Spring, frame, humpIn, humpOut, minjerk, qdiff, qexp, sstep, vec, type Frame, type V } from './maths';
import { POSES, Skeleton, type Pose } from './skeleton';
import { Touch, balls, shape } from './touch';
import { ARM, WheelGrip, rimPole, solveElbow } from './wheel-grip';
export interface Anchor {
  id: string;
  /** Рамка запястья при данном положении предметов, в пространстве этой руки. */
  at(out: Frame, s: State, slip?: number): void;
  pose: Pose;
  /** Куда смотрит локоть; нет — вниз и в сторону. */
  pole?: V;
  /** Куда подаётся плечо за далёкой точкой; нет — само, по расстоянию. */
  shoulder?: V;
  /** Обод: рука держит руль. */
  rim?: boolean;
}
export interface GoOptions {
  /** Время пути, с; нет — по расстоянию. */
  T?: number;
  /** Дуга пути: уход от старого места и подход к новому, м, в пространстве руки. */
  dep?: V;
  arr?: V;
  /** Поза в полёте; на предмете — своя у якоря. */
  fly?: Pose;
  /** Доля пути, после которой пальцы смыкаются. */
  shut?: number;
  /** Рука не покидала обод: меняется только ход. */
  soft?: boolean;
  /** Насколько кисть отгибается назад в полёте, чтобы пальцы прошли над ободом, рад. */
  wrist?: number;
}
/** Где ладонь лежит на ободе, пока пальцы на рычажке. */
export const STALK_PHI = (5.5 * Math.PI) / 180;
export const MID = CABIN.wheel.at[0] * 2;
const SHOULDER = vec(...(CABIN.shoulder.right as unknown as [number, number, number])),
  DOWN = vec(0.75, -0.75, 0.1),
  ZERO = vec(),
  SIDE = vec(1, 0, 0),
  /** Отход ладони от обода: с перелётом и до рычажка, м. */
  OFF = 0.055,
  RING = 0.055,
  /** Что рука обхватывает: уходит сначала вдоль нормали ладони. */
  HELD = new Set(['stalk', 'knob', 'brake', 'knee']);
export class Arm {
  /** Итог кадра: запястье, локоть, плечо, предплечье. */
  cur = frame();
  elbow = vec();
  shoulder = vec().copy(SHOULDER);
  fore = new THREE.Quaternion();
  /** Место на ободе: угол на колесе (своё пространство) и свобода обода в пальцах. */
  phi = 0.56;
  loose = 0;
  /** Покачивание хвата и отрыв ладони от обода. */
  tilt = 0;
  lift = 0;
  /** Обычное место на ободе. */
  base = 0.56;
  /** Угол, на котором рука встретит обод в конце пути. */
  land = 0.56;
  anchor: Anchor;
  T = 0.01;
  t = 1;
  fingers: Float32Array = POSES.relaxed.slice();
  /** Добавка к позе пальцев поверх якоря: жесты покоя. */
  extra = new Float32Array(20);
  /** Временная поза вместо позы якоря. */
  hand: Pose | null = null;
  speed = 0;
  /** Локоть лежит на опоре: доля и место. */
  rest = 0;
  sill = vec();
  private soft = false;
  private near = false;
  /** К рычажку и обратно ладонь едет по ободу: сколько углу ещё пройти в начале пути. */
  private slip = 0;
  private ring = 0;
  /** Угол на ободе, где ладонь была в прошлом кадре. */
  private where = 0.56;
  private wrist = 0;
  readonly rim: Anchor;
  private fly: Pose | null = null;
  private shut = 0.62;
  private dep = vec();
  private arr = vec();
  private before = frame();
  private b = frame();
  private b0 = frame();
  private px = [new Fade(), new Fade(), new Fade()];
  private rx = [new Fade(), new Fade(), new Fade()];
  private last = 1 / 60;
  private springs = Array.from({ length: 20 }, () => new Spring(20));
  private pole = [new Spring(5), new Spring(5), new Spring(5)];
  private sh = [new Spring(7), new Spring(7), new Spring(7)];
  private v = vec();
  private v2 = vec();
  private q = new THREE.Quaternion();
  private rimPose: Pose = POSES.relaxed.slice();
  private touch: Touch;
  /** Форма для расхождения и вторая рука. */
  balls = balls();
  other: Arm | null = null;
  constructor(
    readonly side: 1 | -1,
    public skel: Skeleton,
    private grip: WheelGrip,
    private c: Controls,
  ) {
    this.touch = new Touch(skel, side, c);
    this.rim = {
      id: 'rim',
      rim: true,
      pose: this.rimPose,
      at: (o, s, slip = 0) => void grip.frame(this.eff(this.phi + s.steer * side) + slip, o, this.lift + this.arc(), this.tilt),
    };
    this.anchor = this.rim;
    this.rim.at(this.cur, c.now);
    this.before.p.copy(this.cur.p);
    this.before.q.copy(this.cur.q);
    grip.pose(this.phi, 0, this.rimPose);
    this.springs.forEach((s, i) => (s.x = this.rimPose[i]));
    rimPole(this.phi, this.v);
    this.pole.forEach((s, i) => (s.x = this.v.getComponent(i)));
    this.sh.forEach((s, i) => (s.x = SHOULDER.getComponent(i)));
  }
  /** Угол на ободе в салоне сейчас, своё пространство. */
  get theta() {
    return this.phi + this.c.now.steer * this.side;
  }
  /** Пока рука летит к ободу, цель не убегает вместе с ним далеко: угол сходится к настоящему к концу пути. */
  private eff(th: number) {
    return this.t < this.T ? this.land + (th - this.land) * (0.2 + 0.8 * minjerk(this.t / this.T)) : th;
  }
  /** Отрыв от обода при перехвате. */
  private arc() {
    const s = this.t / this.T;
    return this.ring && s < 1 ? this.ring * minjerk(s / 0.4) * (1 - minjerk((s - 0.62) / 0.38)) : 0;
  }
  get arrived() {
    return this.t >= this.T;
  }
  /** Пальцы на ободе: рука пришла и держит. */
  get onWheel() {
    return !!this.anchor.rim && (this.soft || this.t >= this.T * 0.93) && this.lift < 0.004;
  }
  /** Точка салона → пространство этой руки. */
  own(p: V, out = vec()) {
    out.copy(p);
    if (this.side < 0) out.x = MID - out.x;
    return out;
  }
  go(a: Anchor, o: GoOptions = {}) {
    const { b, b0, v, v2, last } = this,
      was = this.anchor,
      // перехват: ладонь огибает обод снаружи по кругу, приподнявшись, а не режет путь через руль
      ring = !o.soft && !!was.rim && !!a.rim,
      near = !o.soft && ((a.id === 'stalk' && !!was.rim) || (was.id === 'stalk' && !!a.rim)),
      // место на ободе к этому мигу уже переписано под новый хват, поэтому угол берём из прошлого кадра
      from = this.where,
      old = this.T,
      s0 = this.t / old;
    this.anchor = a;
    this.T = o.T ?? 0.7;
    this.t = 0;
    // срезать нельзя: прямой путь идёт сквозь обод
    this.slip = (near ? 1 : ring ? 1 : 0) * (from - (a.rim ? this.land : STALK_PHI));
    this.ring = 0;
    a.at(b, this.c.now, this.slip);
    a.at(b0, this.c.prev, this.slip);
    const dist = v.copy(this.cur.p).sub(b.p).length();
    qdiff(this.cur.q, b.q, v2);
    const T = (this.T = o.T ?? Math.min(1.15, Math.max(0.3, 0.34 + dist * 1.15 + v2.length() * 0.12)));
    for (let i = 0; i < 3; i++) {
      const x = v.getComponent(i),
        x0 = this.before.p.getComponent(i) - b0.p.getComponent(i),
        acc = this.px[i].acc(s0, old);
      this.px[i].set(x, (x - x0) / last + (acc * last) / 2, acc, T);
    }
    v.copy(v2);
    qdiff(this.before.q, b0.q, v2);
    for (let i = 0; i < 3; i++) {
      const x = v.getComponent(i),
        acc = this.rx[i].acc(s0, old);
      this.rx[i].set(x, (x - v2.getComponent(i)) / last + (acc * last) / 2, acc, T);
    }
    this.soft = !!o.soft;
    this.dep.copy(o.dep ?? ZERO);
    this.arr.copy(o.arr ?? ZERO);
    // от обода и к ободу — вдоль нормали ладони: разогнутые пальцы сходят с трубки, не цепляя её
    this.wrist = 0;
    // к рычажку прямо из перехвата: ладонь ещё в воздухе, пусть обходит обод как в полёте
    this.near = near && (s0 >= 1 || was.id === 'stalk');
    this.ring = ring ? RING : 0;
    if (!o.soft) {
      // к рычажку ладонь съезжает по ободу, не отрываясь
      const off = near ? 0.0015 : ring ? 0 : OFF;
      this.wrist = this.near ? 0 : (o.wrist ?? 0.35);
      if (was.rim || HELD.has(was.id)) this.dep.multiplyScalar(this.near ? 0 : 0.5).addScaledVector(v.set(0, 1, 0).applyQuaternion(this.cur.q), off);
      if (a.rim || a.id === 'stalk') this.arr.multiplyScalar(this.near ? 0 : 0.5).addScaledVector(v.set(0, 1, 0).applyQuaternion(b.q), off);
    }
    this.fly = o.fly ?? null;
    this.shut = o.shut ?? 0.62;
    this.hand = null;
  }
  update(dt: number, wobble: V) {
    if (dt <= 0) return;
    const { cur, before, b, v, v2, q } = this;
    before.p.copy(cur.p);
    before.q.copy(cur.q);
    this.last = dt;
    this.t += dt;
    const s = this.t / this.T;
    const slip = this.slip * (1 - minjerk(s));
    this.where = (this.anchor.rim ? this.eff(this.theta) : STALK_PHI) + slip;
    this.anchor.at(b, this.c.now, slip);
    cur.p.set(this.px[0].at(s), this.px[1].at(s), this.px[2].at(s)).add(b.p);
    if (s < 1) cur.p.addScaledVector(this.dep, humpOut(s)).addScaledVector(this.arr, humpIn(s));
    qexp(v.set(this.rx[0].at(s), this.rx[1].at(s), this.rx[2].at(s)), cur.q).multiply(b.q);
    if (this.wrist && s < 1) cur.q.multiply(q.setFromAxisAngle(SIDE, this.wrist * 64 * (s * (1 - s)) ** 3));
    // в полёте кисть обходит обод и другую руку
    shape(this.balls, cur, this.elbow);
    this.touch.clear(cur, s < 1 && !this.soft ? sstep(0, 0.14, s) * (1 - sstep(0.7, 0.97, s)) : 0, this.balls, this.other?.balls ?? null, dt, this.near ? 0 : 0.009);
    shape(this.balls, cur, this.elbow);
    this.speed = v.copy(cur.p).sub(before.p).length() / dt;
    // пальцы
    if (this.anchor.rim) this.grip.pose(this.eff(this.theta) + this.slip * (1 - minjerk(s)), this.loose, this.rimPose);
    const pose = this.hand ?? (this.fly && s < this.shut ? this.fly : this.anchor.pose),
      w = s < 1 ? 17 : 24;
    for (let i = 0; i < 20; i++) {
      const p = this.springs[i];
      p.w = w;
      // жесты поверх хвата идут без пружины: удар пальца приходится точно на долю
      this.fingers[i] = p.step(pose[i], dt) + this.extra[i];
    }
    this.touch.step(cur, this.fingers, dt);
    // локоть и плечо
    if (this.anchor.rim) rimPole(this.eff(this.theta), v);
    else v.copy(this.anchor.pole ?? DOWN);
    for (let i = 0; i < 3; i++) v.setComponent(i, this.pole[i].step(v.getComponent(i), dt));
    // плечо тянется за рукой и дышит
    v2.copy(cur.p).sub(SHOULDER);
    const reach = sstep(0.5, 0.75, v2.length()),
      far = 0.05 + 0.2 * reach;
    // далёкая точка: плечо опускается и уходит вбок, чтобы рукав не закрывал дорогу
    v2.x += reach * 0.3;
    v2.y -= reach * 0.42;
    if (this.anchor.shoulder) v2.copy(this.anchor.shoulder).sub(SHOULDER);
    else v2.multiplyScalar(far);
    for (let i = 0; i < 3; i++) this.shoulder.setComponent(i, this.sh[i].step(SHOULDER.getComponent(i) + v2.getComponent(i) + wobble.getComponent(i), dt));
    solveElbow(this.shoulder, cur.p, v, this.elbow);
    if (this.rest > 0.001) {
      // локоть на двери: предплечье от запястья к опоре, плечо подтягивается следом
      v.copy(this.sill).sub(cur.p).normalize();
      v2.copy(this.elbow).sub(cur.p).normalize().lerp(v, this.rest).normalize();
      this.elbow.copy(cur.p).addScaledVector(v2, ARM.fore);
      v.copy(this.shoulder).sub(this.elbow).normalize();
      this.shoulder.copy(this.elbow).addScaledVector(v, ARM.upper);
    }
    // предплечье: ось от запястья к локтю, крен берёт у кисти
    v.set(0, 0, 1).applyQuaternion(cur.q);
    v2.copy(this.elbow).sub(cur.p).normalize();
    this.fore.copy(cur.q).premultiply(q.setFromUnitVectors(v, v2));
  }
}
