// Дождь в воздухе: штрихи вокруг взгляда, искры в лучах фар, всплески на асфальте и водяная пыль.
// Без дождя и с погашенными фарами искр, всплесков и пыли нет. Два вызова отрисовки.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { COMMON } from './glsl/common';
import { U } from './shared';
const fract = (x: number) => x - Math.floor(x),
  /** Штрихов вокруг взгляда, в лучах фар, всплесков, облачков пыли. */
  COUNT = [
    [250, 260, 60, 6],
    [420, 520, 130, 8],
    [1200, 1500, 420, 14],
    [2000, 2600, 600, 12],
  ],
  /** Коробки: вокруг взгляда; перед фарами; всплески. */
  BOX = [new THREE.Vector3(26, 13, 26), new THREE.Vector3(17, 4.2, 19), new THREE.Vector3(12, 1, 15)] as const,
  g3 = (v: THREE.Vector3) => `vec3( ${v.x.toFixed(1)}, ${v.y.toFixed(1)}, ${v.z.toFixed(1)} )`,
  /** Свет фар на воде в воздухе: сам луч и слабый ореол выше его границы. */
  LIT = /* glsl */ `
  vec3 lit( vec3 p ) { if ( aHLP.w < 0.01 ) return vec3( 0.0 ); vec3 h = p - aHLP.xyz; float z = dot( h, aHLD ); if ( z < 0.25 ) return vec3( 0.0 );
    float x = dot( h, vec3( -aHLD.z, 0.0, aHLD.x ) ), a = min( abs( x - 0.6 ), abs( x + 0.6 ) ) / z, e = h.y / z;
    float spill = exp( -a * a * 9.0 - max( e, 0.0 ) * 7.0 ) * 0.30 / ( 1.0 + z * z * 0.012 ) * smoothstep( -0.5, -0.1, e );
    return vec3( 1.0, 0.84, 0.62 ) * aHLP.w * ( beam( h, -0.6 ) + beam( h, 0.6 ) + spill ) * smoothstep( 0.25, 1.2, z ); }`,
  mat = (name: string, uniforms: Record<string, THREE.IUniform>, vertexShader: string, fragmentShader: string) =>
    new THREE.ShaderMaterial({
      name, uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
/** Повторы прямоугольника: iS — четыре случайных числа, iK — вид. */
function many(kinds: number[], salt: number) {
  const n = kinds.reduce((a, b) => a + b, 0),
    g = new THREE.InstancedBufferGeometry(),
    quad = new THREE.PlaneGeometry(2, 1),
    s = new Float32Array(n * 4),
    k = new Float32Array(n);
  for (let i = 0; i < n * 4; i++) s[i] = fract(Math.sin((i + salt) * 12.9898) * 43758.5453);
  for (let i = 0, j = 0, left = kinds[0]; i < n; i++, left--) {
    while (left <= 0) left = kinds[++j];
    k[i] = j;
  }
  g.index = quad.index;
  g.setAttribute('position', quad.attributes.position);
  g.setAttribute('iS', new THREE.InstancedBufferAttribute(s, 4));
  g.setAttribute('iK', new THREE.InstancedBufferAttribute(k, 1));
  g.instanceCount = n;
  return g;
}
export function createRain(ctx: Ctx) {
  const [far, near, hits, dust] = COUNT[ctx.quality.level],
    v3 = () => ({ value: new THREE.Vector3() }),
    uO = v3(),
    uC = v3(),
    uO1 = v3(),
    uC1 = v3(),
    uO2 = v3(),
    uC2 = v3(),
    fall = BOX.map(() => new THREE.Vector3());
  const rain = new THREE.Mesh(
    many([far, near], 1),
    mat(
      'rain',
      { ...U, uO, uC, uO1, uC1 },
      /* glsl */ `attribute vec4 iS; attribute float iK; uniform vec3 uO, uC, uO1, uC1; varying vec3 vC; varying vec3 q; ${COMMON} ${LIT}
        void main() { bool b1 = iK > 0.5; vec3 B = b1 ? ${g3(BOX[1])} : ${g3(BOX[0])}, p = ( b1 ? uC1 : uC ) + ( fract( iS.xyz + ( b1 ? uO1 : uO ) / B ) - 0.5 ) * B;
          /* штрих — путь капли относительно машины за время кадра: на ходу дождь летит навстречу */
          float sp = 0.85 + 0.3 * iS.w; vec3 v = vec3( 0.6, -8.5 * sp, 0.3 ) - aVEL; float vl = length( v ); vec3 ax = v / vl, to = cameraPosition - p; float d = length( to );
          vec3 o = p, s = normalize( cross( ax, to ) ); float w = max( b1 ? 0.0021 : 0.0016, d * ( b1 ? 0.0011 : 0.00075 ) ); q = vec3( position.xy, iS.w * 40.0 ); p += s * position.x * w + ax * position.y * vl * ( b1 ? 0.016 : 0.020 );
          vec3 L; float fade;
          if ( b1 ) { /* в луче редкие капли вспыхивают намного ярче соседних */ float h = fract( iS.w * 57.31 ); /* дальше видны только самые яркие: улица за дождём читается */ float n = smoothstep( 17.0, 5.0, d ); L = lit( o ) * ( 0.42 * n * n + 7.5 * h * h * h * h * ( 0.25 + 0.75 * n ) ); fade = smoothstep( 0.02, 0.25, o.y ) * smoothstep( 2.2, 3.6, d ) * step( 0.55 * ( 1.0 - n ), fract( iS.w * 91.7 ) ); }
          else { L = streetHue( o.xz, 0.0 ) * 0.060 + aGLOW * 0.010; fade = smoothstep( 1.6, 3.5, d ) * smoothstep( 15.0, 9.0, d ) * min( 1.0, 1.44 / d ); }
          vC = L * fade * smoothstep( 0.0, 1.0, aRAIN * 1.3 - fract( iS.w * 13.7 ) * 0.5 ) * ( 1.0 - aCOVER );
          gl_Position = max( vC.r, max( vC.g, vC.b ) ) < 0.002 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
      /* капля дрожит в полёте: штрих — цепочка бликов */
      /* glsl */ `varying vec3 vC; varying vec3 q; void main() { float a = ( 1.0 - q.x * q.x ) * ( 0.25 - q.y * q.y ) * 4.0, s = sin( q.y * 17.0 + q.z ); gl_FragColor = vec4( vC * a * ( 0.45 + 1.1 * s * s ), 0.0 ); }`,
    ),
  );
  const spray = new THREE.Mesh(
    many([hits, dust], 5000),
    mat(
      'spray',
      { ...U, uO2, uC2, uN: { value: dust } },
      /* glsl */ `attribute vec4 iS; attribute float iK; uniform vec3 uO2, uC2; varying vec3 vC; varying vec4 q; ${COMMON} ${LIT}
        void main() { vec3 p; float wet = smoothstep( 0.05, 0.6, aRAIN ) * ( 1.0 - aCOVER );
          if ( iK < 0.5 ) { /* коронка: у каждого места свои часы, новый удар — новое место */
            float T = 0.13 + 0.12 * iS.w, c = aTIME / T + iS.z * 7.0, n = floor( c ), t = fract( c ); vec2 B = vec2( ${BOX[2].x.toFixed(1)}, ${BOX[2].z.toFixed(1)} ), h = h22( iS.xy * 611.0 + n * 0.37 ), r = h22( h * 97.0 + 3.0 );
            p = vec3( uC2.x, 0.012, uC2.z ); p.xz += ( fract( h + uO2.xz / B ) - 0.5 ) * B; float s = 0.013 + 0.038 * r.x * r.x, d = distance( p, cameraPosition );
            vC = lit( p + vec3( 0.0, 0.03, 0.0 ) ) * wet * ( 1.0 - t * t ) * ( 0.30 + 1.5 * r.y * r.y * r.y ) * step( r.x, aRAIN + 0.1 ); q = vec4( position.x, position.y + 0.5, t, iS.w * 60.0 );
            vec3 x = normalize( vec3( p.z - cameraPosition.z, 0.0, cameraPosition.x - p.x ) ); p += x * position.x * s * 1.2 + vec3( 0.0, ( position.y + 0.5 ) * s * 2.1, 0.0 ); }
          else { /* пыль стоит в луче, рисунок в ней летит навстречу */
            float z = 1.6 + 11.0 * iS.x * iS.x + iS.y * 1.5, sd = iS.z > 0.5 ? 0.6 : -0.6; vec3 r = vec3( -aHLD.z, 0.0, aHLD.x ); p = aHLP.xyz + aHLD * z + r * ( sd * ( 1.0 + z * 0.06 ) + ( iS.w - 0.5 ) * z * 0.35 ); p.y = aHLP.y - 0.05 - z * 0.012;
            vec3 to = normalize( cameraPosition - p ), x = normalize( cross( vec3( 0.0, 1.0, 0.0 ), to ) ), y = cross( to, x ); float s = 0.45 + z * 0.17; vC = vec3( 1.0, 0.84, 0.62 ) * aHLP.w * wet * 0.017 / ( 1.0 + z * z * 0.035 );
            q = vec4( position.x, position.y * 2.0, 2.0, iS.w * 60.0 ); p += x * position.x * s + y * position.y * 2.0 * s * 0.62; }
          vP = p; gl_Position = max( vC.r, vC.b ) < 0.0008 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`.replace('varying vec4 q;', 'varying vec4 q; varying vec3 vP;'),
      /* glsl */ `varying vec3 vC; varying vec4 q; varying vec3 vP; ${COMMON}
        void main() { float a = 0.0;
          if ( q.z > 1.5 ) { float r = dot( q.xy, q.xy ); if ( r > 1.0 ) discard; vec2 u = q.xy * 0.16 + vec2( q.w, q.w * 0.7 - aTIME * 0.21 ); a = ( 1.0 - r ) * ( 1.0 - r ) * smoothstep( 0.25, 0.85, texture2D( tN, u ).r * 0.7 + texture2D( tN, u * 2.3 ).g * 0.4 ) * smoothstep( 0.0, 0.35, vP.y ); }
          else { /* коронка: стенка с зубцами растёт из точки, раскрывается и рвётся на брызги */
            float t = q.z, w = 0.16 + 0.40 * t, u = q.x / w, H = 2.2 * t * ( 1.0 - t ) * ( 0.7 + 0.3 * sin( q.w ) ), top = H * ( 0.80 + 0.12 * sin( u * 11.0 + q.w * 3.0 ) + 0.10 * sin( u * 5.0 - q.w ) ) * ( 0.65 + 0.35 * u * u );
            a = smoothstep( 1.15, 0.7, abs( u ) ) * smoothstep( top + 0.10, top - 0.06, q.y ) * ( 0.05 + 0.22 * u * u + 0.30 * smoothstep( top - 0.25, top, q.y ) ) * ( 1.0 - t );
            for ( int i = 0; i < 6; i ++ ) { vec2 h = fract( sin( vec2( float( i ) * 7.3 + q.w, float( i ) * 3.1 + q.w * 1.7 ) ) * vec2( 91.7, 47.3 ) ), v = vec2( ( h.x - 0.5 ) * 2.1, 0.8 + 2.4 * h.y ), dd = q.xy - vec2( ( h.x - 0.5 ) * 0.3, 0.0 ) - v * t * vec2( 1.0, 1.0 - t * 0.9 );
              /* брызги — круглые точки, отрываются от кромки, а не растут из земли */ a += exp( -dot( dd, dd ) * ( 420.0 + 900.0 * fract( h.x * 7.7 ) ) ) * ( 0.6 + h.y ) * smoothstep( 0.10, 0.25, t ) * ( 1.0 - t * t ); }
            /* круг на воде, видимый почти с ребра */ vec2 e = vec2( q.x / ( 0.25 + 0.7 * t ), q.y * 9.0 - 0.6 ); float ring = length( e ); a += 0.35 * smoothstep( 0.35, 0.0, abs( ring - 1.0 ) ) * ( 1.0 - t ) * step( q.y, 0.2 ); }
          gl_FragColor = vec4( vC * a, 0.0 ); }`,
    ),
  );
  for (const [m, n, o] of [[rain, 'rain', 920], [spray, 'spray', 915]] as const) {
    m.name = n;
    m.frustumCulled = false;
    m.renderOrder = o;
    m.userData.noMirror = true;
    ctx.scene.add(m);
  }
  /** Коробка едет, капли в ней стоят в координатах сцены. */
  const put = (i: number, c: THREE.Vector3, o: THREE.Vector3) => {
    const B = BOX[i],
      f = fall[i];
    o.set(fract((f.x - c.x) / B.x) * B.x, fract((f.y - c.y) / B.y) * B.y, fract((f.z - c.z) / B.z) * B.z);
  };
  return {
    rain,
    spray,
    update(dt: number) {
      rain.visible = ctx.env.rain > 0.01;
      spray.visible = rain.visible && ctx.car.rpm > 0.01;
      if (!rain.visible) return;
      for (const i of [0, 1]) {
        const f = fall[i],
          B = BOX[i];
        f.x = (f.x + 0.6 * dt) % B.x;
        f.y = (f.y - 8.5 * dt) % B.y;
        f.z = (f.z + 0.3 * dt) % B.z;
      }
      const e = ctx.camera.matrixWorld.elements,
        m = ctx.car.matrix.elements;
      put(0, uC.value.set(e[12] - e[8] * 7, e[13] + 1.5, e[14] - e[10] * 7), uO.value);
      put(1, uC1.value.set(m[12] - m[8] * 11, 2.1, m[14] - m[10] * 11), uO1.value);
      put(2, uC2.value.set(m[12] - m[8] * 10.5, 0, m[14] - m[10] * 10.5), uO2.value);
    },
  };
}
