import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Assets as IAssets, MatName, Mats } from './types';
declare global {
  interface Window {
    __ASSETS__?: Record<string, string>;
    /** Отпечатки файлов сборки: страница просит именно те файлы, с которыми собрана. */
    __STAMPS__?: Record<string, string>;
  }
}
declare const __RICH__: string[];
const url = (p: string) => window.__ASSETS__?.[p] ?? (window.__STAMPS__?.[p] ? `${p}?h=${window.__STAMPS__[p]}` : p);
/** Сборка сжимает модели gzip под тем же именем: распознаём по первым байтам. */
async function unpack(b: ArrayBuffer) {
  const h = new Uint8Array(b, 0, 2);
  return h[0] === 0x1f && h[1] === 0x8b
    ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : b;
}
const PACKS = ['cabin', 'hands', 'city'];
/** Модели из GLB-наборов по имени узла верхнего уровня; материалы заменяются библиотечными по имени. */
export class Assets implements IAssets {
  private models = new Map<string, THREE.Object3D>();
  private tex = new Map<string, THREE.Texture>();
  private missed = new Set<string>();
  mats!: Mats;
  /** rich — вместо базовых взять файлы полной графики: текстуры заменяют одноимённые, модели набора hi ложатся поверх. */
  async load(list: string[], progress: (k: number) => void, rich = false) {
    let done = 0;
    const extra = rich ? __RICH__.filter(f => !window.__ASSETS__ || f in window.__ASSETS__) : [],
      over: [string, THREE.Object3D][] = [],
      packs = [...PACKS, ...extra.filter(f => f.startsWith('models/')).map(f => f.slice(7, -4))],
      total = packs.length + list.length,
      tick = () => progress(++done / total),
      gl = new GLTFLoader(),
      tl = new THREE.TextureLoader();
    await Promise.all([
      ...packs.map(async n => {
        try {
          const res = await fetch(url(`models/${n}.glb`));
          if (!res.ok) throw new Error(String(res.status));
          const g = await gl.parseAsync(await unpack(await res.arrayBuffer()), '');
          for (const o of [...g.scene.children]) {
            o.traverse(n => {
              if (n.userData.name) n.name = n.userData.name;
            });
            if (n.startsWith('hi/')) over.push([o.name, o]);
            else this.models.set(o.name, o);
          } /* загрузчик дописывает _1 к повторам: lid, body */
        } catch (e) {
          console.warn('Набор моделей недоступен:', n, (e as Error).message);
        }
        tick();
      }),
      ...list.map(async f => {
        try {
          const base = () => tl.loadAsync(url('textures/' + f)),
            // подробной текстуры нет в кэше, а сети нет: берём обычную
            t = await (extra.includes('textures/hi/' + f) ? tl.loadAsync(url('textures/hi/' + f)).catch(base) : base());
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.anisotropy = 4;
          this.tex.set(f.replace(/\.\w+$/, ''), t);
        } catch {
          console.warn('Текстура недоступна:', f);
        }
        tick();
      }),
    ]);
    for (const [n, o] of over) this.models.set(n, o);
  }
  /** Подменить материалы GLB библиотечными (имя материала Blender = MatName). */
  bind(mats: Mats) {
    this.mats = mats;
    for (const root of this.models.values())
      root.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          const f = (q: THREE.Material) => mats.get(q.name.replace(/\.\d+$/, '') as MatName);
          m.material = Array.isArray(m.material) ? m.material.map(f) : f(m.material);
        }
      });
  }
  url(p: string) {
    return url(p);
  }
  has(n: string) {
    return this.models.has(n);
  }
  texture(n: string) {
    return this.tex.get(n) ?? null;
  }
  model(n: string) {
    const src = this.models.get(n),
      g = new THREE.Group();
    g.name = n;
    if (src) {
      const c = clone(src); // у копии свои кости, иначе обе руки двигались бы вместе
      c.position.set(0, 0, 0);
      g.add(c);
      return g;
    }
    if (!this.missed.has(n)) {
      this.missed.add(n);
      console.warn('Нет модели', n);
    }
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5).translate(0, 0.25, 0), this.mats.get('metalDark'));
    b.castShadow = true;
    g.add(b);
    return g;
  }
}
