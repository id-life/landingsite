import { type ComponentType, createElement, startTransition, use, useEffect, useState } from 'react';
import { mobileCurrentPageAtom } from '@/atoms';
import { jotaiStore } from '@/atoms/store';
import { STORAGE_KEY } from '@/constants/storage';
import { whenRevealedAndIdle } from '@/hooks/revealIdle';
import { getSectionState, type SectionSource, sectionStateAtom } from '@/motion/sectionController';
import {
  DEFERRED_SECTIONS,
  type DeferredPart,
  landingSections,
  mountInIdleSlices,
  notePartMounted,
  partsOfSection,
  partWanted,
  sectionsForHash,
  subscribeDeckSections,
  wantParts,
  wantSection,
} from '@/motion/deckSections';
import { retryImport } from '@/utils/retry-import';
import type { Deck } from './Home';

/**
 * The experience's lower sections as chunks of their own (hero-first loading on the phone deck; when each mounts:
 * src/motion/deckSections.ts). Home draws each through DeckSection, in its place among the sections. The laptop deck
 * has every one of them in its first commit, as when they were imported statically; the phone deck has the ones a step
 * from where the visit lands and its SUBSCRIBE sheet, and mounts the others later.
 */
type SectionComponent = ComponentType<{ deck: Deck }>;

// Each section's own module, so each is a chunk of its own: a deep link to one section waits only for that one's code.
const loaders: Record<DeferredPart, () => Promise<SectionComponent>> = {
  portfolio_page: () => import('@/app/portfolio/_components/Portfolio').then((m) => m.default),
  insights_page: () => import('@/app/insights/Insights').then((m) => m.default),
  spectrum_page: () => import('@/components/spectrum/Spectrum').then((m) => m.default),
  engagement_page: () => import('@/components/engagement/Engagement').then((m) => m.default),
  twin_page: () => import('@/app/twin/Twin').then((m) => m.default as SectionComponent),
  connect_page: () => import('@/app/connect/Connect').then((m) => m.default),
  contact_panel: () => import('@/components/layout/footer/ContactPanel').then((m) => m.default),
  // The phone's SUBSCRIBE sheet, in the phone deck's first commit. The laptop deck draws SubscribeStrip instead and
  // never loads it.
  subscribe_sheet: () => import('@/components/layout/footer/SubscribeSheet').then((m) => m.default),
};

const loaded: Partial<Record<DeferredPart, SectionComponent>> = {};
const pending: Partial<Record<DeferredPart, Promise<SectionComponent>>> = {};
const loadListeners = new Set<() => void>();

/**
 * Requests a part's code once (shared by every caller). A failed load is forgotten, so the next call requests it
 * again.
 */
export function loadPart(part: DeferredPart): Promise<SectionComponent> {
  return (pending[part] ??= retryImport(loaders[part]).then(
    (component) => {
      loaded[part] = component;
      loadListeners.forEach((listener) => listener());
      return component;
    },
    (error: unknown) => {
      delete pending[part];
      throw error;
    },
  ));
}

const loadSection = (section: (typeof DEFERRED_SECTIONS)[number]) => Promise.all(partsOfSection(section).map(loadPart));

/** Every section's code (and Connect's contact panel): what the laptop deck's first commit holds. */
const ALL_PARTS: DeferredPart[] = [...DEFERRED_SECTIONS, 'contact_panel'];

/** True once every section's code has arrived (the laptop deck can then mount without waiting). */
const allSectionsLoaded = () => ALL_PARTS.every((part) => loaded[part]);

// The phone deck is mounted (set for the life of its Home, by startDeferredSections).
let phoneDeckMounted = false;

/** Called whenever a part's code arrives or the phone deck mounts or unmounts. Returns the unsubscribe function. */
export function subscribeDeckCode(listener: () => void) {
  loadListeners.add(listener);
  return () => void loadListeners.delete(listener);
}

/**
 * Whether HomeEntry keeps the phone deck mounted although the window now asks for the laptop deck (`windowDeck`): a
 * window that crosses from one to the other (a tablet turned, a window widened) before the laptop deck's sections have
 * all arrived. The laptop deck cannot commit without them (its pinned timelines need every section laid out), and
 * suspending the boundary on screen would take the canvas away; so the phone deck stays mounted, undrawn while the two
 * disagree (Style's rule for a crossing), until the code is in, and the laptop deck then mounts complete, as it did.
 */
export const keepsPhoneDeck = (windowDeck: Deck) => windowDeck === 'desktop' && phoneDeckMounted && !allSectionsLoaded();

/** The phone deck's first commit: the sections a step from where this visit lands, with Connect's contact panel. */
export function landingParts(): DeferredPart[] {
  let returnPage: string | null = null;
  try {
    returnPage = sessionStorage.getItem(STORAGE_KEY.MOBILE_RETURN_PAGE);
  } catch {
    // Storage blocked (a private window's policy): HashRouter cannot read the return page either.
  }
  const { pathname, hash } = window.location;
  return landingSections({ pathname, hash, returnPage, current: jotaiStore.get(mobileCurrentPageAtom).id }).flatMap(
    partsOfSection,
  );
}

/**
 * The parts a deck's first commit holds: every section on the laptop deck; on the phone deck the landing's and the
 * SUBSCRIBE sheet, which opens by itself when the intro ends (the owner's answer 5c, src/motion/deckSections.ts).
 */
export const firstCommitParts = (deck: Deck): DeferredPart[] =>
  deck === 'desktop' ? ALL_PARTS : [...landingParts(), 'subscribe_sheet'];

/** Requests the code a deck's first commit needs (HomeEntry, beside the canvas and Home chunks). */
export function loadFirstCommitParts(deck: Deck) {
  for (const part of firstCommitParts(deck)) void loadPart(part).catch(() => {});
}

// One promise per set of parts, so the gate's use() sees the same promise on every render, React's replay of the
// suspended component after it settled included (a new promise there would suspend once more). A failed one is
// forgotten, so a render after the failure asks again.
const waits = new Map<string, Promise<unknown>>();
const waitFor = (parts: DeferredPart[]) => {
  const key = parts.join(' ');
  let wait = waits.get(key);
  if (!wait) {
    wait = Promise.all(parts.map(loadPart)).catch((error: unknown) => {
      waits.delete(key);
      throw error;
    });
    waits.set(key, wait);
  }
  return wait;
};

/**
 * Rendered by HomeEntry inside its one Suspense boundary, beside the canvas and the deck: the deck's first commit waits
 * until the parts it holds have arrived (every section on the laptop deck; on the phone deck the sections a step from
 * the landing and the SUBSCRIBE sheet), so the canvas and those parts still commit in the same frame. The parts are
 * fixed at the render that commits; after that it never suspends (suspending a boundary already on screen would take
 * the canvas away).
 */
export function DeckSectionsGate({ deck }: { deck: Deck }) {
  const [parts] = useState(() => firstCommitParts(deck));
  return parts.every((part) => loaded[part]) ? null : <WaitForParts parts={parts} />;
}

function WaitForParts({ parts }: { parts: DeferredPart[] }) {
  use(waitFor(parts));
  return null;
}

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
 * One of the experience's lower sections (or Connect's contact panel, or the phone's SUBSCRIBE sheet), in its place. A
 * part whose code is in when the deck first renders is drawn from the deck's first commit, as before (on the laptop
 * deck, every part: the gate has waited for them all). Any other part draws nothing until it is wanted
 * (deckSections.ts: a move asks for it, or it is its turn after the intro) and its code has arrived; it then mounts in
 * a transition, so React renders it in slices between frames instead of one long task while the hero is on screen. It
 * is display: none there until shown, so mounting it draws nothing.
 */
export function DeckSection({ part, deck }: { part: DeferredPart; deck: Deck }) {
  const [shown, setShown] = useState(() => deck === 'desktop' || Boolean(loaded[part]));
  // A section a move waits for that cannot be loaded: shown by the experience's chunk boundary (its Reload button), as
  // a failed experience chunk always was.
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);

  useEffect(() => {
    if (shown) return;
    let live = true;
    const check = () => {
      const urgency = partWanted(part);
      if (!urgency) return;
      loadPart(part).then(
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
  const Section = shown ? loaded[part] : undefined;
  if (!Section) return null;
  return (
    <>
      {createElement(Section, { deck })}
      <Mounted part={part} />
    </>
  );
}

const idle = (callback: () => void) => {
  if (typeof window.requestIdleCallback !== 'function') {
    const timer = window.setTimeout(callback, 200);
    return () => window.clearTimeout(timer);
  }
  const handle = window.requestIdleCallback(callback, { timeout: 2000 });
  return () => window.cancelIdleCallback(handle);
};

const currentIndex = () => getSectionState().index;

/** Section changes the visitor asked for (not the address applied on arrival, a share link or a re-laid deck). */
const VISITOR_SOURCES = new Set<SectionSource>(['wheel', 'key', 'touch', 'nav', 'arrow', 'menu', 'swipe', 'history']);

/**
 * The phone deck's sections not mounted with its first screen mount after the intro has revealed the UI and the page
 * has been idle, or as soon as the visitor has moved to another section (the intro is over then), one per idle period,
 * the nearest to the section on screen first. Their code is asked for then, not with the hero: until then the link
 * belongs to the hero, the loader and the intro (the owner's answer 7A keeps them). Called from the phone deck's Home;
 * returns the cleanup.
 */
export function startDeferredSections(): () => void {
  phoneDeckMounted = true;
  loadListeners.forEach((listener) => listener());
  // The SUBSCRIBE sheet is in the deck's first commit, except on a phone deck that a turned window mounts after the
  // laptop deck (which never loaded it): asked for at once there, and Home opens it by itself only once it is in.
  wantParts(['subscribe_sheet'], 'now');
  let stop: (() => void) | null = null;
  let cancelReveal: () => void = () => undefined;
  let unsubscribe: () => void = () => undefined;
  const start = () => {
    if (stop) return;
    cancelReveal();
    unsubscribe();
    stop = mountInIdleSlices({ current: currentIndex, load: loadSection, idle });
  };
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
    stop?.();
    phoneDeckMounted = false;
    loadListeners.forEach((listener) => listener());
  };
}
