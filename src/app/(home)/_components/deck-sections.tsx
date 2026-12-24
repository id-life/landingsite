import { createElement, startTransition, useEffect, useState } from 'react';
import { jotaiStore } from '@/atoms/store';
import { whenRevealedAndIdle } from '@/hooks/revealIdle';
import { getSectionState, type SectionSource, sectionStateAtom } from '@/motion/sectionController';
import {
  type DeferredPart,
  mountInIdleSlices,
  notePartMounted,
  partWanted,
  sectionsForHash,
  subscribeDeckSections,
  wantSection,
} from '@/motion/deckSections';
import { loadLowerSections, lowerSections, notePhoneDeck } from './lower-sections';
import type { Deck } from './Home';

/**
 * Marks a part mounted once its first commit has run its effects (it is rendered after the part, so its effect runs
 * last).
 */
function Mounted({ part }: { part: DeferredPart }) {
  useEffect(() => {
    notePartMounted(part, true);
    return () => notePartMounted(part, false);
  }, [part]);
  return null;
}

/**
 * One of the experience's lower sections (or Connect's contact panel), in its place (hero-first loading on the phone
 * deck; when each mounts: src/motion/deckSections.ts). When their chunk is in as the deck first renders, the part is
 * drawn from the deck's first commit, as before (on the laptop deck always: HomeEntry's gate has waited for it).
 * Otherwise it draws nothing until it is wanted (a move asks for it, or it is its turn after the intro) and the chunk
 * has arrived; it then mounts in a transition, so React renders it in slices between frames instead of one long task.
 * It is display: none there until shown, so mounting it draws nothing.
 */
export function DeckSection({ part, deck }: { part: DeferredPart; deck: Deck }) {
  const [shown, setShown] = useState(() => deck === 'desktop' || lowerSections() !== null);
  // A section a move waits for whose code cannot be loaded: shown by the experience's chunk boundary (its Reload
  // button), as a failed experience chunk always was.
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);

  useEffect(() => {
    if (shown) return;
    let live = true;
    const check = () => {
      const urgency = partWanted(part);
      if (!urgency) return;
      loadLowerSections().then(
        () => {
          if (live) startTransition(() => setShown(true));
        },
        (error: unknown) => {
          if (live && urgency === 'now') setFailure({ error });
        },
      );
    };
    check();
    const unsubscribe = subscribeDeckSections(check);
    return () => {
      live = false;
      unsubscribe();
    };
  }, [part, shown]);

  if (failure) throw failure.error;
  const Section = shown ? lowerSections()?.[part] : undefined;
  if (!Section) return null;
  return (
    <>
      {createElement(Section, { deck })}
      <Mounted part={part} />
    </>
  );
}

/**
 * How long after a section change nothing mounts in the background: the section's entrance is playing. The browser
 * reports idle time between two frames of an animation, so a section mounted "when idle" a few hundred ms after the
 * visitor's first swipe: its render (and the two after it) fell into the entrance of the section just entered, which
 * then stuttered (owner, 2026-12-24: a swipe before the hero's intro has ended). The hold is read again when the idle
 * period comes: one asked for before the visitor moved came a few ms after the move. A move to a section not mounted
 * yet does not wait for this: it asks for it at once (the phone driver).
 */
const ENTRANCE_HOLD_MS = 900;
let sectionChangedAt = -Infinity;
const entranceLeft = () => ENTRANCE_HOLD_MS - (performance.now() - sectionChangedAt);

const idle = (callback: () => void) => {
  let cancel: () => void = () => undefined;
  const later = (run: () => void, ms: number) => {
    const timer = window.setTimeout(run, ms);
    cancel = () => window.clearTimeout(timer);
  };
  const whenIdle = () => {
    const wait = entranceLeft();
    if (wait > 0) later(whenIdle, wait);
    else if (typeof window.requestIdleCallback !== 'function') later(run, 200);
    else {
      const handle = window.requestIdleCallback(run, { timeout: 2000 });
      cancel = () => window.cancelIdleCallback(handle);
    }
  };
  // The idle period has come: the visitor may have moved since it was asked for.
  const run = () => {
    if (entranceLeft() > 0) whenIdle();
    else callback();
  };
  whenIdle();
  return () => cancel();
};

const currentIndex = () => getSectionState().index;

/** Section changes the visitor asked for (not the address applied on arrival, a share link or a re-laid deck). */
const VISITOR_SOURCES = new Set<SectionSource>(['wheel', 'key', 'touch', 'nav', 'arrow', 'menu', 'swipe', 'history']);

/**
 * The phone deck's lower sections not mounted with its first screen mount after the intro has revealed the UI and the
 * page has been idle, or once the visitor has moved to another section and its entrance has played (ENTRANCE_HOLD_MS),
 * one per idle period, the nearest to the section on screen first. Their code is asked for then, not with the hero: until then the
 * link belongs to the hero, the loader and the intro (the owner's answer 7A keeps them). Called from the phone deck's
 * Home; returns the cleanup.
 */
export function startDeferredSections(): () => void {
  notePhoneDeck(true);
  let stop: (() => void) | null = null;
  let cancelReveal: () => void = () => undefined;
  let unsubscribe: () => void = () => undefined;
  const start = () => {
    if (stop) return;
    cancelReveal();
    unsubscribe();
    // The code is asked for now; each section mounts in an idle period of its own, never while the entrance of the
    // section the visitor has just moved to is playing (idle).
    stop = mountInIdleSlices({ current: currentIndex, load: loadLowerSections, idle });
  };
  let shown = currentIndex();
  const unsubscribeChanges = jotaiStore.sub(sectionStateAtom, () => {
    const index = currentIndex();
    if (index === shown) return;
    shown = index;
    sectionChangedAt = performance.now();
  });
  unsubscribe = jotaiStore.sub(sectionStateAtom, () => {
    const { phase, source } = getSectionState();
    if (phase === 'idle' && source && VISITOR_SOURCES.has(source)) start();
  });
  cancelReveal = whenRevealedAndIdle(start);
  // A share link's hash changed while the deck is shown (HashRouter passes it to Spectrum's router): Spectrum and the
  // section it opens are asked for at once. Mounted after the hash changed, Spectrum's router applies it from the
  // address.
  const onHashChange = () => sectionsForHash(window.location.hash).forEach((section) => wantSection(section, 'now'));
  window.addEventListener('hashchange', onHashChange);
  return () => {
    window.removeEventListener('hashchange', onHashChange);
    cancelReveal();
    unsubscribe();
    unsubscribeChanges();
    stop?.();
    notePhoneDeck(false);
  };
}
