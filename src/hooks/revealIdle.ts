import { useSyncExternalStore } from 'react';
import { fadeInAnimCompletedAtom } from '@/atoms/geo';
import { jotaiStore } from '@/atoms/store';

/**
 * The moment the experience's later downloads may start: the intro has revealed the fixed UI (nav, arrows, player),
 * the bar has finished fading in, and the page is next idle, at most IDLE_TIMEOUT_MS later. Until then the link
 * belongs to the hero, the loader and the intro (the owner's answer 7A keeps them), and a visitor cannot yet go
 * anywhere a later download would be needed. Once per page load, never undone: the experience mounting again (back
 * from a content page) finds it passed.
 */
// The intro marks the UI revealed when its tweens end; the bar's own 300 ms opacity transition (SiteHeader) finishes
// its fade after that.
const BAR_FADE_MS = 500;
const IDLE_TIMEOUT_MS = 1000;

let released = false;
let watching = false;
const listeners = new Set<() => void>();

function release() {
  if (released) return;
  released = true;
  listeners.forEach((listener) => listener());
  listeners.clear();
}

function watch() {
  if (watching || released || typeof window === 'undefined') return;
  watching = true;
  let unsubscribe: (() => void) | null = null;
  const check = () => {
    if (!jotaiStore.get(fadeInAnimCompletedAtom)) return;
    unsubscribe?.();
    unsubscribe = null;
    window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(release, { timeout: IDLE_TIMEOUT_MS });
      else release();
    }, BAR_FADE_MS);
  };
  unsubscribe = jotaiStore.sub(fadeInAnimCompletedAtom, check);
  check();
}

/** True once the UI has been revealed and the page has been idle (see above). */
export const isRevealedAndIdle = () => released;

/** Runs `callback` once the UI has been revealed and the page has been idle (at once if that has passed); returns a cancel. */
export function whenRevealedAndIdle(callback: () => void): () => void {
  if (released) {
    callback();
    return () => {};
  }
  listeners.add(callback);
  watch();
  return () => void listeners.delete(callback);
}

function subscribe(listener: () => void) {
  if (released) return () => {};
  listeners.add(listener);
  watch();
  return () => void listeners.delete(listener);
}

/** True once the UI has been revealed and the page has been idle (see above). */
export function useRevealedAndIdle(): boolean {
  return useSyncExternalStore(subscribe, isRevealedAndIdle, () => false);
}
