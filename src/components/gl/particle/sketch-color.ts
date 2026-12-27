/**
 * The colours of the particle logos, computed as p5.js 1.11 computed them in RGB mode (A9: the sketches no longer
 * load p5). The look of a logo depends on these numbers, not only on the colours they name:
 * - a colour keeps its channels as whole levels (0-255) and its alpha as an unrounded fraction, and is drawn as the
 *   string `rgba(r,g,b,alpha)` built from exactly those;
 * - lerpColor starts from the whole levels, so a particle's colour moves towards its target in rounded steps and stops
 *   short of it when a step rounds to nothing (a slow particle ends a few levels away from its logo's colour, which the
 *   logos have always shown).
 * Every operation below is the same floating-point expression, in the same order, as p5's (Color._parseInputs,
 * _calculateLevels, toString and lerpColor), so the strings, and so the pixels, are identical. A colour is immutable:
 * particles share them by reference, as they shared p5.Color objects.
 */
export type SketchColor = {
  /** Red, green, blue and alpha as whole levels, 0-255 (p5's `levels`). */
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
  /** Alpha as a fraction, unrounded (p5's `_array[3]`): the string carries this one. */
  readonly alpha: number;
  /** The fill style the canvas is given. */
  readonly css: string;
  /** The style is 'rgba(0,0,0,0)', which p5 never drew: a point or a filled shape in it is skipped. */
  readonly empty: boolean;
};

// Constrains a channel to [0, 1] as p5's numeric branch does (a NaN passes through, as there).
function clampChannel(value: number) {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function fromFractions(red: number, green: number, blue: number, alpha: number): SketchColor {
  const r = Math.round(red * 255);
  const g = Math.round(green * 255);
  const b = Math.round(blue * 255);
  const css = `rgba(${r},${g},${b},${alpha})`;
  return { r, g, b, a: Math.round(alpha * 255), alpha, css, empty: css === 'rgba(0,0,0,0)' };
}

/** p5's color(r, g, b) and color(r, g, b, a): channels and alpha on 0-255, alpha opaque when left out. */
export function rgbColor(red: number, green: number, blue: number, alpha?: number): SketchColor {
  return fromFractions(
    clampChannel(red / 255),
    clampChannel(green / 255),
    clampChannel(blue / 255),
    clampChannel(typeof alpha === 'number' ? alpha / 255 : 1),
  );
}

/** p5's color(gray) and color(gray, alpha): a grey level and alpha on 0-255. */
export function grayColor(gray: number, alpha?: number): SketchColor {
  const level = Math.max(Math.min(gray / 255, 1), 0);
  return fromFractions(level, level, level, Math.max(Math.min(typeof alpha === 'number' ? alpha / 255 : 1, 1), 0));
}

/** Colours at most this far apart in each channel (of 255) cannot be told apart on a dot of a few pixels. */
const NEAR_LEVELS = 3;

/** Where a level stops when it is faded by lerpColor frame after frame: a step of less than half a level is none. */
function settledLevel(from: number, to: number, amount: number) {
  if (to > from) return Math.max(from, Math.floor(to - 0.5 / amount) + 1);
  return Math.min(from, Math.floor(to + 0.5 / amount));
}

/**
 * A number for the colour a fade from `from` to `to` ends in. Colours with the same number are near ones (isNearColor),
 * so particles in its order are drawn with few changes of fill.
 */
export function settledColorKey(from: SketchColor, to: SketchColor, amount: number) {
  const cell = (start: number, end: number) => Math.floor(settledLevel(start, end, amount) / (NEAR_LEVELS + 1));
  return (cell(from.r, to.r) * 256 + cell(from.g, to.g)) * 256 + cell(from.b, to.b);
}

/** Whether one colour can be drawn for the other. */
export function isNearColor(a: SketchColor, b: SketchColor) {
  return (
    a.alpha === b.alpha &&
    Math.abs(a.r - b.r) <= NEAR_LEVELS &&
    Math.abs(a.g - b.g) <= NEAR_LEVELS &&
    Math.abs(a.b - b.b) <= NEAR_LEVELS
  );
}

/**
 * p5's lerpColor(from, to, amount) in RGB mode. Returns `from` itself when the result is the same colour (the same
 * levels and the same alpha fraction, so the same string): a settled particle allocates nothing.
 */
export function lerpColor(from: SketchColor, to: SketchColor, amount: number): SketchColor {
  const amt = Math.max(Math.min(amount, 1), 0);
  const fr = from.r / 255;
  const fg = from.g / 255;
  const fb = from.b / 255;
  const fa = from.a / 255;
  const red = clampChannel(((amt * (to.r / 255 - fr) + fr) * 255) / 255);
  const green = clampChannel(((amt * (to.g / 255 - fg) + fg) * 255) / 255);
  const blue = clampChannel(((amt * (to.b / 255 - fb) + fb) * 255) / 255);
  const alpha = clampChannel(((amt * (to.a / 255 - fa) + fa) * 255) / 255);
  if (
    alpha === from.alpha &&
    Math.round(red * 255) === from.r &&
    Math.round(green * 255) === from.g &&
    Math.round(blue * 255) === from.b
  ) {
    return from;
  }
  return fromFractions(red, green, blue, alpha);
}
