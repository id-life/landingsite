// A9: the particle logos draw without p5.js. Their look depends on p5's exact numbers, so the parts that replace it are
// held to values p5 1.11.11 itself returned (test/fixtures/p5-particle-reference.json, recorded in Chromium before p5
// was removed): the wander noise, the colour arithmetic, and the frame rule. The whole sketches were compared with p5's
// frame by frame (same seed, clock and pointer; every pixel equal), which a browser harness did once; these tests keep
// the pieces from drifting.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noise2, resetNoise } from '@/components/gl/particle/noise';
import { grayColor, isNearColor, lerpColor, rgbColor, settledColorKey } from '@/components/gl/particle/sketch-color';
import { ParticleSketch, random } from '@/components/gl/particle/sketch';
import { StaticParticle, stepStaticParticles } from '@/components/gl/particle/static-particle';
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

  it('is the same to a thousandth with its cosines from the table', () => {
    vi.spyOn(Math, 'random').mockImplementation(mulberry32(20261215));
    resetNoise();
    for (const { x, y } of reference.noise) expect(Math.abs(noise2(x, y, true) - noise2(x, y))).toBeLessThan(0.0016);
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

describe('the order of the dots at rest', () => {
  const faded = (from, to, rate) => {
    let current = from;
    for (let next = lerpColor(current, to, rate); next !== current; next = lerpColor(current, to, rate)) current = next;
    return current;
  };

  it('puts together the dots whose fades end in colours that cannot be told apart', () => {
    const next = mulberry32(5);
    const level = () => Math.floor(next() * 256);
    const byKey = new Map();
    for (let i = 0; i < 4000; i += 1) {
      const from = i % 2 ? grayColor(0) : rgbColor(level(), level(), level());
      const to = i % 3 ? rgbColor(200, 40 + (i % 9), 30) : rgbColor(level(), level(), level());
      const rate = 0.01 + next() * 0.04;
      const key = settledColorKey(from, to, rate);
      const end = faded(from, to, rate);
      const first = byKey.get(key);
      if (first) expect(isNearColor(first, end), `${first.css} and ${end.css}`).toBe(true);
      else byKey.set(key, end);
    }
    expect(byKey.size).toBeLessThan(3500);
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
function fakeBrowser({ readyState = 'complete', devicePixelRatio = 2, box = { left: 0, top: 0, width: 0, height: 0 } } = {}) {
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
    setTransform: (...args) => (context.transform = args),
    save: () => {},
    restore: () => {},
    clearRect: (...args) => {
      context.cleared = args;
      calls.push(['clear']);
    },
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
    // The canvas as laid out: its box on the page and its CSS size (scrollWidth / scrollHeight ignore transforms).
    createElement: () => ({
      style: {},
      getContext: () => context,
      addEventListener: () => {},
      remove: () => {},
      getBoundingClientRect: () => box,
      scrollWidth: box.width,
      scrollHeight: box.height,
    }),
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
    fire: (type, event = {}) => (listeners.get(type) ?? []).forEach((listener) => listener(event)),
    listening: () => [...listeners].filter(([, list]) => list.length > 0).map(([type]) => type),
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

describe('the fill at rest', () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  it('is kept for a dot of a near colour when asked to be, and only then', () => {
    const browser = fakeBrowser();
    const { sketch, make } = countingSketch();
    new ParticleSketch(make, { appendChild: () => {} });
    const fills = (reuse) => {
      browser.calls.length = 0;
      for (const red of [100, 103, 104, 101]) sketch.instance.point(10, 20, 4, rgbColor(red, 50, 50), reuse);
      return browser.calls.filter(([name]) => name === 'fill').map(([, style]) => style);
    };
    const own = ['rgba(100,50,50,1)', 'rgba(103,50,50,1)', 'rgba(104,50,50,1)', 'rgba(101,50,50,1)'];
    expect(fills(false)).toEqual(own);
    sketch.instance.point(10, 20, 4, grayColor(0));
    expect(fills(true)).toEqual([own[0], own[0], own[2], own[2]]);
  });
});

describe('the pointer (the Portfolio logos push away from it and pull towards it while pressed)', () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  // A 1280 x 750 canvas drawn at half size, 100 px from the left and 40 px from the top of the window.
  const box = { left: 100, top: 40, width: 640, height: 375 };
  const touch = (clientX, clientY) => ({ clientX, clientY });

  it("reads the window's mouse in canvas units, as p5's mouseX, mouseY and mouseIsPressed did", () => {
    const browser = fakeBrowser({ box });
    const { sketch, make } = countingSketch();
    new ParticleSketch(make, { appendChild: () => {} }, { pointer: true });
    const instance = sketch.instance;
    expect([instance.mouseX, instance.mouseY, instance.mouseIsPressed]).toEqual([0, 0, false]);
    browser.fire('mousemove', { clientX: 420, clientY: 140 });
    expect([instance.mouseX, instance.mouseY]).toEqual([640, 200]);
    browser.fire('mousedown', { clientX: 110, clientY: 50 });
    expect([instance.mouseX, instance.mouseY, instance.mouseIsPressed]).toEqual([20, 20, true]);
    browser.fire('dragover', { clientX: 120, clientY: 60 });
    expect([instance.mouseX, instance.mouseY, instance.mouseIsPressed]).toEqual([40, 40, true]);
    browser.fire('mouseup', { clientX: 900, clientY: 900 });
    expect([instance.mouseX, instance.mouseY, instance.mouseIsPressed]).toEqual([40, 40, false]);
  });

  it('follows the first finger of a touch and keeps its last place when the touch ends', () => {
    const browser = fakeBrowser({ box });
    const { sketch, make } = countingSketch();
    new ParticleSketch(make, { appendChild: () => {} }, { pointer: true });
    const instance = sketch.instance;
    browser.fire('touchstart', { touches: [touch(200, 90), touch(5, 5)], changedTouches: [touch(200, 90)] });
    expect([instance.mouseX, instance.mouseY, instance.mouseIsPressed]).toEqual([200, 100, true]);
    browser.fire('touchmove', { touches: [touch(300, 140)], changedTouches: [touch(300, 140)] });
    expect([instance.mouseX, instance.mouseY]).toEqual([400, 200]);
    browser.fire('touchend', { touches: [], changedTouches: [touch(310, 150)] });
    expect([instance.mouseX, instance.mouseY, instance.mouseIsPressed]).toEqual([400, 200, false]);
  });

  it('listens only for a sketch that asks for the pointer, and stops listening once removed', () => {
    const browser = fakeBrowser({ box });
    const still = countingSketch();
    const stillInstance = new ParticleSketch(still.make, { appendChild: () => {} });
    expect(browser.listening()).toEqual([]);
    const moving = countingSketch();
    const instance = new ParticleSketch(moving.make, { appendChild: () => {} }, { pointer: true });
    expect(browser.listening()).toEqual(
      expect.arrayContaining(['mousemove', 'mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend']),
    );
    instance.remove();
    expect(browser.listening()).toEqual([]);
    // Each sketch had asked for its next frame; only the one still on the page keeps it.
    expect(browser.pending()).toBe(1);
    stillInstance.remove();
    expect(browser.pending()).toBe(0);
  });
});

describe("a canvas for the part of the sketch that can be seen (the phone's Portfolio)", () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  const setUp = (options) => {
    const browser = fakeBrowser({ devicePixelRatio: 3, ...options });
    const { sketch, make } = countingSketch();
    new ParticleSketch(make, { appendChild: () => {} }, { pointer: true });
    return { browser, instance: sketch.instance };
  };

  it('stores that part only; the sketch keeps its size, and a point falls on the same device pixel', () => {
    const { browser, instance } = setUp({});
    const { width, height } = instance;
    instance.setView({ x: 293.4, y: 10, width: 428, height: 400 });
    expect([instance.width, instance.height]).toEqual([width, height]);
    // Widened to whole device pixels: 293.4 px is 880.2 of them.
    expect([instance.canvas.width, instance.canvas.height]).toEqual([1285, 1200]);
    const [a, , , d, e, f] = browser.context.transform;
    expect([a, d]).toEqual([3, 3]);
    // The canvas begins 880 device pixels into the sketch: a point at x lies at 3x there, at 3x - 880 here.
    expect([e, f]).toEqual([-880, -30]);
    expect(instance.canvas.style.transform).toBe(`translate(${880 / 3 - width / 2}px, ${10 - height / 2}px)`);
    instance.clear();
    expect(browser.context.cleared).toEqual([880 / 3, 10, 1285 / 3, 400]);
  });

  it("gives the pointer in the sketch's units, whatever part is held", () => {
    const { browser, instance } = setUp({ box: { left: 0, top: 100, width: 428, height: 400 } });
    instance.setView({ x: 300, y: 12, width: 428, height: 400 });
    browser.fire('touchstart', { touches: [{ clientX: 50, clientY: 140 }], changedTouches: [] });
    expect([instance.mouseX, instance.mouseY]).toEqual([350, 52]);
  });

  it('all of the sketch is the canvas it always was, where the stylesheet puts it', () => {
    const { instance } = setUp({});
    const whole = [instance.canvas.width, instance.canvas.height];
    instance.setView({ x: 300, y: 12, width: 428, height: 400 });
    instance.setView({ x: 0, y: 0, width: instance.width, height: instance.height });
    expect([instance.canvas.width, instance.canvas.height]).toEqual(whole);
    expect(instance.canvas.style.transform).toBe('');
  });
});

/** What a Spectrum particle draws on: the canvas size, and the two primitives recorded call by call. */
function recordingSurface() {
  const calls = [];
  return {
    calls,
    width: 1280,
    height: 750,
    mouseX: 0,
    mouseY: 0,
    mouseIsPressed: false,
    point: (x, y, weight, color) => calls.push(['point', x, y, weight, color.css]),
    ellipse: (x, y, size, color) => calls.push(['ellipse', x, y, size, color.css]),
  };
}

describe('the Spectrum logo at rest (A4)', () => {
  afterEach(() => vi.restoreAllMocks());

  function assembledLogo(surface, count = 48) {
    return Array.from({ length: count }, (_, i) => {
      const particle = new StaticParticle(random(surface.width), random(surface.height), surface);
      particle.updateTarget(520 + (i % 8) * 7, 300 + Math.floor(i / 8) * 7, rgbColor(200, 120, 30, 230));
      return particle;
    });
  }

  /** Runs frames until one changes nothing; returns the particles and how many frames that took. */
  function untilSettled(surface, particles, size = 5) {
    for (let frames = 1; frames <= 5000; frames += 1) {
      surface.calls.length = 0;
      const frame = stepStaticParticles(particles, size);
      particles = frame.particles;
      if (!frame.changed) return { particles, frames };
    }
    throw new Error('the logo never settled');
  }

  it('settles: a frame that changes nothing draws the picture of the frame before, and so does every frame after it', () => {
    vi.spyOn(Math, 'random').mockImplementation(mulberry32(7));
    const surface = recordingSurface();
    const { particles, frames } = untilSettled(surface, assembledLogo(surface));
    expect(frames).toBeGreaterThan(30);
    const rest = [...surface.calls];
    // Every particle sits on its target as a filled dot.
    expect(rest.every(([shape]) => shape === 'ellipse')).toBe(true);
    expect(particles.every((particle) => particle.x === particle.targetX && particle.y === particle.targetY)).toBe(true);
    for (let i = 0; i < 3; i += 1) {
      surface.calls.length = 0;
      expect(stepStaticParticles(particles, 5).changed).toBe(false);
      expect(surface.calls).toEqual(rest);
    }
  });

  it('moves again when a particle gets a new target, and settles once more', () => {
    vi.spyOn(Math, 'random').mockImplementation(mulberry32(8));
    const surface = recordingSurface();
    const { particles } = untilSettled(surface, assembledLogo(surface));
    particles[3].updateTarget(100, 100, rgbColor(10, 200, 90));
    expect(stepStaticParticles(particles, 5).changed).toBe(true);
    const again = untilSettled(surface, particles);
    expect([again.particles[3].x, again.particles[3].y]).toEqual([100, 100]);
  });

  it('keeps drawing while a resting particle only fades to the colour of a new logo', () => {
    vi.spyOn(Math, 'random').mockImplementation(mulberry32(10));
    const surface = recordingSurface();
    const { particles } = untilSettled(surface, assembledLogo(surface));
    const [particle] = particles;
    particle.updateTarget(particle.targetX, particle.targetY, rgbColor(20, 60, 250, 255));
    const before = particle.currentColor;
    expect(stepStaticParticles(particles, 5).changed).toBe(true);
    expect([particle.x, particle.y, particle.currentColor === before]).toEqual([particle.targetX, particle.targetY, false]);
    untilSettled(surface, particles);
    expect(particle.currentColor.b).toBeGreaterThan(200);
  });

  it('keeps drawing while a particle of the last logo is still leaving, and drops it once gone', () => {
    vi.spyOn(Math, 'random').mockImplementation(mulberry32(9));
    const surface = recordingSurface();
    const { particles } = untilSettled(surface, assembledLogo(surface));
    particles[0].kill();
    expect(stepStaticParticles(particles, 5).changed).toBe(true);
    const after = untilSettled(surface, particles);
    expect(after.particles).toHaveLength(particles.length - 1);
    expect(after.particles.includes(particles[0])).toBe(false);
  });
});
