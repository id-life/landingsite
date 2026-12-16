'use client';

import { isBePartOfItShowAtom } from '@/atoms/character-relation';
import { useAtom } from 'jotai';
// clsx, not cn: no class here conflicts, and tailwind-merge (with the type roles cn() reads) would add 8 kB (gzip) to
// the page's first JavaScript, which these controls are in since they render on the server (PERF-10).
import { clsx } from 'clsx';
import CharacterRelationLegend from './CharacterRelationLegend';

/**
 * The Influence Network's fixed controls: the legend and the button that opens the Be part of it form. They were drawn
 * by the graph's client-only chunk; here they render on the server too, so the page's fixed text is in its HTML (CON-14,
 * the lead's reading of 2026-11-21: that text, about 176 characters, is what the page holds without JavaScript; the
 * graph's names are fetched at run time and stay client-only). The form's open state is the shared atom, as before.
 * The button's two wordings follow the phone query in CSS, the query that chose them in JavaScript before.
 */
export default function CharacterRelationControls() {
  const [isBePartOfItShow, setIsBePartOfItShow] = useAtom(isBePartOfItShowAtom);

  const handleBePartOfItOpen = () => {
    setIsBePartOfItShow(true);
    // Loaded on the first press, as LinkTracker does (PERF-10): the analytics module is not in the first load.
    void import('@/lib/analytics/track').then(({ track }) => track('relation_form_open'));
  };

  return (
    <>
      <CharacterRelationLegend />
      {/* A CSS fade, not motion's: this button is in the page's first JavaScript since it renders on the server, and
          motion/react added 38 kB (gzip) to it. ease-in-out is motion's easeInOut (the original's ease), duration-base
          the base token (0 with reduced motion). */}
      <button
        type="button"
        className={clsx(
          'fixed bottom-10 left-1/2 z-[10] -translate-x-1/2 transition-opacity duration-base ease-in-out',
          'w-[11.625rem] rounded-full bg-accent py-3 text-center font-text text-base/5 font-bold tracking-normal text-white',
          'mobile:bottom-6 mobile:left-[auto] mobile:right-5 mobile:w-[7.125rem] mobile:-translate-x-0',
          isBePartOfItShow && 'pointer-events-none opacity-0',
        )}
        onClick={handleBePartOfItOpen}
        // Faded out (and click-through) while the form is open: out of the Tab order and the accessibility tree too.
        tabIndex={isBePartOfItShow ? -1 : undefined}
        aria-hidden={isBePartOfItShow || undefined}
      >
        <span className="mobile:hidden">BE PART OF IT +</span>
        <span className="hidden mobile:inline">JOIN +</span>
      </button>
    </>
  );
}
