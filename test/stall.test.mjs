// A phone section change's animations begin with the first frame drawn after it (src/motion/stall.ts): the change is
// one long task, GSAP starts what it creates at the time of the tick before it, and the frame after showed every
// entrance part of the way in. Judged against a fake ticker and root timeline: which animations are moved, by how much,
// and that an ordinary frame moves nothing.
import { beforeEach, describe, expect, test } from 'vitest';
import { createdSinceTick, lostToStall, stallStarter } from '@/motion/stall';

const FRAME = 1 / 60;

/** An animation on the root: where it starts, its delay, whether it is paused. */
const animation = (start, delay = 0, paused = false) => {
  const a = {
    start,
    paused: () => paused,
    delay: () => delay,
    startTime: (value) => (value === undefined ? a.start : ((a.start = value), a)),
  };
  return a;
};

let ticker;
let root;
let arm;
/** One tick `gap` seconds after the last: prioritized listeners first, then the root's own update. */
let tick;

beforeEach(() => {
  const listeners = [];
  ticker = {
    time: 10,
    add: (callback, _once, prioritize) => (prioritize ? listeners.unshift(callback) : listeners.push(callback)),
    remove: (callback) => listeners.splice(listeners.indexOf(callback), 1),
    listeners,
  };
  root = { now: 10, children: [], time: () => root.now, timeScale: () => 1, getChildren: () => root.children };
  arm = stallStarter({ ticker, root });
  tick = (gap) => {
    ticker.time += gap;
    [...listeners].forEach((listener) => listener(ticker.time));
    root.now = ticker.time;
  };
});

describe('the time a late frame takes from an animation', () => {
  test('an ordinary frame takes nothing; a late one, the gap less the frame an animation is always into', () => {
    expect(lostToStall(FRAME)).toBe(0);
    expect(lostToStall(0.034)).toBe(0);
    expect(lostToStall(0.126)).toBeCloseTo(0.126 - FRAME, 6);
  });

  test('an animation created since the last tick stands at the root’s time then, plus its delay', () => {
    expect(createdSinceTick(10, 0, 10)).toBe(true);
    expect(createdSinceTick(10.5, 0.5, 10)).toBe(true);
    expect(createdSinceTick(9.2, 0, 10)).toBe(false);
    // Made a second ago with a delay that has yet to pass: not this change's.
    expect(createdSinceTick(10.5, 1.5, 10)).toBe(false);
  });
});

describe('a section change on a slow phone', () => {
  test('what the change created begins with the frame drawn after it; what ran before is left alone', () => {
    const running = animation(8);
    const waiting = animation(10.4, 1.4);
    root.children.push(running, waiting);
    arm();
    const entrance = animation(10);
    const delayed = animation(10.5, 0.5);
    root.children.push(entrance, delayed);
    tick(0.126);
    // At this frame the entrance is one frame in, not 126 ms.
    expect(ticker.time - entrance.start).toBeCloseTo(FRAME, 6);
    // Still in step with each other.
    expect(delayed.start - entrance.start).toBeCloseTo(0.5, 6);
    expect(running.start).toBe(8);
    expect(waiting.start).toBe(10.4);
  });

  test('a frame that comes on time moves nothing', () => {
    arm();
    const entrance = animation(10);
    root.children.push(entrance);
    tick(FRAME);
    expect(entrance.start).toBe(10);
  });

  test('a paused animation is not moved', () => {
    arm();
    const held = animation(10, 0, true);
    root.children.push(held);
    tick(0.2);
    expect(held.start).toBe(10);
  });

  test('a change rendered in a later task (the menu’s delay): the late frame after it is still the one', () => {
    arm();
    tick(FRAME);
    const entrance = animation(root.now);
    root.children.push(entrance);
    tick(0.15);
    expect(ticker.time - entrance.start).toBeCloseTo(FRAME, 6);
  });

  test('it stops listening once it has acted, or after a few ordinary frames', () => {
    arm();
    expect(ticker.listeners).toHaveLength(1);
    tick(0.2);
    expect(ticker.listeners).toHaveLength(0);
    arm();
    for (let i = 0; i < 6; i++) tick(FRAME);
    expect(ticker.listeners).toHaveLength(0);
    // Later stalls, with no section change, are nobody's business here.
    const other = animation(root.now);
    root.children.push(other);
    const before = other.start;
    tick(0.3);
    expect(other.start).toBe(before);
  });

  test('a second change while the first still waits for its frame does not listen twice', () => {
    arm();
    arm();
    expect(ticker.listeners).toHaveLength(1);
  });
});
