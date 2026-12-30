// Spectrum's "Proudly Supporting" logos as lossless WebP (PERF). The PNGs beside them are the sources and stay in place
// (tabs still open on an earlier deployment ask for them); spectrumData.tsx names the WebP files.
//   node scripts/build-sponsor-logos.mjs     writes public/imgs/investments/sponsors/<name>.webp
//
// Each WebP has its PNG's own pixel size and the same pixels. The logos are drawn in the layout unit (0.8333vw on the
// laptop deck), so their drawn size grows with the window: about 75 CSS px tall, 150 device px, on a 2560 px wide
// retina screen, more on a wider one. A smaller file would be resampled up there and look softer, so none is resized.
// Lossless, and checked here: after encoding, every pixel the browser draws (colour times alpha, and alpha) is the
// PNG's, or the script fails. Only the colour of fully transparent pixels may change, which nothing draws.
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const DIR = new URL('../public/imgs/investments/sponsors/', import.meta.url);

/** The PNG logos spectrumData.tsx draws (sundial-initiative is a WebP already; vitalist-bay.png is unused). */
const NAMES = [
  '2060-longevity',
  'aging-brain',
  'ardd',
  'beyond-tomorrow',
  'biohackerdao',
  'brain-resilience',
  'cornerstone',
  'h2l',
  'hackaging',
  'healthy-longevity',
  'heart-aging',
  'lifespan',
  'longevity-science',
  'nakauchi-lab',
  'public-longevity',
  'revive-me',
  'time-pie',
  'vitalism',
  'vitalist_bay',
  'xprize',
];

/** RGBA pixels with the colour multiplied by alpha: what compositing draws, the same for any colour under alpha 0. */
async function drawn(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    for (let c = 0; c < 3; c += 1) data[i + c] = Math.round((data[i + c] * alpha) / 255);
  }
  return { data, width: info.width, height: info.height };
}

let before = 0;
let after = 0;
for (const name of NAMES) {
  const source = fileURLToPath(new URL(`${name}.png`, DIR));
  const target = fileURLToPath(new URL(`${name}.webp`, DIR));
  await sharp(source).webp({ lossless: true, effort: 6 }).toFile(target);
  const [png, webp] = await Promise.all([drawn(source), drawn(target)]);
  if (png.width !== webp.width || png.height !== webp.height || !png.data.equals(webp.data)) {
    throw new Error(`${name}: the WebP does not draw exactly as its PNG`);
  }
  const [was, now] = [statSync(source).size, statSync(target).size];
  before += was;
  after += now;
  console.log(`${name}: ${png.width}x${png.height} ${was} B -> ${now} B`);
}
console.log(`total ${before} B -> ${after} B`);
