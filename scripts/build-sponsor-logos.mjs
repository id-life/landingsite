// Spectrum's "Proudly Supporting" logos as WebP at the size they are drawn (PERF). The PNGs beside them are the
// sources (up to 1360 px wide, 547 kB for the nineteen) and stay in place; spectrumData.tsx names the WebP files.
//   node scripts/build-sponsor-logos.mjs     writes public/imgs/investments/sponsors/<name>.webp
//
// Each size is the device pixels of the logo's largest drawing, never more than its source:
//   - the laptop deck at every tier-1 window up to 2560x1440, at 2x, with the 1.1 hover scale (and 3440x1440 at 1x);
//   - the phone deck at 3x (360 to 430 px wide) and the upright tablet at 2x (744 and 768 px wide).
// The drawn sizes were measured on the build (the logo's object-fit box) on 2026-12-15. Each size is a whole fraction
// of its source (3/4, 3/5, ...), so the aspect ratio is exactly the source's and the browser lays every logo out in the
// same box: measured on both decks, no box in Spectrum moved, not even by 1/64 px (a size off the ratio by 1/35,000
// moved a logo and its neighbours by 1/64 px on the phone).
// Encoded near-lossless (no channel moves by more than 4 of 255). Rendered in Chromium at every measured size, each
// differs from its PNG less than the PNG differs from itself moved by half a pixel.
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const DIR = new URL('../public/imgs/investments/sponsors/', import.meta.url);

/** The WebP size of each source PNG, [width, height]; a source already at or below its need is only re-encoded. */
const SIZES = {
  '2060-longevity': [522, 99],
  'aging-brain': [498, 219],
  ardd: [180, 120],
  'beyond-tomorrow': [501, 60],
  biohackerdao: [424, 120],
  'brain-resilience': [415, 190],
  cornerstone: [680, 65],
  hackaging: [396, 55],
  'healthy-longevity': [186, 180],
  'heart-aging': [498, 219],
  lifespan: [465, 129],
  'longevity-science': [438, 144],
  'nakauchi-lab': [600, 158],
  'public-longevity': [484, 120],
  'revive-me': [306, 144],
  'time-pie': [699, 180],
  vitalism: [444, 126],
  vitalist_bay: [338, 96],
  xprize: [402, 102],
};

let before = 0;
let after = 0;
for (const [name, [width, height]] of Object.entries(SIZES)) {
  const source = fileURLToPath(new URL(`${name}.png`, DIR));
  const target = fileURLToPath(new URL(`${name}.webp`, DIR));
  const meta = await sharp(source).metadata();
  if (width > meta.width || height > meta.height) throw new Error(`${name}: ${width}x${height} is larger than its source`);
  if (width * meta.height !== height * meta.width) throw new Error(`${name}: ${width}x${height} is not its source's ratio`);
  let image = sharp(source);
  if (width !== meta.width) image = image.resize(width, height, { fit: 'fill', kernel: 'lanczos3' });
  await image.webp({ nearLossless: true, quality: 60, effort: 6 }).toFile(target);
  const [was, now] = [statSync(source).size, statSync(target).size];
  before += was;
  after += now;
  console.log(`${name}: ${meta.width}x${meta.height} ${was} B -> ${width}x${height} ${now} B`);
}
console.log(`total ${before} B -> ${after} B`);
