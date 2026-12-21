import gsap from 'gsap';
import { onMotionPause } from './runtime';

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
 * How: the animation is paused and moved by hand from the same ticker (one listener, run before the canvases draw), by
 * GSAP's own step on every ordinary tick, so a normal device sees exactly what GSAP would have shown. A tick over the
 * lag threshold is counted in real elapsed time only on a device that is slow throughout: when the tick before it
 * was slow too (over SLOW_FRAME_MS), or, for the first of a run, once the tick after it confirms it. A single long
 * frame among ordinary ones (a shader compiling on a normal device) is smoothed as GSAP smooths it. Time the page was
 * hidden or the experience was paused (src/motion/runtime.ts: the ticker sleeps) never counts: the first tick after
 * either takes GSAP's step.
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

type TickerCallback = (time: number, deltaTime: number, frame: number) => void;
export type ClockTicker = {
  add: (callback: TickerCallback, once?: boolean, prioritize?: boolean) => unknown;
  remove: (callback: TickerCallback) => void;
};
export type ClockDeps = {
  ticker?: ClockTicker;
  /** The clock GSAP's ticker reads (Date.now in GSAP 3). */
  now?: () => number;
  /** Calls `interrupt` whenever ticks stop for a reason other than slowness (hidden page, paused experience). */
  subscribeInterrupts?: (interrupt: () => void) => () => void;
};

function defaultInterrupts(interrupt: () => void) {
  const offPause = onMotionPause(() => interrupt());
  if (typeof document === 'undefined') return offPause;
  document.addEventListener('visibilitychange', interrupt);
  return () => {
    offPause();
    document.removeEventListener('visibilitychange', interrupt);
  };
}

/**
 * Plays `animation` (a tween or timeline just created, with its delay) on the local clock above. Returns a function
 * that stops the clock; the clock also stops by itself once the animation has ended or been killed (a GSAP context's
 * revert kills it).
 */
export function playOnVisibleTime(animation: gsap.core.Animation, deps: ClockDeps = {}): () => void {
  const ticker = deps.ticker ?? (gsap.ticker as unknown as ClockTicker);
  const now = deps.now ?? Date.now;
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
  let interrupted = false;
  let stopped = false;

  const tick: TickerCallback = (_time, deltaTime) => {
    if (!animation.parent) return stop();
    const wall = now();
    const raw = wall - lastWall;
    lastWall = wall;
    let step = deltaTime;
    if (interrupted) {
      // The gap includes hidden or paused time: take GSAP's step, and judge slowness afresh from the next tick.
      interrupted = false;
      pendingCredit = 0;
      lastRaw = 0;
      shared = { raw: 0, at: Number.NEGATIVE_INFINITY };
      elapsedMs += step;
      return render();
    }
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
    elapsedMs += step;
    render();
  };
  function render() {
    const time = elapsedMs / 1000 - delay;
    if (time < 0) return;
    animation.totalTime(Math.min(time, end));
    if (time >= end) stop();
  }
  const offInterrupts = (deps.subscribeInterrupts ?? defaultInterrupts)(() => {
    interrupted = true;
  });
  function stop() {
    if (stopped) return;
    stopped = true;
    ticker.remove(tick);
    offInterrupts();
  }
  // Before GSAP's own update and the canvases (FrameDriver draws from a later listener), as GSAP's root would be.
  ticker.add(tick, false, true);
  return stop;
}
