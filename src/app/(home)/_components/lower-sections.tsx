import { lazy, useState } from 'react';
import { STORAGE_KEY } from '@/constants/storage';
import { retryImport } from '@/utils/retry-import';
import type { Deck } from './Home';
import type { LOWER_SECTIONS } from './LowerSections';

/**
 * The lower sections' chunk (LowerSections.tsx: Insights to Connect and Connect's phone contact panel), as HomeEntry
 * asks for it and waits for it (when each section mounts: src/motion/deckSections.ts). Kept apart from
 * deck-sections.tsx, which Home loads, and light: HomeEntry is in the route's first scripts, so what it imports
 * statically is downloaded before the first paint (and changes how those scripts are split, on every route).
 */
type Lower = typeof LOWER_SECTIONS;

let loaded: Lower | null = null;
let pending: Promise<Lower> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** The lower sections, once their chunk has arrived. */
export const lowerSections = () => loaded;

/**
 * Requests the lower sections' chunk once (shared by every caller). A failed load is forgotten, so the next call
 * requests it again, as HomeEntry's chunks do.
 */
export function loadLowerSections(): Promise<Lower> {
  return (pending ??= retryImport(() => import(/* webpackChunkName: "deck-lower" */ './LowerSections')).then(
    (chunk) => {
      loaded = chunk.LOWER_SECTIONS;
      emit();
      return loaded;
    },
    (error: unknown) => {
      pending = null;
      throw error;
    },
  ));
}

// The phone deck is mounted (set for the life of its Home, by startDeferredSections).
let phoneDeckMounted = false;

/** Called whenever the chunk arrives or the phone deck mounts or unmounts. Returns the unsubscribe function. */
export function subscribeDeckCode(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The phone deck has mounted (true) or unmounted (false). */
export function notePhoneDeck(on: boolean) {
  phoneDeckMounted = on;
  emit();
}

/**
 * Whether HomeEntry keeps the phone deck mounted although the window now asks for the laptop deck (`windowDeck`): a
 * window that crosses from one to the other (a tablet turned, a window widened) before the lower sections have arrived.
 * The laptop deck cannot commit without them (its pinned timelines need every section laid out), and suspending the
 * boundary on screen would take the canvas away; so the phone deck stays mounted, undrawn while the two disagree
 * (Style's rule for a crossing), until the code is in, and the laptop deck then mounts complete, as it did.
 */
export const keepsPhoneDeck = (windowDeck: Deck) => windowDeck === 'desktop' && phoneDeckMounted && !loaded;

/** Where a visit lands, as HashRouter will apply it once the loader has gone. */
type Landing = {
  pathname: string;
  hash: string;
  /** The section a return from a content page restores on / (sessionStorage MOBILE_RETURN_PAGE), if any. */
  returnPage: string | null;
};

/**
 * Whether the phone deck's first screen needs a lower section in place, so that what HashRouter does once the loader
 * has gone (the deep link, the return to a section, a share link's dot, a reload's inner pages) finds it mounted and
 * an arrow or a swipe from it never waits: every visit but one to / showing Mission, with Portfolio a step away. Any
 * other section's address has a lower section within a step (Portfolio has Insights); any hash on / may be a share
 * link (/#<key>), which Spectrum handles; and any section restored on / but Mission is Portfolio or below.
 */
export function landingNeedsLower({ pathname, hash, returnPage }: Landing) {
  return pathname !== '/' || hash !== '' || (returnPage !== null && returnPage !== 'vision_page');
}

/** Whether a deck's first commit holds the lower sections: always on the laptop deck, on the phone deck see above. */
function firstCommitHoldsLower(deck: Deck) {
  if (deck === 'desktop') return true;
  let returnPage: string | null = null;
  try {
    returnPage = sessionStorage.getItem(STORAGE_KEY.MOBILE_RETURN_PAGE);
  } catch {
    // Storage blocked (a private window's policy): HashRouter cannot read the return page either.
  }
  const { pathname, hash } = window.location;
  return landingNeedsLower({ pathname, hash, returnPage });
}

/** Requests the lower sections with the deck's other chunks when the deck's first commit holds them (HomeEntry). */
export function loadFirstCommitCode(deck: Deck) {
  void firstCommitCode(deck)?.catch(() => {});
}

/**
 * The lower sections' request when the deck's first commit holds them and they have not arrived yet; null when the
 * commit needs nothing more from here.
 */
export function firstCommitCode(deck: Deck): Promise<unknown> | null {
  if (loaded || !firstCommitHoldsLower(deck)) return null;
  return loadLowerSections();
}

/**
 * Rendered by HomeEntry inside its one Suspense boundary, beside the canvas and the deck: when the deck's first commit
 * holds the lower sections, it waits until they have arrived, so the canvas and the sections still commit in the same
 * frame. Decided at the render that commits; after that it never suspends (suspending a boundary already on screen
 * would take the canvas away).
 */
export function DeckSectionsGate({ deck }: { deck: Deck }) {
  const [holds] = useState(() => firstCommitHoldsLower(deck));
  return holds && !loaded ? <WaitForLower /> : null;
}

/**
 * Suspends until the chunk has arrived, then draws nothing: a lazy component, as HomeEntry's chunks and the desktop
 * parts' gate are, so the boundary waits and reveals exactly as it does for them (a failed load is shown by the
 * experience's chunk boundary, as theirs is).
 */
const WaitForLower = lazy(() => loadLowerSections().then(() => ({ default: () => null })));
