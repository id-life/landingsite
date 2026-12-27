import gsap from 'gsap';
import { restsThisFrame } from './runtime';

/**
 * Plays a paused animation that never ends on GSAP's own clock, in the frames the 3D is drawn in: every one, or every
 * other while the phone lies untouched (runtime.ts, isCalm). A small loop of its own would keep the phone putting the
 * whole page together 60 times a second. Returns the function that stops it.
 */
export function playAtCalmPace(animation: gsap.core.Animation) {
  const start = gsap.ticker.time;
  const tick = () => {
    if (!restsThisFrame()) animation.totalTime(gsap.ticker.time - start);
  };
  gsap.ticker.add(tick);
  return () => gsap.ticker.remove(tick);
}
