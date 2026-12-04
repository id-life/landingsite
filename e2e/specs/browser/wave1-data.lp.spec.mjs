// Wave-1 analytics, consent and real-user-monitoring targets (laptop and phone). They need an analytics build
// (ANALYTICS_BUILD: production, or a build made by scripts/analytics-build.sh run with IDLIFE_ANALYTICS_BUILD=1)
// and skip elsewhere with ANALYTICS_SKIP. Beacons are answered locally and recorded by the safety fixture, never
// sent; navigator.webdriver is masked on every page. Each test encodes an acceptance line of the item in its
// plan() annotation and judges the wire (what the page sends), not helper names.
//
// Hooks these tests rely on (STATUS.md lists them for the workers):
//   - the consent control is a visible button named Accept / Agree / Allow (or 同意 / 接受), Reject likewise;
//   - non-production builds honour a region override cookie idl_region=<ISO country> (DATA-01);
//   - navigator.globalPrivacyControl is read at runtime (the tests set it with an init script).
import { everyVisitorOnly, regionalOnly } from '../../lib/analytics-mode.mjs';
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runMemo } from '../../lib/runmemo.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { expectSectionInView, navItems, openExperience, openSubscribePopup, tapNext, tapStart, waitExperienceReady, waitNetworkQuiet, waitScrollIdle, wheelFlick, measureScroll } from '../../lib/experience.mjs';
import { gaEvents, pathOf, settleGa } from '../../lib/ga.mjs';
import { waitStable } from '../../lib/phone.mjs';
import { linkRel } from '../../lib/html.mjs';
import { getPage } from '../../lib/http-cache.mjs';
import { DATALAYER_SPY, NO_WEBGL } from '../../lib/spies.mjs';
import { ANALYTICS_BUILD, ANALYTICS_SKIP, POPUP_KEY, SITE, SITE_REPO } from '../../lib/site.mjs';
import { ACCEPT, REJECT, acceptIfAsked } from '../../lib/consent.mjs';

const needAnalytics = () => test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
const laptopOnly = (info, why = 'one device is enough: shared code') => test.skip(info.project.name !== 'laptop', why);
const GOOGLE = /googletagmanager\.com|google-analytics\.com|analytics\.google\.com|doubleclick\.net/;
const TRACKERS = /googletagmanager\.com|google-analytics\.com|analytics\.google\.com|doubleclick\.net|clarity\.ms|bing\.com/;
const host = (u) => { try { return new URL(u).host; } catch { return ''; } };
const dlEvents = (page) => page.evaluate(() => (window.__dl || []).filter((d) => Array.isArray(d.item) && d.item[0] === 'event').map((d) => ({ name: d.item[1], params: d.item[2] ?? {}, t: d.t, path: d.path })));
const consentButton = (page, re) => page.getByRole('button', { name: re }).filter({ visible: true }).first();
/** History length at document start, and every navigation timing the tests need. */
const HISTORY_MARK = () => { window.__h0 = history.length; };
const regionCookie = (context, cc) => context.addCookies([{ name: 'idl_region', value: cc, url: SITE }]);
const GPC_ON = () => { try { Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { configurable: true, get: () => true }); } catch { /* defined */ } };
/** Lets a test flip document.visibilityState (web-vitals and summary events report on "hidden"). */
const VISIBILITY_CONTROL = () => {
  window.__hidden = false;
  Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get() { return window.__hidden ? 'hidden' : 'visible'; } });
  Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get() { return window.__hidden; } });
};
const hide = (page) => page.evaluate(() => { window.__hidden = true; document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); });

test.describe('wave 1 analytics (analytics build)', () => {
  test.beforeEach(async ({ page }) => { await page.addInitScript(DATALAYER_SPY); });

  // ---------------- DATA-08: one Google tag, booted late, landing URL kept ----------------
  test('[DATA] a cold load fetches no gtm.js, exactly one gtag/js, and the HTML preloads no Google script', { tag: '@target', annotation: [...finding('DATA-08: the empty GTM container and gtag both load and are preloaded at high priority on every page'), ...plan('DATA-08')] }, async ({ page, safety, request }) => {
    needAnalytics();
    await openExperience(page, '/');
    await acceptIfAsked(page);
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 20_000 });
    const gtm = safety.all.filter((r) => /googletagmanager\.com\/gtm\.js/.test(r.url)).length;
    const gtag = safety.all.filter((r) => /googletagmanager\.com\/gtag\/js/.test(r.url)).length;
    const preloads = linkRel((await getPage(request, '/')).html, 'preload').filter((l) => /googletagmanager/.test(l.href ?? '')).length;
    expect({ gtm, gtag, preloads }, measured(`gtm.js ${gtm}, gtag/js ${gtag}, Google preloads in the HTML ${preloads}`, 'gtm.js 0, gtag/js exactly 1, preloads 0')).toEqual({ gtm: 0, gtag: 1, preloads: 0 });
  });

  test('[DATA] no Google, Clarity or Bing request before the load event or in the first 2 s', { tag: '@target', annotation: [...finding('DATA-08: gtm.js and gtag/js start 48 ms into the load at High priority, competing with the hero'), ...plan('DATA-08')] }, async ({ page }) => {
    needAnalytics();
    const early = [];
    let t0 = 0;
    page.on('request', (r) => { if (!t0) return; if (TRACKERS.test(host(r.url()))) early.push({ host: host(r.url()), t: Date.now() - t0 }); });
    t0 = Date.now();
    await page.goto(`${SITE}/`, { waitUntil: 'load' });
    const loadMs = Date.now() - t0;
    await page.waitForTimeout(Math.max(0, 2000 - loadMs));
    const bar = Math.max(loadMs, 2000);
    const before = early.filter((e) => e.t <= bar);
    expect(before.length, measured(`${before.length} tracker requests within ${bar} ms (load at ${loadMs} ms): ${before.slice(0, 3).map((e) => `${e.host}@${e.t}ms`).join(', ')}`, '0 before the load event and the first 2 s')).toBe(0);
  });

  test('[DATA] a campaign deep link: the first page_view carries the full landing URL, then utm_* leave the address bar without a history entry', { tag: '@target', annotation: [...finding('DATA-08: a deferred tag reported the wrong landing page; the campaign query stays in shared links'), ...plan('DATA-08')] }, async ({ page, safety }) => {
    needAnalytics();
    await page.addInitScript(HISTORY_MARK);
    await openExperience(page, '/portfolio?utm_source=t&utm_medium=e');
    await acceptIfAsked(page);
    await expect.poll(() => gaEvents(safety.beacons).some((e) => e.en === 'page_view'), { timeout: 20_000 }).toBe(true).catch(() => {});
    await waitNetworkQuiet(safety, { quietMs: 2500, maxMs: 15_000 });
    const first = gaEvents(safety.beacons).find((e) => e.en === 'page_view');
    const s = await page.evaluate(() => ({ search: location.search, grew: history.length - (window.__h0 ?? history.length) }));
    const r = { firstHasUtm: Boolean(first && /utm_source=t/.test(first.dl) && /utm_medium=e/.test(first.dl)), utmLeft: /utm_/.test(s.search), historyGrew: s.grew };
    expect(r, measured(`first page_view dl ${first?.dl ?? 'none'}; location.search "${s.search}"; history +${s.grew}`, 'first page_view has both utm params; afterwards no utm_* in location.search; history unchanged')).toEqual({ firstHasUtm: true, utmLeft: false, historyGrew: 0 });
  });

  test('[DATA] the GA4 tag loads, after an accept where consent is asked', { tag: '@guard', annotation: [...finding('DATA-08, DATA-01: measurement must survive the tag rework and the consent layer (rewritten from the GA4-and-GTM guard, which contradicted DATA-08)'), ...plan('DATA-08')] }, async ({ page, safety }) => {
    needAnalytics();
    await openExperience(page, '/');
    await acceptIfAsked(page);
    await expect.poll(() => safety.all.filter((r) => /googletagmanager\.com\/gtag\/js/.test(r.url)).length, { timeout: 25_000, message: 'gtag/js must load' }).toBeGreaterThanOrEqual(1);
    await expect.poll(() => gaEvents(safety.beacons).filter((e) => e.en === 'page_view').length, { timeout: 25_000, message: 'a page_view must be sent' }).toBeGreaterThanOrEqual(1);
  });

  // ---------------- DATA-11 / DATA-09: event budget ----------------
  test('[DATA] an idle cold load sends at most 5 GA4 events, at most one page_view, and no visit_id', { tag: '@target', annotation: [...finding('DATA-11, DATA-09: 15 to 18 events before any input; visit_id user property on every hit'), ...plan('DATA-11', 'DATA-09')] }, async ({ page, safety }) => {
    needAnalytics();
    await openExperience(page, '/');
    await acceptIfAsked(page);
    await waitNetworkQuiet(safety, { quietMs: 4000, maxMs: 25_000 });
    const ev = gaEvents(safety.beacons);
    const views = ev.filter((e) => e.en === 'page_view').length;
    const visitId = safety.beacons.filter((b) => /visit_id/.test(`${b.url}\n${b.postData}`)).length + (await page.evaluate(() => JSON.stringify(window.__dl || []).includes('visit_id')) ? 1 : 0);
    const names = ev.map((e) => e.en);
    expect({ fewEvents: ev.length <= 5, views: views <= 1, visitId }, measured(`${ev.length} GA4 events (${names.slice(0, 8).join(', ')}), ${views} page_view, visit_id in ${visitId} places`, '<= 5 events, <= 1 page_view, no visit_id')).toEqual({ fewEvents: true, views: true, visitId: 0 });
  });

  test('[DATA] a cold visit contacts no ad or session-recording host (doubleclick, ga-audiences, clarity.ms, bing.com)', { tag: '@target', annotation: [...finding('DATA-09: budgets must fail on ad and recording hosts (Clarity cookie sync to c.bing.com at 1.5 s)'), ...plan('DATA-09')] }, async ({ page, safety }) => {
    needAnalytics();
    await openExperience(page, '/');
    await acceptIfAsked(page);
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 20_000 });
    const bad = [...new Set(safety.all.map((r) => r.url).filter((u) => /doubleclick\.net|\/ads\/ga-audiences|clarity\.ms|bing\.com/.test(u)).map(host))];
    expect(bad, measured(bad.join(', ') || 'none', 'none, even after Accept')).toEqual([]);
  });

  // ---------------- DATA-05: one page view per section ----------------
  test('[DATA] a deep link to /portfolio?utm_source=t sends exactly one page_view, with that URL, and nothing naming vision_page', { tag: '@target', annotation: [...finding('DATA-05: a phantom vision_page on every deep link; a second page_view without the UTM'), ...plan('DATA-05')] }, async ({ page, safety }) => {
    needAnalytics();
    await openExperience(page, '/portfolio?utm_source=t');
    await acceptIfAsked(page);
    // "Exactly one" needs a full GA4 batch window after the first hit: a second page_view would leave ~5 s later.
    const views = (await settleGa(safety, { until: (ev) => ev.some((e) => e.en === 'page_view') })).filter((e) => e.en === 'page_view').map((e) => e.dl);
    const vision = (await page.evaluate(() => JSON.stringify(window.__dl || []))).includes('vision_page') || safety.beacons.some((b) => /vision_page/.test(`${b.url}\n${b.postData}`));
    const ok = views.length === 1 && /\/portfolio\?utm_source=t/.test(views[0] ?? '') && !vision;
    expect(ok, measured(`${views.length} page_view (${views.map(pathOf).join(', ')}; first ${views[0] ?? 'none'}); vision_page ${vision ? 'sent' : 'absent'}`, 'exactly 1 page_view at /portfolio?utm_source=t, no vision_page')).toBe(true);
  });

  // Back and Forward between two sections are page views like any other (DATA-05: a page_view per section view):
  // exactly one each, at the restored location. Laptop through the nav, phone through START and the arrow. A guard:
  // green on the wave-0 analytics build (48e2b6c) and on 3be6cc3, so it protects behaviour that already holds.
  test('[DATA] Back and Forward between sections send exactly one page_view each, at the restored location', { tag: '@guard', annotation: [...finding('DATA-05: page views follow the URL; history moves must count once, not zero times or twice'), ...plan('DATA-05')] }, async ({ page, safety }, info) => {
    needAnalytics();
    test.setTimeout(150_000);
    await openExperience(page, '/');
    await acceptIfAsked(page);
    const pv = (ev) => ev.filter((e) => e.en === 'page_view').map((e) => pathOf(e.dl));
    await settleGa(safety, { until: (ev) => pv(ev).length >= 1 });
    const path = () => page.evaluate(() => location.pathname);
    if (info.project.name === 'phone') {
      await tapStart(page);
      await expect.poll(path, { timeout: 10_000 }).toBe('/portfolio').catch(() => {});
      // Portfolio has several pages on the phone: tap Next until the section changes.
      for (let i = 0; i < 6 && (await path()) === '/portfolio'; i += 1) { await waitStable(page, { quietMs: 800, maxMs: 6000 }); await tapNext(page); await page.waitForTimeout(1200); }
    } else {
      for (const re of [/^portfolio/i, /^insights/i]) { await navItems(page).filter({ hasText: re }).first().click(); await waitScrollIdle(page, { quietMs: 900 }); }
    }
    const from = await path();
    const walk = pv(await settleGa(safety, { until: (ev) => pv(ev).at(-1) === from }));
    const n0 = walk.length;
    await page.goBack({ waitUntil: 'commit' }).catch(() => {});
    await expect.poll(path, { timeout: 10_000 }).not.toBe(from).catch(() => {});
    const back = await path();
    const afterBack = pv(await settleGa(safety, { until: (ev) => pv(ev).length > n0, maxMs: 20_000 })).slice(n0);
    await page.goForward({ waitUntil: 'commit' }).catch(() => {});
    await expect.poll(path, { timeout: 10_000 }).toBe(from).catch(() => {});
    const fwd = await path();
    const afterFwd = pv(await settleGa(safety, { until: (ev) => pv(ev).length > n0 + afterBack.length, maxMs: 20_000 })).slice(n0 + afterBack.length);
    const r = { back: afterBack, forward: afterFwd };
    expect(r, measured(`walk [${walk.join(', ')}]; Back to ${back}: [${afterBack.join(', ')}]; Forward to ${fwd}: [${afterFwd.join(', ')}]`, `Back: [${back}], Forward: [${from}]`)).toEqual({ back: [back], forward: [from] });
  });

  test('[DATA] resizing 1440 -> 700 -> 1440 sends no extra page_view and no second load event', { tag: '@target', annotation: [...finding('DATA-05, DATA-06: the 768 px remount re-sends the load funnel and a vision_page view'), ...plan('DATA-05')] }, async ({ page, safety }, info) => {
    needAnalytics();
    laptopOnly(info, 'a window resize across the breakpoint is a desktop behaviour');
    await openExperience(page, '/insights');
    await acceptIfAsked(page);
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 20_000 });
    const count = async () => ({ views: gaEvents(safety.beacons).filter((e) => e.en === 'page_view').length, loads: (await dlEvents(page)).filter((e) => /^(page_load_|experience_ready)/.test(e.name)).length });
    const before = await count();
    await page.setViewportSize({ width: 700, height: 900 });
    await page.waitForTimeout(3000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(3000);
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 20_000 });
    const after = await count();
    expect({ views: after.views - before.views, loads: after.loads - before.loads }, measured(`after the resize: +${after.views - before.views} page_view, +${after.loads - before.loads} load events`, '+0 and +0')).toEqual({ views: 0, loads: 0 });
  });

  test('[DATA] reading an article to the end sends one read_depth 50 and one read_depth 90 with its item id', { tag: '@target', annotation: [...finding('DATA-05: turning enhanced-measurement Scrolls off removes the only read-depth signal on /news articles'), ...plan('DATA-05')] }, async ({ page, safety }) => {
    needAnalytics();
    await page.goto(`${SITE}/news/immortal-dragons-news-and-updates`, { waitUntil: 'load' });
    await acceptIfAsked(page);
    for (let f = 0.1; f <= 1.0001; f += 0.1) { await page.evaluate((x) => window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * x), f); await page.waitForTimeout(250); }
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 15_000 });
    const depth = [...(await dlEvents(page)).filter((e) => e.name === 'read_depth').map((e) => ({ d: Number(e.params.percent ?? e.params.depth ?? e.params.value), id: e.params.item_id })), ...gaEvents(safety.beacons).filter((e) => e.en === 'read_depth').map((e) => ({ d: Number(e.ep.percent ?? e.ep.depth ?? e.ep.value), id: e.ep.item_id }))];
    const uniq = [...new Map(depth.map((x) => [`${x.d}|${x.id}`, x])).values()];
    const r = { d50: uniq.filter((x) => x.d === 50).length, d90: uniq.filter((x) => x.d === 90).length, withId: uniq.every((x) => Boolean(x.id)) && uniq.length > 0 };
    expect(r, measured(`read_depth events ${JSON.stringify(uniq.slice(0, 4))}`, 'one at 50, one at 90, each with item_id')).toEqual({ d50: 1, d90: 1, withId: true });
  });

  // ---------------- DATA-06: the 3D experience measured ----------------
  test('[DATA] experience_ready is sent once per document with a numeric load_ms, and no page_load_* event', { tag: '@target', annotation: [...finding('DATA-06: page_load_end is a text label timed from the loader mount, re-sent after layout swaps'), ...plan('DATA-06')] }, async ({ page, safety }) => {
    needAnalytics();
    await openExperience(page, '/');
    await acceptIfAsked(page);
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 20_000 });
    const ev = await dlEvents(page);
    const ready = ev.filter((e) => e.name === 'experience_ready');
    const numeric = ready.filter((e) => typeof e.params.load_ms === 'number' && e.params.load_ms > 0).length;
    const legacy = ev.filter((e) => /^page_load_/.test(e.name)).length;
    expect({ ready: ready.length, numeric, legacy }, measured(`${ready.length} experience_ready (${ready.map((e) => JSON.stringify(e.params)).join('; ').slice(0, 120)}), ${legacy} page_load_* events`, 'exactly 1 with numeric load_ms, 0 page_load_*')).toEqual({ ready: 1, numeric: 1, legacy: 0 });
  });

  test('[DATA] a lost WebGL context is reported once as webgl_context_lost and once as webgl_context_restored', { tag: '@target', annotation: [...finding('DATA-06: a forced context loss produced no signal; no code listens for webglcontextlost'), ...plan('DATA-06')] }, async ({ page, safety }, info) => {
    needAnalytics();
    laptopOnly(info);
    await openExperience(page, '/');
    await acceptIfAsked(page);
    await waitNetworkQuiet(safety, { quietMs: 2500, maxMs: 15_000 });
    await page.evaluate(async () => {
      const exts = [...document.querySelectorAll('canvas')].map((c) => (c.getContext('webgl2') || c.getContext('webgl'))?.getExtension('WEBGL_lose_context')).filter(Boolean);
      exts.forEach((e) => e.loseContext());
      await new Promise((r) => setTimeout(r, 1500));
      exts.forEach((e) => e.restoreContext());
      await new Promise((r) => setTimeout(r, 2500));
    });
    await waitNetworkQuiet(safety, { quietMs: 2500, maxMs: 15_000 });
    const errs = (await dlEvents(page)).filter((e) => e.name === 'experience_error').map((e) => e.params.kind);
    const r = { lost: errs.filter((k) => k === 'webgl_context_lost').length, restored: errs.filter((k) => k === 'webgl_context_restored').length };
    expect(r, measured(`experience_error kinds: [${errs.join(', ')}]`, 'exactly one webgl_context_lost and one webgl_context_restored')).toEqual({ lost: 1, restored: 1 });
  });

  test('[DATA] without WebGL, GA4 gets experience_error webgl_unavailable and Sentry an exception tagged area=webgl', { tag: '@target', annotation: [...finding('DATA-06, ENG-02: with WebGL disabled the only Sentry request was a session envelope; nothing reached GA4'), ...plan('DATA-06')] }, async ({ page, safety }) => {
    needAnalytics();
    await page.addInitScript(NO_WEBGL);
    await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded' });
    await acceptIfAsked(page);
    let r = { ga: 0, sentry: 0 };
    try {
      await expect.poll(async () => {
        const ga = (await dlEvents(page)).filter((e) => e.name === 'experience_error' && e.params.kind === 'webgl_unavailable').length;
        const sentry = safety.beacons.filter((b) => /sentry\.io\/api\/\d+\/envelope|\/monitoring/.test(b.url) && /"type":"event"/.test(b.postData || '') && /area[^a-z]{1,6}webgl/i.test(b.postData || '')).length;
        r = { ga, sentry }; return ga >= 1 && sentry >= 1;
      }, { timeout: 20_000 }).toBe(true);
    } catch { /* measured below */ }
    expect({ ga: Math.min(r.ga, 1), sentry: Math.min(r.sentry, 1) }, measured(`within 20 s: ${r.ga} experience_error webgl_unavailable, ${r.sentry} Sentry exceptions tagged area=webgl`, 'one of each')).toEqual({ ga: 1, sentry: 1 });
  });

  // ---------------- DATA-03: business events ----------------
  test('[DATA] the Connect email link sends exactly one contact_intent {method: mailto, placement}', { tag: '@target', annotation: [...finding('DATA-03: the only contact signal is a copy button; the footer email is plain text'), ...plan('DATA-03')] }, async ({ page, safety }) => {
    needAnalytics();
    await openExperience(page, '/connect');
    await acceptIfAsked(page);
    await waitScrollIdle(page, { quietMs: 1500 });
    // The phone Connect panel shows its contact block behind a "Connect" chip.
    if (test.info().project.name === 'phone') {
      const chip = page.getByText(/^\s*connect\s*$/i).filter({ visible: true }).last();
      if (await chip.count()) { await chip.tap().catch(() => {}); await page.waitForTimeout(800); }
    }
    // The mailto link the visitor actually sees on Connect: on screen and on top at its centre (elementFromPoint).
    // Playwright's "visible" alone also matches the off-screen Portfolio chip's email, which rightly reports
    // placement "portfolio".
    const has = await page.evaluate(() => {
      const a = [...document.querySelectorAll('a[href^="mailto:"]')].find((x) => {
        const r = x.getBoundingClientRect();
        if (r.width < 4 || r.height < 4 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return false;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return Boolean(hit && (hit === x || x.contains(hit)));
      });
      if (a) a.setAttribute('data-audit-mailto', '1');
      return Boolean(a);
    });
    const mail = page.locator('[data-audit-mailto="1"]').first();
    // The site's handlers run on the click; the mail client is not opened (default prevented after them).
    if (has) await mail.evaluate((a) => { a.addEventListener('click', (e) => e.preventDefault(), { once: true }); a.click(); });
    await waitNetworkQuiet(safety, { quietMs: 2500, maxMs: 10_000 });
    const ev = (await dlEvents(page)).filter((e) => e.name === 'contact_intent');
    const ok = has && ev.length === 1 && ev[0].params.method === 'mailto' && Boolean(ev[0].params.placement);
    expect(ok, measured(has ? `${ev.length} contact_intent (${ev.map((e) => JSON.stringify(e.params)).join('; ')})` : 'no visible mailto link on Connect', 'one contact_intent with method mailto and a placement')).toBe(true);
  });

  test('[DATA] a news card click sends exactly one news_item_click with its item id', { tag: '@target', annotation: [...finding('DATA-03: news clicks are untracked'), ...plan('DATA-03')] }, async ({ page, safety }) => {
    needAnalytics();
    await page.goto(`${SITE}/news`, { waitUntil: 'load' });
    await acceptIfAsked(page);
    // Keep the click on this page: outbound and article navigations are cancelled after the site's handlers ran.
    await page.evaluate(() => window.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); }, true));
    const card = page.locator('main a[href]').filter({ visible: true }).filter({ has: page.locator('img, h2, h3') }).first();
    await card.click();
    await waitNetworkQuiet(safety, { quietMs: 2500, maxMs: 10_000 });
    const ev = (await dlEvents(page)).filter((e) => e.name === 'news_item_click');
    expect(ev.length === 1 && Boolean(ev[0].params.item_id), measured(`${ev.length} news_item_click (${ev.map((e) => JSON.stringify(e.params)).join('; ')})`, 'exactly one, with item_id')).toBe(true);
  });

  // ---------------- DATA-15: automated and internal traffic ----------------
  test('[DATA] an automated browser (navigator.webdriver true) sends no GA4 hit', { tag: '@target', annotation: [...finding('DATA-15: headless audit sessions landed in the production property; GA4 has no automation guard'), ...plan('DATA-15')] }, async ({ page, safety }, info) => {
    needAnalytics();
    laptopOnly(info);
    await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'webdriver', { configurable: true, get: () => true }); });
    await openExperience(page, '/');
    await acceptIfAsked(page);
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 20_000 });
    const hits = gaEvents(safety.beacons).length;
    expect(hits, measured(`${hits} GA4 events with navigator.webdriver = true`, '0')).toBe(0);
  });

  test('[DATA] ?internal=1 tags every GA4 hit as internal traffic', { tag: '@target', annotation: [...finding('DATA-15: nothing marks team, agent or monitoring sessions'), ...plan('DATA-15')] }, async ({ page, safety }, info) => {
    needAnalytics();
    laptopOnly(info);
    await openExperience(page, '/?internal=1');
    await acceptIfAsked(page);
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 20_000 });
    const hits = safety.beacons.filter((b) => /\/g\/collect/.test(b.url));
    const tagged = hits.filter((b) => /(^|[&?\n])tt=internal|ep\.traffic_type=internal/.test(`${b.url}\n${b.postData}`)).length;
    expect({ hits: hits.length > 0, untagged: hits.length - tagged }, measured(`${tagged}/${hits.length} collect hits carry traffic_type internal`, 'every hit (at least one)')).toEqual({ hits: true, untagged: 0 });
  });

  // ---------------- The owner's answer 26 = B: every visitor counted, as his site (the default mode) ----------------
  // merge/w1-b4 568c265 (COUNT_EVERY_VISITOR on): whatever the region, no banner and no region lookup; analytics storage
  // granted from the start (gcs=G101: ads denied, analytics granted), ad personalisation off (npa=1), no ad host; GPC is no
  // refusal; an automated browser is left out of the count. The regional rows below are the second mode (lib/analytics-mode.mjs).
  const EVERY = { type: 'waited', description: 'merge/w1-b4 568c265 (the owner\'s answer 26 = B), not built yet' };
  test('[DATA] every region counted as his site (DE, US, SG and none): no banner, no region lookup, a page_view without any choice, every hit gcs=G101 and npa=1, no ad host', { tag: ['@guard'], annotation: [EVERY, ...finding('the owner, 2026-11-20, question 26: "B for now. I can do the compliance later."'), ...plan('DATA-01', 'DATA-07')] }, async ({ browser, request }, info) => {
    needAnalytics();
    await everyVisitorOnly(request);
    laptopOnly(info);
    test.setTimeout(240_000);
    const rows = []; const seen = [];
    for (const cc of ['DE', 'US', 'SG', null]) {
      const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, `every visitor ${cc ?? 'no region'}`);
      try {
        if (cc) await regionCookie(g.context, cc);
        const page = await g.context.newPage(); await page.addInitScript(DATALAYER_SPY);
        const geo = []; page.on('request', (r) => { if (/\/api\/geo\b/.test(r.url())) geo.push(r.url()); });
        await openExperience(page, '/');
        await waitNetworkQuiet(g.rec, { quietMs: 3000, maxMs: 20_000 });
        const banner = (await consentButton(page, ACCEPT).count()) + (await consentButton(page, REJECT).count());
        const gtag = g.rec.all.filter((r) => /googletagmanager\.com\/gtag\/js/.test(r.url)).length;
        const hits = g.rec.beacons.filter((b) => /\/g\/collect/.test(b.url));
        const views = gaEvents(g.rec.beacons).filter((e) => e.en === 'page_view').length;
        const bad = hits.filter((b) => !/gcs=G101/.test(`${b.url}\n${b.postData}`) || !/npa=1/.test(`${b.url}\n${b.postData}`)).length;
        const ads = [...new Set(g.rec.all.map((r) => host(r.url)).filter((h) => /doubleclick\.net|googleadservices|googlesyndication/.test(h)))];
        const where = cc ?? 'no region';
        if (banner) rows.push(`${where}: a consent control is drawn`);
        if (geo.length) rows.push(`${where}: the region looked up (${geo.length} /api/geo)`);
        if (!gtag) rows.push(`${where}: no gtag/js`);
        if (!views) rows.push(`${where}: no page_view without a choice`);
        if (bad) rows.push(`${where}: ${bad} of ${hits.length} hits without gcs=G101 and npa=1`);
        if (ads.length) rows.push(`${where}: ad hosts ${ads.join(', ')}`);
        seen.push(`${where}: ${hits.length} hits, ${views} page_view, gtag ${gtag}`);
      } finally { await g.close(); }
    }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'in every region: no consent control, no /api/geo, gtag/js and a page_view without a choice, every hit gcs=G101 and npa=1, no ad host')).toEqual([]);
  });

  test('[DATA] with Global Privacy Control on, a visitor is still counted (GPC is no refusal under 26 = B), ads still denied', { tag: ['@guard'], annotation: [EVERY, ...finding('the content worker, 568c265: Global Privacy Control no longer counts as a refusal'), ...plan('DATA-01')] }, async ({ page, safety, context, request }, info) => {
    needAnalytics();
    await everyVisitorOnly(request);
    laptopOnly(info);
    await regionCookie(context, 'DE');
    await page.addInitScript(GPC_ON);
    await openExperience(page, '/');
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 20_000 });
    const hits = safety.beacons.filter((b) => /\/g\/collect/.test(b.url));
    const g101 = hits.filter((b) => /gcs=G101/.test(`${b.url}\n${b.postData}`)).length;
    expect({ counted: hits.length > 0, allG101: g101 === hits.length }, measured(`${hits.length} hits with GPC on, ${g101} gcs=G101`, 'at least one hit, every one gcs=G101')).toEqual({ counted: true, allG101: true });
  });

  // An automated browser left out of the count (568c265, DATA-15) is held in both modes by the DATA-15 row above
  // ("an automated browser (navigator.webdriver true) sends no GA4 hit"), which accepts only where it is asked.

  // ---------------- DATA-01: region-aware consent, GPC ----------------
  test('[DATA] region DE: nothing before a choice; after Accept, _ga is set and every hit carries gcs=G101', { tag: '@target', annotation: [...finding('DATA-01: no consent layer; GA4 hits carry no consent state (gcs absent)'), ...plan('DATA-01')] }, async ({ page, safety, context, request }) => {
    needAnalytics();
    await regionalOnly(request);
    await regionCookie(context, 'DE');
    await openExperience(page, '/');
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 15_000 });
    const before = { cookies: (await context.cookies()).filter((c) => c.name !== 'idl_region').length, trackers: [...new Set(safety.all.map((r) => host(r.url)).filter((h) => TRACKERS.test(h)))] };
    const accepted = await acceptIfAsked(page);
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 15_000 });
    const ga = (await context.cookies()).some((c) => /^_ga/.test(c.name));
    const hits = safety.beacons.filter((b) => /\/g\/collect/.test(b.url));
    const g101 = hits.filter((b) => /gcs=G101/.test(`${b.url}\n${b.postData}`)).length;
    const r = { cookiesBefore: before.cookies, trackersBefore: before.trackers.length, accepted, ga, hits: hits.length > 0, allG101: g101 === hits.length };
    expect(r, measured(`before: ${before.cookies} cookies, trackers [${before.trackers.join(', ')}]; Accept ${accepted}; _ga ${ga}; ${g101}/${hits.length} hits gcs=G101`, '0 cookies and 0 trackers before; after Accept _ga and gcs=G101 on every hit')).toEqual({ cookiesBefore: 0, trackersBefore: 0, accepted: true, ga: true, hits: true, allG101: true });
  });

  test('[DATA] region SG: no banner, a Privacy choices link in the footer, hits carry gcs=G101 and npa=1, and opting out stops GA4 on the next page', { tag: '@target', annotation: [...finding('DATA-01: notice-and-opt-out regions need a visible Privacy choices control; ads storage is denied everywhere'), ...plan('DATA-01')] }, async ({ page, safety, context, request }, info) => {
    needAnalytics();
    await regionalOnly(request);
    laptopOnly(info);
    await regionCookie(context, 'SG');
    await page.goto(`${SITE}/news`, { waitUntil: 'load' });
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 15_000 });
    const banner = (await consentButton(page, ACCEPT).count()) > 0;
    const link = page.getByRole('link', { name: /privacy choices|隐私选择/i }).or(page.getByRole('button', { name: /privacy choices|隐私选择/i })).filter({ visible: true }).first();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const hasLink = (await link.count()) > 0;
    const hits = safety.beacons.filter((b) => /\/g\/collect/.test(b.url));
    const ok101 = hits.length > 0 && hits.every((b) => /gcs=G101/.test(`${b.url}\n${b.postData}`) && /npa=1/.test(`${b.url}\n${b.postData}`));
    let afterOptOut = -1;
    if (hasLink) {
      await link.click();
      const reject = consentButton(page, REJECT);
      if (await reject.count()) await reject.click();
      const n0 = safety.beacons.length;
      await page.goto(`${SITE}/podcast`, { waitUntil: 'load' });
      await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 15_000 });
      // Only hits of the page after the opt-out count: a hit created on /news before the click (e.g. the LCP web_vital)
      // is flushed on unload, which is correct. GA4 hits name their page in dl; Vercel beacons in their body.
      const after = safety.beacons.slice(n0);
      afterOptOut = gaEvents(after).filter((e) => pathOf(e.dl).startsWith('/podcast')).length
        + after.filter((b) => /_vercel\/insights/.test(b.url) && /\/podcast/.test(`${b.url}\n${b.postData}`)).length;
    }
    expect({ banner, hasLink, ok101, afterOptOut }, measured(`banner ${banner}; Privacy choices ${hasLink}; ${hits.length} hits all gcs=G101+npa=1: ${ok101}; beacons on the next page after opting out: ${afterOptOut}`, 'no banner, link visible, G101 + npa=1, 0 after opt-out')).toEqual({ banner: false, hasLink: true, ok101: true, afterOptOut: 0 });
  });

  test('[DATA] with Global Privacy Control on, no analytics cookie and no GA4 hit', { tag: '@target', annotation: [...finding('DATA-01: Global Privacy Control is not honoured'), ...plan('DATA-01')] }, async ({ page, safety, context, request }) => {
    needAnalytics();
    await regionalOnly(request);
    await regionCookie(context, 'SG'); // a notice-only region: GPC alone must switch analytics off
    await page.addInitScript(GPC_ON);
    await openExperience(page, '/');
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 20_000 });
    const cookies = (await context.cookies()).filter((c) => /^_ga|^_cl|^_cs|MUID|CLID/.test(c.name)).map((c) => c.name);
    const hits = gaEvents(safety.beacons).length;
    expect({ cookies, hits }, measured(`analytics cookies [${cookies.join(', ')}], ${hits} GA4 events`, 'none and 0')).toEqual({ cookies: [], hits: 0 });
  });

  // ---------------- PERF-08: one real-user vitals stream with attribution ----------------
  test('[PERF] one Core Web Vitals stream with attribution: no FID, every vital has delta, rating and a debug target, at the landing URL', { tag: '@target', annotation: [...finding('PERF-08: three collectors (Speed Insights, web-vitals to GA4, Sentry tracing), none attributed; FID still sent'), ...plan('PERF-08')] }, async ({ page, safety }) => {
    needAnalytics();
    await page.addInitScript(VISIBILITY_CONTROL);
    await openExperience(page, '/');
    await acceptIfAsked(page);
    await navItems(page).filter({ hasText: /^portfolio/i }).first().click().catch(() => page.mouse.click(10, 10));
    await page.waitForTimeout(1500);
    await hide(page);
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 15_000 });
    // Judged on the wire: the GA4 hits (dl = page_location) and any Speed Insights vitals beacon.
    const VITAL = /^(web_vital|CLS|LCP|INP|FCP|TTFB|FID)$/;
    const vit = gaEvents(safety.beacons).filter((e) => VITAL.test(e.en));
    const si = safety.beacons.filter((b) => /_vercel\/speed-insights\/vitals/.test(b.url)).length;
    const metric = (e) => (e.en === 'web_vital' ? e.ep.metric_name ?? e.ep.name : e.en);
    const bad = vit.filter((e) => metric(e) === 'FID' || e.ep.metric_delta === undefined || !e.ep.metric_rating || (['LCP', 'INP', 'CLS'].includes(metric(e)) && !e.ep.debug_target) || pathOf(e.dl) !== '/');
    const r = { streams: (vit.length > 0 ? 1 : 0) + (si > 0 ? 1 : 0), bad: bad.length };
    expect(r, measured(`${vit.length} GA4 vitals (${vit.slice(0, 3).map((e) => `${metric(e)} @${pathOf(e.dl)} ${JSON.stringify(e.ep).slice(0, 60)}`).join('; ')}), ${si} Speed Insights beacons; ${bad.length} without delta/rating/debug_target, FID, or not at the landing URL`, 'exactly one stream; every vital attributed, at /, no FID')).toEqual({ streams: 1, bad: 0 });
  });
});

// ---------------- Event contract (DATA-11, DATA-03): the wire against the site's own catalog ----------------
// src/lib/analytics/events.json is generated from the typed event map (src/lib/analytics/events.ts). One walk per
// device (memoised per run): load / and accept, step through three sections, open and close the subscribe prompt,
// read an article to the end, open an episode. Every GA4 hit of the walk is then held against the catalog.
const CATALOG = 'src/lib/analytics/events.json';
// Events GA4 sends by itself (automatic and enhanced measurement), which the site's catalog does not list.
const GA_AUTO = new Set(['page_view', 'user_engagement', 'scroll', 'click', 'file_download', 'first_visit', 'session_start', 'form_start', 'form_submit', 'view_search_results', 'video_start', 'video_progress', 'video_complete']);
const DOC_FIELDS = { page_location: 'dl', page_title: 'dt', page_referrer: 'dr' };
const catalog = () => { const p = join(SITE_REPO, CATALOG); return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null; };
async function contractWalk(browser, info) {
  return runMemo(`event-contract|${info.project.name}|r${info.repeatEachIndex}`, async () => {
    const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, 'event contract walk');
    try {
      const page = await g.context.newPage();
      await page.addInitScript(([k]) => { try { localStorage.setItem(k, 'true'); } catch {} }, [POPUP_KEY]);
      await openExperience(page, '/');
      await acceptIfAsked(page);
      await waitNetworkQuiet(g.rec, { quietMs: 2500, maxMs: 15_000 });
      if (info.project.name === 'phone') { await tapStart(page).catch(() => {}); for (let i = 0; i < 2; i += 1) { await page.waitForTimeout(1500); await tapNext(page).catch(() => {}); } }
      else for (const re of [/^portfolio/i, /^insights/i, /^connect/i]) { await navItems(page).filter({ hasText: re }).first().click().catch(() => {}); await waitScrollIdle(page, { quietMs: 900 }); }
      await openSubscribePopup(page).catch(() => {});
      await page.keyboard.press('Escape').catch(() => {});
      await page.goto(`${SITE}/news/immortal-dragons-news-and-updates`, { waitUntil: 'load' });
      for (let x = 0.2; x <= 1.0001; x += 0.2) { await page.evaluate((v) => window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * v), x); await page.waitForTimeout(300); }
      await page.goto(`${SITE}/podcast/56`, { waitUntil: 'load' });
      await waitNetworkQuiet(g.rec, { quietMs: 3000, maxMs: 15_000 });
      await page.close();
      return gaEvents(g.rec.beacons).map((e) => ({ en: e.en, ep: e.ep, numericKeys: e.numericKeys, dl: e.dl, dt: e.dt, dr: e.dr }));
    } finally { await g.close(); }
  });
}

test.describe('wave 1 event contract (analytics build)', () => {
  test('[DATA] every GA4 event on the wire is in the site event catalog', { tag: '@target', annotation: [...finding('DATA-11: 56 untyped event constants; the catalog (src/lib/analytics/events.json) is the contract'), ...plan('DATA-11')] }, async ({ browser }, info) => {
    needAnalytics();
    test.setTimeout(240_000);
    const cat = catalog();
    const events = await contractWalk(browser, info);
    const names = [...new Set(events.map((e) => e.en))];
    const unknown = cat ? names.filter((n) => !cat.events?.[n] && !GA_AUTO.has(n)) : names;
    expect({ catalog: Boolean(cat), seen: names.length > 0, unknown }, measured(cat ? `${names.length} event names on the wire, ${unknown.length} not in the catalog (${unknown.slice(0, 6).join(', ')})` : `no ${CATALOG} in SITE_REPO; ${names.length} event names on the wire (${names.slice(0, 6).join(', ')})`, 'a catalog, events seen, every name catalogued or GA4-automatic')).toEqual({ catalog: true, seen: true, unknown: [] });
  });

  test('[DATA] every catalogued event on the wire carries its required parameters with the catalogued types', { tag: '@target', annotation: [...finding('DATA-11, DATA-03: stable ids, numbers as numbers, required parameters (contract test generated from the event map)'), ...plan('DATA-11', 'DATA-03')] }, async ({ browser }, info) => {
    needAnalytics();
    test.setTimeout(240_000);
    const cat = catalog();
    const events = await contractWalk(browser, info);
    const bad = [];
    for (const e of events) {
      const spec = cat?.events?.[e.en];
      if (!spec) continue;
      for (const [p, d] of Object.entries(spec.params ?? {})) {
        if (!d.required) continue;
        // gtag sends these event parameters as the hit's own document fields (dl, dt, dr), never as ep.*.
        const field = DOC_FIELDS[p];
        if (field) { if (!e[field]) bad.push(`${e.en}.${p} missing (no ${field} on the hit)`); continue; }
        const has = p in e.ep; const isNum = e.numericKeys.includes(p);
        if (!has) bad.push(`${e.en}.${p} missing`);
        else if (d.type === 'number' && !isNum) bad.push(`${e.en}.${p} sent as a string`);
        else if (d.type === 'string' && isNum) bad.push(`${e.en}.${p} sent as a number`);
        else if (d.values && d.type === 'string' && !d.values.includes(String(e.ep[p]))) bad.push(`${e.en}.${p}=${e.ep[p]} not in [${d.values.join('|')}]`);
      }
    }
    const checked = cat ? events.filter((e) => cat.events?.[e.en]).length : 0;
    const uniq = [...new Set(bad)];
    expect({ catalog: Boolean(cat), checked: checked > 0, bad: uniq }, measured(cat ? `${checked} catalogued events on the wire, ${uniq.length} contract breaks (${uniq.slice(0, 5).join('; ')})` : `no ${CATALOG} in SITE_REPO`, 'every required parameter present with its catalogued type and value set')).toEqual({ catalog: true, checked: true, bad: [] });
  });
});
