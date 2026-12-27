'use client';

import { atom, type Atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { onFirstInput } from '@/components/twin/twinReady';
import { globalLoadedAtom } from '@/atoms/geo';
import { DeferredGroup, deferredSettledAtom, furthestSectionAtom } from '@/atoms/loading';
import { currentPageIndexAtom, mobileCurrentPageIndexAtom } from '@/atoms/nav';
import { NAV_LIST } from '@/components/nav/nav';
import { isRevealedAndIdle, useRevealedAndIdle } from '@/hooks/revealIdle';
import { jotaiStore } from '@/atoms/store';
import { PHONE_TREE_QUERY } from '@/styles/device-classes';

/**
 * Later-section 3D assets (the Digital Twin avatar and HDR of section 6, about 6 MB; the Connect
 * jellyfish of section 7, 2.8 MB) mount when the visitor comes within one section of them, not after
 * every first load:
 * - desktop follows currentPageAtom (set by each section's ScrollTrigger onEnter and by the nav),
 *   phones follow mobileCurrentPageAtom; the furthest section reached is kept, so nothing unmounts
 *   when the visitor goes back;
 * - a deep link counts from its own section: before the reveal only that section's assets load
 *   (they start with the hero), its neighbours after the reveal;
 * - when both groups are wanted, the one nearer the visitor loads first (on /digitaltwin the twin
 *   finishes before the jellyfish starts, at Connect the jellyfish goes first). A group never waits
 *   longer than WAIT_LIMIT_MS, so one stalled file cannot hold the other back for good.
 */
const SECTION: Record<DeferredGroup, number> = {
  twin: NAV_LIST.findIndex((item) => item.id === 'twin_page'),
  jellyfish: NAV_LIST.findIndex((item) => item.id === 'connect_page'),
};
const OTHER: Record<DeferredGroup, DeferredGroup> = { twin: 'jellyfish', jellyfish: 'twin' };
const WAIT_LIMIT_MS = 15000;

// The device profile's tree (RWD-02): the phone tree has no 3D twin.
const inPhoneTree = () => window.matchMedia(PHONE_TREE_QUERY).matches;
const routeSection = () => NAV_LIST.findIndex((item) => item.href === window.location.pathname);
const saveData = () => {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return Boolean(connection?.saveData) || /(^|-)2g$/.test(connection?.effectiveType ?? '');
};

// Before the reveal only a deep link's own section counts; after it, the next section too.
const isNear = (section: number, furthest: number, revealed: boolean) => furthest >= section - (revealed ? 1 : 0);

function useFurthestSection() {
  const desktopIndex = useAtomValue(currentPageIndexAtom);
  const mobileIndex = useAtomValue(mobileCurrentPageIndexAtom);
  const [furthest, setFurthest] = useAtom(furthestSectionAtom);
  useEffect(() => {
    const reached = Math.max(desktopIndex, mobileIndex, routeSection());
    setFurthest((previous) => Math.max(previous, reached));
  }, [desktopIndex, mobileIndex, setFurthest]);
  return furthest;
}

/** Keeps furthestSectionAtom, for the readers below that only read it. Mounted once, in Home. */
export function useTrackFurthestSection() {
  useFurthestSection();
}

/** One atom per section for a yes-or-no that turns once: its reader renders when it turns, not on every page turn. */
function perSection(read: (section: number) => Atom<boolean>) {
  const atoms = new Map<number, Atom<boolean>>();
  return (section: number) => {
    let known = atoms.get(section);
    if (!known) atoms.set(section, (known = read(section)));
    return known;
  };
}
const nearAtom = perSection((section) => atom((get) => isNear(section, get(furthestSectionAtom), get(globalLoadedAtom))));
const reachedAtom = perSection((section) => atom((get) => sectionAssetsWanted(section, get(furthestSectionAtom), false)));

/**
 * True once the visitor is within one section of `section` (a NAV_LIST index); before the reveal,
 * only when a deep link landed on that section. Stays true when the visitor goes back.
 */
export function useSectionNear(section: number) {
  return useAtomValue(nearAtom(section));
}

// The section the experience first mounted on in this page load (the address it was opened at, or reached from a
// content page). Read once: the address follows the visitor as they move, and a section once let load stays loaded.
let landing: number | null = null;
const landingSection = () => (typeof window === 'undefined' ? 0 : (landing ??= Math.max(0, routeSection())));

/**
 * Whether a section's own images and data may load (PERF): `reached` is the furthest section the visitor has reached
 * or landed on, `later` whether the intro has revealed the UI and the page has since been idle (revealIdle.ts).
 * The landing section, every section before it and the next one load with the deck, as before; a section further on
 * waits until the visitor comes within one section of it, or until `later`, whichever is first. Such a section can only
 * be reached after the intro, so its files are asked for either about a second after the nav appears or as the
 * visitor sets off towards it (the subscribe popup that opens on arrival, answer 5c, comes first).
 */
export function sectionAssetsWanted(section: number, reached: number, later: boolean) {
  return later || reached >= section - 1;
}

/**
 * True once the images and data of `section` (a NAV_LIST index) may load, and from then on (sectionAssetsWanted).
 * Before, every section's images and lists were requested as the deck rendered, on the same link as the hero, the
 * loader and the intro, and before the nav appeared.
 */
export function useSectionAssets(section: number) {
  const reached = useAtomValue(reachedAtom(section));
  const later = useRevealedAndIdle();
  return reached || sectionAssetsWanted(section, landingSection(), later);
}

/** The same rule as useSectionAssets, read outside React (a query's `enabled`). */
export function sectionAssetsWantedNow(section: number) {
  return sectionAssetsWanted(section, Math.max(jotaiStore.get(furthestSectionAtom), landingSection()), isRevealedAndIdle());
}

/**
 * useSectionNear as one value, for a component that draws much (the Insights news rows): read with useAtomValue, it
 * re-renders the component when the value turns, not on every section change as the hook does (the hook reads the
 * current section). The furthest section is the one the hook keeps for the sections that load on approach (the
 * Digital Twin, Spectrum, Connect), or the current one if that is further.
 */
export function sectionNearAtom(section: number) {
  return atom((get) => {
    const reached = Math.max(get(furthestSectionAtom), get(currentPageIndexAtom), get(mobileCurrentPageIndexAtom));
    return isNear(section, reached, get(globalLoadedAtom));
  });
}

/** True once the assets of `group` may mount (and from then on). */
export function useDeferredAssets(group: DeferredGroup) {
  const globalLoaded = useAtomValue(globalLoadedAtom);
  const furthest = useFurthestSection();
  const settled = useAtomValue(deferredSettledAtom);
  const [waitedOut, setWaitedOut] = useState(false);
  const startedRef = useRef(false);

  const near = (g: DeferredGroup) => isNear(SECTION[g], furthest, globalLoaded);
  const other = OTHER[group];
  const otherPresent = other !== 'twin' || !inPhoneTree();
  const otherIsNearer = Math.abs(furthest - SECTION[other]) < Math.abs(furthest - SECTION[group]);
  const waiting = near(group) && otherPresent && near(other) && otherIsNearer && !settled[other];

  useEffect(() => {
    if (!waiting || waitedOut) return;
    const timer = setTimeout(() => setWaitedOut(true), WAIT_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [waiting, waitedOut]);

  if (near(group) && (!waiting || waitedOut)) startedRef.current = true;
  return startedRef.current;
}

// The visitor's first real input after the loader has left (a press, a key, a wheel step or a touch; a pointer that
// only moves does not count). Listening starts when the loader leaves, so nothing done before it counts.
let firstInput = false;
let listening = false;
const firstInputListeners = new Set<() => void>();
function subscribeFirstInput(listener: () => void) {
  firstInputListeners.add(listener);
  return () => void firstInputListeners.delete(listener);
}
function listenForFirstInput() {
  if (listening || firstInput || typeof window === 'undefined') return;
  listening = true;
  onFirstInput(window, () => {
    firstInput = true;
    firstInputListeners.forEach((listener) => listener());
  });
}

/** True once the visitor has used the page (a press, a key, a wheel step or a touch) after the loader left. */
export function useFirstInputAfterReveal() {
  const globalLoaded = useAtomValue(globalLoadedAtom);
  useEffect(() => {
    if (globalLoaded) listenForFirstInput();
  }, [globalLoaded]);
  return useSyncExternalStore(
    subscribeFirstInput,
    () => firstInput,
    () => false,
  );
}

/**
 * True when it is time to warm `group`'s files into the loader cache before they are mounted, on a connection
 * without Save-Data: the visitor is two sections away and moving forward, or, for the Digital Twin, has used the page
 * at all (MOT-09: a far jump from the menu moves the furthest section straight to the Twin, so the approach rule fired
 * only as the jump began and the stage was uncovered empty; the original has the avatar loaded by then).
 */
export function useDeferredWarm(group: DeferredGroup) {
  const globalLoaded = useAtomValue(globalLoadedAtom);
  const furthest = useFurthestSection();
  const used = useFirstInputAfterReveal();
  return globalLoaded && (furthest >= SECTION[group] - 2 || (group === 'twin' && used)) && !saveData();
}

/** Rendered inside a group's Suspense boundary: marks the group loaded once its content commits. */
export function DeferredSettled({ group }: { group: DeferredGroup }) {
  const setSettled = useSetAtom(deferredSettledAtom);
  useEffect(() => {
    setSettled((state) => (state[group] ? state : { ...state, [group]: true }));
  }, [group, setSettled]);
  return null;
}
