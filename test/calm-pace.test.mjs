// The phone left alone is drawn 30 times a second instead of 60, at the same speed (src/motion/runtime.ts, isCalm):
// when that is, that a touch ends it at once, that Portfolio's particles are where they would have been, and that the
// adaptive pixel ratio does not take the slower pace for a slow phone.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDprGovernor, INCLINE_WINDOW_MS } from '@/components/gl/dprGovernor';

const FRAME = 1000 / 60;
let win;
let frames;
let rt;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  frames = [];
  win = new EventTarget();
  Object.assign(win, {
    devicePixelRatio: 3,
    performance,
    requestAnimationFrame: (callback) => frames.push(callback),
    cancelAnimationFrame: () => {},
  });
  vi.stubGlobal('window', win);
  const doc = new EventTarget();
  Object.assign(doc, {
    visibilityState: 'visible',
    readyState: 'complete',
    documentElement: { dataset: { tree: 'phone' } },
    createElement: () => ({ style: {}, getContext: () => null, addEventListener: () => {}, remove: () => {} }),
  });
  vi.stubGlobal('document', doc);
  rt = await import('@/motion/runtime');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('calm', () => {
  test('a few seconds after the intro and the last touch; the next touch ends it', () => {
    rt.installMotionRuntime();
    vi.advanceTimersByTime(20_000);
    expect(rt.isCalm()).toBe(false); // the loader and the intro play for as long as they need
    rt.noteIntroPlayed();
    vi.advanceTimersByTime(rt.CALM_AFTER_MS - 1);
    expect(rt.isCalm()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(rt.isCalm()).toBe(true);
    win.dispatchEvent(new Event('touchstart'));
    expect(rt.isCalm()).toBe(false);
    vi.advanceTimersByTime(rt.CALM_AFTER_MS);
    expect(rt.isCalm()).toBe(true);
    // A section asked for by anything but an input (the browser's Back).
    rt.wakeMotion();
    expect(rt.isCalm()).toBe(false);
  });

  test('never on the laptop deck', () => {
    document.documentElement.dataset.tree = 'desktop';
    rt.installMotionRuntime();
    rt.noteIntroPlayed();
    vi.advanceTimersByTime(30_000);
    expect(rt.isCalm()).toBe(false);
  });

  test('leaves out every other frame at 60 Hz, three of four at 120 Hz, none on a screen held at 30 or less', () => {
    rt.installMotionRuntime();
    rt.noteIntroPlayed();
    vi.advanceTimersByTime(10_000);
    const drawn = (hz) => {
      let count = 0;
      for (let i = 1; i <= hz; i++) {
        vi.advanceTimersByTime(1000 / hz);
        if (!rt.restsThisFrame()) count += 1;
      }
      return count;
    };
    expect(drawn(60)).toBe(30);
    expect(Math.abs(drawn(120) - 30)).toBeLessThanOrEqual(1);
    expect(drawn(30)).toBe(30);
    expect(drawn(24)).toBe(24);
  });

  test.each([36, 40, 45, 50, 59.94, 60, 90, 120])(
    '30 frames a second on a phone that gives %s, and its pixel ratio stays',
    (hz) => {
      rt.installMotionRuntime();
      rt.noteIntroPlayed();
      vi.advanceTimersByTime(10_000);
      const governor = createDprGovernor();
      let drawn = 0;
      for (let i = 1; i <= hz * 12; i++) {
        vi.advanceTimersByTime(1000 / hz);
        if (rt.restsThisFrame()) continue;
        drawn += 1;
        expect(governor.frame(performance.now(), true, false, true)).toBe(null);
      }
      expect(Math.abs(drawn / 12 - 30)).toBeLessThanOrEqual(1);
    },
  );

  test('evenly on a screen of 59.94 Hz: never two frames running', () => {
    rt.installMotionRuntime();
    rt.noteIntroPlayed();
    vi.advanceTimersByTime(10_000);
    let last = true;
    for (let i = 1; i <= 3600; i++) {
      vi.advanceTimersByTime(1000 / 59.94);
      const rests = rt.restsThisFrame();
      expect(rests).toBe(!last);
      last = rests;
    }
  });

  test('one answer a frame for every loop, however late in the frame it asks', () => {
    let frame = 0;
    document.timeline = {
      get currentTime() {
        return frame;
      },
    };
    rt.installMotionRuntime();
    rt.noteIntroPlayed();
    vi.advanceTimersByTime(10_000);
    for (let i = 1; i <= 40; i++) {
      frame = 10_000 + i * FRAME;
      const first = rt.restsThisFrame();
      vi.advanceTimersByTime(12); // the 3D took 12 ms of this frame
      expect(rt.restsThisFrame()).toBe(first);
      expect(first).toBe(i % 2 === 0);
      vi.advanceTimersByTime(FRAME - 12);
    }
  });
});

describe("Portfolio's particles at the calm pace", () => {
  /** One particle's place, colour and size at each frame drawn, over `count` frames of 60 Hz. */
  async function run(calm, count) {
    const { ParticleSketch } = await import('@/components/gl/particle/sketch');
    const { Particle } = await import('@/components/gl/particle/particle-stuct');
    const { rgbColor } = await import('@/components/gl/particle/sketch-color');
    const { resetNoise } = await import('@/components/gl/particle/noise');
    let seed = 7;
    vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
    resetNoise();
    frames.length = 0;
    if (calm) {
      rt.installMotionRuntime();
      rt.noteIntroPlayed();
      vi.advanceTimersByTime(10_000);
    }
    const drawn = new Map();
    let frame = 0;
    new ParticleSketch(
      (instance) => {
        instance.mayRest = true;
        let particle;
        instance.setup = () => {
          instance.createCanvas(800, 468);
          particle = new Particle(400, 234, instance, true);
          Object.assign(particle, { targetX: 520, targetY: 200, endColor: rgbColor(18, 49, 87) });
        };
        instance.draw = () => {
          particle.show(instance.steps);
          drawn.set(frame, [particle.x, particle.y, particle.currentSize, particle.currentColor.css]);
        };
      },
      { appendChild: () => {} },
    );
    for (frame = 1; frame <= count; frame++) {
      vi.advanceTimersByTime(FRAME);
      frames.splice(0).forEach((callback) => callback(performance.now()));
    }
    return drawn;
  }

  test('are drawn on a fast screen too when the frame they are due in is one that rests', async () => {
    const { ParticleSketch } = await import('@/components/gl/particle/sketch');
    rt.installMotionRuntime();
    rt.noteIntroPlayed();
    vi.advanceTimersByTime(10_000);
    let steps = 0;
    let draws = 0;
    new ParticleSketch(
      (instance) => {
        instance.mayRest = true;
        instance.setup = () => instance.createCanvas(800, 468);
        instance.draw = () => {
          draws += 1;
          steps += instance.steps;
        };
      },
      { appendChild: () => {} },
    );
    for (let i = 0; i < 480; i++) {
      vi.advanceTimersByTime(1000 / 120);
      rt.restsThisFrame(); // the 3D asks in every frame, and so decides which are drawn
      frames.splice(0).forEach((callback) => callback(performance.now()));
    }
    expect(Math.abs(draws - 120)).toBeLessThanOrEqual(2); // 4 s at 30 a second
    expect(Math.abs(steps - 240)).toBeLessThanOrEqual(4); // moved 60 times a second
  });

  // The wander is computed once for the two steps of a picture, its cosines from a table. Over 400 dots and 60 s that put
  // a dot 0.1 px from its former path on average and 1.4 px at most, not growing with time; it wanders 1 to 4.5 px. This
  // is one of them, from its flight in on.
  test('are drawn half as often, each time close to where they would have been', async () => {
    const every = await run(false, 1800);
    const calm = await run(true, 1800);
    expect(every.size).toBe(1800);
    expect(Math.abs(calm.size - 900)).toBeLessThanOrEqual(1);
    let sum = 0;
    for (const [frame, [x, y, size, colour]] of calm) {
      const [wasX, wasY, wasSize, wasColour] = every.get(frame);
      const off = Math.hypot(x - wasX, y - wasY);
      sum += off;
      expect(off, `frame ${frame}`).toBeLessThan(1.5);
      expect(Math.abs(size - wasSize), `frame ${frame}`).toBeLessThan(0.05);
      expect(colour).toBe(wasColour);
    }
    expect(sum / calm.size).toBeLessThan(0.3);
  });

  test('compute the noise twice a picture at rest, not four times', async () => {
    const noise = await import('@/components/gl/particle/noise');
    const { Particle } = await import('@/components/gl/particle/particle-stuct');
    const spy = vi.spyOn(noise, 'noise2');
    const sketch = { width: 800, height: 468, mouseX: 0, mouseY: 0, mouseIsPressed: false, point: () => {} };
    const particle = new Particle(400, 234, sketch, true);
    particle.show(1);
    expect(spy.mock.calls.map((call) => call[2])).toEqual([false, false]);
    spy.mockClear();
    particle.show(2);
    expect(spy.mock.calls.map((call) => call[2])).toEqual([true, true]);
  });
});

describe('the pixel ratio at the calm pace', () => {
  const run = (g, t0, ms, dt, calm) => {
    const steps = [];
    let t = t0;
    for (; t <= t0 + ms; t += dt) {
      const step = g.frame(t, true, true, calm);
      if (step) steps.push(step);
    }
    return { steps, t };
  };

  test('is not lowered for it, and is for a phone that cannot hold even that', () => {
    const steady = createDprGovernor();
    expect(run(steady, 1000, 20_000, 1000 / 30, true).steps).not.toContain('down');
    const hot = createDprGovernor();
    expect(run(hot, 1000, 2500, 60, true).steps).toEqual(['down']);
  });

  test('each pace is judged on its own frames', () => {
    const g = createDprGovernor();
    // 1.9 s of slow frames, then calm: the frames before do not count towards a step in it, nor the other way round.
    let { t } = run(g, 1000, 1900, 40, false);
    expect(run(g, t, 1500, 1000 / 30, true).steps).toEqual([]);
    ({ t } = run(g, t + 1500, INCLINE_WINDOW_MS - 200, 1000 / 30, false));
    expect(run(g, t, 1000, 1000 / 30, true).steps).toEqual([]);
  });
});
