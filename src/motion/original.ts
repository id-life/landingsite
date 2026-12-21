/**
 * The original site's own timings and eases, named for where it plays them (MOT-08's one token source holds his values
 * as he set them: the codemod that moved every value onto the short scale in tokens.ts bent them, by 50 ms to 500 ms
 * and from one curve family to another, without anything of his asking for it). Seconds; eases by GSAP's own names
 * (core eases, no plugin). Read from his source; a value his library played differently from what his source says is
 * read from his site by frames before it is written here.
 * Every number here reads 0 while motion is reduced, as the tokens do (reducible).
 */
import { reducible } from './tokens';

/** The phone's sections. */
export const PHONE = reducible({
  /** The hero's dragon entering (position, rotation, then scale 0.1 s later) and leaving. */
  heroIn: {
    position: 1.2,
    positionEase: 'power3.out',
    rotation: 1.2,
    rotationEase: 'power2.out',
    scale: 1,
    scaleEase: 'power2.out',
  },
  heroOut: { duration: 1, ease: 'power2.in' },
  /** A tap on the hero wordmark: the shown lockup fades out over 0.5 s; the other fades in over 0.5 s from 0.3 s. */
  wordmarkSwap: { duration: 0.5, inDelay: 0.3 },
  /** Portfolio: the panel rises, then its title, fund and contact each start 0.6 s before the one before them ends. */
  portfolioIn: { duration: 1.2, ease: 'power2.out' },
  portfolioItem: { duration: 0.8, ease: 'power2.out', overlap: 0.6 },
  portfolioOut: { duration: 0.8, ease: 'power2.inOut' },
  /** Insights: the content waits for the exit before it, then fades up. */
  insightsIn: { delay: 0.5, duration: 0.5, ease: 'power2.out' },
  /** The background theme turning to the next section's. */
  themeTurn: { duration: 0.5 },
  /** Presence: the points come in one after another. */
  presencePointsEase: 'power2.out',
  /** Connect: the model rises, and the red words turn into Chinese letter by letter. */
  connectModel: { duration: 0.8, ease: 'power3.out' },
  connectContent: { duration: 0.5 },
  connectTurnEase: 'power2.out',
  /** Spectrum: one inner page out, then the next in (each 0.2 s, motion's default curve; 24 px of travel). */
  spectrumPage: { duration: 0.2 },
  /** The dragon's return to its swing after a drag. */
  dragonRecovery: 1.5,
  /** Leaving Connect (the one section that scrolls): the page back to the top, GSAP's own 0.5 s and power1.out. */
  connectLeave: { duration: 0.5, ease: 'power1.out' },
} as const);

/** The laptop's sections (and what both decks share). */
export const SECTIONS = reducible({
  /** Connect: the camera's long glide in, on the scroll. */
  connectCameraEase: 'power1.out',
  /** Connect entered by a native scroll (a key, a swipe): the camera glides its whole path in 3 s, at an even speed. */
  connectGlide: 3,
  /** An arrow click, as until 2025-04: the smoother's own glide to the next section, then 1 s (smooth: 1) on expo.out. */
  arrowGlide: { duration: 1, ease: 'expo.out' },
  /** An arrow click, damped: the scroll leaves at once and eases out; the smoother's lag softens both ends. */
  arrowDamped: { duration: 1.2, ease: 'power2.out' },
  /** Connect: the contact footer rising and the scroll title fading as the visitor arrives, and back. */
  connectFooter: { duration: 0.5, ease: 'power2.out' },
  /** Connect: each glyph's fade when the Chinese turns back into English. */
  connectGlyph: 0.05,
  /** Insights: the content rises in and leaves, on the scroll. */
  insightsInEase: 'power2.out',
  insightsOutEase: 'power2.in',
  /** Presence: the map's points come in and go, on the scroll. */
  presencePointsEase: 'power2.out',
  /** Presence: the map following the pointer. */
  presenceParallax: { duration: 1.5, ease: 'power2.out' },
  /** Presence: each ring of a map point's pulse. */
  mapPulse: 1.5,
  /** Portfolio: a fund's hover. */
  portfolioHover: { duration: 0.3, ease: 'power2.out' },
  /** The hero's rolling words. */
  carouselEase: 'power2.inOut',
  /** motion's named eases where his components use them: Spectrum's links, the map's dots and cards. */
  spectrumLinksEase: 'easeOut',
  mapDotEase: 'easeInOut',
} as const);

/** Entrance tilts in degrees (not durations: unchanged under reduced motion). */
export const TILT = {
  /** Portfolio's and Spectrum's lines tilt in from 45 degrees about X and 15 about Y, each rising its own height. */
  entrance: { x: 45, y: 15 },
  /** Connect's first page tilts in from 30 degrees. */
  connectPage: 30,
} as const;

/** The chrome: the phone menus and the footer's sheets. */
export const CHROME = reducible({
  /** The phone menus (experience, /news, /podcast): items rise in 0.6 s on power4.out, starting 0.06 s early... */
  menuOpen: { duration: 0.6, ease: 'power4.out', delay: -0.06 },
  /** ...and drop out in 0.3 s on power4.in, starting 0.2 s early. */
  menuClose: { duration: 0.3, ease: 'power4.in', delay: -0.2 },
  /** The subscribe sheet growing from and shrinking to the bottom edge (motion's named ease). */
  subscribeSheet: { duration: 0.5, ease: 'easeInOut' },
  /** The contact panel opening, and the collapsed contact button (motion's named ease). */
  contactPanel: { duration: 0.25, ease: 'easeOut' },
  contactButtonEase: 'easeOut',
} as const);

/** The phone menus' items: 50 px of travel, 0.1 s apart (layout, not durations: unchanged under reduced motion). */
export const MENU_ITEMS = { travel: 50, stagger: 0.1 } as const;

/** The Twin. */
export const TWIN = reducible({
  /** The avatars' titles moving off stage when the Twin opens: his tween names no timing, so GSAP's own 0.5 s and
   * power1.out (written out here so that no site-wide default can change it). */
  titlesReset: { duration: 0.5, ease: 'power1.out' },
  /** An avatar press: the titles move off stage in 0.5 s (0.5 s later when the press also turns the model). */
  titlesOut: 0.5,
  /** An avatar's tile scaling as it is pressed and chosen (motion's named ease). */
  tileEase: 'easeOut',
  /** The compare slider gliding to a side; each sparkle's flicker. */
  compareGlide: 0.5,
  sparkleFlicker: 0.4,
  /** The Twin's scrubbed entrance: the picture grows to the window (his default curve), the 3D stage fades in on
   * power3.out, and fades out again at 'twin-show' (his default curve). */
  entranceGrowEase: 'power1.out',
  entranceStageInEase: 'power3.out',
  entranceStageOutEase: 'power1.out',
} as const);

/**
 * The first-visit loader's bar following the files' progress (owner's answer 7A: his loader). Each step is linear and
 * as long as his: 0.8 / (rate x 150) seconds, where rate is the progress made per millisecond since the last step
 * (percent of the files), held between 0.3 s and 1.5 s; 0.5 s when no rate can be read. Not made 0 under reduced
 * motion: the bar is the loader's reading, which reduced motion left as it was.
 */
export const LOADER_STEP = { fallback: 0.5, min: 0.3, max: 1.5, scale: 0.8 / 150 } as const;

/** After each step, while no new report has come, his bar creeps on by up to 5 points over 5 s (linear). */
export const LOADER_CREEP = { points: 5, seconds: 5 } as const;

/** His step length for a progress change of `percent` points over `ms` milliseconds. */
export function loaderStepSeconds(percent: number, ms: number): number {
  if (!(ms > 0 && percent > 0)) return LOADER_STEP.fallback;
  return Math.max(LOADER_STEP.min, Math.min(LOADER_STEP.max, LOADER_STEP.scale / (percent / ms)));
}
