// The laptop deck's wheel step follows the fingers (src/motion/wheelDrag.ts): travel is progress, a released swipe
// carries on from the fingers' speed, a light touch goes back, a mouse wheel's notch takes most of the original length.
import { describe, expect, test } from 'vitest';
import { commits, dragProgress, pathShare, releaseVelocity, settleSeconds, WHEEL_DRAG, wheelPixels } from '@/motion/wheelDrag';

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

  test('a swipe settles from its own speed, between the shortest settle and the original pace', () => {
    // Fast: the shortest.
    expect(settleSeconds(0.3, 5, 2, 30)).toBe(WHEEL_DRAG.settleMin);
    // One step a second with 60 % left: a power2.out starting at that speed takes 2 x 0.6 / 1 = 1.2 s, but never
    // longer than the original pace for the way left (2 s x 0.8 x 0.6 = 0.96 s).
    expect(settleSeconds(0.4, 1, 2, 30)).toBeCloseTo(0.96, 5);
    expect(settleSeconds(0.4, 1, 3, 30)).toBeCloseTo(1.2, 5);
    // Slow fingers: the original pace for the way left.
    expect(settleSeconds(0.2, 0.1, 2, 30)).toBeCloseTo(2 * 0.8 * 0.8, 5);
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
    expect(pathShare(-1, null)).toBe(0);
    expect(pathShare(2, null)).toBe(1);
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
});
