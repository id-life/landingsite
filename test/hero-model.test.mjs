// The hero dragon as scripts/optimize-models.mjs writes it (hero()): float positions on a 1/512 grid of the model's
// units, the 8-bit normals and the indices as encoded before, and no texture coordinates (the glass reads none). The
// model is parsed here exactly as the site loads it: three-stdlib's GLTFLoader with its Meshopt decoder.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { GLTFLoader, MeshoptDecoder } from 'three-stdlib';
import MODELS from '@/components/gl/models-manifest.json';

const GRID = 2 ** 9;

async function loadHero() {
  const bytes = readFileSync(fileURLToPath(new URL(`../public${MODELS.hero}`, import.meta.url)));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder());
  const gltf = await new Promise((resolve, reject) =>
    loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '', resolve, reject),
  );
  return gltf.scene.getObjectByName('logo');
}

describe('hero model', () => {
  test('the logo mesh DragonModel draws is in the file', async () => {
    const logo = await loadHero();
    expect(logo?.isMesh).toBe(true);
    expect(logo.geometry.index.count).toBe(19650);
    expect(logo.geometry.attributes.position.count).toBe(5009);
  });

  test('positions are float, on the 1/512 grid', async () => {
    const { position } = (await loadHero()).geometry.attributes;
    expect(position.array).toBeInstanceOf(Float32Array);
    expect(position.normalized).toBe(false);
    expect(Array.from(position.array).every((value) => Number.isInteger(value * GRID))).toBe(true);
  });

  test('normals stay 8-bit and there are no texture coordinates', async () => {
    const { attributes } = (await loadHero()).geometry;
    expect(Object.keys(attributes).sort()).toEqual(['normal', 'position']);
    expect(attributes.normal.array).toBeInstanceOf(Int8Array);
    expect(attributes.normal.normalized).toBe(true);
  });
});
