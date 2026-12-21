import gsap from 'gsap';
import { isMotionPaused, onMotionPause } from './runtime';

/**
 * A local clock for the few animations a visitor must get through to enter the site: the loader's fill and fade and
 * the intro after it (the dragon's fly-in, the wordmark's fade, the navigation and fixed controls). Everything else,
 * and GSAP's global settings, stay as they are.
 *
 * Why: GSAP's ticker smooths lag (lagSmoothing(500, 33), its default; nothing in src changes it): a tick that comes
 * more than 500 ms after the last one advances every animation by 33 ms only. Where every frame takes longer than that
 * (software rendering, a very weak GPU at a large canvas), the 0.8 s loader exit took about 14 s and hit the loader's
 * 15 s limit, and the 2.3 s fly-in took a minute or more before the navigation showed: the site could not be entered.
 *
 * How: the animation is paused and moved by hand, by GSAP's own step on every ordinary tick, so a normal device sees
 * exactly what GSAP would have shown. A tick over the lag threshold is counted in real elapsed time only on a device
 * that is slow throughout: when the tick before it was slow too (over SLOW_FRAME_MS), or, for the first of a run, once
 * the tick after it confirms it. A single long frame among ordinary ones (a shader compiling on a normal device) is
 * smoothed as GSAP smooths it.
 *
 * Stops: time the page was hidden or the experience paused (src/motion/runtime.ts puts the ticker to sleep) is
 * measured from the moment the stop is reported to the moment it ends and taken out of the next tick's gap, however
 * short; that tick advances by the rest only, never by more than GSAP's own step, and slowness is judged afresh.
 *
 * Every clock on a ticker is moved by one listener, added once before the ticker's others (GSAP's own update, the
 * canvases) and never removed. It moves each clock at most once per ticker frame, from a copy of the clocks taken at
 * the frame's start: GSAP dispatches its listeners from a live list, and a listener added in front of it while it
 * runs (a clock started from another clock's callback, as the navigation's fade is from the fly-in's) made the
 * running one run again in the same frame.
 */

/** GSAP's default lag threshold (gsap.ticker.lagSmoothing(500, 33)): a longer gap between ticks is smoothed. */
export const GSAP_LAG_THRESHOLD_MS = 500;
/** A tick this long or longer is a slow frame (4 fps): a device drawing like this is slow, not hitching. */
export const SLOW_FRAME_MS = 250;

/**
 * The last tick gap any running clock measured, and when: a clock started inside the intro (the navigation's fade,
 * begun half way through the fly-in) knows at once that the device is slow instead of waiting a tick to find out.
 */
let shared = { raw: 0, at: Number.NEGATIVE_INFINITY };
/** How recent the shared gap must be to count. */
const SHARED_FRESH_MS = 3000;
const forgetShared = () => void (shared = { raw: 0, at: Number.NEGATIVE_INFINITY });

type TickerCallback = (time: number, deltaTime: number, frame: number) => void;
export type ClockTicker = {
  add: (callback: TickerCallback, once?: boolean, prioritize?: boolean) => unknown;
  remove: (callback: TickerCallback) => void;
};
export type ClockDeps = {
  ticker?: ClockTicker;
  /** The clock GSAP's ticker reads (Date.now in GSAP 3). */
  now?: () => number;
  /**
   * Calls `onChange(true)` when the page stops being drawn for a reason other than slowness (hidden, experience
   * paused) and `onChange(false)` when it is drawn again; returns an unsubscribe function.
   */
  subscribeStops?: (onChange: (stopped: boolean) => void) => () => void;
};

function defaultStops(onChange: (stopped: boolean) => void) {
  let paused = isMotionPaused();
  let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
  let stopped = paused || hidden;
  if (stopped) onChange(true);
  const update = () => {
    const next = paused || hidden;
    if (next === stopped) return;
    stopped = next;
    onChange(next);
  };
  const offPause = onMotionPause((next) => {
    paused = next;
    update();
  });
  if (typeof document === 'undefined') return offPause;
  const onVisibility = () => {
    hidden = document.visibilityState === 'hidden';
    update();
  };
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    offPause();
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

type Clock = (deltaTime: number) => void;
type Driver = { clocks: Set<Clock>; frame: number };
const drivers = new WeakMap<ClockTicker, Driver>();

function driverFor(ticker: ClockTicker): Driver {
  const known = drivers.get(ticker);
  if (known) return known;
  const driver: Driver = { clocks: new Set(), frame: Number.NaN };
  drivers.set(ticker, driver);
  // In front of GSAP's own update and of the canvases (FrameDriver draws from a later listener), as GSAP's root is.
  ticker.add(
    (_time, deltaTime, frame) => {
      if (frame === driver.frame) return;
      driver.frame = frame;
      for (const clock of [...driver.clocks]) clock(deltaTime);
    },
    false,
    true,
  );
  return driver;
}

/**
 * Plays `animation` (a tween or timeline just created, with its delay) on the local clock above. Returns a function
 * that stops the clock; the clock also stops by itself once the animation has ended or been killed (a GSAP context's
 * revert kills it).
 */
export function playOnVisibleTime(animation: gsap.core.Animation, deps: ClockDeps = {}): () => void {
  const now = deps.now ?? Date.now;
  const driver = driverFor(deps.ticker ?? (gsap.ticker as unknown as ClockTicker));
  const delay = animation.delay();
  const end = animation.totalDuration();
  animation.pause();

  let elapsedMs = 0;
  // From the moment the animation is created: the first tick's real gap is measured from here.
  let lastWall = now();
  const sinceShared = lastWall - shared.at;
  let lastRaw = sinceShared >= 0 && sinceShared <= SHARED_FRESH_MS ? shared.raw : 0;
  /** Real time of a smoothed tick beyond GSAP's step, credited if the next tick shows the device is slow throughout. */
  let pendingCredit = 0;
  /** Stopped time inside the current gap, and the start of a stop still running. */
  let stoppedMs = 0;
  let stoppedSince: number | null = null;
  let done = false;

  const clock: Clock = (deltaTime) => {
    if (!animation.parent) return stop();
    const wall = now();
    const raw = wall - lastWall;
    lastWall = wall;
    if (stoppedSince !== null) {
      // Ticked while still reported stopped (the ticker woke before the stop's end was reported): stopped until now.
      stoppedMs += wall - stoppedSince;
      stoppedSince = wall;
    }
    let step = deltaTime;
    if (stoppedMs > 0) {
      step = Math.min(Math.max(0, raw - stoppedMs), deltaTime);
      stoppedMs = 0;
      pendingCredit = 0;
      lastRaw = 0;
      forgetShared();
    } else {
      const slowBefore = lastRaw > SLOW_FRAME_MS;
      if (raw > GSAP_LAG_THRESHOLD_MS) {
        if (slowBefore) step = raw + pendingCredit;
        pendingCredit = slowBefore ? 0 : Math.max(0, raw - deltaTime);
      } else {
        if (raw > SLOW_FRAME_MS) step = deltaTime + pendingCredit;
        pendingCredit = 0;
      }
      lastRaw = raw;
      shared = { raw, at: wall };
    }
    elapsedMs += step;
    const time = elapsedMs / 1000 - delay;
    if (time < 0) return;
    animation.totalTime(Math.min(time, end));
    if (time >= end) stop();
  };
  const offStops = (deps.subscribeStops ?? defaultStops)((stopped) => {
    const at = now();
    if (stopped) stoppedSince ??= at;
    else if (stoppedSince !== null) {
      stoppedMs += at - stoppedSince;
      stoppedSince = null;
    }
  });
  function stop() {
    if (done) return;
    done = true;
    driver.clocks.delete(clock);
    offStops();
  }
  driver.clocks.add(clock);
  return stop;
}
