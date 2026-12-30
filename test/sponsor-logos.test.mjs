// PERF: Spectrum's institution logos are lossless WebP made from their PNG sources (scripts/build-sponsor-logos.mjs),
// never the PNGs (547 kB for the first nineteen). Each WebP has its PNG's own pixel size and draws exactly its pixels: the logos
// are drawn in the layout unit, so on a wide retina screen a smaller file would be resampled up and look softer.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, test } from 'vitest';

const root = new URL('../', import.meta.url);
const data = readFileSync(new URL('src/app/spectrum/_components/spectrumData.tsx', root), 'utf8');
const logos = [...data.matchAll(/'(\/imgs\/investments\/sponsors\/[^']+)'/g)].map((match) => match[1]);
const file = (path) => fileURLToPath(new URL(`public${path}`, root));

/** RGBA pixels with the colour multiplied by alpha: what compositing draws (any colour under alpha 0 draws nothing). */
async function drawn(path) {
  const { data: pixels, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < pixels.length; i += 4) {
    for (let c = 0; c < 3; c += 1) pixels[i + c] = Math.round((pixels[i + c] * pixels[i + 3]) / 255);
  }
  return { pixels, width: info.width, height: info.height };
}

describe('Spectrum institution logos', () => {
  test('every logo is named', () => {
    expect(logos.length).toBe(21);
  });

  test.each(logos)('%s is a WebP file that exists', (path) => {
    expect(path).toMatch(/\.webp$/);
    expect(existsSync(file(path))).toBe(true);
  });

  test.each(logos.filter((path) => existsSync(file(path.replace(/\.webp$/, '.png')))))(
    '%s has its PNG source pixel size and draws exactly its pixels',
    async (path) => {
      const [webp, png] = await Promise.all([drawn(file(path)), drawn(file(path.replace(/\.webp$/, '.png')))]);
      expect([webp.width, webp.height]).toEqual([png.width, png.height]);
      expect(webp.pixels.equals(png.pixels)).toBe(true);
    },
  );
});
