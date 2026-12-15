import { NAV_LIST, type SectionId } from '@/components/nav/nav';
import { SPECTRUM_HASH_ROUTES } from '@/hooks/spectrum/spectrum-routes';

/**
 * Which sections of the phone deck are mounted, and when the others mount (hero-first loading on the phone deck).
 *
 * The phone deck is paged: one section panel is drawn at a time and the others are display: none. So a section that
 * the visitor cannot reach yet need not be in the deck's first commit, and its code need not arrive before the hero can
 * draw (on a slow phone link the lower sections' code shared the link with the hero's files). The rule:
 * - the first commit holds the shell (loader, fixed UI, Mission), the SUBSCRIBE sheet (it opens by itself when the
 *   intro ends, the owner's answer 5c, and the loader must not wait for it: asked for after the first commit, its code
 *   shared the link with the landing section's files and held the nav back by up to 1.6 s) and the sections a visitor
 *   can reach in one step from where the visit lands (landingSections): a step, a swipe or START is never kept waiting;
 * - the other sections mount after the intro has revealed the UI and the page has been idle (revealIdle.ts), or once
 *   the visitor has moved, one per idle slice, the nearest to the section on screen first (mountOrder);
 * - a move to a section that has not mounted yet asks for it at once and waits for its first commit before the
 *   section is shown (the phone driver, src/hooks/useMobileNavigation.tsx), so it enters exactly as a mounted one does.
 * The laptop deck mounts every section in its first commit, as before: ScrollSmoother's pinned timelines need each
 * section laid out. This module holds the state the driver and the deck share; the code that loads and draws the
 * sections is src/app/(home)/_components/deck-sections.tsx.
 */

/** A section whose code the phone deck loads after its first screen (Mission is part of the deck's shell). */
export type DeferredSection = Exclude<SectionId, 'vision_page'>;
/**
 * A part of the deck drawn through deck-sections.tsx: a section, the contact panel Connect opens, or the phone's
 * SUBSCRIBE sheet (both drawn after the sections).
 */
export type DeferredPart = DeferredSection | 'contact_panel' | 'subscribe_sheet';

export const DEFERRED_SECTIONS = NAV_LIST.map((item) => item.id).filter((id): id is DeferredSection => id !== 'vision_page');

/** The parts that make up a section on the phone deck: Connect is its section and its contact panel. */
export function partsOfSection(section: DeferredSection): DeferredPart[] {
  return section === 'connect_page' ? ['connect_page', 'contact_panel'] : [section];
}

const indexOf = (id: string) => NAV_LIST.findIndex((item) => item.id === id);
const isDeferred = (id: string): id is DeferredSection => (DEFERRED_SECTIONS as string[]).includes(id);

/** A section and the ones a step from it. */
const around = (index: number) =>
  [index - 1, index, index + 1].filter((near) => near >= 0 && near < NAV_LIST.length).map((near) => NAV_LIST[near].id);

/** Where a visit lands, as HashRouter will apply it once the loader has gone. */
export type Landing = {
  pathname: string;
  hash: string;
  /** The section a return from a content page restores on '/' (sessionStorage MOBILE_RETURN_PAGE), if any. */
  returnPage: string | null;
  /** The section the phone deck shows now (mobileCurrentPageAtom outlives a mount of the experience). */
  current: string;
};

/**
 * The sections the phone deck's first commit holds: the section the visit lands on and the ones a step away from it
 * (so START, an arrow or a swipe never waits, and their images load as before), the section the deck shows now, and
 * for a Spectrum or Presence share link (/presence#<key>) Spectrum, which handles the link (useSpectrumRouter), with
 * the section the link opens and its neighbours. Everything HashRouter does once the loader has gone (the deep link,
 * the return to a section, the link's dot, a reload's inner pages) then finds its section mounted, as before.
 */
export function landingSections({ pathname, hash, returnPage, current }: Landing): DeferredSection[] {
  const wanted = new Set<string>([current, ...sectionsForHash(hash)]);
  const route = NAV_LIST.findIndex((item) => item.href === pathname);
  const restored = pathname === '/' && returnPage ? indexOf(returnPage) : -1;
  for (const id of around(restored >= 0 ? restored : Math.max(0, route))) wanted.add(id);
  return DEFERRED_SECTIONS.filter((id) => wanted.has(id));
}

/**
 * What a Spectrum or Presence share link (`hash`, '#<key>') needs mounted: Spectrum, which handles it
 * (useSpectrumRouter, also for a hash changed while the deck is shown), and the section it opens with its neighbours.
 * Nothing for any other hash.
 */
export function sectionsForHash(hash: string): DeferredSection[] {
  const link = SPECTRUM_HASH_ROUTES.find((entry) => `#${entry.key}` === hash);
  if (!link) return [];
  const wanted = new Set<string>(['spectrum_page', ...around(indexOf(link.section))]);
  return DEFERRED_SECTIONS.filter((id) => wanted.has(id));
}

/**
 * The order in which the sections not mounted yet mount: the nearest to the section on screen (`current`, a NAV_LIST
 * index) first, the one below before the one above at the same distance (the deck is read downwards).
 */
export function mountOrder(current: number, waiting: readonly DeferredSection[]): DeferredSection[] {
  const distance = (id: DeferredSection) => {
    const offset = indexOf(id) - current;
    return Math.abs(offset) * 2 + (offset < 0 ? 1 : 0);
  };
  return [...waiting].sort((a, b) => distance(a) - distance(b));
}

/** How soon a part is wanted: in the background ('idle'), or by a move that waits for it ('now'). */
export type Urgency = 'idle' | 'now';

const mounted = new Set<DeferredPart>();
const wanted = new Map<DeferredPart, Urgency>();
const listeners = new Set<() => void>();
const emit = () => [...listeners].forEach((listener) => listener());

/** Called on any change of what is wanted or mounted. Returns the unsubscribe function. */
export function subscribeDeckSections(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Ask for parts to be mounted. A 'now' request outranks an 'idle' one. */
export function wantParts(parts: DeferredPart[], urgency: Urgency) {
  let changed = false;
  for (const part of parts) {
    const before = wanted.get(part);
    if (before === 'now' || before === urgency) continue;
    wanted.set(part, urgency);
    changed = true;
  }
  if (changed) emit();
}

/** Ask for a section to be mounted (each of its parts). */
export function wantSection(section: DeferredSection, urgency: Urgency) {
  wantParts(partsOfSection(section), urgency);
}

/** How soon `part` is wanted, or null when nothing asked for it yet. */
export function partWanted(part: DeferredPart): Urgency | null {
  return wanted.get(part) ?? null;
}

/** A part's first commit has run its effects (true), or the part has unmounted (false). */
export function notePartMounted(part: DeferredPart, on: boolean) {
  if (on === mounted.has(part)) return;
  if (on) mounted.add(part);
  else mounted.delete(part);
  emit();
}

/** True when the part is mounted on the deck. */
export function isPartMounted(part: DeferredPart) {
  return mounted.has(part);
}

/** True when every part of the section is mounted on the deck (always for Mission, part of the shell). */
export function isSectionMounted(id: string) {
  if (!isDeferred(id)) return true;
  return partsOfSection(id).every((part) => mounted.has(part));
}

/** Runs `callback` once the section is mounted (at once if it is). Returns a cancel function. */
export function whenSectionMounted(id: string, callback: () => void): () => void {
  if (isSectionMounted(id)) {
    callback();
    return () => undefined;
  }
  const unsubscribe = subscribeDeckSections(() => {
    if (!isSectionMounted(id)) return;
    unsubscribe();
    callback();
  });
  return unsubscribe;
}

/** The deferred sections not mounted yet. */
export function sectionsNotMounted() {
  return DEFERRED_SECTIONS.filter((id) => !isSectionMounted(id));
}

/** Runs a callback in a later idle period; returns a cancel function. */
export type IdleScheduler = (callback: () => void) => () => void;

/**
 * Mounts the sections not mounted yet, one at a time: the nearest to the section on screen (read at each step, so a
 * visitor who moves pulls the order along), then, after its first commit, the next in a later idle period. `load`
 * fetches a section's code; a section whose code fails to arrive is skipped here (a move to it asks again, and its
 * failure is then shown). Returns a cancel function.
 */
export function mountInIdleSlices({
  current,
  load,
  idle,
}: {
  current: () => number;
  load: (section: DeferredSection) => Promise<unknown>;
  idle: IdleScheduler;
}): () => void {
  let cancelled = false;
  let cancelStep: () => void = () => undefined;
  const skipped = new Set<DeferredSection>();
  const step = () => {
    if (cancelled) return;
    const next = mountOrder(
      current(),
      sectionsNotMounted().filter((id) => !skipped.has(id)),
    )[0];
    if (!next) return;
    let live = true;
    cancelStep = () => void (live = false);
    load(next).then(
      () => {
        if (!live || cancelled) return;
        wantSection(next, 'idle');
        cancelStep = whenSectionMounted(next, () => {
          cancelStep = idle(step);
        });
      },
      () => {
        if (!live || cancelled) return;
        skipped.add(next);
        cancelStep = idle(step);
      },
    );
  };
  step();
  return () => {
    cancelled = true;
    cancelStep();
  };
}
