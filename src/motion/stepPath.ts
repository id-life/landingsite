/**
 * The path of a neighbour step on the desktop deck (MOT-01, useDesktopSections): the step tweens its eased progress
 * from 0 to 1 and the view is put at start + (end - start) * progress. `start` is where the view was when the tween
 * first rendered (null before that), `end` the rest of the section it goes to, and `leftRest` the rest of the section
 * it leaves, on the layout `start` was measured on.
 */
export type StepPath = { start: number | null; end: number; leftRest: number | null };

/**
 * The same step on a layout a resize has just re-measured, given the new rests of the section it leaves (`left`) and
 * of the one it goes to (`to`). Both ends move to the new rests, so the step carries on from the same point of its
 * path, with its own timing, and lands on the destination's new rest; reversed, it goes back to the left section's
 * new rest. A start further than `tolerance` px from the old rest (a step from the footer below Connect back to
 * Connect's rest) keeps its distance from the new one. `y` is where the view goes now, for the progress made.
 */
export function relayStepPath(path: StepPath, rests: { left: number; to: number }, progress: number, tolerance: number) {
  let start = path.start;
  if (start !== null) {
    const offset = path.leftRest === null ? 0 : start - path.leftRest;
    start = rests.left + (Math.abs(offset) > tolerance ? offset : 0);
  }
  const next: StepPath = { start, end: rests.to, leftRest: rests.left };
  return { path: next, y: start === null ? rests.left : start + (rests.to - start) * progress };
}
