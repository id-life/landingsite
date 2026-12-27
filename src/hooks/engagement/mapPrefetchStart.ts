import { activeBookDotAtom, activeMeetingDotAtom, activeSponsorDotAtom, tourOpenedDotAtom } from '@/atoms/engagement';
import { globalLoadedAtom } from '@/atoms/geo';
import { furthestSectionAtom } from '@/atoms/loading';
import { jotaiStore } from '@/atoms/store';
import { NAV_LIST } from '@/components/nav/nav';
import { enqueuePrefetch, holdQueue, openQueue, promotePrefetch, setQueueForeground } from '@/lib/prefetch-queue';
import { entranceLeft } from '@/motion/entranceHold';
import { knownTarget, sectionStateAtom } from '@/motion/sectionController';
import { cardPrefetchItems, mapPrefetchStages, type MapCard, type MapDeckKind } from './mapMedia';

const PRESENCE = NAV_LIST.findIndex((item) => item.id === 'engagement_page');
// As a section change begins, the section being entered asks for its own pictures (Insights' covers, Spectrum's
// logos): for this long the queue starts nothing new, so those come first. The rest of the move (2 s by wheel) is the
// queue's again. On a slow link the queue waits for the whole move and this long after it.
const ENTRY_FIRST_MS = 1000;
const MOVE_LIMIT_MS = 10000;
// Below this (measured on the page's own first downloads) the link counts as slow.
const SLOW_MBPS = 2;
// On a slow link a stage starts only once the visitor has rested this long on a section (its own pictures first).
const SLOW_SETTLE_MS = 1500;

/**
 * The link's throughput as this page load has seen it, in Mbit/s: the larger of the bytes of the page's own files
 * (scripts, the hero model, fonts) over the time from the first one starting to the last one ending, and the rate of
 * its fastest large file. Null when too little has been measured. The browser's own estimate (navigator.connection) is not enough:
 * Safari has none, and a congested or throttled link can still be reported as 4G.
 */
function measuredMbps(): number | null {
  const entries = performance
    .getEntriesByType('resource')
    .filter((e): e is PerformanceResourceTiming => 'transferSize' in e && (e as PerformanceResourceTiming).transferSize > 0);
  const bytes = entries.reduce((sum, e) => sum + e.transferSize, 0);
  if (entries.length < 5 || bytes < 300_000) return null;
  const start = Math.min(...entries.map((e) => e.startTime));
  const end = Math.max(...entries.map((e) => e.responseEnd));
  const overall = end > start ? (bytes * 8) / ((end - start) * 1000) : 0;
  // The fastest single large download (its body only): a fast link whose page waited on the processor between files
  // reads low overall, never here; a slow link reads low in both.
  const single = Math.max(
    0,
    ...entries
      .filter((e) => e.transferSize > 100_000 && e.responseEnd > e.responseStart)
      .map((e) => (e.transferSize * 8) / ((e.responseEnd - e.responseStart) * 1000)),
  );
  return Math.max(overall, single);
}

type Link = { saveData: boolean; slow: boolean };
function linkKind(): Link {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string; downlink?: number } }
  ).connection;
  const type = connection?.effectiveType ?? '';
  const mbps = measuredMbps();
  return {
    saveData: Boolean(connection?.saveData) || /(^|-)2g$/.test(type),
    slow:
      type === '3g' ||
      (typeof connection?.downlink === 'number' && connection.downlink > 0 && connection.downlink < 1.5) ||
      (mbps !== null && mbps < SLOW_MBPS),
  };
}

/**
 * How near the visitor is to Presence: the furthest of the section shown, the one they are known to be going to (a
 * wheel step counts once it has landed, knownTarget) and the furthest reached.
 */
function reach() {
  const state = jotaiStore.get(sectionStateAtom);
  return Math.max(state.index, knownTarget(state), jotaiStore.get(furthestSectionAtom));
}

/**
 * Fetches the Presence map cards' pictures ahead of the visitor, so a card opens on its first hover or tap as it does
 * on its second (mapMedia.ts), two pictures at a time (six at the map) behind what the screen asks for
 * (prefetch-queue.ts). Started once per page load by the experience's shell (HomeEntry, once the hero is in), not by
 * the Presence section: on the phone deck that section mounts only shortly before the visitor reaches it.
 * In stages, by how far the visitor has come, so a visit that stays on the hero pays nothing (what every card opens
 * with is 21 files, about 1.4 MB; the strips' other photos are 1.3 MB):
 *
 *   stage            ordinary link                                 slow link        Save-Data / 2G
 *   opening photos   the visitor's first move off the hero         at Insights      at Spectrum
 *   other photos     at Insights (two sections before Presence)    at Insights      never
 *
 * The owner's decision of 2026-12-23, on the site's own visit statistics: most visits never leave the hero, so the
 * opening photos no longer start with the laptop's intro, and the cards' clips (4.8 MB, fetched at Spectrum until
 * then) are no longer fetched ahead: a card shows its cover at once and its clip when the clip has loaded, as on the
 * original.
 *
 * A slow link is one the browser reports as 3G or under 1.5 Mbit/s, or one the page's own first files came down at
 * under 2 Mbit/s (an emulated 10 Mbit/s link reads about 4.4 here, 2 Mbit/s about 1.4); there a stage starts only
 * after the visitor has rested 1.5 s on a section, and the queue waits for each whole section change and 1 s after it.
 * Heading for Presence (a nav jump, a deep link, Back) counts as having reached the section before it. The card being
 * opened, and the card the phone's tour opens, go to the front of the queue with all their files.
 */
let started = false;
export function startMapPrefetch(deck: MapDeckKind) {
  if (started || typeof window === 'undefined') return;
  started = true;
  const link = linkKind();
  const done = { first: false, rest: false };
  let stages: ReturnType<typeof mapPrefetchStages> | null = null;

  const release = (stage: keyof typeof done) => {
    if (!stages || done[stage]) return;
    done[stage] = true;
    enqueuePrefetch(stages[stage]);
    openQueue();
  };
  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  const check = () => {
    if (!stages || !jotaiStore.get(globalLoadedAtom)) return;
    const state = jotaiStore.get(sectionStateAtom);
    const toMap = state.target === PRESENCE || state.index === PRESENCE;
    if ((link.slow || link.saveData) && !toMap) {
      // Only from a rest: re-checked SLOW_SETTLE_MS after each section change ends.
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = null;
      if (state.phase === 'moving') return;
      settleTimer = setTimeout(() => {
        settleTimer = null;
        if (jotaiStore.get(sectionStateAtom).phase !== 'moving') checkNow();
      }, SLOW_SETTLE_MS);
      return;
    }
    checkNow();
  };
  const checkNow = () => {
    if (!stages) return;
    const r = reach();
    if (link.saveData) {
      if (r >= PRESENCE - 1) release('first');
      return;
    }
    // Off the hero (Presence is still three moves away); a slow link waits for Insights.
    if (!link.slow && r >= 1) release('first');
    if (r >= PRESENCE - 2) {
      release('first');
      release('rest');
    }
  };

  const promote = (card: MapCard | null) => {
    if (!card) return;
    promotePrefetch(cardPrefetchItems(card, null));
    openQueue();
  };
  const watchCard = (atom: typeof activeMeetingDotAtom, type: MapCard['type']) =>
    jotaiStore.sub(atom, () => {
      const index = jotaiStore.get(atom);
      if (index !== null) promote({ type, index });
    });

  const begin = () => {
    stages = mapPrefetchStages(deck, null);
    // For the page's life: the experience may unmount and mount again (a content page and back); the queue stays.
    let phase = jotaiStore.get(sectionStateAtom).phase;
    let index = jotaiStore.get(sectionStateAtom).index;
    jotaiStore.sub(sectionStateAtom, () => {
      const state = jotaiStore.get(sectionStateAtom);
      // At the map, or on the way to it, its files are the screen's own: no hold, and more at once.
      const toMap = state.target === PRESENCE || state.index === PRESENCE;
      setQueueForeground(toMap);
      if (state.phase === 'moving' && phase !== 'moving' && !toMap) holdQueue(link.slow ? MOVE_LIMIT_MS : ENTRY_FIRST_MS);
      if (state.phase !== 'moving' && phase === 'moving' && link.slow && !toMap) holdQueue(ENTRY_FIRST_MS, { shorten: true });
      // The phone deck plays a section's entrance once the section is shown, not on the way to it: at once for a swipe
      // or an arrow, 0.6 s after a tap in the menu (the hold begun with that move had 0.4 s left for the entrance).
      // (Without this the first swipe off the hero released the opening photos into Portfolio's entrance: twenty-one
      // downloads and decodings while it played.)
      if (state.phase !== 'moving' && state.index !== index && !toMap && entranceLeft() > 0) holdQueue(ENTRY_FIRST_MS);
      phase = state.phase;
      index = state.index;
      check();
    });
    jotaiStore.sub(furthestSectionAtom, check);
    jotaiStore.sub(globalLoadedAtom, check);
    watchCard(activeMeetingDotAtom, 'meeting');
    watchCard(activeBookDotAtom, 'book');
    watchCard(activeSponsorDotAtom, 'sponsor');
    jotaiStore.sub(tourOpenedDotAtom, () => promote(jotaiStore.get(tourOpenedDotAtom)));
    const atMap = jotaiStore.get(sectionStateAtom).index === PRESENCE;
    setQueueForeground(reach() === PRESENCE && atMap);
    // This code can arrive after the visitor's first move: what is left of the entrance being played is kept free.
    if (!atMap && entranceLeft() > 0) holdQueue(entranceLeft());
    check();
  };
  begin();
}
