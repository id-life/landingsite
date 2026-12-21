// The visible-time clock of the loader exit and the intro (src/motion/visibleClock.ts): on a normal device it moves an
// animation exactly as GSAP's ticker would; on a device whose every frame is slower than GSAP's lag threshold it
// counts real time, so the 0.8 s loader exit no longer takes ~14 s; hidden or paused time never counts.
import gsap from 'gsap';
import { describe, expect, test } from 'vitest';
import { GSAP_LAG_THRESHOLD_MS, playOnVisibleTime } from '../src/motion/visibleClock';
import { INTRO } from '../src/components/gl/model/vision/intro';
import { EASE } from '../src/motion/tokens';

/**
 * A ticker that behaves as GSAP's: each tick reports the real gap, or 33 ms when the gap is over 500 ms, and its
 * listeners are dispatched from the live list (a listener added in front while it runs shifts the others), with
 * GSAP's index fix for removals. Stops (hidden page, paused experience) are reported to every subscriber.
 */
let clockOrigin = 0;
function fakeTicker() {
  // Each test's clock starts far from the last one's: the clocks share their latest reading (for 3 s).
  clockOrigin += 10_000_000;
  let wall = clockOrigin;
  let lastTick = wall;
  let frameNo = 0;
  let index = 0;
  const listeners = [];
  const subscribers = new Set();
  const ticker = {
    add: (cb, _once, prioritize) => (prioritize ? listeners.unshift(cb) : listeners.push(cb)),
    remove: (cb) => {
      const i = listeners.indexOf(cb);
      if (i >= 0) {
        listeners.splice(i, 1);
        if (index >= i) index -= 1;
      }
    },
  };
  const report = (stopped) => [...subscribers].forEach((fn) => fn(stopped));
  return {
    deps: { ticker, now: () => wall, subscribeStops: (fn) => (subscribers.add(fn), () => subscribers.delete(fn)) },
    listeners,
    subscribers,
    get wall() {
      return wall;
    },
    /** Advance the wall clock by `gap` ms and dispatch one tick. */
    frame(gap) {
      wall += gap;
      frameNo += 1;
      // GSAP's step: the time since its last tick (including any time without ticks), or 33 ms past 500 ms.
      const elapsed = wall - lastTick;
      lastTick = wall;
      const delta = elapsed > GSAP_LAG_THRESHOLD_MS ? 33 : elapsed;
      for (index = 0; index < listeners.length; index += 1) listeners[index](0, delta, frameNo);
    },
    /** Time passes with no tick (between switches). */
    pass(ms) {
      wall += ms;
    },
    /** The page is hidden (or the experience paused) for `ms`, with no tick in between. */
    hiddenFor(ms) {
      report(true);
      wall += ms;
      report(false);
    },
  };
}

/** The loader's exit with its real timings (0.5 s linear fill, then 0.3 s fade), as a paused timeline. */
function loaderExit() {
  const target = { fill: 0, opacity: 1 };
  let doneAt = null;
  const timeline = gsap.timeline({ paused: true, onComplete: () => (doneAt = true) });
  timeline
    .to(target, { fill: 100, duration: INTRO.loaderFillSeconds, ease: EASE.linear })
    .to(target, { opacity: 0, duration: INTRO.loaderFadeSeconds, ease: INTRO.defaultEase });
  return { timeline, target, done: () => doneAt === true };
}

/** Wall time (ms from the start) until the exit completes with every frame `gap` ms apart; also GSAP's own. */
function runFixed(gap, maxFrames = 200) {
  const t = fakeTicker();
  const exit = loaderExit();
  const start = t.wall;
  playOnVisibleTime(exit.timeline, t.deps);
  let frames = 0;
  while (!exit.done() && frames < maxFrames) {
    t.frame(gap);
    frames += 1;
  }
  // What GSAP's ticker alone gives: every tick adds its (smoothed) delta.
  const step = gap > GSAP_LAG_THRESHOLD_MS ? 33 : gap;
  const nativeFrames = Math.ceil(800 / step);
  return { ms: t.wall - start, frames, native: nativeFrames * gap, subscribers: t.subscribers.size };
}

describe('visible-time clock', () => {
  test.each([
    [16, 800],
    [499, 998],
    [500, 1000],
  ])('frames %i ms apart: exactly as GSAP (%i ms)', (gap, expected) => {
    const r = runFixed(gap);
    expect(r.ms).toBe(expected);
    expect(r.ms).toBe(r.native);
    expect(r.subscribers).toBe(0);
  });

  test.each([501, 580, 600, 1000])('frames %i ms apart: real time, not GSAP smoothing', (gap) => {
    const r = runFixed(gap);
    // GSAP alone: 25 ticks or more (12.5 s at 501 ms, 15.6 s at 600 ms).
    expect(r.native).toBeGreaterThan(12_000);
    // Here: real time from the start, once the second slow tick shows the device is slow throughout (a lone slow
    // tick is smoothed as GSAP would): the 0.8 s exit ends on the first tick at or after 0.8 s, and not before the second.
    expect(r.ms).toBe(Math.max(2, Math.ceil(800 / gap)) * gap);
    expect(r.ms).toBeLessThanOrEqual(2_000);
  });

  test('isolated long frames on a normal device are smoothed exactly as GSAP smooths them', () => {
    const gaps = [16, 16, 700, 16, 16, 16, 900, 16, 16, 650, 16, 16, 16];
    const t = fakeTicker();
    const exit = loaderExit();
    playOnVisibleTime(exit.timeline, t.deps);
    let native = 0;
    for (const gap of gaps) {
      t.frame(gap);
      native += gap > GSAP_LAG_THRESHOLD_MS ? 33 : gap;
      expect(exit.timeline.totalTime()).toBeCloseTo(Math.min(native, 800) / 1000, 6);
    }
  });

  test('random frame drops: never slower than real time, never faster than GSAP, ends within one slow frame', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let run = 0; run < 50; run += 1) {
      const t = fakeTicker();
      const exit = loaderExit();
      const start = t.wall;
      playOnVisibleTime(exit.timeline, t.deps);
      let native = 0;
      let last = 0;
      while (!exit.done()) {
        // A slow device: between 200 and 1200 ms a frame.
        last = 200 + Math.floor(random() * 1000);
        t.frame(last);
        native += last > GSAP_LAG_THRESHOLD_MS ? 33 : last;
        expect(exit.timeline.totalTime() * 1000).toBeGreaterThanOrEqual(Math.min(native, 800) - 1e-6);
        expect(exit.timeline.totalTime() * 1000).toBeLessThanOrEqual(t.wall - start + 1e-6);
      }
      expect(t.wall - start).toBeLessThan(800 + 2 * 1200);
    }
  });

  test.each([100, 300, 400, 499, 500, 501, 30_000])('a %i ms hidden stretch adds none of its time', (ms) => {
    for (const gap of [16, 600]) {
      const t = fakeTicker();
      const tween = gsap.to({ v: 0 }, { v: 1, duration: INTRO.flyInSeconds * 10, ease: EASE.linear });
      playOnVisibleTime(tween, t.deps);
      t.frame(gap);
      const before = tween.totalTime();
      t.hiddenFor(ms);
      t.frame(gap);
      // Only the visible part of the gap, never more than GSAP's own step (33 ms after a gap over 500 ms).
      const delta = ms + gap > GSAP_LAG_THRESHOLD_MS ? 33 : ms + gap;
      expect((tween.totalTime() - before) * 1000).toBeCloseTo(Math.min(gap, delta), 6);
    }
  });

  test('a stop still reported when the ticker wakes is counted up to that tick', () => {
    const t = fakeTicker();
    const exit = loaderExit();
    playOnVisibleTime(exit.timeline, t.deps);
    t.frame(16);
    const before = exit.timeline.totalTime();
    [...t.subscribers].forEach((fn) => fn(true));
    // The ticker wakes and ticks 400 ms later before the end of the stop is reported.
    t.frame(400);
    [...t.subscribers].forEach((fn) => fn(false));
    expect(exit.timeline.totalTime()).toBe(before);
    t.frame(16);
    expect((exit.timeline.totalTime() - before) * 1000).toBeCloseTo(16, 6);
  });

  test('many quick hide-and-show switches between ticks add none of their time', () => {
    const t = fakeTicker();
    const exit = loaderExit();
    playOnVisibleTime(exit.timeline, t.deps);
    t.frame(16);
    const before = exit.timeline.totalTime();
    for (const ms of [40, 120, 7, 60, 30]) {
      t.hiddenFor(ms);
      // 5 ms shown between the switches, with no tick.
      t.pass(5);
    }
    t.frame(16);
    // The 25 ms shown between the switches and the 16 ms before the tick; none of the 257 ms hidden.
    expect((exit.timeline.totalTime() - before) * 1000).toBeCloseTo(41, 6);
  });

  test('stopping (a fail-open, an unmount) leaves the animation where it was and removes the listener', () => {
    const t = fakeTicker();
    const exit = loaderExit();
    const stop = playOnVisibleTime(exit.timeline, t.deps);
    t.frame(100);
    stop();
    const at = exit.timeline.totalTime();
    t.frame(100);
    expect(exit.timeline.totalTime()).toBe(at);
    expect(t.subscribers.size).toBe(0);
    expect(exit.done()).toBe(false);
  });

  test('a killed animation (a GSAP context reverted on unmount) stops the clock at the next tick', () => {
    const t = fakeTicker();
    const exit = loaderExit();
    playOnVisibleTime(exit.timeline, t.deps);
    t.frame(100);
    exit.timeline.kill();
    t.frame(100);
    expect(t.subscribers.size).toBe(0);
    expect(exit.done()).toBe(false);
  });

  test('a clock started during a slow intro knows the device is slow from its first tick', () => {
    const t = fakeTicker();
    const fly = { z: 10 };
    playOnVisibleTime(gsap.to(fly, { z: 0, duration: INTRO.flyInSeconds, ease: INTRO.flyInEase }), t.deps);
    t.frame(900);
    t.frame(900);
    // The navigation's fade starts now: one 0.5 s fade, done on the next 900 ms tick, not two.
    const nav = { opacity: 0 };
    let done = false;
    playOnVisibleTime(
      gsap.to(nav, {
        opacity: 1,
        duration: INTRO.uiFadeSeconds.laptop,
        ease: INTRO.defaultEase,
        onComplete: () => (done = true),
      }),
      t.deps,
    );
    t.frame(900);
    expect(done).toBe(true);
  });

  test('after a hidden stretch a new clock judges slowness afresh', () => {
    const t = fakeTicker();
    playOnVisibleTime(gsap.to({ v: 0 }, { v: 1, duration: INTRO.flyInSeconds, ease: INTRO.flyInEase }), t.deps);
    t.frame(900);
    t.frame(900);
    t.hiddenFor(10_000);
    t.frame(16);
    const nav = { opacity: 0 };
    playOnVisibleTime(gsap.to(nav, { opacity: 1, duration: INTRO.uiFadeSeconds.laptop, ease: EASE.linear }), t.deps);
    t.frame(16);
    expect(nav.opacity).toBeCloseTo(16 / 500, 6);
  });

  test('a clock started from another clock in the middle of a frame moves no clock twice in that frame', () => {
    const t = fakeTicker();
    const position = { z: 10 };
    const rotation = { x: 3 };
    let navStarted = false;
    const positionTween = gsap.to(position, {
      z: 0,
      duration: INTRO.flyInSeconds,
      ease: INTRO.flyInEase,
      onUpdate() {
        if (this.progress() >= 0.5 && !navStarted) {
          navStarted = true;
          const nav = gsap.to({ o: 0 }, { o: 1, duration: INTRO.uiFadeSeconds.laptop, ease: INTRO.defaultEase });
          playOnVisibleTime(nav, t.deps);
          // A listener added in front of the live list while it runs, as any code may do.
          t.deps.ticker.add(() => {}, false, true);
        }
      },
    });
    const rotationTween = gsap.to(rotation, { x: 0, duration: INTRO.flyInSeconds, ease: INTRO.flyInEase });
    playOnVisibleTime(positionTween, t.deps);
    playOnVisibleTime(rotationTween, t.deps);
    for (let i = 0; i < 30; i += 1) {
      t.frame(100);
      expect(positionTween.totalTime()).toBe(rotationTween.totalTime());
    }
    expect(navStarted).toBe(true);
  });

  test("keeps a tween's delay, and runs before the ticker's other listeners (the canvases draw after it)", () => {
    const t = fakeTicker();
    const drawn = [];
    t.deps.ticker.add(() => drawn.push(target.z));
    const target = { z: 10 };
    playOnVisibleTime(
      gsap.to(target, { z: 0, duration: INTRO.flyInSeconds, delay: INTRO.flyInDelaySeconds, ease: INTRO.flyInEase }),
      t.deps,
    );
    for (let i = 0; i < 13; i += 1) t.frame(16);
    expect(target.z).toBe(10);
    t.frame(16);
    expect(target.z).toBeLessThan(10);
    // The canvas listener saw this tick's value, not the previous one.
    expect(drawn[drawn.length - 1]).toBe(target.z);
  });
});
