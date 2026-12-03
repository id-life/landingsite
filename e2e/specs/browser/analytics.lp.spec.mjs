// Analytics: what the page TRIES to send (beacons are recorded and aborted by the safety fixture).
import { everyVisitorOnly, regionalOnly } from '../../lib/analytics-mode.mjs';
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { expectSectionInView, measureScroll, navItems, openExperience, waitNetworkQuiet, waitScrollIdle, wheelFlick } from '../../lib/experience.mjs';
import { gaEvents, pathOf, replayPayloads } from '../../lib/ga.mjs';
import { DATALAYER_SPY } from '../../lib/spies.mjs';
import { acceptIfAsked, preConsentAllowed } from '../../lib/consent.mjs';
import { ANALYTICS_BUILD, ANALYTICS_SKIP } from '../../lib/site.mjs';
import { mockNewsletter, newsletterHits } from '../../lib/newsletter.mjs';

const GA_ID = process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS_ID || 'G-QZFDSGKKYC';

test.describe('analytics on a first visit', () => {
  // The guard that asserted gtm.js AND gtag/js both load was removed in wave 1: it contradicted DATA-08 (one Google
  // tag). Its replacement is '[DATA] the GA4 tag loads, after an accept where consent is asked' (wave1-data.lp).

  // Judged AFTER an "accept" choice when a consent control exists, so this guard stays true when consent
  // ships (today there is no control and the page_view is sent on load).
  test('[DATA] after accepting analytics, at least one page_view is sent', { tag: '@guard', annotation: finding('analytics-code#1, analytics-code#16: measurement must survive the consent fix') }, async ({ page, safety }) => {
    test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
    await openExperience(page, '/');
    const accept = page.getByRole('button', { name: /accept|agree|allow all|同意|接受/i }).filter({ visible: true }).first();
    if (await accept.count()) await accept.click();
    await expect.poll(() => gaEvents(safety.beacons).filter((e) => e.en === 'page_view' && e.tid === GA_ID).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(1);
  });

  test('[DATA] no analytics beacon before a consent choice', { tag: '@target', annotation: [...finding('analysis analytics-code#1: no consent gating; code asserts consent to Clarity'), ...plan('DATA-01')] }, async ({ visit, request }) => {
    test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
    await regionalOnly(request);
    const v = await visit('/');
    // Allowed before consent (DATA-01 acceptance): the cookieless counters and Sentry error envelopes (lib/consent.mjs).
    const counted = v.beacons.filter((b) => !preConsentAllowed(b));
    const hosts = [...new Set(counted.map((b) => new URL(b.url).host))];
    expect(counted.length, measured(`${counted.length} beacons to ${hosts.join(', ') || 'none'} (${v.beacons.length - counted.length} allowed cookieless or Sentry error envelopes)`, '0 before consent')).toBe(0);
  });

  // Asserts the INTENT (a session-recording tool loads and starts before consent), not sampled traffic:
  // Sentry replays only 10 % of sessions and Clarity's first upload timing varies.
  test('[DATA] no session-recording tool loads without consent', { tag: '@target', annotation: [...finding('analysis analytics-code#1, #2: Clarity and Sentry Replay start unconditionally', 'landingsite/src/instrumentation-client.ts:6'), ...plan('DATA-01')] }, async ({ visit, request }) => {
    test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
    await regionalOnly(request);
    const v = await visit('/');
    const clarityJs = v.requests.some((r) => /clarity\.ms\/(tag|s)\/|scripts\.clarity\.ms\/.*clarity\.js/.test(r.url));
    const r = replayPayloads(v.beacons);
    const hits = (clarityJs ? 1 : 0) + r.clarity + r.sentry;
    expect(hits, measured(`clarity.js loaded: ${clarityJs}, ${r.clarity} Clarity collect payloads, ${r.sentry} Sentry replay envelopes`, 'none before consent')).toBe(0);
  });
});

test.describe('analytics semantics (laptop)', () => {
  test('[DATA] exactly one page_view per navigation and per section change, with the right page_location', { tag: '@target', annotation: [...finding('analysis analytics-code#5: three page-view definitions, URL frozen during scroll, phantom Mission view on deep links'), ...plan('DATA-05')] }, async ({ page, safety }) => {
    test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
    test.skip(test.info().project.name !== 'laptop', 'desktop tree only');
    await openExperience(page, '/');
    await acceptIfAsked(page); // judge what a consenting visitor's analytics says
    await waitNetworkQuiet(safety, { quietMs: 2500, maxMs: 15_000 });
    await navItems(page).filter({ hasText: /^portfolio/i }).first().click();
    await expectSectionInView(page, 'portfolio_page');
    await waitScrollIdle(page);
    await measureScroll(page, () => wheelFlick(page), { quietMs: 1500 });
    // GA batches hits; wait (up to 15 s) until a view for the wheel target arrives or the count settles.
    const views0 = () => gaEvents(safety.beacons).filter((e) => e.en === 'page_view').map((e) => pathOf(e.dl));
    await expect.poll(() => views0().includes('/insights'), { timeout: 15_000 }).toBe(true).catch(() => {});
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 10_000 });
    const views = views0();
    const other = gaEvents(safety.beacons).filter((e) => e.en === 'id_page_view' || e.en === 'scroll').map((e) => e.en);
    expect({ views, other }, measured(`page_view page_locations: [${views.join(', ')}]; competing events: [${other.join(', ')}]`, '[/, /portfolio, /insights], no id_page_view, no scroll')).toEqual({ views: ['/', '/portfolio', '/insights'], other: [] });
  });

  test('[DATA] every tracked event name is snake_case', { tag: '@target', annotation: [...finding('analysis analytics-code: 56 named events', 'landingsite/src/constants/ga.ts'), ...plan('DATA-11', 'PERF-08')] }, async ({ page, safety }) => {
    test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
    test.skip(test.info().project.name !== 'laptop', 'desktop tree only');
    await page.addInitScript(DATALAYER_SPY);
    await openExperience(page, '/');
    await acceptIfAsked(page); // judge what a consenting visitor's analytics says
    await navItems(page).filter({ hasText: /^insights/i }).first().click();
    await waitNetworkQuiet(safety, { quietMs: 2500, maxMs: 15_000 });
    const fromDl = await page.evaluate(() => window.__dl.map((d) => (Array.isArray(d.item) && d.item[0] === 'event' ? d.item[1] : d.item?.event)).filter((x) => typeof x === 'string'));
    const names = [...new Set([...fromDl, ...gaEvents(safety.beacons).map((e) => e.en)])];
    const bad = names.filter((n) => !/^[a-z][a-z0-9_]*$/.test(n) && !/^gtm\./.test(n));
    expect(bad.length, measured(`${bad.length}/${names.length} names not snake_case (${bad.slice(0, 5).join(', ')})`, '0')).toBe(0);
  });

  test('[DATA] the subscribe event fires only on a successful (mocked) response', { tag: '@target', annotation: [...finding('analysis analytics-code#4: conversion counted on attempt', 'landingsite/src/hooks/useSubscribeAction.ts:164-171'), ...plan('ENG-09')] }, async ({ page, safety }) => {
    test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
    test.skip(test.info().project.name !== 'laptop', 'desktop tree only');
    await page.addInitScript(DATALAYER_SPY);
    const hits = await mockNewsletter(page, 'error'); // JSONP or POST /api/subscribe, whichever this build uses
    await openExperience(page, '/');
    await acceptIfAsked(page); // judge what a consenting visitor's analytics says
    const open = () => page.evaluate(() => [...document.querySelectorAll('.page-footer #subscribe-form')].some((f) => { const r = f.getBoundingClientRect(); return r.width > 10 && r.top >= 0 && r.bottom <= innerHeight; }));
    await expect(async () => {
      if (!(await open())) await page.locator('#subscribe-btn').getByText(/subscribe/i).first().click();
      await expect.poll(open, { timeout: 2500 }).toBe(true);
    }).toPass({ timeout: 30_000, intervals: [1000] });
    const form = page.locator('.page-footer #subscribe-form');
    await form.locator('input[name="EMAIL"]').fill('test-not-real@example.invalid');
    await form.locator('input[type="submit"]').click();
    await expect.poll(() => newsletterHits(hits), { timeout: 10_000, message: 'a mocked subscribe endpoint must be hit' }).toBeGreaterThan(0);
    await waitNetworkQuiet(safety, { quietMs: 2500, maxMs: 10_000 });
    // The conversion event: subscribe_letter before the newsletter rework, newsletter_subscribe after it.
    // The error path must be measured too (newsletter_error), or the check passes when nothing is tracked.
    const count = async (names) => (await page.evaluate((n) => window.__dl.filter((d) => Array.isArray(d.item) && n.includes(d.item[1])).length, names)) + gaEvents(safety.beacons).filter((e) => names.includes(e.en)).length;
    const conversions = await count(['subscribe_letter', 'newsletter_subscribe']);
    const errors = await count(['newsletter_error']);
    expect({ conversions, errorTracked: errors > 0 }, measured(`after Mailchimp answered an error: ${conversions} conversion events (subscribe_letter / newsletter_subscribe), ${errors} newsletter_error`, '0 conversions, newsletter_error tracked')).toEqual({ conversions: 0, errorTracked: true });
  });
});
