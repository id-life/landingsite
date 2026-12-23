/**
 * The laptop deck's wheel step as a drag (owner, 2026-12-23: on a trackpad the screen must follow the fingers, with the
 * smoother's damping, and each section's scrubbed animation must play with the swipe, not after it).
 *
 * Until then a wheel gesture started a tween of the original's length (2 s, 3 s around Digital Twin and Connect) on an
 * ease-in-out, followed by the smoother with its 0.8 s lag: the view had moved 3 to 4 % half a second after the swipe
 * began, so the fingers were done before the screen answered. Only the step from Mission looked right, because the
 * hero's logo moves from the first pixel.
 *
 * Now the distance the fingers have travelled is the step's progress: WHEEL_DRAG.full px of wheel travel take the view
 * from one section's rest to the next, whatever the scroll distance between them (2,300 to 5,250 px), and the view is
 * put there through the page's own scroll, so the smoother still trails it. When the gesture ends (no wheel event for
 * WHEEL_DRAG.releaseMs), a step that has gone further than WHEEL_DRAG.commit px carries on to the next section, easing
 * out from the speed the fingers had; a lighter touch goes back. A mouse wheel's notch is one or two events with no
 * travel to follow: it carries on over most of the step's original length, starting at once.
 *
 * This file is the arithmetic (unit-tested); src/hooks/anim/useDesktopSections.ts feeds it the wheel.
 */
export const WHEEL_DRAG = {
  /** Wheel travel (px of deltaY) from one section's rest to the next. */
  full: 900,
  /** Travel under which a released gesture returns to where it began. */
  commit: 40,
  /** Silence after the last wheel event that ends the gesture (a trackpad's momentum events come 8 to 50 ms apart). */
  releaseMs: 140,
  /** The window, ending at the last event, over which the fingers' speed is read. */
  velocityMs: 120,
  /** The settle's shortest length, and its longest as a share of the step's original length for the way left. */
  settleMin: 0.6,
  settleShare: 0.8,
  /** Going back to the section the gesture began on. */
  returnSeconds: 0.45,
  /** GSAP's name for the settle: it starts at the speed it is given and comes to rest. */
  settleEase: 'power2.out',
  /** Wheel events at or under this count before the gesture ends are a mouse wheel's notch, not a swipe. */
  notchEvents: 2,
  /** The share of its scroll length that a stretch with nothing on screen takes of the step (pathShare). */
  blankPace: 0.1,
} as const;

/** A wheel event's travel in px, whatever unit the browser reports it in (Firefox reports lines for a mouse wheel). */
export function wheelPixels(deltaY: number, deltaMode: number, pageHeight: number) {
  if (deltaMode === 1) return deltaY * 16;
  if (deltaMode === 2) return deltaY * pageHeight;
  return deltaY;
}

/** The step's progress (0 at the section left, 1 at the one entered) for the travel so far. */
export function dragProgress(travel: number) {
  return Math.min(1, Math.max(0, travel / WHEEL_DRAG.full));
}

/**
 * A stretch of the step's path, as shares of its scroll distance (0 at the start, 1 at the end), on which the screen
 * shows nothing: between Spectrum and Presence the first has scrolled off and the map has not begun to fade in, over
 * about a quarter of the way (650 px at 1440x900). The original's wheel step crossed it at the middle of its
 * ease-in-out, in about a quarter of a second; a swipe that follows the fingers ended on it, and the visitor looked at
 * an empty screen until the settle moved on ("a black screen, then the map": owner, 2026-12-23).
 */
export type BlankStretch = { from: number; to: number };

/**
 * Where on its path (a share of the scroll distance) the step is for its progress. Without a blank stretch that is the
 * progress itself. With one, the stretch takes only WHEEL_DRAG.blankPace of its length of the progress, and the rest
 * of the path takes the progress it gives up, evenly: the fingers' travel goes to what can be seen, and the empty
 * stretch is crossed between two wheel events (the smoother's glide still carries the view over it).
 */
export function pathShare(progress: number, blank: BlankStretch | null) {
  const p = Math.min(1, Math.max(0, progress));
  if (!blank) return p;
  const from = Math.min(1, Math.max(0, Math.min(blank.from, blank.to)));
  const to = Math.min(1, Math.max(0, Math.max(blank.from, blank.to)));
  const crossing = (to - from) * WHEEL_DRAG.blankPace;
  if (to <= from) return p;
  const at = p * (1 - (to - from) + crossing);
  if (at <= from) return at;
  if (at <= from + crossing) return from + (at - from) / WHEEL_DRAG.blankPace;
  return to + (at - from - crossing);
}

/** One wheel event as the drag kept it: when it came (ms) and the travel after it. */
export type DragSample = { at: number; travel: number };

/** The fingers' speed as the gesture ended, in progress per second, read over the last WHEEL_DRAG.velocityMs. */
export function releaseVelocity(samples: DragSample[]) {
  const last = samples[samples.length - 1];
  if (!last) return 0;
  const first = samples.find((sample) => last.at - sample.at <= WHEEL_DRAG.velocityMs) ?? last;
  const ms = last.at - first.at;
  if (ms <= 0) return 0;
  return Math.max(0, (dragProgress(last.travel) - dragProgress(first.travel)) / (ms / 1000));
}

/** Whether a released gesture carries on to the next section (true) or returns (false). */
export function commits(travel: number) {
  return travel >= WHEEL_DRAG.commit;
}

/**
 * How long the settle to the next section takes. `stepSeconds` is the step's original length (2 or 3).
 * A swipe: the time a power2.out needs to cover the way left when it starts at the fingers' speed (its first speed is
 * twice the way over the time), between settleMin and settleShare of the original length for the way left. A notch
 * has no speed worth reading: the longest.
 */
export function settleSeconds(progress: number, velocity: number, stepSeconds: number, events: number) {
  const left = Math.max(0, 1 - progress);
  const longest = Math.max(WHEEL_DRAG.settleMin, stepSeconds * WHEEL_DRAG.settleShare * left);
  if (events <= WHEEL_DRAG.notchEvents || velocity <= 0) return longest;
  return Math.min(longest, Math.max(WHEEL_DRAG.settleMin, (2 * left) / velocity));
}
