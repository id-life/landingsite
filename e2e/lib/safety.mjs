// The safety policy. Every browser request of every test passes through classify(); the auto-used
// fixture in fixtures.mjs applies the verdict. Rules (README "Safety fixture"):
//   1. no write reaches a real server: every non-GET/HEAD is aborted unless the test mocked that
//      exact endpoint with route.fulfill (then the mock answers and the network never sees it);
//      *.list-manage.com (newsletter = a GET JSONP that writes) is aborted whatever the method.
//   2. no analytics pollution: beacon endpoints are answered locally with 204 (so tags neither retry on
//      another host nor see a failure) and RECORDED (url, method, post body); nothing is sent.
//   3. no heavy downloads: cdn.id.life images get a small SVG placeholder, audio/video a 4 KB silent MP3.
//   4. never the owner's live site: a request to id.life or www.id.life is aborted unless AUDIT_ALLOW_PRODUCTION is
//      owner-said-yes (lib/production.mjs); resources.id.life, cdn.id.life and the content API are other hosts.
// Pure functions only (plus two stub bodies), so each rule can be proven without a browser.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isProductionHost, productionAllowed } from './production.mjs';

// Mirrors BEACON_PATTERNS in ../../lib/cdp.mjs, as regexes. Matched against the full URL.
export const BEACON_RES = [
  /\/g\/collect(\?|$)/, // GA4 on any host (it falls back from analytics.google.com to www.google.com)
  /\/ccm\/collect(\?|$)/,
  /\/\/[^/]*\.?google-analytics\.com\//,
  /\/\/analytics\.google\.com\//,
  /\/\/stats\.g\.doubleclick\.net\//,
  /\/\/www\.google\.com(\.[a-z]+)?\/ads\//,
  /\/ads\/ga-audiences(\?|$)/,
  /\/\/l\.clarity\.ms\//,
  /\/\/c\.clarity\.ms\//,
  /\/\/[^/]*\.clarity\.ms\/collect/,
  /\/\/c\.bing\.com\//,
  /\/\/[^/]*\.ingest(\.us)?\.sentry\.io\//,
  // Vercel: the beacons (view, event, vitals), not script.js, which is a tag script and may load.
  /\/_vercel\/insights\/(view|event|session)/,
  /\/_vercel\/speed-insights\/vitals/,
  /\/monitoring(\?|$)/, // a Sentry tunnel route, if one is ever added
];

// Hosts whose every request writes or subscribes. Aborted whatever the method.
export const WRITE_HOSTS = [/(^|\.)list-manage\.com$/, /(^|\.)mailchimp\.com$/, /(^|\.)mcusercontent\.com$/];
// Path patterns that write or post comments. Aborted for every non-GET/HEAD method, ahead of the
// read-only POST allowlist, so an allowlist entry can never open them (defence in depth: the generic
// method rule already aborts non-GET). GET/HEAD on these paths are reads and pass.
export const WRITE_PATHS = [/\/character-relation(\/|$|\?)/, /\/comment\/(add|post|create)/i, /\/subscribe(\/|$)/];

// POSTs proven to be pure reads during the discovery pass (scripts/discovery/discover.spec.mjs). Empty:
// the discovery pass found no read-only POST, so none is allowed. Add { re, reason } here only with
// evidence, and list it in the README.
export const READ_ONLY_POSTS = [];

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif|bmp|svg|ico|tiff?)(\?|$)/i;
const MEDIA_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|flac|opus|mp4|m4v|webm|mov)(\?|$)/i;
export const HEAVY_IMAGE_HOSTS = [/^cdn\.id\.life$/];

export const isBeacon = (url) => BEACON_RES.some((re) => re.test(url));

/**
 * Decide what happens to one request.
 * @returns {{ action: 'allow'|'beacon'|'write'|'blocked-host'|'placeholder'|'audio', reason: string }}
 */
/**
 * No test loads an external site (the lead, 2026-11-18, after a tap on a Presence card opened mp.weixin.qq.com in a new
 * tab and that page's own error failed the crash guard): a document of any host other than the site under test (a new
 * tab, a navigation, a frame; loopback hosts excepted, they are this machine) is answered locally with an empty page,
 * never fetched. A guard that needs a link's
 * address reads the new page's URL, never its content. The build's own resource hosts (resources.id.life,
 * cdn.id.life, the content API, the fonts) serve no documents, so they are untouched by this.
 */
export const EXTERNAL_PAGE_HTML = '<!doctype html><html><head><meta charset="utf-8"><title>external page (answered locally by the test suite)</title></head><body></body></html>';
export function classify(url, method, resourceType = '', siteHost = '') {
  let host = '';
  try { host = new URL(url).host; } catch { return { action: 'allow', reason: 'non-http url' }; }
  if (url.startsWith('data:') || url.startsWith('blob:')) return { action: 'allow', reason: 'local url' };
  // Fail closed on the wire (lib/production.mjs): the owner's live site is never reached without his yes, whatever the
  // method or resource type, so a hard-coded address or a redirect cannot reach it either.
  if (isProductionHost(new URL(url).hostname) && !productionAllowed()) return { action: 'blocked-host', reason: `production host ${host}` };
  // Loopback hosts are this machine (the safety self-tests' own servers, a second build): no third party, left alone.
  const loopback = /^(127\.\d+\.\d+\.\d+|localhost|\[::1\])$/.test(new URL(url).hostname);
  if (resourceType === 'document' && siteHost && host !== siteHost && !loopback) return { action: 'external-page', reason: `external page ${host}` };
  const m = (method || 'GET').toUpperCase();
  if (isBeacon(url)) return { action: 'beacon', reason: 'analytics beacon' };
  if (WRITE_HOSTS.some((re) => re.test(host))) return { action: 'blocked-host', reason: `write host ${host}` };
  if (WRITE_PATHS.some((re) => re.test(new URL(url).pathname)) && m !== 'GET' && m !== 'HEAD') return { action: 'write', reason: 'write path' };
  if (m !== 'GET' && m !== 'HEAD') {
    if (m === 'OPTIONS') return { action: 'write', reason: 'preflight of a write' };
    if (m === 'POST' && READ_ONLY_POSTS.some((p) => p.re.test(url))) return { action: 'allow', reason: 'read-only POST (allowlisted)' };
    return { action: 'write', reason: `${m} is not a read` };
  }
  if (resourceType === 'media' || MEDIA_EXT.test(url)) return { action: 'audio', reason: 'audio/video download' };
  if (HEAVY_IMAGE_HOSTS.some((re) => re.test(host)) && (resourceType === 'image' || IMAGE_EXT.test(url))) {
    return { action: 'placeholder', reason: 'heavy CDN image' };
  }
  return { action: 'allow', reason: 'read' };
}

// What every cdn.id.life image becomes: a ~200-byte SVG with a plausible 16:9 intrinsic size, so
// unsized <img> tags keep a realistic layout (a 1x1 image would collapse them, pull more lazy images
// into view and change which element is the largest paint).
export const PLACEHOLDER_SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450"><rect width="800" height="450" fill="#8a8a8a"/></svg>');
// Kept for the self-test: anything served for a cdn image must be tiny.
export const PLACEHOLDER_PNG = PLACEHOLDER_SVG;

// What every audio/video request becomes: a 4 s silent MP3 (4.3 KB), so players load metadata and the
// site's own playback logic runs exactly as for a visitor (aborting audio would hide autoplay attempts).
export const SILENT_MP3 = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'assets', 'silence.mp3'));
