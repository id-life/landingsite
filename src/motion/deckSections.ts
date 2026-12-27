import { NAV_LIST, type SectionId } from '@/components/nav/nav';
import { SPECTRUM_HASH_ROUTES } from '@/hooks/spectrum/spectrum-routes';

/**
 * Which sections of the phone deck are mounted, and when the others mount (hero-first loading on the phone deck).
 *
 * The phone deck is paged: one section panel is drawn at a time and the others are display: none. So a section that
 * the visitor cannot reach yet need not be in the deck's first commit, and its code need not arrive before the hero can
 * draw (on a slow phone link the lower sections' code shared the link with the hero's files). The rule:
 * - the first commit holds the shell (loader, fixed UI, the SUBSCRIBE sheet), Mission and Portfolio, which START, an
 *   arrow or a swipe from Mission goes to. The lower sections (Insights to Connect) are one chunk of their own
 *   (src/app/(home)/_components/LowerSections.tsx), which the first commit waits for only when the visit may land
 *   within a step of one of them (landingNeedsLower in lower-sections.tsx): any address but /, a hash, a return;
 * - otherwise their code is asked for once the intro has revealed the UI and the page has been idle (revealIdle.ts), or
 *   once the visitor has moved, and they mount one per idle slice, the nearest to the section on screen first
 *   (mountOrder);
 * - a move to a section that has not mounted yet asks for it at once and waits for its first commit before the
 *   section is shown (the phone driver, src/hooks/useMobileNavigation.tsx), so it enters exactly as a mounted one does.
 * The laptop deck mounts every section in its first commit, as before: ScrollSmoother's pinned timelines need each
 * section laid out. This module holds the state the driver and the deck share; the code that loads and draws the
 * sections is src/app/(home)/_components/lower-sections.tsx and deck-sections.tsx.
 */

/** A section whose code is in the lower sections' chunk (Mission and Portfolio are part of the deck's shell). */
export type DeferredSection = Exclude<SectionId, 'vision_page' | 'portfolio_page'>;
/** A part of the deck drawn through deck-sections.tsx: a lower section, or the contact panel Connect opens. */
export type DeferredPart = DeferredSection | 'contact_panel';

export const DEFERRED_SECTIONS = NAV_LIST.map((item) => item.id).filter(
  (id): id is DeferredSection => id !== 'vision_page' && id !== 'portfolio_page',
);

/** The parts that make up a section on the phone deck: Connect is its section and its contact panel. */
export function partsOfSection(section: DeferredSection): DeferredPart[] {
  return section === 'connect_page' ? ['connect_page', 'contact_panel'] : [section];
}

const indexOf = (id: string) => NAV_LIST.findIndex((item) => item.id === id);
const isDeferred = (id: string): id is DeferredSection => (DEFERRED_SECTIONS as string[]).includes(id);

/** A section and the ones a step from it. */
const around = (index: number) =>
  [index - 1, index, index + 1].filter((near) => near >= 0 && near < NAV_LIST.length).map((near) => NAV_LIST[near].id);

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

/** Ask for a section to be mounted (each of its parts). A 'now' request outranks an 'idle' one. */
export function wantSection(section: DeferredSection, urgency: Urgency) {
  let changed = false;
  for (const part of partsOfSection(section)) {
    const before = wanted.get(part);
    if (before === 'now' || before === urgency) continue;
    wanted.set(part, urgency);
    changed = true;
  }
  if (changed) emit();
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

/** True when every part of the section is mounted on the deck (always for Mission and Portfolio, part of the shell). */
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
 * Mounts the sections not mounted yet, one at a time, each in an idle period of its own: the nearest to the section on
 * screen (read as it mounts, so a visitor who moves pulls the order along), then, after its first commit, the next.
 * `load` fetches the sections' code (one chunk: the first call requests it, the others find it in); if it fails to
 * arrive, nothing more mounts here (a move to a section asks again, and its failure is then shown). The idle period is
 * asked for once the code is in, so nothing stands between it and the mount: `idle` is where the caller keeps mounts
 * out of a section's entrance, and code that arrived during one mounted its first section there. Returns a cancel
 * function.
 */
export function mountInIdleSlices({
  current,
  load,
  idle,
}: {
  current: () => number;
  load: () => Promise<unknown>;
  idle: IdleScheduler;
}): () => void {
  let cancelled = false;
  let cancelStep: () => void = () => undefined;
  const mount = () => {
    if (cancelled) return;
    const next = mountOrder(current(), sectionsNotMounted())[0];
    if (!next) return;
    wantSection(next, 'idle');
    // (Mounted at once, the next step has already set its own cancel.)
    let stepped = false;
    const cancelWait = whenSectionMounted(next, () => {
      stepped = true;
      step();
    });
    if (!stepped) cancelStep = cancelWait;
  };
  const step = () => {
    if (cancelled || !sectionsNotMounted().length) return;
    let live = true;
    cancelStep = () => void (live = false);
    load().then(
      () => {
        if (live && !cancelled) cancelStep = idle(mount);
      },
      () => undefined,
    );
  };
  step();
  return () => {
    cancelled = true;
    cancelStep();
  };
}
