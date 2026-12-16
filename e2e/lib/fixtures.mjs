// The one auto-used safety fixture, plus the guarded `request` fixture for the http project.
// Every browser test imports { test, expect } from here; every http test imports { httpTest }.
// Enforcement lives here, in code, not in convention:
//   - a context-level route on '**/*' applies lib/safety.mjs to every request;
//   - context.route / page.route are wrapped so a test handler can fulfil or abort, but its
//     continue() falls through to the safety route and its fetch() refuses any non-read;
//   - at teardown every request the browser reported is checked against the set the safety route
//     saw: a write or beacon that bypassed it fails the test ("safety leak");
//   - the http `request` fixture refuses every method except GET and HEAD;
//   - the owner's live site (id.life, www.id.life) is refused on every path, browser and Node-side, unless
//     AUDIT_ALLOW_PRODUCTION=owner-said-yes (lib/production.mjs);
//   - a preview's Vercel bypass secret (lib/preview-bypass.mjs) is added to requests for the preview host only, and
//     removed from any other request, so it can never leave that host.
import { test as base, expect } from '@playwright/test';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { classify, EXTERNAL_PAGE_HTML, isBeacon, SILENT_MP3 } from './safety.mjs';
import { intrinsicSize, placeholderSvg } from './image-size.mjs';
import { LONG_STUB, longStubResponse } from './audio-stub.mjs';
import { BOUNDARY_TEXT, CAUGHT_WATCH, caughtNote, checkBoundary, CRASH_WATCH, crashMessage, noteBoundary, noteCaught, notePageError, resetCrash } from './crash.mjs';
import { WEBDRIVER_MASK } from './spies.mjs';
import { cacheable, serveCached } from './netcache.mjs';
import { CACHE_DIR, CI_PROFILE, EXPERIENCE, GPU_SKIP, POPUP_KEY, SITE, SITE_HOST, TIMING_ENABLED, TIMING_SKIP } from './site.mjs';
import { BYPASS_COOKIE_HEADER, BYPASS_HEADER, needsBypass, withBypassHeaders } from './preview-bypass.mjs';
import { followSafely, refuseProduction } from './production.mjs';

const isAbsolute = (u) => { try { return Boolean(new URL(String(u))); } catch { return false; } };
/**
 * One read through an APIRequestContext with its redirects followed by hand (lib/production.mjs followSafely), so no hop
 * reaches the live site; `call(url, options)` is the context's own get, head or fetch. A caller's maxRedirects is kept
 * as the hop limit (0: the first answer, as asked).
 */
function readFollowing(call, url, o = {}) {
  if (!isAbsolute(url) || o.maxRedirects === 0) { refuseProduction(url); return call(url, withPreviewBypass(url, o)); }
  return followSafely(url, (at) => call(at, withPreviewBypass(at, { ...o, maxRedirects: 0 })), { limit: o.maxRedirects ?? 20 });
}
import { headStats } from './weight.mjs';
import { runMemo } from './runmemo.mjs';
import { LCP_INIT, LCP_READ, openExperienceNoGesture, rawEval, waitNetworkQuiet } from './experience.mjs';
import { closeBrowserPromptly } from './browser-exit.mjs';
import { IPAD_TOUCH_POINTS } from './ipad.mjs';
import { HIDDEN_INIT } from './hidden.mjs';

const statsFile = (workerIndex) => {
  const dir = join(CACHE_DIR, 'stats', process.env.IDLIFE_RUN_ID || 'adhoc');
  mkdirSync(dir, { recursive: true });
  return join(dir, `w${workerIndex}-${process.pid}.jsonl`);
};

function newRecorder() {
  return {
    routed: new WeakSet(),
    all: [], // { url, method, type, action, mocked }
    beacons: [], // { url, method, postData, t }
    writesBlocked: [], // { url, method, reason }
    mocks: [], // { url, method }
    leaks: [],
    challenged: [],
    pageLoads: 0,
    netBytes: 0,
    cacheHits: 0,
    placeholders: 0,
    audioAborted: 0,
    hostsBlocked: 0,
    productionBlocked: 0,
    fetchFailures: 0,
    externalPages: {}, // host -> external pages answered locally
    externalHosts: {}, // host -> requests let through to a host other than the site's
  };
}

// The headers a request leaves with: the preview-bypass pair added for the preview host, any bypass header removed
// for every other host. null when nothing changes (no secret, no stray header): the request then goes out untouched.
function outgoingHeaders(url, headers, bypass) {
  const stray = Object.keys(headers).some((k) => [BYPASS_HEADER, BYPASS_COOKIE_HEADER].includes(k.toLowerCase()));
  return needsBypass(url, bypass) || stray ? withBypassHeaders(url, headers, bypass) : null;
}

function guardRouteObject(route, request, rec) {
  return new Proxy(route, {
    get(target, prop) {
      if (prop === 'continue') {
        // A test may change headers of a read, but the request still goes through the safety route.
        return (opts = {}) => target.fallback(opts);
      }
      if (prop === 'fetch') {
        return async (opts = {}) => {
          const method = (opts.method || request.method()).toUpperCase();
          const url = opts.url || request.url();
          const v = classify(url, method, request.resourceType());
          if (v.action !== 'allow') throw new Error(`safety: test handler tried route.fetch(${method} ${url}): ${v.reason}. Use route.fulfill.`);
          const headers = outgoingHeaders(url, opts.headers ?? request.headers(), rec.bypass);
          return target.fetch(headers ? { ...opts, headers } : opts);
        };
      }
      if (prop === 'fulfill') {
        return (opts) => {
          rec.mocks.push({ url: request.url(), method: request.method(), postData: request.postData() });
          return target.fulfill(opts);
        };
      }
      const v = Reflect.get(target, prop);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

function wrapRouteMethod(owner, rec) {
  const original = owner.route.bind(owner);
  owner.route = (url, handler, options) => original(url, (route, request) => {
    rec.routed.add(request);
    return handler(guardRouteObject(route, request, rec), request);
  }, options);
}

// unroute('**/*') without a handler, or unrouteAll(), would remove the safety route itself.
function protectRoutes(owner) {
  const unroute = owner.unroute?.bind(owner);
  if (unroute) owner.unroute = (url, handler) => { if (!handler) throw new Error('safety: unroute() needs the handler you registered; removing every route would remove the safety route'); return unroute(url, handler); };
  owner.unrouteAll = () => { throw new Error('safety: unrouteAll() would remove the safety route'); };
  owner.routeFromHAR = () => { throw new Error('safety: routeFromHAR() is not allowed (it can replay writes)'); };
}

// context.request / page.request are APIRequestContexts outside the browser network stack: make them
// read-only like the http fixture.
/** Request options for an APIRequestContext call: the preview-bypass headers when `url` is on the preview host. */
export function withPreviewBypass(url, o = {}) {
  if (typeof url !== 'string' && !(url instanceof URL)) return o;
  const headers = outgoingHeaders(String(url), o?.headers ?? {});
  return headers ? { ...o, headers } : o;
}

function readOnlyProxy(original) {
  const deny = (m) => () => { throw new Error(`safety: ${m} through an APIRequestContext is not allowed`); };
  return new Proxy(original, {
    get(target, prop) {
      if (prop === '__guarded') return true;
      if (['post', 'put', 'patch', 'delete'].includes(prop)) return deny(String(prop).toUpperCase());
      if (prop === 'get' || prop === 'head') return async (url, o) => readFollowing((u, x) => target[prop](u, x), url, o);
      if (prop === 'fetch') {
        return async (url, o = {}) => {
          const fromRequest = typeof url === 'object' && url && typeof url.method === 'function' ? url.method() : null;
          const m = (o.method || fromRequest || 'GET').toUpperCase();
          if (m !== 'GET' && m !== 'HEAD') return deny(m)();
          if (typeof url === 'object' && url && typeof url.url === 'function') { refuseProduction(url.url()); return target.fetch(url, withPreviewBypass(url, o)); }
          return readFollowing((u, x) => target.fetch(u, x), url, o);
        };
      }
      const v = Reflect.get(target, prop);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

function guardApiRequest(owner) {
  try {
    const original = owner.request;
    if (!original || original.__guarded) return;
    const g = readOnlyProxy(original);
    Object.defineProperty(owner, 'request', { configurable: true, get: () => g });
  } catch { /* not redefinable: scripts/lint-tests.mjs forbids its use instead */ }
}

/** On Chromium, a page's touchscreen.tap(x, y) sends a touch of radius 0, so the tap lands where the guard aims it.
 *  Playwright sends no radius, Chrome then takes CDP's default of 1, and Chrome's touch adjustment can move such a tap
 *  onto a neighbouring control: on the Spectrum worker's build (4571, 2026-11-19, its scripts/radius.mjs), a tap at
 *  (87,485) on /spectrum at 1024x768 reached the Healthy Longevity logo with radius 1 and the HackAging.ai logo it
 *  was aimed at with radius 0. The guards judge the site's own hit areas, not the browser's guess. WebKit is untouched
 *  (no CDP). */
function pinTapRadius(page) {
  const ctx = page.context();
  // IDLIFE_TAP_RADIUS=default (by hand only, for a control) leaves Playwright's own tap in place.
  if (process.env.IDLIFE_TAP_RADIUS === 'default' || ctx.browser()?.browserType().name() !== 'chromium' || page.touchscreen.__radius0) return;
  let session = null;
  page.touchscreen.tap = async (x, y) => {
    session ??= await ctx.newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, radiusX: 0, radiusY: 0 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  page.touchscreen.__radius0 = true;
}

export async function installSafety(context, rec, { noCache = false, bypass = {}, media = 'stub', longAudio = false } = {}) {
  rec.noCache = noCache;
  // longAudio: this context gets the long stub (silence as long as the real track) whatever IDLIFE_AUDIO_STUB says,
  // for a row that has to play past a time (DATA-12: 30 s before podcast_play).
  rec.longAudio = longAudio;
  // media 'real' (the control sweep, round i): audio and video GETs go to their host like any read, so a player is
  // pressed in the state a visitor has; every other rule stands. Default 'stub': a 4 s silent MP3.
  rec.media = media;
  // Which secret and host the bypass headers use. Default: VERCEL_AUTOMATION_BYPASS_SECRET and the suite's SITE host;
  // the safety self-test passes its own to prove the secret stays on the host it names.
  rec.bypass = bypass;
  // Every page is judged as a visitor sees it: navigator.webdriver hidden, so a site that skips
  // analytics or consent for automation cannot turn a consent target falsely green.
  await context.addInitScript(WEBDRIVER_MASK);
  // The one rule for what is never drawn (lib/hidden.mjs), for every reader of drawn boxes and text.
  await context.addInitScript(HIDDEN_INIT);
  // An iPad profile reports an iPad's 5 touch points, so the site takes it for iPadOS, not a Mac (lib/ipad.mjs).
  await context.addInitScript(IPAD_TOUCH_POINTS);
  // The error boundary, watched while the test runs, and errors a boundary caught told from uncaught ones (lib/crash.mjs).
  await context.exposeBinding('__idlifeCrashSignal', (_source, signal) => (signal && typeof signal === 'object' && 'caught' in signal ? noteCaught(signal.caught) : noteBoundary(signal))).catch(() => {});
  await context.addInitScript(CAUGHT_WATCH);
  await context.addInitScript(CRASH_WATCH, BOUNDARY_TEXT.source);
  // A tap is a point: every page's touchscreen.tap sends radius 0 (pinTapRadius below).
  context.on('page', pinTapRadius);
  for (const p of context.pages()) pinTapRadius(p);
  // Oldest registered route = consulted last; tests' own routes fall back to this one.
  await context.route('**/*', async (route, request) => {
    rec.routed.add(request);
    const url = request.url();
    const method = request.method();
    const c = classify(url, method, request.resourceType(), SITE_HOST);
    // media { real: [RegExp, ...] } (the clips rows, 2026-11-20): only a media read whose address matches one goes to its
    // host; every other media request still gets the silent stub. A listed CDN picture is read the same way instead of
    // its 16:9 placeholder (the content header row, 2026-11-20: his episode logo has no box of its own, so its height
    // is the picture's, 96 px for the real square one and 54 px for the placeholder).
    const listed = Array.isArray(rec.media?.real) && rec.media.real.some((re) => re.test(url));
    const realMedia = rec.media === 'real' || listed;
    const v = method === 'GET' && ((c.action === 'audio' && realMedia) || (c.action === 'placeholder' && listed)) ? { action: 'allow', reason: c.action === 'audio' ? 'media read (media: real)' : 'listed CDN picture read (media: real)' } : c;
    const entry = { url, method, type: request.resourceType(), action: v.action };
    rec.all.push(entry);
    switch (v.action) {
      case 'beacon':
        rec.beacons.push({ url, method, postData: request.postData() ?? '', t: Date.now() });
        // Answered locally with a 204 like the real collector, so the tag neither retries on another
        // host nor records a failure. Nothing leaves the machine.
        return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': request.headers().origin ?? '*', 'access-control-allow-credentials': 'true' }, body: '' });
      case 'write':
        rec.writesBlocked.push({ url, method, reason: v.reason });
        return route.abort('blockedbyclient');
      case 'blocked-host':
        rec.hostsBlocked += 1;
        if (/^production host/.test(v.reason)) rec.productionBlocked += 1;
        rec.writesBlocked.push({ url, method, reason: v.reason });
        return route.abort('blockedbyclient');
      case 'external-page': {
        const h = new URL(url).host;
        rec.externalPages[h] = (rec.externalPages[h] ?? 0) + 1;
        return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: EXTERNAL_PAGE_HTML, headers: { 'cache-control': 'no-store' } });
      }
      case 'placeholder':
        rec.placeholders += 1;
        // Of the real picture's intrinsic size (lib/image-size.mjs), so an <img> without a box of its own lays out as
        // the visitor's does; PLACEHOLDER_SVG (800x450) when the size cannot be read.
        return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: placeholderSvg(await intrinsicSize(url)), headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' } });
      case 'audio':
        rec.audioAborted += 1; // "stubbed": the page gets a 4 KB silent MP3 instead of the real file
        // IDLIFE_AUDIO_STUB=long: silence as long as the real track, with Range support (lib/audio-stub.mjs).
        if (LONG_STUB || rec.longAudio) { const r = await longStubResponse(url, request.headers().range); return route.fulfill(r); }
        return route.fulfill({ status: 200, contentType: 'audio/mpeg', body: SILENT_MP3, headers: { 'access-control-allow-origin': '*', 'accept-ranges': 'none', 'cache-control': 'no-store' } });
      default: {
        // What reaches another host than the site's (the build's own resource hosts, fonts, a third party's script):
        // counted by host in the stats, so a run says what reached whom.
        try { const h = new URL(url).host; if (h !== SITE_HOST) rec.externalHosts[h] = (rec.externalHosts[h] ?? 0) + 1; } catch { /* not a URL */ }
        const headers = outgoingHeaders(url, request.headers(), rec.bypass);
        // Real media is never answered from the response cache (2026-11-20): the cache fetches a whole file and fulfils it,
        // so a track the browser asked for without a Range header came over as one intercepted body that CDP counts as
        // 0 transferred bytes, and the harness downloaded the full file a visitor's browser streams.
        if (!rec.noCache && cacheable(request) && c.action !== 'audio') {
          try {
            const { bytes, hit } = await serveCached(route, request, headers ? { headers } : {});
            rec.netBytes += bytes;
            if (hit) rec.cacheHits += 1;
          } catch (e) {
            rec.fetchFailures += 1;
            await route.abort('failed').catch(() => {});
          }
          return undefined;
        }
        return headers ? route.continue({ headers }) : route.continue();
      }
    }
  });
  // WebSockets: none are expected; close any so nothing can write through one.
  if (typeof context.routeWebSocket === 'function') {
    await context.routeWebSocket(/.*/, (ws) => { rec.writesBlocked.push({ url: ws.url(), method: 'WS', reason: 'websocket' }); ws.close(); });
  }
  wrapRouteMethod(context, rec);
  protectRoutes(context);
  guardApiRequest(context);
  const watchPage = (page) => {
    // An uncaught page error is a crash, whatever the test is about (lib/crash.mjs).
    page.on('pageerror', (e) => notePageError(page, e));
    wrapRouteMethod(page, rec);
    protectRoutes(page);
    guardApiRequest(page);
    page.on('request', (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) rec.pageLoads += 1;
    });
  };
  context.pages().forEach(watchPage);
  context.on('page', watchPage);
  context.on('request', (request) => { rec.seen ??= []; rec.seen.push(request); });
  // A Vercel bot/rate-limit challenge instead of the page would make tests fail for the wrong reason.
  context.on('response', (response) => {
    let host = '';
    try { host = new URL(response.url()).host; } catch { return; }
    if (!/(^|\.)id\.life$/.test(host) && host !== new URL(SITE).host) return; // site, CDN and API hosts
    const h = response.headers();
    if (h['x-vercel-mitigated'] || response.status() === 429 || (response.status() === 403 && /vercel/i.test(h.server ?? ''))) {
      rec.challenged.push({ url: response.url(), status: response.status(), mitigated: h['x-vercel-mitigated'] ?? '' });
    }
  });
  context.on('requestfinished', async (request) => {
    // Bytes of requests that went to the network through route.continue() (documents, RSC).
    if (request.method() !== 'GET') return;
    if (!request.isNavigationRequest() && cacheable(request)) return;
    try { const s = await request.sizes(); rec.netBytes += s.responseBodySize + s.responseHeadersSize; } catch { /* page closed */ }
  });
}

function auditLeaks(rec) {
  for (const request of rec.seen ?? []) {
    if (rec.routed.has(request)) continue;
    const url = request.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) continue;
    const method = request.method();
    const v = classify(url, method, request.resourceType());
    // A redirect's follow-up to the live site never meets the route (Playwright); Chrome's resolver rule
    // (lib/production.mjs RESOLVER_RULES) stops it, which shows as a name-resolution failure. Anything else is a leak.
    if (/^production host/.test(v.reason) && /NAME_NOT_RESOLVED/.test(request.failure()?.errorText ?? '')) { rec.productionBlocked += 1; rec.productionByResolver = (rec.productionByResolver ?? 0) + 1; continue; }
    if (v.action === 'write' || v.action === 'beacon' || v.action === 'blocked-host' || isBeacon(url)) {
      rec.leaks.push({ url, method, reason: v.reason });
    }
  }
}

function writeStats(workerIndex, name, project, repeat, rec, headRequests = 0) {
  const line = {
    test: name, project, repeat,
    pageLoads: rec.pageLoads, netBytes: rec.netBytes, cacheHits: rec.cacheHits, requests: rec.all.length,
    beaconsBlocked: rec.beacons.length, writesBlocked: rec.writesBlocked.length, hostsBlocked: rec.hostsBlocked,
    productionBlocked: rec.productionBlocked,
    placeholders: rec.placeholders, audioAborted: rec.audioAborted, mocks: rec.mocks.length, leaks: rec.leaks.length,
    fetchFailures: rec.fetchFailures, headRequests,
    writeUrls: rec.writesBlocked.slice(0, 3).map((w) => `${w.method} ${w.url.slice(0, 120)}`),
    challenged: rec.challenged.length,
    externalPages: rec.externalPages, externalHosts: rec.externalHosts,
  };
  appendFileSync(statsFile(workerIndex), `${JSON.stringify(line)}\n`);
}

const CONTEXT_KEYS = ['viewport', 'deviceScaleFactor', 'isMobile', 'hasTouch', 'userAgent', 'locale', 'timezoneId', 'serviceWorkers', 'reducedMotion', 'javaScriptEnabled'];

/**
 * A guarded context outside the test-scoped fixture (worker-scoped visits, resize tests). Same
 * safety route, same leak audit; call the returned close() to audit, record stats and close.
 */
export async function guardedContext(browser, use, workerIndex, name, extra = {}, { noCache = false, bypass = {}, media = 'stub', longAudio = false } = {}) {
  const opts = Object.fromEntries(CONTEXT_KEYS.filter((k) => use[k] !== undefined).map((k) => [k, use[k]]));
  const context = await browser.newContext({ ...opts, ...extra });
  context.setDefaultNavigationTimeout(use.navigationTimeout ?? 60_000);
  context.setDefaultTimeout(use.actionTimeout ?? 15_000);
  const rec = newRecorder();
  context.__safety = rec;
  await installSafety(context, rec, { noCache, bypass, media, longAudio });
  const h0 = headStats.requests;
  return {
    context, rec,
    async close() {
      await checkBoundary(context.pages());
      auditLeaks(rec);
      writeStats(workerIndex, name, use.__projectName ?? '', 0, rec, headStats.requests - h0);
      await context.close();
      if (rec.challenged.length) throw new Error(`environment: challenge or rate limit during ${name} (${JSON.stringify(rec.challenged[0])}); not a site defect`);
      if (rec.leaks.length) throw new Error(`safety leak in ${name}: ${JSON.stringify(rec.leaks.slice(0, 5))}`);
    },
  };
}

export const test = base.extend({
  // THE PAGE CRASHED (lib/crash.mjs): fails every browser test, target or guard, when a page threw an uncaught error or
  // ended on the error boundary during it. Set up first and torn down last, after the contexts were checked.
  // An error a boundary caught (a model that failed to load and was removed while the page went on) is printed as a
  // note, never a failure; an error screen is a crash whatever React calls the error (the lead, 2026-11-17).
  crashGuard: [async ({}, use) => {
    resetCrash();
    await use(undefined);
    const note = caughtNote();
    if (note) console.log(note);
    const m = crashMessage();
    if (m) throw new Error(m);
  }, { auto: true }],
  // CI profile (IDLIFE_PROFILE=ci, a runner without a GPU): tests tagged @timing (settle times, frame rates, wall-clock
  // bars) skip unless IDLIFE_TIMING=1, which the advisory CI job sets, until their flake rate on the runner is known.
  // Tests tagged @gpu skip there always: they need hardware WebGL to reach their outcome (lib/site.mjs GPU_SKIP).
  timingGate: [async ({}, use, testInfo) => {
    if (CI_PROFILE && testInfo.tags.includes('@gpu')) testInfo.skip(true, GPU_SKIP);
    if (CI_PROFILE && !TIMING_ENABLED && testInfo.tags.includes('@timing')) testInfo.skip(true, TIMING_SKIP);
    await use(undefined);
  }, { auto: true }],
  // Worker teardown: close the worker's Chrome without waiting minutes for its crash handler to release
  // stderr (lib/browser-exit.mjs; before this, every worker stop could stall up to the runner's 300 s kill).
  // Torn down before the built-in browser fixture, whose own close() then returns at once.
  browserExit: [async ({ browser }, use) => {
    await use(undefined);
    if (browser.browserType().name() === 'chromium') await closeBrowserPromptly(browser, { log: (m) => console.log(m) });
  }, { scope: 'worker', auto: true, timeout: 90_000 }],
  // Override the built-in context so every page of every browser test is guarded.
  context: async ({ context }, use, testInfo) => {
    const rec = newRecorder();
    context.__safety = rec;
    await installSafety(context, rec);
    const h0 = headStats.requests;
    await use(context);
    await checkBoundary(context.pages());
    auditLeaks(rec);
    writeStats(testInfo.workerIndex, testInfo.titlePath.slice(1).join(' > '), testInfo.project.name, testInfo.repeatEachIndex, rec, headStats.requests - h0);
    if (rec.challenged.length) throw new Error(`environment: the server answered a navigation with a challenge or rate limit (${JSON.stringify(rec.challenged[0])}); this is not a site defect, rerun later`);
    if (rec.leaks.length) throw new Error(`safety leak: ${rec.leaks.length} write/beacon request(s) bypassed the safety route: ${JSON.stringify(rec.leaks.slice(0, 5))}`);
  },
  // One cold first visit per worker, device and path, shared by the loading tests (saves page loads).
  // The visit is a true first visit: empty storage, the subscribe popup allowed to appear.
  // Memoised on disk per run, project, path and repeat index (lib/runmemo.mjs), because Playwright
  // restarts the worker after every failing target.
  visit: async ({ browser }, use, testInfo) => {
    await use((path) => runMemo(`visit|${testInfo.project.name}|${path}|r${testInfo.repeatEachIndex}`, () => firstVisit(browser, testInfo, path)));
  },
  // The same visit with the response cache OFF (every asset from the network, cdn images and audio still
  // stubbed): for timing targets, so a warm disk cache cannot make them pass.
  visitCold: async ({ browser }, use, testInfo) => {
    await use((path) => runMemo(`visitCold|${testInfo.project.name}|${path}|r${testInfo.repeatEachIndex}`, () => firstVisit(browser, testInfo, path, { noCache: true })));
  },
  // Browser tests get the same read-only request fixture as the http project.
  request: async ({ request }, use) => { await use(readOnlyProxy(request)); },
  // The recorder, for tests that assert on beacons, blocked writes or mocks.
  safety: [async ({ context }, use) => { await use(context.__safety); }, { auto: true }],
  // Default: suppress the auto subscribe popup. Tests that study the popup set { popup: true } via test.use.
  popup: [false, { option: true }],
  // reducedMotion is not a fixture option of Playwright 1.61's test (only a context option), so
  // test.use({ reducedMotion: 'reduce' }) used to be accepted and ignored: a probe read matchMedia false on the site.
  // This option makes it real; the page fixture applies it with emulateMedia before the test's first navigation.
  reducedMotion: [undefined, { option: true }],
  page: async ({ page, popup, reducedMotion }, use) => {
    if (!popup) await page.addInitScript(([k]) => { try { localStorage.setItem(k, 'true'); } catch {} }, [POPUP_KEY]);
    if (reducedMotion === 'reduce') await page.emulateMedia({ reducedMotion: 'reduce' });
    await use(page);
  },
});

/**
 * The bytes each address transferred to this page, from CDP: per request, Network.loadingFinished's encodedDataLength
 * (the whole response as it came over the wire, headers included), or for a request that never finished (a media
 * stream cut off, a failed load) the sum of its dataReceived encodedDataLength. read() gives { url: bytes } (summed over
 * every request to that address) and the response's content-encoding per address.
 */
export async function countTransferred(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  const reqs = new Map();
  cdp.on('Network.requestWillBeSent', (e) => { reqs.set(e.requestId, { url: e.request.url, got: 0, done: null, enc: '' }); });
  cdp.on('Network.responseReceived', (e) => { const r = reqs.get(e.requestId); if (r) r.enc = (e.response.headers?.['content-encoding'] ?? e.response.headers?.['Content-Encoding'] ?? ''); });
  cdp.on('Network.dataReceived', (e) => { const r = reqs.get(e.requestId); if (r) r.got += e.encodedDataLength; });
  cdp.on('Network.loadingFinished', (e) => { const r = reqs.get(e.requestId); if (r) r.done = e.encodedDataLength; });
  return {
    read: () => {
      const bytes = {}; const enc = {};
      for (const r of reqs.values()) { bytes[r.url] = (bytes[r.url] ?? 0) + (r.done ?? r.got); if (r.enc) enc[r.url] = r.enc; }
      return { bytes, enc };
    },
  };
}

// A first-time visitor's visit (2026-11-20, the audio worker through the lead): the page is opened and read through
// CDP with userGesture false (openExperienceNoGesture, rawEval), because page.evaluate gives the page user activation,
// and under 5a ("starts on the first click anywhere") the first activation starts the music. The plain visit plays real
// audio (media 'real'), so a refused try at load fetches what a visitor's browser fetches, and the bytes each address
// actually transferred are counted from CDP (Network.loadingFinished's encodedDataLength, or the sum of dataReceived
// for a stream that is cut off), never the full size of a file a request touched. Before this the audio was a 4 s
// silent stub, the read activated the page, each stub ended and the playlist walked three tracks: 14.9 MB counted by
// their full file sizes for 0 bytes a visitor's browser asks for. visitCold keeps the stub (timing reads).
async function firstVisit(browser, workerInfo, path, { noCache = false } = {}) {
  const g = await guardedContext(browser, { ...workerInfo.project.use, __projectName: workerInfo.project.name }, workerInfo.workerIndex, `visit${noCache ? '-cold' : ''} ${path}`, {}, { noCache, media: noCache ? 'stub' : 'real' });
  const page = await g.context.newPage();
  const transferred = await countTransferred(page);
  await page.addInitScript(LCP_INIT);
  const errors = []; const failed = []; const bad = []; const consoleErrors = []; const consoleWarnings = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); else if (m.type() === 'warning') consoleWarnings.push(m.text().slice(0, 200)); });
  // A media element that cancels its own ranged read once it has what it needs (preload, a track's next range) shows as
  // net::ERR_ABORTED: with real audio (2026-11-20) that is a visitor's browser doing its job, not a failed resource.
  page.on('requestfailed', (r) => { const err = r.failure()?.errorText ?? ''; if (/BLOCKED_BY_CLIENT/.test(err)) return; if (r.resourceType() === 'media' && /ERR_ABORTED/.test(err)) return; failed.push({ url: r.url(), err, type: r.resourceType() }); });
  page.on('response', (r) => { if (r.status() >= 400) bad.push({ url: r.url(), status: r.status(), type: r.request().resourceType() }); });
  // The raw server HTML of the main document, to tell whether the largest paint was server-rendered.
  let rawHtml = '';
  page.on('response', async (r) => { if (r.request().isNavigationRequest() && r.request().frame() === page.mainFrame() && !rawHtml) { try { rawHtml = await r.text(); } catch { /* redirect */ } } });
  const t0 = Date.now();
  let ready = true; let readyError = '';
  try {
    if (EXPERIENCE.some((r) => r.path === path)) await openExperienceNoGesture(page, path);
    else await page.goto(`${SITE}${path}`, { waitUntil: 'load', timeout: 60_000 });
  } catch (e) { ready = false; readyError = String(e.message).slice(0, 200); }
  const readyMs = Date.now() - t0;
  await waitNetworkQuiet(g.rec, { quietMs: 3000, maxMs: 25_000 });
  const cookies = await g.context.cookies();
  const dom = await rawEval(page, () => ({
    canvases: [...document.querySelectorAll('canvas')].map((c) => ({ w: c.width, h: c.height })),
    fontPreloads: [...document.querySelectorAll('link[rel="preload"][as="font"]')].map((l) => l.href),
    title: document.title,
    path: location.pathname,
  })).catch(() => ({ canvases: [], fontPreloads: [], title: '', path: '' }));
  const lcp = await rawEval(page, LCP_READ).catch(() => null);
  if (lcp) {
    // Server-rendered = its text (or image URL) is in the raw HTML, visible or not is judged elsewhere.
    const flat = rawHtml.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
    const needle = (lcp.url || lcp.text || '').replace(/\s+/g, ' ').trim();
    lcp.inServerHtml = needle.length > 3 && (flat.includes(needle) || (lcp.url && rawHtml.includes(lcp.url)));
  }
  const result = { path, project: workerInfo.project.name, ready, readyError, readyMs, requests: g.rec.all.slice(), beacons: g.rec.beacons.slice(), cookies, errors, consoleErrors, consoleWarnings, failed, bad, lcp, transferred: transferred.read(), media: noCache ? 'stub' : 'real', ...dom };
  await page.close();
  await g.close();
  // A visit that never loaded must not reach the tests: every "no X was requested" target would pass on an
  // empty page (observed 2026-11-15 while the UAT server restarted: "0.08 MB over 1 URLs", "0 KB of script").
  // Throwing here also keeps the failure out of the run memo, so the next test retries the visit.
  if (!ready) throw new Error(`environment: the first visit to ${path} did not load (${readyError})`);
  return result;
}

// ---- http project: a request fixture that can only read ----
const READ_METHODS = new Set(['GET', 'HEAD']);
function guardedRequest(ctx, counters) {
  const deny = (m) => { throw new Error(`safety: http tests may only GET or HEAD (attempted ${m})`); };
  const count = async (p) => {
    const r = await p;
    counters.requests += 1;
    try { counters.bytes += (await r.body()).length; } catch { /* HEAD or no body */ }
    return r;
  };
  return {
    get: async (url, o) => count(readFollowing((u, x) => ctx.get(u, x), url, o)),
    head: async (url, o) => count(readFollowing((u, x) => ctx.head(u, x), url, o)),
    fetch: async (url, o = {}) => {
      const fromRequest = typeof url === 'object' && url && typeof url.method === 'function' ? url.method() : null;
      const m = (o.method || fromRequest || 'GET').toUpperCase();
      if (!READ_METHODS.has(m)) deny(m);
      if (typeof url === 'object' && url && typeof url.url === 'function') { refuseProduction(url.url()); return count(ctx.fetch(url, withPreviewBypass(url, o))); }
      return count(readFollowing((u, x) => ctx.fetch(u, x), url, o));
    },
    post: () => deny('POST'), put: () => deny('PUT'), patch: () => deny('PATCH'), delete: () => deny('DELETE'),
    storageState: (...a) => ctx.storageState(...a),
  };
}

export const httpTest = base.extend({
  request: async ({ request }, use, testInfo) => {
    const counters = { requests: 0, bytes: 0 };
    await use(guardedRequest(request, counters));
    appendFileSync(statsFile(testInfo.workerIndex), `${JSON.stringify({ test: testInfo.titlePath.slice(1).join(' > '), project: testInfo.project.name, repeat: testInfo.repeatEachIndex, httpRequests: counters.requests, netBytes: counters.bytes })}\n`);
  },
});

export { expect };
