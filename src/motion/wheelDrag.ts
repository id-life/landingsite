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
 * Three rules added the same day, from the owner's first hours with it on the test site:
 * - A swipe is let go when it slows, not when it stops. A trackpad's momentum fades for a second or more: followed to
 *   its end, the view crawled to a stand halfway (from Portfolio, on the hero's red wordmark), waited out releaseMs and
 *   then leapt on as the settle began. Once the speed has fallen to letGoShare of the fastest the swipe had, the settle
 *   takes over from that speed (letGo), and the rest of the momentum is not followed.
 * - Every gesture is a step. A second swipe while the first step was still settling was taken for more of the same
 *   step and did nothing. A gesture begins after a pause, on a turn, or when the stream's sizes rise again after having
 *   faded (readPush: fingers pushing again while the last swipe's momentum still runs). A new gesture in the step's
 *   direction, once that step is seen to have got chainFrom of its way, ends it where it is and begins the next (a
 *   chained step: its progress starts below 0, at the way still to go to the section it starts from); earlier, it takes
 *   the same step up, as does one against it, which takes the step back with the fingers.
 * - A light touch that went back can be taken up again by the same gesture.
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
  /**
   * The settle's shortest and longest length (s). A notch of a mouse wheel has no travel of its own: it takes
   * settleShare of the step's original length for the way left.
   */
  settleMin: 0.6,
  settleMax: 0.7,
  settleShare: 0.8,
  /** Going back to the section the gesture began on: its shortest length (its longest is settleMax). */
  returnSeconds: 0.45,
  /** GSAP's name for the settle: it starts at the speed it is given and comes to rest. */
  settleEase: 'power2.out',
  /** Wheel events at or under this count before the gesture ends are a mouse wheel's notch, not a swipe. */
  notchEvents: 2,
  /** The share of its scroll length that a stretch with nothing on screen takes of the step (pathShare). */
  blankPace: 0.1,
  /** The window, ending at the last event, over which the speed is read while the swipe is followed. */
  speedMs: 48,
  /** A swipe is let go once its speed is this share of the fastest it had, if it ever was letGoFloor fast (steps/s). */
  letGoShare: 0.6,
  letGoFloor: 1,
  /** A slower swipe, if it ever was letGoSlowFloor fast, once its speed is letGoSlowShare of its fastest. */
  letGoSlowShare: 0.4,
  letGoSlowFloor: 0.3,
  /** Wheel events a swipe must have before it can be let go (a notch or two of a mouse wheel is no swipe). */
  letGoEvents: 4,
  /**
   * How far the fingers take a step; the settle always makes the landing. A hard flick has a whole step's travel in
   * its first 200 ms: taken to the end by the fingers, the view shot through the section in 0.6 s.
   */
  followMax: 0.8,
  /**
   * How far a step must have got for a new gesture in its direction to begin the next one. Before that the gesture
   * takes the same step up: a swipe that starts with a small move and a pause, or slows and pushes again in one touch,
   * reads as two gestures and went two sections (owner, 2026-12-23: "now and then one swipe turns two pages").
   * Measured on what is drawn (the smoother's content, which trails the scroll), not on the step's own progress: the
   * settle takes the progress there within 0.2 s, long before the visitor sees the next section.
   */
  chainFrom: 0.6,
  /** ... and how long it must have been under way (ms): two swipes of a hand are further apart than this. */
  chainAfterMs: 450,
  /** Travel against the stream before it counts as a turn: a stray event the other way is not a gesture. */
  turnPx: 8,
  /** A new push inside a stream: its sizes have faded to pushFaded of their peak, then rise for pushEvents events. */
  pushFaded: 0.4,
  pushRise: 2,
  pushRisePx: 6,
  pushEvents: 2,
} as const;

/** A wheel event's travel in px, whatever unit the browser reports it in (Firefox reports lines for a mouse wheel). */
export function wheelPixels(deltaY: number, deltaMode: number, pageHeight: number) {
  if (deltaMode === 1) return deltaY * 16;
  if (deltaMode === 2) return deltaY * pageHeight;
  return deltaY;
}

/**
 * The step's progress (0 at the section left, 1 at the one entered) for the travel so far. `from` is where the step
 * began: 0, or below 0 for a chained step, which starts before the section it leaves.
 */
export function dragProgress(travel: number, from = 0) {
  return Math.min(1, Math.max(Math.min(0, from), travel / WHEEL_DRAG.full));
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
  const p = Math.min(1, progress);
  // Before the start (a chained step on its way to the section it starts from): the way itself.
  if (p <= 0 || !blank) return p;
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

/** The drag's speed in steps per second over the last `ms` of its events: above 0 towards the section it goes to. */
export function dragSpeed(samples: DragSample[], ms: number = WHEEL_DRAG.speedMs) {
  const last = samples[samples.length - 1];
  if (!last) return 0;
  const first = samples.find((sample) => last.at - sample.at <= ms) ?? last;
  const span = last.at - first.at;
  if (span <= 0) return 0;
  return (last.travel - first.travel) / WHEEL_DRAG.full / (span / 1000);
}

/** The fingers' speed as the gesture ended, in progress per second, read over the last WHEEL_DRAG.velocityMs. */
export function releaseVelocity(samples: DragSample[]) {
  return Math.max(0, dragSpeed(samples, WHEEL_DRAG.velocityMs));
}

/** Whether a released gesture carries on to the next section (true) or returns (false). */
export function commits(travel: number) {
  return travel >= WHEEL_DRAG.commit;
}

/**
 * Where a drag goes when it is let go: on to the section it was going to (1) or back to the one it left (0). What the
 * fingers did since they took it up decides: WHEEL_DRAG.commit px or more either way; less keeps where it was heading
 * (0 for a step just begun, so a light touch goes back).
 */
export function releaseHeading(travelAtGrab: number, travel: number, heading: 0 | 1): 0 | 1 {
  const moved = travel - travelAtGrab;
  if (moved >= WHEEL_DRAG.commit) return 1;
  if (moved <= -WHEEL_DRAG.commit) return 0;
  return heading;
}

/**
 * Whether a swipe that was `peak` fast at its fastest and is `speed` fast now (steps/s) has been let go. A slow swipe
 * (one that never was letGoFloor fast) must fall further, to letGoSlowShare of its fastest: fingers that move slowly
 * are less even, and its momentum is short anyway.
 */
export function letGo(speed: number, peak: number, events: number) {
  if (events < WHEEL_DRAG.letGoEvents || peak < WHEEL_DRAG.letGoSlowFloor) return false;
  const share = peak >= WHEEL_DRAG.letGoFloor ? WHEEL_DRAG.letGoShare : WHEEL_DRAG.letGoSlowShare;
  return Math.abs(speed) > 0 && Math.abs(speed) <= peak * share;
}

/**
 * How long the way back to the section the step left takes, from `progress` (its distance from that section, as a
 * share of the step) at `velocity` steps/s towards it: as settleSeconds, between returnSeconds and settleMax.
 */
export function backSeconds(progress: number, velocity: number, stepSeconds: number) {
  const way = Math.abs(progress);
  const longest = Math.min(
    WHEEL_DRAG.settleMax,
    Math.max(WHEEL_DRAG.returnSeconds, stepSeconds * WHEEL_DRAG.settleShare * way),
  );
  if (velocity <= 0) return longest;
  return Math.min(longest, Math.max(WHEEL_DRAG.returnSeconds, (2 * way) / velocity));
}

/** What readPush keeps of a stream of wheel events: its largest size, the smallest since, and the rise under way. */
export type PushReader = { peak: number; trough: number; rising: number };
export const newPushReader = (): PushReader => ({ peak: 0, trough: 0, rising: 0 });

/**
 * Reads one wheel event's size (px) of a stream; true when the event begins a new push in a stream that never paused.
 * A trackpad's momentum only fades, and a mouse wheel's notches are all one size: sizes that have faded to
 * WHEEL_DRAG.pushFaded of their peak and then rise, by more than twice and 6 px over the smallest, for two events
 * running, are fingers pushing again. `fresh` starts a new stream (after a pause or a turn).
 */
export function readPush(reader: PushReader, size: number, fresh: boolean) {
  if (fresh) {
    Object.assign(reader, { peak: size, trough: size, rising: 0 });
    return false;
  }
  const faded = reader.trough <= reader.peak * WHEEL_DRAG.pushFaded;
  const rise = faded && size >= reader.trough * WHEEL_DRAG.pushRise + WHEEL_DRAG.pushRisePx;
  reader.rising = rise ? reader.rising + 1 : 0;
  if (reader.rising >= WHEEL_DRAG.pushEvents) {
    Object.assign(reader, { peak: size, trough: size, rising: 0 });
    return true;
  }
  if (rise) return false;
  if (size > reader.peak) Object.assign(reader, { peak: size, trough: size });
  else reader.trough = Math.min(reader.trough, size);
  return false;
}

/**
 * How long the settle to the next section takes. `stepSeconds` is the step's original length (2 or 3).
 * A swipe: twice the way left over the fingers' speed, between settleMin and settleMax. (GSAP's power2.out is a cubic:
 * it sets off at three times the way over the time, so within the limits the settle begins about half again as fast as
 * the fingers were, and the smoother's lag takes that up. The lengths are the ones tuned on the test site with the
 * owner; a change of the factor changes them.) A short or slow swipe leaves most of the way to the
 * settle: at settleShare of the original length for that way it took 1.4 to 2.1 s, starting gently, and the view hung
 * between the two sections all that time (owner, 2026-12-24: "it should snap to one page or the other at once").
 * A notch has no speed worth reading: settleShare of the original length for the way left.
 */
export function settleSeconds(progress: number, velocity: number, stepSeconds: number, events: number) {
  const left = Math.max(0, 1 - progress);
  const paced = Math.max(WHEEL_DRAG.settleMin, stepSeconds * WHEEL_DRAG.settleShare * left);
  if (events <= WHEEL_DRAG.notchEvents) return paced;
  const longest = Math.min(WHEEL_DRAG.settleMax, paced);
  if (velocity <= 0) return longest;
  return Math.min(longest, Math.max(WHEEL_DRAG.settleMin, (2 * left) / velocity));
}
