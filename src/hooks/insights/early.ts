import type { Response } from '@/apis/request';
import type { InsightsWithGeoItem } from '@/apis/types';

/** The NEWS & TALKS list's query (useFetchInsightsWithGeo). */
export const INSIGHTS_WITH_GEO_KEY = ['fetch_insights_with_geo'] as const;

/** The list's address, as the API client builds it (its base URL, then the path). */
export const insightsWithGeoUrl = (prefix = process.env.NEXT_PUBLIC_API_PREFIX ?? '') =>
  `${prefix.replace(/\/+$/, '')}/insights/with-geo`;

/** The API client's own timeout (src/apis/request.ts). */
const TIMEOUT_MS = 15_000;

type List = Response<InsightsWithGeoItem[]>;

/**
 * The list as the API client returns it (the response body), read with the browser's own fetch: the API client is
 * not in the first-load JavaScript, and loading it first would put a round trip before the request. Anything but a
 * successful answer goes the usual way, through the API client, so a failure is the same ApiError, reported the same
 * way, as before.
 */
async function readEarly(): Promise<List> {
  try {
    const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(TIMEOUT_MS) : undefined;
    const response = await fetch(insightsWithGeoUrl(), { signal });
    if (response.ok) return (await response.json()) as List;
  } catch {
    // Falls through to the API client below.
  }
  const { fetchInsightsWithGeo } = await import('@/apis');
  return fetchInsightsWithGeo();
}

let started = false;
let early: Promise<List> | null = null;

/**
 * Whether the page's document was loaded at this path (its navigation entry), not reached by a client-side navigation:
 * by then the experience may have run here before and hold the list in the shared query cache, and a request started
 * now would be a second one.
 */
export function documentLoadedAt(pathname: string) {
  const entry = globalThis.performance?.getEntriesByType?.('navigation')[0];
  if (!entry) return false;
  try {
    return new URL(entry.name).pathname === pathname;
  } catch {
    return false;
  }
}

/**
 * Starts the NEWS & TALKS list (about 26 kB) at hydration of /insights (InsightsListStart). On a deep link the list
 * was requested only once the experience's code had arrived and Insights rendered, and the first covers only after it
 * answered: on a slow phone the covers came about 2 s after the deck. Started here, it is usually in hand when
 * Insights asks for it. The covers still start with Insights: preloading them in the head would share the phone's
 * link with the hero's files. At most once per page load, and only when the page was loaded at /insights.
 */
export function startInsightsWithGeo() {
  if (started) return;
  started = true;
  if (!documentLoadedAt('/insights')) return;
  early = readEarly();
  // Insights may never ask (the visitor leaves first): a failure then is nobody's to report.
  early.catch(() => {});
}

/**
 * The early request, once, for the list's first fetch; null when there was none (any other address, a client-side
 * navigation to /insights, a refetch). Handed over as the query's answer, not put in the query cache: Insights' first
 * render stays the loading state, as before, and the list renders in a commit of its own, after the experience's first
 * commit, which mounts the hero.
 */
export function takeEarlyInsightsWithGeo() {
  const request = early;
  early = null;
  return request;
}
