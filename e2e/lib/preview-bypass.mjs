// Vercel Deployment Protection: a protected preview answers 401 unless a request carries the project's automation
// bypass secret (https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection). CI passes it
// as VERCEL_AUTOMATION_BYPASS_SECRET. The secret must reach the preview host and nothing else, so it is never set as
// a context-wide extraHTTPHeaders (Playwright would send that to every host the page touches): each request that
// goes to the preview host gets it added by the safety route (browser), by the guarded request fixture (http), or by
// siteFetch (Node-side reads). Everything else never sees it. Unset (local runs), nothing changes at all.
import { SITE_HOST } from './site.mjs';
import { followSafely, refuseProduction } from './production.mjs';

export const BYPASS_HEADER = 'x-vercel-protection-bypass';
export const BYPASS_COOKIE_HEADER = 'x-vercel-set-bypass-cookie';
const isBypassHeader = (k) => k.toLowerCase() === BYPASS_HEADER || k.toLowerCase() === BYPASS_COOKIE_HEADER;

/** The secret, read at call time so a test can scope one with withBypass(). */
export const bypassSecret = () => process.env.VERCEL_AUTOMATION_BYPASS_SECRET ?? '';

/**
 * The headers a request to `url` must carry: the bypass pair when a secret is set and `url` is on the preview host
 * (`host`, default the suite's SITE host), otherwise none. Vercel's own Playwright recipe adds
 * x-vercel-set-bypass-cookie so the preview also sets its bypass cookie (host-only, so it stays on that host).
 */
export function bypassFor(url, { secret = bypassSecret(), host = SITE_HOST } = {}) {
  if (!secret) return {};
  let h = '';
  try { h = new URL(url).host; } catch { return {}; }
  return h === host ? { [BYPASS_HEADER]: secret, [BYPASS_COOKIE_HEADER]: 'true' } : {};
}

/** `headers` without any bypass header (whatever the case), then with the ones `url` must carry. */
export function withBypassHeaders(url, headers = {}, opts = {}) {
  const clean = Object.fromEntries(Object.entries(headers).filter(([k]) => !isBypassHeader(k)));
  return { ...clean, ...bypassFor(url, opts) };
}

/** True when a request to `url` would be changed by withBypassHeaders (a secret is set and the host is the preview). */
export const needsBypass = (url, opts = {}) => Object.keys(bypassFor(url, opts)).length > 0;

/** Node-side GET or HEAD of a URL, with the bypass headers when it is on the preview host. */
export function siteFetch(url, init = {}) {
  const once = (at, extra = {}) => fetch(at, { ...init, ...extra, headers: withBypassHeaders(String(at), init.headers ?? {}) });
  if (init.redirect === 'manual' || init.redirect === 'error') { refuseProduction(url); return once(url); }
  // Redirects followed by hand, each hop refused on the live site (lib/production.mjs).
  return followSafely(url, (at) => once(at, { redirect: 'manual' }), { location: (r) => r.headers.get('location'), status: (r) => r.status });
}
