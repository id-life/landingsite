/**
 * One queue for files the visitor will need soon but not yet (the first piece of the loading plan of 2026-12-21): they
 * are fetched in the background, two pictures or one clip at a time, in the order they were asked for, so they never
 * crowd what is on screen. Images are also decoded, and the decoded picture is held, so an <img> with the same address paints at once
 * when it mounts. Clips are fetched into the HTTP cache (a prefetch link) and played from there.
 * Nothing runs until `openQueue()`; `promote()` moves files to the front (what the visitor is about to open).
 */
export type PrefetchKind = 'image' | 'video';
export type PrefetchItem = { url: string; kind: PrefetchKind };
type State = 'queued' | 'loading' | 'ready' | 'failed';
type Entry = PrefetchItem & { state: State; order: number; hold?: HTMLImageElement | HTMLLinkElement };

// Two at a time behind the screen; more while the files are the screen's own (the visitor is at the map), where two
// leave most of the link idle between requests (a 50 kB photo takes 40 ms at 10 Mbps, its round trip 100-300 ms).
const BACKGROUND_ACTIVE = 2;
let maxActive = BACKGROUND_ACTIVE;
// A clip that never reports its end (a browser without prefetch links) frees its slot after this.
const CLIP_TIMEOUT_MS = 30000;

const entries = new Map<string, Entry>();
let nextOrder = 0;
let nextFront = 0;
let active = 0;
let clipActive = false;
let open = false;
let heldUntil = 0;
let holdTimer: ReturnType<typeof setTimeout> | null = null;
const readyListeners = new Set<(url: string) => void>();

const canPrefetchLinks = () => {
  if (typeof document === 'undefined') return false;
  const link = document.createElement('link');
  return Boolean(link.relList?.supports?.('prefetch'));
};

/** Adds files to the end of the queue (each address once; one already queued keeps its place). */
export function enqueuePrefetch(items: PrefetchItem[]) {
  for (const item of items) {
    if (!item.url || entries.has(item.url)) continue;
    entries.set(item.url, { ...item, state: 'queued', order: nextOrder++ });
  }
  pump();
}

/** Moves the given files (queued or not) to the front, in the order given. */
export function promotePrefetch(items: PrefetchItem[]) {
  const base = --nextFront * 1e6;
  items.forEach((item, i) => {
    if (!item.url) return;
    const entry = entries.get(item.url);
    if (entry) {
      if (entry.state === 'queued') entry.order = base + i;
    } else entries.set(item.url, { ...item, state: 'queued', order: base + i });
  });
  pump();
}

/** Lets the queue start (once the page's own first files are in). */
export function openQueue() {
  open = true;
  pump();
}

export const isQueueOpen = () => open;

/**
 * How many files may load at once: `foreground` while the visitor is where they are needed. Going to the foreground
 * ends a hold: the files are now the screen's own. (A hold begun for another section's sake outlived a change of
 * mind: on a slow link, a visitor who set off for Portfolio and a second later chose Presence from the nav reached
 * the map with its files still held for 9 s.)
 */
export function setQueueForeground(foreground: boolean) {
  maxActive = foreground ? 6 : BACKGROUND_ACTIVE;
  if (foreground) {
    heldUntil = 0;
    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = null;
  }
  pump();
}

/**
 * Starts nothing new for `ms` (files already on their way go on): a section change has just begun, and the files of
 * the section being entered get the link first. A longer hold already running is kept, unless `shorten` (the move
 * has ended: the hold runs on for `ms` from now).
 */
export function holdQueue(ms: number, { shorten = false }: { shorten?: boolean } = {}) {
  // In the foreground nothing is held: the files are what the screen is waiting for.
  if (maxActive > BACKGROUND_ACTIVE) return;
  const until = Date.now() + ms;
  if (until <= heldUntil && !shorten) return;
  heldUntil = until;
  if (holdTimer) clearTimeout(holdTimer);
  holdTimer = setTimeout(() => {
    // The timer is the end of the hold, not the clock: it fires on a whole millisecond, up to one before `until`
    // (what is left of an entrance has a fraction), and a queue still held then was never asked again.
    holdTimer = null;
    heldUntil = 0;
    pump();
  }, ms);
}

/** True once the file is fetched (and, for an image, decoded). */
export function isPrefetched(url: string) {
  return entries.get(url)?.state === 'ready';
}

/** Calls `listener(url)` as each file becomes ready; returns an unsubscribe. */
export function onPrefetched(listener: (url: string) => void) {
  readyListeners.add(listener);
  return () => void readyListeners.delete(listener);
}

function finish(entry: Entry, state: State) {
  entry.state = state;
  active -= 1;
  if (entry.kind === 'video') clipActive = false;
  if (state === 'ready') readyListeners.forEach((listener) => listener(entry.url));
  pump();
}

function start(entry: Entry) {
  entry.state = 'loading';
  active += 1;
  if (entry.kind === 'image') {
    const img = new Image();
    img.decoding = 'async';
    img.fetchPriority = 'low';
    img.src = entry.url;
    entry.hold = img;
    img.decode().then(
      () => finish(entry, 'ready'),
      () => finish(entry, 'failed'),
    );
    return;
  }
  if (!canPrefetchLinks()) {
    finish(entry, 'failed');
    return;
  }
  const link = document.createElement('link');
  link.rel = 'prefetch';
  link.href = entry.url;
  link.fetchPriority = 'low';
  entry.hold = link;
  let done = false;
  const end = (state: State) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    finish(entry, state);
  };
  const timer = setTimeout(() => end('failed'), CLIP_TIMEOUT_MS);
  link.onload = () => end('ready');
  link.onerror = () => end('failed');
  document.head.appendChild(link);
}

function pump() {
  if (!open || typeof window === 'undefined' || Date.now() < heldUntil) return;
  while (active < maxActive && !clipActive) {
    let next: Entry | null = null;
    for (const entry of entries.values()) {
      if (entry.state === 'queued' && (!next || entry.order < next.order)) next = entry;
    }
    if (!next) return;
    // A clip (about 450 KB) only on a free link: never beside another file of the queue, so the queue takes at most
    // one clip's share of the link from the sections ahead (the Twin's files, the next screen's pictures).
    if (next.kind === 'video') {
      if (active > 0) return;
      clipActive = true;
    }
    start(next);
  }
}

/** For tests: forget everything. */
export function resetPrefetchQueue() {
  entries.clear();
  readyListeners.clear();
  nextOrder = 0;
  nextFront = 0;
  active = 0;
  clipActive = false;
  open = false;
  maxActive = BACKGROUND_ACTIVE;
  heldUntil = 0;
  if (holdTimer) clearTimeout(holdTimer);
  holdTimer = null;
}
