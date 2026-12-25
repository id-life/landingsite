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
      let last = 0;
      let count = 0;
      for (let i = 1; i <= hz; i++) {
        const now = (i * 1000) / hz;
        if (rt.restsThisFrame(last, now)) continue;
        last = now;
        count += 1;
      }
      return count;
    };
    expect([60, 120, 30, 24].map(drawn)).toEqual([30, 30, 30, 24]);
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
          for (let step = instance.steps; step > 1; step--) {
            particle.move();
            particle.blend();
          }
          particle.move();
          particle.draw();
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

  test('are drawn half as often, each time exactly where they would have been', async () => {
    const every = await run(false, 240);
    const calm = await run(true, 240);
    expect(every.size).toBe(240);
    expect(calm.size).toBeGreaterThanOrEqual(119);
    expect(calm.size).toBeLessThanOrEqual(121);
    for (const [frame, state] of calm) expect(state, `frame ${frame}`).toEqual(every.get(frame));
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
