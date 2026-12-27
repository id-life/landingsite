// The laptop deck's wheel step follows the fingers (src/motion/wheelDrag.ts): travel is progress, a released swipe
// carries on from the fingers' speed, a light touch goes back, a mouse wheel's notch takes most of the original length.
import { describe, expect, test } from 'vitest';
import {
  backSeconds,
  commits,
  dragProgress,
  dragSpeed,
  letGo,
  newPushReader,
  pathShare,
  readPush,
  releaseHeading,
  releaseVelocity,
  settleSeconds,
  WHEEL_DRAG,
  wheelPixels,
} from '@/motion/wheelDrag';

describe('the wheel step as a drag', () => {
  test('travel is progress, whatever the scroll distance between two sections', () => {
    expect(dragProgress(0)).toBe(0);
    expect(dragProgress(WHEEL_DRAG.full / 2)).toBe(0.5);
    expect(dragProgress(WHEEL_DRAG.full)).toBe(1);
    expect(dragProgress(WHEEL_DRAG.full * 3)).toBe(1);
    expect(dragProgress(-50)).toBe(0);
  });

  test('a wheel event counts in px in every delta mode', () => {
    expect(wheelPixels(37, 0, 900)).toBe(37);
    expect(wheelPixels(3, 1, 900)).toBe(48);
    expect(wheelPixels(1, 2, 900)).toBe(900);
  });

  test('a light touch goes back, anything more carries on', () => {
    expect(commits(WHEEL_DRAG.commit - 1)).toBe(false);
    expect(commits(WHEEL_DRAG.commit)).toBe(true);
    // One notch of a mouse wheel (100 px) is a step.
    expect(commits(100)).toBe(true);
  });

  test("the fingers' speed is read over the last 120 ms only", () => {
    const steady = Array.from({ length: 20 }, (_, i) => ({ at: i * 10, travel: i * 9 }));
    // 9 px per 10 ms = 900 px/s = one whole step a second.
    expect(releaseVelocity(steady)).toBeCloseTo(1, 5);
    // A fast start that has slowed to a crawl by the end reads slow.
    const slowed = [...steady, ...Array.from({ length: 13 }, (_, i) => ({ at: 200 + i * 10, travel: 171 + i }))];
    expect(releaseVelocity(slowed)).toBeLessThan(0.15);
    expect(releaseVelocity([])).toBe(0);
    expect(releaseVelocity([{ at: 5, travel: 100 }])).toBe(0);
  });

  test('a swipe settles from its own speed, between the shortest settle and the longest', () => {
    // Fast: the shortest.
    expect(settleSeconds(0.3, 5, 2, 30)).toBe(WHEEL_DRAG.settleMin);
    // 1.85 steps a second with 60 % left: a power2.out starting at that speed takes 2 x 0.6 / 1.85 = 0.65 s.
    expect(settleSeconds(0.4, 1.85, 2, 30)).toBeCloseTo(1.2 / 1.85, 5);
    // Slower: the longest, whatever the step's original length (a swipe that fell short snaps on, it does not glide).
    expect(settleSeconds(0.4, 1, 2, 30)).toBe(WHEEL_DRAG.settleMax);
    expect(settleSeconds(0.4, 1, 3, 30)).toBe(WHEEL_DRAG.settleMax);
    // A short, slow swipe, or one that came to a stand: the same.
    expect(settleSeconds(0.1, 0.1, 3, 30)).toBe(WHEEL_DRAG.settleMax);
    expect(settleSeconds(0.1, 0, 2, 30)).toBe(WHEEL_DRAG.settleMax);
  });

  test("a mouse wheel's notch takes the original pace, whatever speed one event seems to have", () => {
    expect(settleSeconds(100 / WHEEL_DRAG.full, 6.9, 2, 1)).toBeCloseTo(2 * 0.8 * (1 - 100 / WHEEL_DRAG.full), 5);
    expect(settleSeconds(100 / WHEEL_DRAG.full, 6.9, 3, 2)).toBeCloseTo(3 * 0.8 * (1 - 100 / WHEEL_DRAG.full), 5);
  });

  test('nearly there still settles, never in less than the shortest', () => {
    expect(settleSeconds(0.98, 0.5, 2, 40)).toBe(WHEEL_DRAG.settleMin);
  });

  test('without an empty stretch the path is the progress', () => {
    for (const p of [0, 0.25, 0.5, 1]) expect(pathShare(p, null)).toBe(p);
    expect(pathShare(2, null)).toBe(1);
    // Before the start (a chained step still on its way to the section it starts from): the way itself.
    expect(pathShare(-0.3, null)).toBe(-0.3);
    expect(pathShare(-0.3, { from: 0.44, to: 0.71 })).toBe(-0.3);
    // A stretch with no length changes nothing.
    expect(pathShare(0.4, { from: 0.5, to: 0.5 })).toBe(0.4);
  });

  test('an empty stretch takes a tenth of its length of the travel; what can be seen takes the rest, evenly', () => {
    // Spectrum to Presence at 1440x900: nothing on screen from 0.44 to 0.71 of the way.
    const blank = { from: 0.44, to: 0.71 };
    expect(pathShare(0, blank)).toBe(0);
    expect(pathShare(1, blank)).toBeCloseTo(1, 10);
    // It never goes back, and has no jump.
    let last = 0;
    for (let i = 1; i <= 1000; i += 1) {
      const at = pathShare(i / 1000, blank);
      expect(at).toBeGreaterThanOrEqual(last);
      expect(at - last).toBeLessThan(0.015);
      last = at;
    }
    // The progress spent on the stretch: a tenth of what it took.
    const spent = (share) => {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 60; i += 1) {
        const mid = (lo + hi) / 2;
        if (pathShare(mid, blank) < share) lo = mid;
        else hi = mid;
      }
      return hi;
    };
    const visible = 1 - 0.27 + 0.27 * WHEEL_DRAG.blankPace;
    expect(spent(0.71) - spent(0.44)).toBeCloseTo((0.27 * WHEEL_DRAG.blankPace) / visible, 6);
    // A swipe that used to end in the middle of it (0.55 of the way) now ends with Spectrum still leaving.
    expect(pathShare(0.55, blank)).toBeLessThan(0.44);
    // The same on the way back, where the stretch is given from its far end.
    expect(pathShare(0.3, { from: 0.56, to: 0.29 })).toBeCloseTo(pathShare(0.3, { from: 0.29, to: 0.56 }), 10);
  });

  test('a chained step begins before its start and still ends at 1', () => {
    expect(dragProgress(-270, -0.4)).toBe(-0.3);
    expect(dragProgress(-900, -0.4)).toBe(-0.4);
    expect(dragProgress(450, -0.4)).toBe(0.5);
    expect(dragProgress(2000, -0.4)).toBe(1);
    // A step of its own never goes below its start.
    expect(dragProgress(-50, 0)).toBe(0);
  });

  test('the speed has a direction, and is read over its own short window', () => {
    const on = Array.from({ length: 10 }, (_, i) => ({ at: i * 8, travel: i * 9 }));
    expect(dragSpeed(on)).toBeCloseTo(1.25, 5);
    const back = Array.from({ length: 10 }, (_, i) => ({ at: i * 8, travel: 400 - i * 9 }));
    expect(dragSpeed(back)).toBeCloseTo(-1.25, 5);
    expect(releaseVelocity(back)).toBe(0);
    expect(dragSpeed([])).toBe(0);
  });

  test('let go: what the fingers did since they took the step up decides where it goes', () => {
    // A step just begun: a light touch goes back, more carries on.
    expect(releaseHeading(0, WHEEL_DRAG.commit - 1, 0)).toBe(0);
    expect(releaseHeading(0, WHEEL_DRAG.commit, 0)).toBe(1);
    // Taken up while arriving: a pull back sends it back, a touch leaves it arriving.
    expect(releaseHeading(600, 500, 1)).toBe(0);
    expect(releaseHeading(600, 590, 1)).toBe(1);
    // Taken up while going back: a push sends it on again.
    expect(releaseHeading(300, 400, 0)).toBe(1);
    expect(releaseHeading(300, 310, 0)).toBe(0);
    // A chained step, begun before its start.
    expect(releaseHeading(-360, -350, 0)).toBe(0);
    expect(releaseHeading(-360, -200, 0)).toBe(1);
  });

  test('a swipe is let go when it slows, not when it stops', () => {
    // Still speeding up, or steady: followed.
    expect(letGo(2, 2, 20)).toBe(false);
    expect(letGo(1.5, 2, 20)).toBe(false);
    // Down to 60 % of its fastest: let go, in either direction.
    expect(letGo(1.2, 2, 20)).toBe(true);
    expect(letGo(-1.2, 2, 20)).toBe(true);
    // A slow swipe must fall further, to 40 % of its fastest.
    expect(letGo(0.3, 0.5, 40)).toBe(false);
    expect(letGo(0.2, 0.5, 40)).toBe(true);
    // The slowest drags are followed to their end, and so are a mouse wheel's notches.
    expect(letGo(0.05, 0.2, 40)).toBe(false);
    expect(letGo(1, 4, 2)).toBe(false);
    // No speed read (one event in the window) is not slowing.
    expect(letGo(0, 2, 20)).toBe(false);
  });

  test('the way back takes its own speed, between the shortest return and the longest settle', () => {
    expect(backSeconds(0.02, 0, 2)).toBe(WHEEL_DRAG.returnSeconds);
    expect(backSeconds(0.35, 0, 2)).toBeCloseTo(0.56, 5);
    expect(backSeconds(0.5, 0, 2)).toBe(WHEEL_DRAG.settleMax);
    expect(backSeconds(0.5, 4, 2)).toBe(WHEEL_DRAG.returnSeconds);
    expect(backSeconds(0.5, 1.6, 2)).toBeCloseTo(0.625, 5);
    // A chained step before its start: the way to that start.
    expect(backSeconds(-0.5, 0, 3)).toBe(WHEEL_DRAG.settleMax);
  });

  const stream = (sizes) => {
    const reader = newPushReader();
    return sizes.map((size, i) => readPush(reader, size, i === 0));
  };
  const fingers = (peak, n) =>
    Array.from({ length: n }, (_, i) => Math.max(1, Math.round(peak * Math.sin((Math.PI / 2) * ((i + 1) / n)))));
  const momentum = (peak, tau, until) => {
    const sizes = [];
    for (let i = 0; peak * Math.exp(-(i * 16) / tau) >= until; i += 1)
      sizes.push(Math.round(peak * Math.exp(-(i * 16) / tau) * 10) / 10);
    return sizes;
  };

  test("one swipe and its momentum are one gesture, as are a mouse wheel's notches", () => {
    expect(stream([...fingers(24, 25), ...momentum(24, 250, 0.8)]).some(Boolean)).toBe(false);
    expect(stream([...fingers(60, 20), ...momentum(60, 350, 0.8)]).some(Boolean)).toBe(false);
    expect(stream(Array(12).fill(100)).some(Boolean)).toBe(false);
    // Momentum with a pixel of noise.
    expect(stream(momentum(30, 300, 0.8).map((size, i) => size + (i % 3 === 0 ? 1 : 0))).some(Boolean)).toBe(false);
  });

  test("fingers pushing again while the last swipe's momentum runs begin a new gesture", () => {
    // The second swipe cuts the first's momentum at 9 px an event and at 2 px an event.
    for (const until of [9, 2]) {
      const first = [...fingers(24, 25), ...momentum(24, 250, until)];
      const found = stream([...first, ...fingers(24, 25), ...momentum(24, 250, 0.8)]);
      expect(found.slice(0, first.length).some(Boolean)).toBe(false);
      const at = found.indexOf(true);
      // Within the second swipe's first 12 events (about 100 ms), and only once.
      expect(at).toBeGreaterThanOrEqual(first.length);
      expect(at).toBeLessThan(first.length + 12);
      expect(found.filter(Boolean)).toHaveLength(1);
    }
  });
});
