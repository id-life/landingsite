// A9: the particle logos draw without p5.js. Their look depends on p5's exact numbers, so the parts that replace it are
// held to values p5 1.11.11 itself returned (test/fixtures/p5-particle-reference.json, recorded in Chromium before p5
// was removed): the wander noise, the colour arithmetic, and the frame rule. The whole sketches were compared with p5's
// frame by frame (same seed, clock and pointer; every pixel equal), which a browser harness did once; these tests keep
// the pieces from drifting.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noise2, resetNoise } from '@/components/gl/particle/noise';
import { grayColor, lerpColor, rgbColor } from '@/components/gl/particle/sketch-color';
import { ParticleSketch, random } from '@/components/gl/particle/sketch';
import reference from './fixtures/p5-particle-reference.json';

/** The generator the reference lattice was drawn from. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const color = (args) => (args.length <= 2 ? grayColor(...args) : rgbColor(...args));

describe('the wander noise', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetNoise();
  });

  it('returns what p5.noise returned for the same lattice, to the last bit', () => {
    vi.spyOn(Math, 'random').mockImplementation(mulberry32(20261215));
    resetNoise();
    for (const { x, y, value } of reference.noise) expect(noise2(x, y), `noise(${x}, ${y})`).toBe(value);
  });

  it('draws its lattice from Math.random once, on first use, and shares it', () => {
    const spy = vi.spyOn(Math, 'random').mockImplementation(mulberry32(1));
    resetNoise();
    expect(spy).not.toHaveBeenCalled();
    const first = noise2(3.25, 1.5);
    expect(spy).toHaveBeenCalledTimes(4096);
    expect(noise2(3.25, 1.5)).toBe(first);
    expect(spy).toHaveBeenCalledTimes(4096);
  });
});

describe('the colours', () => {
  it('build the same fill styles as p5.color', () => {
    expect(grayColor(0).css).toBe(reference.gray['0']);
    expect(grayColor(0, 0).css).toBe(reference.gray['0,0']);
    expect(grayColor(255, 0).css).toBe(reference.gray['255,0']);
    expect(rgbColor(18, 49, 87).css).toBe(reference.rgb['18,49,87']);
    expect(rgbColor(1, 2, 3, 4).css).toBe(reference.rgb['1,2,3,4']);
    expect(rgbColor(300, -5, 128, 255).css).toBe(reference.rgb['300,-5,128,255']);
  });

  it.each(reference.lerpChains.map((chain) => [chain.from.join(','), chain.to.join(','), chain.rate, chain]))(
    'fade from %s to %s at %s a frame in the same rounded steps as p5.lerpColor',
    (_from, _to, _rate, chain) => {
      const to = color(chain.to);
      let current = color(chain.from);
      const steps = [current.css];
      for (let i = 1; i < chain.steps.length; i += 1) {
        current = lerpColor(current, to, chain.rate);
        steps.push(current.css);
      }
      expect(steps).toEqual(chain.steps);
    },
  );

  it('return the same object once a fade stops changing (a settled particle allocates nothing)', () => {
    const to = rgbColor(200, 120, 33);
    let current = grayColor(0);
    for (let i = 0; i < 400; i += 1) current = lerpColor(current, to, 0.01);
    expect(lerpColor(current, to, 0.01)).toBe(current);
  });
});

describe('random', () => {
  afterEach(() => vi.restoreAllMocks());
  it('scales Math.random as p5.random did', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.25);
    expect(random()).toBe(0.25);
    expect(random(1000)).toBe(250);
    expect(random(0.01, 0.05)).toBe(0.25 * (0.05 - 0.01) + 0.01);
    expect(random(15, 8)).toBe(0.25 * (15 - 8) + 8);
  });
});

/** A browser just large enough for a sketch: manual animation frames and a 2D context that records its calls. */
function fakeBrowser({ readyState = 'complete', devicePixelRatio = 2 } = {}) {
  let now = 1000;
  let nextId = 1;
  const frames = new Map();
  const listeners = new Map();
  const calls = [];
  const context = {
    _lineWidth: 1,
    get lineWidth() {
      return this._lineWidth;
    },
    // Browsers keep the line width in single precision and ignore a width that is not positive.
    set lineWidth(value) {
      if (value > 0 && Number.isFinite(value)) this._lineWidth = Math.fround(value);
    },
    fillStyle: '#000000',
    scale: () => {},
    setTransform: () => {},
    save: () => {},
    restore: () => {},
    clearRect: () => calls.push(['clear']),
    beginPath: () => {},
    closePath: () => {},
    arc: (...args) => calls.push(['arc', ...args]),
    ellipse: (...args) => calls.push(['ellipse', ...args]),
    fill: () => calls.push(['fill', context.fillStyle]),
  };
  const win = {
    devicePixelRatio,
    performance: { now: () => now },
    requestAnimationFrame: (callback) => {
      frames.set(nextId, callback);
      return nextId++;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    addEventListener: (type, listener) => listeners.set(type, [...(listeners.get(type) ?? []), listener]),
    removeEventListener: (type, listener) =>
      listeners.set(
        type,
        (listeners.get(type) ?? []).filter((l) => l !== listener),
      ),
  };
  const doc = {
    readyState,
    createElement: () => ({ style: {}, getContext: () => context, addEventListener: () => {}, remove: () => {} }),
  };
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  return {
    calls,
    context,
    /** Advances the clock and runs the animation frames requested so far. */
    frame(ms) {
      now += ms;
      const due = [...frames.values()];
      frames.clear();
      due.forEach((callback) => callback(now));
    },
    pending: () => frames.size,
    fire: (type) => (listeners.get(type) ?? []).forEach((listener) => listener({})),
    load() {
      doc.readyState = 'complete';
      this.fire('load');
    },
  };
}

function countingSketch() {
  const sketch = { draws: 0 };
  const make = (instance) => {
    sketch.instance = instance;
    instance.setup = () => instance.createCanvas(1280, 1280 / (1280 / 750));
    instance.draw = () => {
      sketch.draws += 1;
    };
  };
  return { sketch, make };
}

describe('the frame loop', () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [60, 60, 60],
    [120, 120, 60],
    [90, 90, 45],
  ])('at %s Hz draws %s frames as p5 did: %s', (hz, frames, draws) => {
    const browser = fakeBrowser();
    const { sketch, make } = countingSketch();
    new ParticleSketch(make, { appendChild: () => {} });
    for (let i = 0; i < frames; i += 1) browser.frame(1000 / hz);
    expect(sketch.draws).toBe(draws);
  });

  it('noLoop lets the frame already requested draw once more, then stops; loop draws at once when one is due', () => {
    const browser = fakeBrowser();
    const { sketch, make } = countingSketch();
    new ParticleSketch(make, { appendChild: () => {} });
    browser.frame(1000 / 60);
    expect(sketch.draws).toBe(1);
    sketch.instance.noLoop();
    browser.frame(1);
    expect(sketch.draws).toBe(2);
    expect(browser.pending()).toBe(0);
    browser.frame(1000);
    expect(sketch.draws).toBe(2);
    sketch.instance.loop();
    expect(sketch.draws).toBe(3);
    expect(browser.pending()).toBe(1);
  });

  it('redraw draws now; a sketch made before the load event waits for it', () => {
    const browser = fakeBrowser({ readyState: 'loading' });
    const { sketch, make } = countingSketch();
    new ParticleSketch(make, { appendChild: () => {} });
    sketch.instance.redraw();
    browser.frame(100);
    expect(sketch.draws).toBe(0);
    browser.load();
    sketch.instance.redraw();
    expect(sketch.draws).toBe(1);
    expect(sketch.instance.height).toBe(1280 / (1280 / 750));
  });

  it('draws a point as a filled circle of half the line width the context kept, and a zero weight as a speck', () => {
    const browser = fakeBrowser();
    const { sketch, make } = countingSketch();
    new ParticleSketch(make, { appendChild: () => {} });
    const black = grayColor(0);
    sketch.instance.point(10, 20, 4.000000000000001, black);
    sketch.instance.point(10, 20, 0, black);
    sketch.instance.point(10, 20, 3, grayColor(0, 0));
    const arcs = browser.calls.filter(([name]) => name === 'arc');
    expect(arcs).toEqual([
      ['arc', 10, 20, 2, 0, Math.PI * 2, false],
      ['arc', 10, 20, Math.fround(0.0001) / 2, 0, Math.PI * 2, false],
    ]);
    expect(browser.calls.filter(([name]) => name === 'fill')).toEqual([
      ['fill', 'rgba(0,0,0,1)'],
      ['fill', 'rgba(0,0,0,1)'],
    ]);
  });
});
