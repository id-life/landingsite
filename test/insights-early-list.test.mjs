// PERF: on a deep link to /insights the NEWS & TALKS list starts at hydration (src/hooks/insights/early.ts, started by
// InsightsListStart in the /insights layout), not after the experience's code has arrived and Insights rendered, so its
// covers are no longer chained behind the deck. The early read uses the browser's fetch, because the API client (axios)
// is not in the first-load JavaScript, and hands anything but a successful answer to the API client. It is handed to
// the list's first fetch, not put in the query cache, so the list still renders after the experience's first commit.
// It starts once per page load, and only when the page was loaded at /insights (after a client-side navigation the
// shared query cache may hold the list already).
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { insightsWithGeoUrl } from '@/hooks/insights/early';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const apiBody = { code: 200, message: 'from the API client', data: [] };
vi.mock('@/apis', () => ({ fetchInsightsWithGeo: vi.fn(async () => apiBody) }));

describe('the /insights list starts at hydration', () => {
  test('the layout of /insights renders the starter, and no other layout does', () => {
    expect(read('src/app/insights/layout.tsx')).toContain('<InsightsListStart />');
    for (const route of ['(home)', 'portfolio', 'presence', 'digitaltwin', 'connect']) {
      expect(read(`src/app/${route}/layout.tsx`)).not.toContain('InsightsListStart');
    }
  });

  test("the row's first fetch takes the early request", () => {
    expect(read('src/hooks/insights/fetch.ts')).toContain(
      'queryFn: () => takeEarlyInsightsWithGeo() ?? fetchInsightsWithGeo()',
    );
  });

  test('the early start brings no API client into the first load (types and a dynamic import only)', () => {
    const source = read('src/hooks/insights/early.ts');
    expect(source).not.toMatch(/^import (?!type )[^;]*from '@\/apis/m);
    expect(source).not.toMatch(/axios/);
  });

  test('the address is the one the API client builds', () => {
    expect(insightsWithGeoUrl('https://id-platform.id.life')).toBe('https://id-platform.id.life/insights/with-geo');
    expect(insightsWithGeoUrl('https://id-platform.id.life/')).toBe('https://id-platform.id.life/insights/with-geo');
  });
});

describe('the early request', () => {
  // A fresh module per test: the request is started once per page load. The page's document was loaded at `loadedAt`.
  const early = async (loadedAt = '/insights') => {
    vi.resetModules();
    vi.spyOn(performance, 'getEntriesByType').mockImplementation((type) =>
      type === 'navigation' ? [{ name: `https://www.example.test${loadedAt}?x=1` }] : [],
    );
    return import('@/hooks/insights/early');
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test("is the list's first fetch, once, with the response body the API client would give", async () => {
    const body = { code: 200, message: 'ok', data: [{ id: 1 }] };
    const fetch = vi.fn(async () => ({ ok: true, json: async () => body }));
    vi.stubGlobal('fetch', fetch);
    const { startInsightsWithGeo, takeEarlyInsightsWithGeo } = await early();
    startInsightsWithGeo();
    startInsightsWithGeo();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toMatch(/\/insights\/with-geo$/);
    await expect(takeEarlyInsightsWithGeo()).resolves.toEqual(body);
    // A refetch goes through the API client.
    expect(takeEarlyInsightsWithGeo()).toBeNull();
    // Mounted again (the visitor came back to /insights): the list is in the query cache, nothing is requested.
    startInsightsWithGeo();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(takeEarlyInsightsWithGeo()).toBeNull();
  });

  test('none when /insights is reached by a client-side navigation (the cache may hold the list already)', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const { documentLoadedAt, startInsightsWithGeo, takeEarlyInsightsWithGeo } = await early('/news');
    expect(documentLoadedAt('/news')).toBe(true);
    expect(documentLoadedAt('/insights')).toBe(false);
    startInsightsWithGeo();
    expect(fetch).not.toHaveBeenCalled();
    expect(takeEarlyInsightsWithGeo()).toBeNull();
  });

  test('without a start (any other address) there is none', async () => {
    const { takeEarlyInsightsWithGeo } = await early();
    expect(takeEarlyInsightsWithGeo()).toBeNull();
  });

  test('anything but a successful answer goes through the API client, as before', async () => {
    for (const answer of [async () => ({ ok: false, status: 503 }), async () => Promise.reject(new TypeError('offline'))]) {
      vi.stubGlobal('fetch', vi.fn(answer));
      const { startInsightsWithGeo, takeEarlyInsightsWithGeo } = await early();
      startInsightsWithGeo();
      await expect(takeEarlyInsightsWithGeo()).resolves.toEqual(apiBody);
    }
  });
});
