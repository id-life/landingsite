/**
 * How long a phone section's entrance is given to itself after the section is shown (ms): what can wait is done after
 * it, not during it. The browser reports idle time between two frames of an animation, so work done "when idle" a few
 * hundred ms after a swipe fell into the entrance of the section just entered, which then stuttered (owner,
 * 2026-12-24). Used for the sections that mount in the background (deck-sections.tsx), the measuring of touch areas
 * (usePlayerTapAreas, useFittedTapArea) and Insights' further covers.
 *
 * No imports: the fitted touch areas are on content pages too.
 */
export const ENTRANCE_HOLD_MS = 900;

/** True on the phone deck (the paged one), where a section's entrance starts as the section is shown. */
export const onPhoneDeck = () => typeof document !== 'undefined' && document.documentElement.dataset.tree === 'phone';

let shownAt = Number.NEGATIVE_INFINITY;

/** The phone deck shows a section now (usePhoneSectionDriver's `show`): its entrance begins. */
export function noteSectionShown() {
  shownAt = performance.now();
}

/** How much of the entrance being played is left (ms); 0 when none is. */
export function entranceLeft() {
  return Math.max(0, ENTRANCE_HOLD_MS - (performance.now() - shownAt));
}
