import gsap from 'gsap';

/**
 * A phone section change's animations play from where they begin.
 *
 * The phone deck changes section in one task: the touch ends, React renders and commits the change, and the effects of
 * the section entered create its entrance (and the section left its exit, the background its turn). On a phone that
 * task and the first frames after it are long (at a quarter of a laptop's speed, about 120 ms before the next frame is
 * drawn). GSAP starts an animation at the time of its last tick, which is before that task: when the next frame is
 * drawn, each of them is already that far in, and on a curve that eases out, that is where it moves fastest. Portfolio's
 * panel (1.2 s, power2.out) was first drawn at a quarter of its opacity and a quarter of its way: the page turned with
 * a halt and a leap, and the start of every entrance was never seen (owner, 2026-12-24: "the phone's page turn still
 * stutters").
 *
 * So the first tick after a section change that comes late moves every animation the change created to begin with that
 * frame, less the one frame an animation is always into when it is first drawn. Their lengths, curves and order are
 * untouched, they stay in step with each other (all are moved by the same time), and where the frame comes on time
 * nothing is moved at all: a fast phone draws exactly what it drew. GSAP's own lag smoothing (ticks more than 500 ms
 * apart) is left as it is; it has already shortened such a gap when this reads it.
 */

/** The share of a gap between two ticks an animation is always into when first drawn: one frame at 60 Hz (s). */
const FRAME_S = 1 / 60;
/** A gap between two ticks from which the page stood still: three frames at 60 Hz (s). */
const STALL_S = 0.05;
/**
 * How many ticks after a change its commit may still be on its way: a change asked for from a timer (the menu's delay)
 * is rendered in a later task, and a frame can be drawn before it.
 */
const ARMED_TICKS = 6;

/** The time lost to a gap of `gap` seconds between two ticks: nothing for an ordinary one. */
export function lostToStall(gap: number) {
  return gap >= STALL_S ? gap - FRAME_S : 0;
}

/**
 * Whether an animation on the root timeline was created since the last tick: it was placed at the root's time then
 * (`frozen`, which stands still between ticks) plus its own delay.
 */
export function createdSinceTick(startTime: number, delay: number, frozen: number) {
  return Math.abs(startTime - delay - frozen) < 1e-4;
}

type RootChild = { paused: () => boolean; delay: () => number; startTime: (value?: number) => unknown };
type TickerCallback = (time: number) => void;
export type StallDeps = {
  ticker: {
    time: number;
    add: (callback: TickerCallback, once?: boolean, prioritize?: boolean) => unknown;
    remove: (callback: TickerCallback) => void;
  };
  root: {
    time: () => number;
    timeScale: () => number;
    getChildren: (nested: boolean, tweens: boolean, timelines: boolean) => RootChild[];
  };
};

/** The mechanism over a ticker and a root timeline (GSAP's own below; fakes in the unit test). */
export function stallStarter({ ticker, root }: StallDeps) {
  let armed = 0;
  let last = 0;
  let listening = false;
  const onTick: TickerCallback = (time) => {
    const gap = time - last;
    last = time;
    armed -= 1;
    const lost = lostToStall(gap) * root.timeScale();
    if (lost > 0) {
      // Before GSAP's own update of this tick (the listener is prioritized): the root still stands at the last tick.
      const frozen = root.time();
      for (const child of root.getChildren(false, true, true)) {
        if (child.paused()) continue;
        const start = child.startTime() as number;
        if (createdSinceTick(start, child.delay(), frozen)) child.startTime(start + lost);
      }
      armed = 0;
    }
    if (armed <= 0) {
      listening = false;
      ticker.remove(onTick);
    }
  };
  /** A section change begins now: the next late tick moves what it creates to begin with that frame. */
  return () => {
    armed = ARMED_TICKS;
    if (listening) return;
    listening = true;
    last = ticker.time;
    ticker.add(onTick, false, true);
  };
}

/** Called by the phone deck as it shows a section (usePhoneSectionDriver's `show`). */
export const startAfterStall = stallStarter({ ticker: gsap.ticker, root: gsap.globalTimeline });
