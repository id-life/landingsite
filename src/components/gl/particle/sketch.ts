import { restsThisFrame } from '@/motion/runtime';
import { isNearColor, type SketchColor } from './sketch-color';

/**
 * A particle sketch on a plain 2D canvas (A9). The Portfolio and Spectrum logos were p5.js 1.11 sketches; p5 (245 KB
 * gzip) drew them on the CPU through its own colour, vector and style objects (9 to 12 ms a frame for the phone's six
 * Portfolio fields at 4x CPU throttle, about twice what they take here). This is the part of p5 they used, with the
 * same results:
 * - the canvas: CSS size width x height, backing store times the device pixel ratio rounded up (p5's pixel density,
 *   read once), the same transform each frame;
 * - the frame loop: the sketch draws on an animation frame at most 60 times a second, by p5's own rule (a frame is
 *   drawn when 1000/60 - 5 ms have passed since the last one was due, so a 120 Hz screen draws every other frame);
 *   noLoop() lets an animation frame already requested draw once more, loop() draws at once when a frame is due, and
 *   redraw() draws now. A sketch made before the window's load event starts at that event, as p5 started.
 * - the pointer (for sketches that ask for it): mouseX / mouseY in canvas units, from the window's mouse, drag and touch
 *   events, measured against the canvas's box when the event arrives; mouseIsPressed;
 * - the primitives: point() is a filled circle of the stroke weight in the stroke colour (p5's point is arc + fill), and
 *   ellipse() a filled ellipse, with p5's arithmetic for the centre and radii and its rules for a zero weight and for
 *   the empty style.
 * One thing p5 did not have: a sketch that says so (mayRest) is drawn at half the rate while the phone lies untouched.
 * Animation frames are requested through window.requestAnimationFrame at each call, so the motion runtime's hold on
 * frames (MOT-03, src/motion/runtime.ts) applies to sketches as it applied to p5.
 */
const TARGET_FRAME_MS = 1000 / 60;
/** p5 draws a frame up to this much early rather than miss it when the screen's frames do not line up with 60 Hz. */
const FRAME_SLACK_MS = 5;
const TWO_PI = Math.PI * 2;

export type SketchProps = { [key: string]: unknown };

type PointerSource = {
  clientX: number;
  clientY: number;
  touches?: TouchList;
  changedTouches?: TouchList;
};

/** A part of a sketch, in its own (CSS px) units. */
export type SketchView = { x: number; y: number; width: number; height: number };

export class ParticleSketch<Props extends SketchProps = SketchProps> {
  setup?: () => void;
  draw?: () => void;
  updateWithProps?: (props: Props) => void;

  /** CSS size of the sketch, as given to createCanvas (not rounded). */
  width = 100;
  height = 100;
  /** The part of it the canvas element stands for (setView), in the sketch's own units. */
  private view: SketchView = { x: 0, y: 0, width: 100, height: 100 };
  /** The pointer in canvas units; 0, 0 until the first event, as in p5. */
  mouseX = 0;
  mouseY = 0;
  mouseIsPressed = false;
  canvas: HTMLCanvasElement | null = null;
  /**
   * Set by a sketch whose particles never rest: while the phone lies untouched (runtime.ts, isCalm) it is drawn every
   * other frame. `steps` is then how many frames the one being drawn stands for: the particles move that many times.
   */
  mayRest = false;
  steps = 1;
  private owed = 0;

  private readonly pixelDensity: number;
  private readonly node: HTMLElement;
  private context: CanvasRenderingContext2D | null = null;
  private fillStyle = '';
  /** The colour of the last point drawn, while the context still holds it. */
  private fillColor: SketchColor | null = null;
  /** The context's line width as p5 left it (the canvas starts at 1). */
  private lineWidth = 1;
  private looping = true;
  private setupDone = false;
  private inUserDraw = false;
  private lastTargetFrameTime = 0;
  private requestId = 0;
  private startListener: (() => void) | null = null;
  private readonly listeners: [string, EventListener][] = [];

  constructor(sketch: (instance: ParticleSketch<Props>) => void, node: HTMLElement, options: { pointer?: boolean } = {}) {
    this.pixelDensity = Math.ceil(window.devicePixelRatio) || 1;
    this.node = node;
    sketch(this);
    if (options.pointer) this.listenToPointer();
    if (document.readyState === 'complete') this.start();
    else {
      this.startListener = () => this.start();
      window.addEventListener('load', this.startListener, false);
    }
  }

  /**
   * Creates the canvas in the sketch's node (setup calls it once). `view` is the part of the sketch the canvas starts
   * with (setView); all of it when left out.
   */
  createCanvas(width: number, height: number, view: SketchView = { x: 0, y: 0, width, height }) {
    const canvas = document.createElement('canvas');
    this.node.appendChild(canvas);
    this.canvas = canvas;
    this.width = width;
    this.height = height;
    this.context = canvas.getContext('2d');
    this.applyView(view);
    // A context the browser lost comes back with its state reset: the fill style it holds is no longer the last one set.
    canvas.addEventListener('contextrestored', () => {
      this.fillStyle = '';
      this.fillColor = null;
    });
    return canvas;
  }

  /**
   * Has the canvas hold only this part of the sketch (its own units, kept to whole device pixels): what lies outside a
   * clipping box around it is not stored, cleared or composited. The sketch's size, its particles and its pointer
   * stay as they are, and every pixel of the part is the one the whole canvas had. For a sketch centred on its
   * container (webgl.css, the grid cell's canvas): the element is moved to where the part lies.
   */
  setView(next: SketchView) {
    const density = this.pixelDensity;
    const whole = next.x <= 0 && next.y <= 0 && next.width >= this.width && next.height >= this.height;
    const x = Math.floor(next.x * density) / density;
    const y = Math.floor(next.y * density) / density;
    const view = whole
      ? { x: 0, y: 0, width: this.width, height: this.height }
      : {
          x,
          y,
          width: Math.ceil((next.x + next.width - x) * density) / density,
          height: Math.ceil((next.y + next.height - y) * density) / density,
        };
    const now = this.view;
    if (view.x === now.x && view.y === now.y && view.width === now.width && view.height === now.height) return;
    this.applyView(view);
    // The whole sketch lies where the stylesheet puts it.
    if (this.canvas) this.canvas.style.transform = whole ? '' : `translate(${x - this.width / 2}px, ${y - this.height / 2}px)`;
  }

  private applyView(view: SketchView) {
    const { canvas } = this;
    if (!canvas) return;
    this.view = view;
    // Setting the size clears the canvas and puts its context back to the start, the fill style included.
    canvas.width = view.width * this.pixelDensity;
    canvas.height = view.height * this.pixelDensity;
    canvas.style.width = `${view.width}px`;
    canvas.style.height = `${view.height}px`;
    this.fillStyle = '';
    this.fillColor = null;
    this.resetMatrix();
  }

  /** Resumes the frame loop; draws at once when a frame is due. */
  loop() {
    if (this.looping) return;
    this.looping = true;
    if (this.setupDone) this.frame();
  }

  /** Stops the frame loop after the frame already requested (which still draws, as p5's did). */
  noLoop() {
    this.looping = false;
  }

  /** Draws one frame now, unless one is being drawn or setup has not run. */
  redraw() {
    if (this.inUserDraw || !this.setupDone || !this.draw) return;
    this.resetMatrix();
    this.inUserDraw = true;
    try {
      this.draw();
    } finally {
      this.inUserDraw = false;
    }
  }

  /** Stops the sketch for good: no more frames or events, and the canvas leaves the page. */
  remove() {
    if (this.startListener) window.removeEventListener('load', this.startListener, false);
    this.startListener = null;
    this.looping = false;
    if (this.requestId) window.cancelAnimationFrame(this.requestId);
    this.listeners.forEach(([type, listener]) => window.removeEventListener(type, listener));
    this.listeners.length = 0;
    this.canvas?.remove();
  }

  /** Clears the whole canvas to transparent. */
  clear() {
    const ctx = this.context;
    if (!ctx) return;
    ctx.save();
    this.resetMatrix();
    ctx.clearRect(this.view.x, this.view.y, this.view.width, this.view.height);
    ctx.restore();
  }

  /**
   * p5's stroke(color), strokeWeight(weight), point(x, y): a filled circle whose diameter is the stroke weight. p5 set
   * the context's lineWidth and read it back for the radius; the context keeps the width as the browser stores it (in
   * single precision in Chrome; any engine turns a radius into single precision on the path) and ignores a width that
   * is not a positive number, and p5 turned a zero weight into 0.0001. The same rules are applied here without the two
   * calls into the context per particle.
   *
   * `reuseFill`: a colour that cannot be told from the last one drawn is drawn in that one. Changing the fill was a
   * quarter of the work of a resting phone page.
   */
  point(x: number, y: number, weight: number, color: SketchColor, reuseFill = false) {
    const ctx = this.context;
    if (!ctx) return;
    const width = weight === 0 ? 0.0001 : weight;
    if (width > 0 && width < Infinity) this.lineWidth = Math.fround(width);
    if (color.empty) return;
    if (!reuseFill || !this.fillColor || !isNearColor(color, this.fillColor)) {
      this.setFill(color.css);
      this.fillColor = color;
    }
    ctx.beginPath();
    ctx.arc(x, y, this.lineWidth / 2, 0, TWO_PI, false);
    ctx.fill();
  }

  /** p5's noStroke(), fill(color), ellipse(x, y, size, size) with the ellipse centred on x, y. */
  ellipse(x: number, y: number, size: number, color: SketchColor) {
    const ctx = this.context;
    if (!ctx || color.empty) return;
    // p5 turned the centre into a corner and back (CENTER mode, then the renderer): the same sums give the same centre.
    const diameter = Math.abs(size);
    const left = x - diameter * 0.5;
    const top = y - diameter * 0.5;
    this.setFill(color.css);
    this.fillColor = color;
    ctx.beginPath();
    ctx.ellipse(left + diameter / 2, top + diameter / 2, diameter / 2, diameter / 2, 0, 0, 2 * Math.PI);
    ctx.closePath();
    ctx.fill();
  }

  private setFill(style: string) {
    if (style === this.fillStyle || !this.context) return;
    this.context.fillStyle = style;
    this.fillStyle = style;
  }

  private resetMatrix() {
    const density = this.pixelDensity;
    this.context?.setTransform(density, 0, 0, density, -this.view.x * density, -this.view.y * density);
  }

  private start() {
    if (this.startListener) window.removeEventListener('load', this.startListener, false);
    this.startListener = null;
    this.setup?.();
    this.lastTargetFrameTime = window.performance.now();
    this.setupDone = true;
    this.frame();
  }

  /** One animation frame: draw if one is due (or once more after noLoop), then ask for the next while looping. */
  private frame = (timestamp?: number) => {
    const now = timestamp || window.performance.now();
    const due = !this.looping || now - this.lastTargetFrameTime >= TARGET_FRAME_MS - FRAME_SLACK_MS;
    if (due) this.owed += 1;
    // At rest the frames drawn are the ones every loop draws in, which on a fast screen need not be this one's own.
    if (this.owed && (!this.looping || !this.mayRest || !restsThisFrame())) {
      this.steps = this.owed;
      this.owed = 0;
      this.redraw();
      this.steps = 1;
    }
    if (due) this.lastTargetFrameTime = Math.max(this.lastTargetFrameTime + TARGET_FRAME_MS, now);
    if (this.looping) this.requestId = window.requestAnimationFrame(this.frame);
  };

  private listenToPointer() {
    const move = (event: Event) => this.trackPointer(event as unknown as PointerSource);
    const press = (event: Event) => {
      this.mouseIsPressed = true;
      this.trackPointer(event as unknown as PointerSource);
    };
    const release = () => {
      this.mouseIsPressed = false;
    };
    // A touch that ends leaves the pointer where it was (it has no touches left to measure).
    const touchEnd = (event: Event) => {
      this.mouseIsPressed = false;
      this.trackPointer(event as unknown as PointerSource);
    };
    const events: [string, EventListener][] = [
      ['mousemove', move],
      ['dragover', move],
      ['touchmove', move],
      ['mousedown', press],
      ['touchstart', press],
      ['mouseup', release],
      ['dragend', release],
      ['touchend', touchEnd],
    ];
    // Passive: nothing here cancels an event (p5's listeners were not passive, though it never cancelled one either).
    events.forEach(([type, listener]) => window.addEventListener(type, listener, { passive: true }));
    this.listeners.push(...events);
  }

  private trackPointer(event: PointerSource) {
    const canvas = this.canvas;
    if (!canvas || (event.touches && event.touches.length === 0)) return;
    let source: PointerSource = event;
    // p5 measured a touch by its first finger (any event whose clientX is 0 or missing goes this way, as there).
    if (!event.clientX) {
      if (event.touches) source = event.touches[0];
      else if (event.changedTouches) source = event.changedTouches[0];
    }
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.scrollWidth / this.view.width || 1;
    const scaleY = canvas.scrollHeight / this.view.height || 1;
    this.mouseX = (source.clientX - rect.left) / scaleX + this.view.x;
    this.mouseY = (source.clientY - rect.top) / scaleY + this.view.y;
  }
}

/** What a particle reads from and draws on: its sketch's size and pointer, and the two primitives. */
export type SketchSurface = Pick<
  ParticleSketch,
  'width' | 'height' | 'mouseX' | 'mouseY' | 'mouseIsPressed' | 'point' | 'ellipse'
>;

/** p5's random(): a number in [0, 1), [0, max) or [min, max), from Math.random, with p5's arithmetic. */
export function random(min?: number, max?: number) {
  const rand = Math.random();
  if (min === undefined) return rand;
  if (max === undefined) return rand * min;
  return min > max ? rand * (min - max) + max : rand * (max - min) + min;
}
