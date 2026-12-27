/**
 * The wander of the Portfolio particles: two-dimensional value noise with the shape p5.js 1.11's noise() had at its
 * defaults, written for this site (A9; p5 is no longer loaded, and its source is LGPL). The shape is what the eye sees,
 * so it is kept exactly:
 * - a lattice of 4096 random values in [0, 1), drawn from Math.random the first time any particle asks for noise and
 *   shared by every sketch on the page, the point (x, y) of the lattice at index x + 16 y, wrapping at 4096;
 * - between lattice points, a cosine-weighted blend along x, then along y;
 * - four octaves, each at twice the frequency and half the weight of the one before (0.5, 0.25, 0.125, 0.0625);
 * - negative coordinates are mirrored.
 * The arithmetic, including the order of each addition, is p5's, so the same random lattice gives the same values to
 * the last bit and the particles take the same paths (test/particle-sketch.test.mjs holds values p5 returned).
 *
 * `light` reads the cosines from a table instead (each at most 0.0008 off): a fifth of the time, for the phone's logos
 * while nobody touches them, where the noise was nine tenths of the arithmetic of a page that lies open.
 */
const LATTICE_SIZE = 4096;
const LATTICE_MASK = LATTICE_SIZE - 1;
/** One step in y moves 16 places along the lattice. */
const ROW_STRIDE = 16;
const OCTAVES = 4;
const FALLOFF = 0.5;

let lattice: Float64Array | null = null;

/** Cosine easing of a fraction in [0, 1): 0 at 0, 1 at 1, with a flat start and end. */
function ease(t: number) {
  return 0.5 * (1 - Math.cos(t * Math.PI));
}

const EASE_STEPS = 1024;
let easeTable: Float64Array | null = null;

/** Noise at (x, y), in [0, 1) times the sum of the octave weights (0.9375). */
export function noise2(x: number, y: number, light = false): number {
  if (!lattice) {
    lattice = new Float64Array(LATTICE_SIZE);
    for (let i = 0; i < LATTICE_SIZE; i += 1) lattice[i] = Math.random();
  }
  if (light && !easeTable) easeTable = Float64Array.from({ length: EASE_STEPS + 1 }, (_, i) => ease(i / EASE_STEPS));
  const values = lattice;
  const table = light ? easeTable : null;
  const px = x < 0 ? -x : x;
  const py = y < 0 ? -y : y;
  let cellX = Math.floor(px);
  let cellY = Math.floor(py);
  let fracX = px - cellX;
  let fracY = py - cellY;
  let sum = 0;
  let weight = 0.5;
  for (let octave = 0; octave < OCTAVES; octave += 1) {
    const corner = cellX + cellY * ROW_STRIDE;
    const easeX = table ? table[(fracX * EASE_STEPS + 0.5) | 0] : ease(fracX);
    const easeY = table ? table[(fracY * EASE_STEPS + 0.5) | 0] : ease(fracY);
    let top = values[corner & LATTICE_MASK];
    top += easeX * (values[(corner + 1) & LATTICE_MASK] - top);
    let bottom = values[(corner + ROW_STRIDE) & LATTICE_MASK];
    bottom += easeX * (values[(corner + ROW_STRIDE + 1) & LATTICE_MASK] - bottom);
    top += easeY * (bottom - top);
    sum += top * weight;
    weight *= FALLOFF;
    // The next octave: twice the frequency, carrying a whole step out of the fraction.
    cellX *= 2;
    fracX *= 2;
    cellY *= 2;
    fracY *= 2;
    if (fracX >= 1) {
      cellX += 1;
      fracX -= 1;
    }
    if (fracY >= 1) {
      cellY += 1;
      fracY -= 1;
    }
  }
  return sum;
}

/** Forgets the lattice (unit tests: the next call draws a new one from Math.random). */
export function resetNoise() {
  lattice = null;
}
