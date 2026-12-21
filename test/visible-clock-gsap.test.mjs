// The visible-time clock on GSAP's real ticker (3.15.1), not a stand-in: GSAP dispatches its listeners from a live
// list, so a clock started inside another clock's callback (the navigation's fade, begun half way through the fly-in)
// must not make that clock run twice in the frame; and time the ticker slept (a hidden tab, a paused experience) must
// not count, however short.
import gsap from 'gsap';
import { afterEach, describe, expect, test } from 'vitest';
import { playOnVisibleTime } from '../src/motion/visibleClock';
import { INTRO } from '../src/components/gl/model/vision/intro';
import { EASE } from '../src/motion/tokens';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Stops reported by hand, as the motion runtime reports a hidden tab or a pause. */
function stops() {
  const subscribers = new Set();
  const report = (stopped) => [...subscribers].forEach((fn) => fn(stopped));
  return {
    subscribeStops: (fn) => (subscribers.add(fn), () => subscribers.delete(fn)),
    stop: () => report(true),
    resume: () => report(false),
  };
}

afterEach(() => {
  gsap.ticker.fps(240);
  gsap.ticker.wake();
});

describe('visible-time clock on the real GSAP ticker', () => {
  test('a clock started inside another clock never makes that one run twice in a frame', async () => {
    gsap.ticker.fps(10);
    const deps = stops();
    const position = { z: 10 };
    const rotation = { x: Math.PI };
    let navStarted = false;
    const positionTween = gsap.to(position, {
      z: 0,
      duration: INTRO.flyInSeconds,
      ease: INTRO.flyInEase,
      onUpdate() {
        if (this.progress() >= 0.5 && !navStarted) {
          navStarted = true;
          playOnVisibleTime(
            gsap.to({ opacity: 0 }, { opacity: 1, duration: INTRO.uiFadeSeconds.laptop, ease: INTRO.defaultEase }),
            deps,
          );
        }
      },
    });
    const rotationTween = gsap.to(rotation, { x: 0, duration: INTRO.flyInSeconds, ease: INTRO.flyInEase });
    playOnVisibleTime(positionTween, deps);
    playOnVisibleTime(rotationTween, deps);
    const frames = [];
    const log = (_time, _delta, frame) => frames.push([frame, positionTween.totalTime(), rotationTween.totalTime()]);
    gsap.ticker.add(log);
    while (rotationTween.progress() < 1 && frames.length < 60) await wait(100);
    gsap.ticker.remove(log);
    expect(navStarted).toBe(true);
    for (const [frame, p, r] of frames) expect([frame, p]).toEqual([frame, r]);
  }, 15_000);

  /**
   * A long linear tween on the clock, after a few ordinary frames. Returned in an object: a GSAP animation is a
   * thenable, so an async function returning it would wait for the whole tween.
   */
  async function running(deps) {
    const tween = gsap.to({ v: 0 }, { v: 1, duration: INTRO.flyInSeconds * 10, ease: EASE.linear });
    playOnVisibleTime(tween, deps);
    await wait(60);
    return { tween };
  }

  test.each([100, 300, 400, 499, 500, 501])(
    'a %i ms stop (ticker asleep, as for a hidden tab) adds none of its time',
    async (ms) => {
      for (const resumeFirst of [true, false]) {
        const deps = stops();
        const { tween } = await running(deps);
        const before = tween.totalTime();
        deps.stop();
        gsap.ticker.sleep();
        await wait(ms);
        // The motion runtime wakes the ticker and tells its listeners; either may come first.
        if (resumeFirst) deps.resume();
        gsap.ticker.wake();
        if (!resumeFirst) deps.resume();
        await wait(40);
        const added = (tween.totalTime() - before) * 1000;
        // Only the frames around the stop: never the stop itself.
        expect(added).toBeLessThan(120);
        tween.kill();
      }
    },
    15_000,
  );

  test('many quick stops in a row add none of their time', async () => {
    const deps = stops();
    const { tween } = await running(deps);
    const before = tween.totalTime();
    const start = Date.now();
    let stopped = 0;
    for (let i = 0; i < 8; i += 1) {
      deps.stop();
      gsap.ticker.sleep();
      const at = Date.now();
      await wait(90 + i * 40);
      stopped += Date.now() - at;
      gsap.ticker.wake();
      deps.resume();
      await wait(20);
    }
    const added = (tween.totalTime() - before) * 1000;
    const visible = Date.now() - start - stopped;
    // Every stop together lasted well over a second; none of it may show.
    expect(stopped).toBeGreaterThan(1_000);
    expect(added).toBeLessThanOrEqual(visible + 30);
    tween.kill();
  }, 15_000);
});
