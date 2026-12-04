// Response cache for browser subresources, so a full run downloads each asset about once instead of
// once per page load (a fresh Playwright context per test has an empty HTTP cache, and one
// experience load pulls about 13 MB that is not a cover image: two GLB models, an HDR, the 1.3 MB
// music list, 2 MB of JS).
//   .cache/immutable/  responses whose cache-control says immutable (hashed /_next/static, /models):
//                      kept across runs, which is exactly what the header promises.
//   .cache/run/<id>/   everything else (CMS JSON, PNGs with max-age=0): kept for one run only, so a
//                      run never sees another run's CMS data.
// Documents and Next.js RSC payloads are never cached (they must come fresh from the server).
// IDLIFE_CACHE=off disables the cache entirely.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE_DIR } from './site.mjs';
import { isProductionUrl, productionAllowed } from './production.mjs';

export const CACHE_ENABLED = process.env.IDLIFE_CACHE !== 'off';
const DROP_HEADERS = new Set(['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'keep-alive']);

const keyOf = (url) => createHash('sha1').update(url).digest('hex');
const runDir = () => join(CACHE_DIR, 'run', process.env.IDLIFE_RUN_ID || 'adhoc');
const immDir = () => join(CACHE_DIR, 'immutable');

export function cacheable(request) {
  if (!CACHE_ENABLED) return false;
  if (request.method() !== 'GET') return false;
  const type = request.resourceType();
  if (type === 'document' || type === 'websocket' || type === 'eventsource') return false;
  const url = request.url();
  if (!url.startsWith('http')) return false;
  if (/[?&]_rsc=/.test(url)) return false;
  const h = request.headers();
  if (h.rsc || h['next-router-state-tree'] || h.range) return false;
  return true;
}

function lookup(url) {
  const key = keyOf(url);
  for (const dir of [immDir(), runDir()]) {
    const meta = join(dir, `${key}.json`);
    if (existsSync(meta)) {
      try {
        const m = JSON.parse(readFileSync(meta, 'utf8'));
        return { ...m, body: readFileSync(join(dir, `${key}.bin`)) };
      } catch { /* half-written by the other worker: treat as a miss */ }
    }
  }
  return null;
}

function store(url, status, headers, body) {
  const cc = (headers['cache-control'] || '').toLowerCase();
  if (status !== 200 || cc.includes('no-store')) return;
  const dir = cc.includes('immutable') ? immDir() : runDir();
  mkdirSync(dir, { recursive: true });
  const key = keyOf(url);
  const tmp = `.${process.pid}.${Date.now()}`;
  writeFileSync(join(dir, `${key}.bin${tmp}`), body);
  writeFileSync(join(dir, `${key}.json${tmp}`), JSON.stringify({ url, status, headers }));
  renameSync(join(dir, `${key}.bin${tmp}`), join(dir, `${key}.bin`));
  renameSync(join(dir, `${key}.json${tmp}`), join(dir, `${key}.json`));
}

const clean = (headers) => Object.fromEntries(Object.entries(headers).filter(([k]) => !DROP_HEADERS.has(k.toLowerCase())));

/**
 * Serve a GET from cache or fetch it once and store it. Returns network bytes spent. `headers` (optional) replaces
 * the request's headers on the network fetch: the safety route passes the preview-bypass headers this way.
 */
export async function serveCached(route, request, { headers: requestHeaders } = {}) {
  const url = request.url();
  const hit = lookup(url);
  if (hit) {
    await route.fulfill({ status: hit.status, headers: hit.headers, body: hit.body });
    return { bytes: 0, hit: true };
  }
  // maxRedirects 0: a 3xx is handed to the browser, which follows it. Its follow-up request does NOT meet the safety
  // route (Playwright routes only the first URL of a redirect chain; measured 2026-11-18): the leak audit judges it at
  // teardown, and a redirect to the live site is aborted here first (below).
  const response = await route.fetch({ maxRedirects: 0, ...(requestHeaders ? { headers: requestHeaders } : {}) });
  // A redirect to the live site is never handed to the browser (lib/production.mjs): its follow-up would not meet a route.
  const loc = response.status() >= 300 && response.status() < 400 ? response.headers()['location'] : null;
  if (loc && isProductionUrl(new URL(loc, url).href) && !productionAllowed()) { await route.abort('blockedbyclient'); return { bytes: 0, hit: false }; }
  const body = await response.body();
  const headers = clean(response.headers());
  store(url, response.status(), headers, body);
  await route.fulfill({ status: response.status(), headers, body });
  return { bytes: body.length, hit: false };
}
