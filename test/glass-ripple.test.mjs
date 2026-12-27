// The phone dragon's ripple at the vertices (src/components/gl/model/vision/glassRipple.ts): the cut mesh is the same
// surface, the noise interpolated on it is the noise computed at every point (within a few per cent of its size), and
// the shader rewrite still fits the installed MeshTransmissionMaterial.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader, MeshoptDecoder } from 'three-stdlib';
import { beforeAll, describe, expect, test } from 'vitest';
import MODELS from '@/components/gl/models-manifest.json';
import { cutLongEdges, maxRippleEdge, rippleAtVertices } from '@/components/gl/model/vision/glassRipple';

/** The dragon's world scale on a 428 px phone (0.14 in a hero group fitted to the window). */
const WORLD = 0.051;
/** The looks of visionGLConfig that ripple, by the ripple's scale. */
const SCALES = [0.15, 1, 0.1, 0.3, 0.5];

const fract = (x) => x - Math.floor(x);
const random3 = (x, y, z) => {
  const j = 4096 * Math.sin(x * 17 + y * 59.4 + z * 15);
  return [fract(64 * j) - 0.5, fract(8 * j) - 0.5, fract(512 * j) - 0.5];
};
const step = (a) => (a >= 0 ? 1 : 0);
function simplex(p) {
  const F = 0.3333333;
  const G = 0.1666667;
  const f = (p[0] + p[1] + p[2]) * F;
  const s = p.map((v) => Math.floor(v + f));
  const t = (s[0] + s[1] + s[2]) * G;
  const x = p.map((v, i) => v - s[i] + t);
  const e = [step(x[0] - x[1]), step(x[1] - x[2]), step(x[2] - x[0])];
  const corners = [
    [0, 0, 0],
    [e[0] * (1 - e[2]), e[1] * (1 - e[0]), e[2] * (1 - e[1])],
    [1 - e[2] * (1 - e[0]), 1 - e[0] * (1 - e[1]), 1 - e[1] * (1 - e[2])],
    [1, 1, 1],
  ];
  let sum = 0;
  corners.forEach((c, k) => {
    const v = x.map((value, i) => value - c[i] + k * G);
    const w = Math.max(0.6 - (v[0] ** 2 + v[1] ** 2 + v[2] ** 2), 0) ** 4;
    const r = random3(s[0] + c[0], s[1] + c[1], s[2] + c[2]);
    sum += w * (r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  });
  return 52 * sum;
}
const fractal = (p) => [1, 2, 4, 8].reduce((sum, f) => sum + (0.5333333 / f) * simplex(p.map((v) => v * f)), 0);
const ripple = ([x, y, z], s) => [
  fractal([x * s, y * s, z * s]),
  fractal([z * s, x * s, y * s]),
  fractal([y * s, x * s, z * s]),
];

let dragon;
beforeAll(async () => {
  const bytes = readFileSync(fileURLToPath(new URL(`../public${MODELS.hero}`, import.meta.url)));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder());
  const gltf = await new Promise((resolve, reject) =>
    loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '', resolve, reject),
  );
  dragon = gltf.scene.getObjectByName('logo').geometry;
});

/** Triangles as three corners in world units, and their areas. */
function triangles(geometry) {
  const { position } = geometry.attributes;
  const index = geometry.index.array;
  const corner = (i) => [position.getX(i) * WORLD, position.getY(i) * WORLD, position.getZ(i) * WORLD];
  const out = [];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [corner(index[t]), corner(index[t + 1]), corner(index[t + 2])];
    const u = b.map((v, i) => v - a[i]);
    const w = c.map((v, i) => v - a[i]);
    const area = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
    out.push({ a, b, c, area });
  }
  return out;
}

describe('the cut mesh', () => {
  test('is the same surface: the same area, facing the same way, no edge over the limit', () => {
    const cut = cutLongEdges(dragon, 0.12 / WORLD);
    const area = (list) => list.reduce((sum, t) => sum + t.area, 0);
    const before = triangles(dragon);
    const after = triangles(cut);
    expect(after.length).toBeGreaterThan(before.length);
    expect(after.length).toBeLessThan(30000);
    expect(area(after)).toBeCloseTo(area(before), 4);
    const longest = Math.max(
      ...after.flatMap(({ a, b, c }) =>
        [
          [a, b],
          [b, c],
          [c, a],
        ].map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])),
      ),
    );
    expect(longest).toBeLessThanOrEqual(0.12 + 1e-6);
    // The sum of the triangles' oriented areas: turned triangles would change it.
    const oriented = (list) =>
      list.reduce(
        (sum, { a, b, c }) => {
          const u = b.map((v, i) => v - a[i]);
          const w = c.map((v, i) => v - a[i]);
          return [sum[0] + u[1] * w[2] - u[2] * w[1], sum[1] + u[2] * w[0] - u[0] * w[2], sum[2] + u[0] * w[1] - u[1] * w[0]];
        },
        [0, 0, 0],
      );
    oriented(after).forEach((v, i) => expect(v).toBeCloseTo(oriented(before)[i], 4));
  });

  test('a shared edge is cut once, at one point for both triangles (no crack)', () => {
    const square = new THREE.BufferGeometry();
    square.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    square.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    square.setIndex([0, 1, 2, 0, 2, 3]);
    const cut = cutLongEdges(square, 1.2);
    // Only the diagonal is over 1.2: one new vertex, four triangles.
    expect(cut.attributes.position.count).toBe(5);
    expect(cut.index.count).toBe(12);
    expect([cut.attributes.position.getX(4), cut.attributes.position.getY(4)]).toEqual([0.5, 0.5]);
  });
});

describe('the ripple interpolated on it', () => {
  test.each(SCALES)('scale %s: within a few per cent of the ripple at every point', (scale) => {
    const edge = maxRippleEdge({ distortion: 1, distortionScale: scale });
    const list = triangles(cutLongEdges(dragon, edge / WORLD));
    let error = 0;
    let size = 0;
    const N = 1500;
    const total = list.reduce((sum, t) => sum + t.area, 0);
    let at = 0;
    let passed = list[0].area;
    for (let k = 0; k < N; k++) {
      while (passed < ((k + 0.5) / N) * total) passed += list[++at].area;
      const { a, b, c } = list[at];
      // Weights that visit the triangles' insides evenly enough, without randomness.
      let u = fract(k * 0.754877666);
      let v = fract(k * 0.569840291);
      if (u + v > 1) [u, v] = [1 - u, 1 - v];
      const w = 1 - u - v;
      const point = a.map((value, i) => value * w + b[i] * u + c[i] * v);
      const [exact, ra, rb, rc] = [point, a, b, c].map((p) => ripple(p, scale));
      exact.forEach((value, i) => {
        error += (value - (ra[i] * w + rb[i] * u + rc[i] * v)) ** 2;
        size += value ** 2;
      });
    }
    expect(Math.sqrt(error / size)).toBeLessThan(0.05);
  });

  test('the look without a ripple keeps the mesh as it is', () => {
    expect(maxRippleEdge({ distortion: 0, distortionScale: 0.5 })).toBeNull();
  });
});

describe('the shader', () => {
  test('the installed MeshTransmissionMaterial is the one the rewrite was written for', () => {
    const require = createRequire(import.meta.url);
    const drei = readFileSync(
      require.resolve('@react-three/drei').replace(/index\.[a-z.]+$/, 'core/MeshTransmissionMaterial.js'),
      'utf8',
    );
    const shader = {
      vertexShader: 'void main() {\n\tvWorldPosition = worldPosition.xyz;\n}',
      fragmentShader: drei,
    };
    rippleAtVertices(shader);
    expect(shader.fragmentShader).toContain('distortionNormal = vRipple;');
    expect(shader.fragmentShader).not.toMatch(/distortionNormal = distortion \*/);
    expect(shader.vertexShader).toMatch(/float snoiseFractal\(vec3 m\)/);
    expect(shader.vertexShader).toMatch(/vRipple = distortion \* vec3\(snoiseFractal/);
    expect(shader.vertexShader.match(/vWorldPosition = worldPosition\.xyz;/g)).toHaveLength(1);
  });

  test('another source is refused, not half rewritten', () => {
    expect(() => rippleAtVertices({ vertexShader: '', fragmentShader: '' })).toThrow(/glassRipple/);
  });
});
