// PERF: Spectrum's institution logos are WebP at the size they are drawn (scripts/build-sponsor-logos.mjs), never their
// PNG sources (547 kB for nineteen), and each keeps its source's aspect ratio exactly, so the box the browser lays out
// for it is the same (a ratio off by 1/35,000 moved logos by 1/64 px on the phone).
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, test } from 'vitest';

const root = new URL('../', import.meta.url);
const data = readFileSync(new URL('src/app/spectrum/_components/spectrumData.tsx', root), 'utf8');
const logos = [...data.matchAll(/'(\/imgs\/investments\/sponsors\/[^']+)'/g)].map((match) => match[1]);
const file = (path) => fileURLToPath(new URL(`public${path}`, root));

describe('Spectrum institution logos', () => {
  test('every logo is named', () => {
    expect(logos.length).toBe(20);
  });

  test.each(logos)('%s is a WebP file that exists', (path) => {
    expect(path).toMatch(/\.webp$/);
    expect(existsSync(file(path))).toBe(true);
  });

  test.each(logos.filter((path) => existsSync(file(path.replace(/\.webp$/, '.png')))))(
    '%s is no larger than its PNG source and has exactly its aspect ratio',
    async (path) => {
      const webp = await sharp(file(path)).metadata();
      const png = await sharp(file(path.replace(/\.webp$/, '.png'))).metadata();
      expect(webp.width).toBeLessThanOrEqual(png.width);
      expect(webp.height).toBeLessThanOrEqual(png.height);
      expect(webp.width * png.height).toBe(webp.height * png.width);
    },
  );
});
