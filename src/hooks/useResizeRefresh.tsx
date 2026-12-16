'use client';

import { ScrollSmoother } from 'gsap/ScrollSmoother';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { debounce } from 'lodash-es';
import { useEffect, useRef } from 'react';
import { markSection, resnapSection, type SectionMark, setLayoutRefreshing } from '@/motion/sectionController';

/**
 * ScrollTrigger's automatic refreshes: GSAP's default autoRefreshEvents, and the same list without 'resize'. GSAP
 * matches the names as substrings ('resize' anywhere in the list keeps its resize refresh), so the second list must not
 * contain the word at all (test/resize-refresh.test.mjs checks both lists against GSAP's own).
 */
export const SCROLL_TRIGGER_AUTO_REFRESH = 'visibilitychange,DOMContentLoaded,load,resize';
export const SCROLL_TRIGGER_AUTO_REFRESH_NO_RESIZE = 'visibilitychange,DOMContentLoaded,load';

/**
 * Hook to refresh ScrollTrigger and ScrollSmoother on window resize.
 * This ensures that scroll-based animations and navigation stay in sync
 * after the window dimensions change. `enabled` is false on the other deck's mount of Home (one Home for both decks): the hook then does nothing.
 * While it is enabled it is the deck's only refresh on resize: ScrollTrigger's own is turned off (see below).
 */
export function useResizeRefresh(enabled = true) {
  const isRefreshingRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    setLayoutRefreshing(false);
    // ScrollTrigger refreshes by itself 200 ms after a resize too (GSAP's default autoRefreshEvents), on its ticker,
    // and that refresh ran first: it re-measured every pin but kept the scroll where it was, which in the new layout
    // lies inside a neighbour's entrance, and nothing re-snapped until the refresh below, about 120 ms later. Those
    // frames drew the neighbour's look (Portfolio went light for ~110 ms when 80 % zoom went back to 100 %, Insights
    // black for ~180 ms at 150 %). Off while this deck is mounted, so the one refresh is the one below, which re-snaps
    // in the same task; GSAP's default comes back when it unmounts (the phone deck creates no ScrollTrigger).
    ScrollTrigger.config({ autoRefreshEvents: SCROLL_TRIGGER_AUTO_REFRESH_NO_RESIZE });

    // The section the view is on (during a step, the one it is going to), read at the first resize event of a burst,
    // while the rests still match the scroll. It used to be read when the debounced refresh ran, by which time
    // ScrollTrigger's own resize refresh (now off, above) had moved every rest while the scroll stayed where it was, so
    // the old position could belong to a neighbour (Spectrum went to Presence when a 1440x900 window became 1536x730).
    let mark: SectionMark | null = null;
    // A burst whose refresh came due while the last one was still settling (its two frames below had not run yet, as
    // when the browser holds frames in a hidden tab) refreshes once that one has settled. It used to be dropped, and
    // ScrollTrigger's own resize refresh (now off) measured the new size instead; dropped now, the deck would keep
    // the pins of the size before until the next resize.
    let missed = false;

    const handleResize = debounce(() => {
      if (isRefreshingRef.current) {
        missed = true;
        return;
      }
      isRefreshingRef.current = true;
      const settledOn = mark ?? markSection();
      mark = null;

      // 1. Set resize flag to prevent ScrollTrigger callbacks from executing
      setLayoutRefreshing(true);

      // 2. Refresh ScrollSmoother
      const smoother = ScrollSmoother.get();
      smoother?.refresh();

      // 3. Refresh all ScrollTriggers
      ScrollTrigger.refresh();

      // 4. The pins changed length: put the view back on the rest pose of the section it was on, in the same task as
      // the refresh, so no frame is drawn in between (it waited two frames, showing whatever the refresh left). A step
      // still under way is carried on to its section's new rest instead (resnapSection).
      resnapSection(settledOn);

      // 5. Delay reset of resize flag to ensure callbacks have finished
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setLayoutRefreshing(false);
          isRefreshingRef.current = false;
          if (missed) {
            missed = false;
            handleResize();
          }
        });
      });
    }, 200);

    const onResize = (event: Event) => {
      // Only the window's own resize. A <video> fires a 'resize' whenever its picture size is known or changes, and
      // the capture phase brings it here too: every Presence card with a video then refreshed every ScrollTrigger and
      // resnapped the deck (a 150 ms task as the card opened, and the map labels flickered). The motion runtime's
      // wake-up ignores them the same way (showEventWakes).
      if (event.target !== window) return;
      if (mark === null) mark = markSection();
      handleResize();
    };

    // Capture phase, so the section is read before any other resize handler moves anything.
    window.addEventListener('resize', onResize, { capture: true });
    return () => {
      window.removeEventListener('resize', onResize, { capture: true });
      handleResize.cancel();
      missed = false;
      ScrollTrigger.config({ autoRefreshEvents: SCROLL_TRIGGER_AUTO_REFRESH });
    };
  }, [enabled]);
}
