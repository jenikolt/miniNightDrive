// Общие величины света: одни и те же ячейки у всех материалов, неба, стёкол и плёнки. Меняются раз в кадр.
import * as THREE from 'three';
class Cell extends THREE.Vector4 {
  /** Клон материала смотрит на ту же ячейку. */
  override clone(): this {
    return this;
  }
}
/** Ламп в салоне: число постоянно, от уровня графики не зависит. */
export const CABIN_LAMPS = 6;
export const ART = Array.from({ length: 20 }, () => new Cell());
export const LAMP_POS = Array.from({ length: CABIN_LAMPS }, () => new Cell());
export const LAMP_COL = Array.from({ length: CABIN_LAMPS }, () => new Cell());
/** Номера ячеек. */
export const A = {
  TIME: 0, // время, дождь, мокрое, дымка
  ZEN: 1, // цвет зенита; w — спокойный режим
  HOR: 2, // цвет горизонта; w — 1/длина дымки
  GLOW: 3, // зарево города; w — общий множитель вывесок
  FIELD: 4, // карта света: середина x, z, размер, 1/размер
  HLP: 5, // фары: место; w сила
  HLD: 6, // фары: направление вперёд
  PASS: 7, // x: 1 — рисуем отражение; y — зеркало готово; z — растяжение зеркала; w: 1 — проход салона
  AVG: 8, // свет улицы у машины (для салона); w — укрытие
  DIAL: 9, // подсветка приборов
  SCALE: 10, // шкала магнитолы
  VEL: 11, // скорость машины по осям сцены; w — пройдено, м
  EYE: 12, // глаз в координатах сцены; w — снаружи
  CAR0: 13, // строки матрицы «сцена → салон»
  CAR1: 14,
  CAR2: 15,
  ORG: 16, // начало координат сцены по модулю 1024 м
} as const;
const tex = () => ({ value: null as THREE.Texture | null });
export const T = {
  noise: tex(),
  asphalt: tex(),
  field0: tex(),
  field1: tex(),
  mirror: tex(),
  streak: tex(),
  /** Картинка города в половину размера с уровнями: капли, капот, дымка на стекле. */
  city: tex(),
  rear: tex(),
};
export const mirrorMatrix = { value: new THREE.Matrix4() };
/** Набор, который получает каждый шейдер. */
export const U = {
  uA: { value: ART },
  tN: T.noise,
  tF0: T.field0,
  tF1: T.field1,
};
