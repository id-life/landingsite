// Analytics and consent beyond the home page (laptop and phone). Beacons are recorded and answered
// locally, never sent; navigator.webdriver is masked for every page (lib/fixtures.mjs), so the site
// cannot skip tracking because it noticed automation. All gated on ANALYTICS_BUILD (production, or IDLIFE_ANALYTICS_BUILD=1): analytics are compiled out of
// non-production builds, where these would pass or fail for no site reason.
import { everyVisitorOnly, regionalOnly } from '../../lib/analytics-mode.mjs';
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { openExperience, openSubscribePopup, phoneState, tapNext, tapStart, waitNetworkQuiet } from '../../lib/experience.mjs';
import { gaEvents, pathOf, settleGa } from '../../lib/ga.mjs';
import { visibleTexts, waitStable } from '../../lib/phone.mjs';
import { CLARITY_SPY, DATALAYER_SPY } from '../../lib/spies.mjs';
import { acceptIfAsked, preConsentAllowed } from '../../lib/consent.mjs';
import { envelopeItemTypes, isSentryEnvelope, SAMPLE_EVERY_TRACE } from '../../lib/sentry.mjs';
import { ANALYTICS_BUILD, ANALYTICS_SKIP } from '../../lib/site.mjs';
import { mockNewsletter, newsletterHits } from '../../lib/newsletter.mjs';

const TRACKER = /googletagmanager\.com|google-analytics\.com|analytics\.google\.com|clarity\.ms|sentry\.io|doubleclick\.net|bing\.com/;
const prodOnly = () => test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);

test.describe('consent on every page family', () => {
  for (const path of ['/news', '/podcast', '/podcast/56']) {
    test(`[DATA] ${path} sends no beacon and contacts no tracker before a consent choice`, { tag: '@target', annotation: finding('analytics-code#1, quality-hygiene-a11y#10: no consent gating (content routes have their own layouts)') }, async ({ visit, request }) => {
      prodOnly();
      await regionalOnly(request);
      const v = await visit(path);
      const hosts = [...new Set(v.requests.map((r) => { try { return new URL(r.url).host; } catch { return ''; } }).filter((h) => TRACKER.test(h)))];
      // The cookieless counters and Sentry error envelopes are allowed before a choice (DATA-01, lib/consent.mjs).
      const counted = v.beacons.filter((b) => !preConsentAllowed(b));
      const where = counted.slice(0, 3).map((b) => { try { const u = new URL(b.url); return `${u.host}${u.pathname}`; } catch { return b.url.slice(0, 60); } });
      expect(counted.length + hosts.length, measured(`${counted.length} beacons${where.length ? ` (${where.join(', ')})` : ''} (${v.beacons.length - counted.length} allowed cookieless or Sentry error envelopes), tracker hosts: ${hosts.join(', ') || 'none'}`, '0 before consent')).toBe(0);
    });
  }

  test('[DATA] rejecting analytics keeps every tracker off and sends no "granted" signal', { tag: '@target', annotation: [...finding('analytics-code#1: the code tells Clarity every visitor consented'), ...plan('DATA-01')] }, async ({ page, safety, request }) => {
    prodOnly();
    await regionalOnly(request);
    await page.addInitScript(DATALAYER_SPY);
    await page.addInitScript(CLARITY_SPY);
    // Deterministic: every sampling coin lands on "sampled", so a page that would ever send a performance trace after
    // Reject sends it on every run (before this the test failed about 1 run in 4, on a 5 % trace sample).
    await page.addInitScript(SAMPLE_EVERY_TRACE);
    await openExperience(page, '/');
    const reject = page.getByRole('button', { name: /reject|decline|deny|only necessary|拒绝/i }).filter({ visible: true }).first();
    const hasReject = (await reject.count()) > 0;
    if (hasReject) await reject.click();
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 15_000 });
    const granted = await page.evaluate(() => JSON.stringify([...(window.__dl || []).map((d) => d.item), ...(window.__clarityCalls || [])]).match(/granted|"consent",true|consent\W+true/gi)?.length ?? 0);
    // DATA-01 allows, without consent, the cookieless counters and Sentry error and session envelopes only; a trace
    // (transaction) or a replay after Reject counts (lib/consent.mjs preConsentAllowed).
    const counted = safety.beacons.filter((b) => !preConsentAllowed(b));
    const what = counted.slice(0, 4).map((b) => (isSentryEnvelope(b) ? `Sentry ${envelopeItemTypes(b).join('+')}` : (() => { try { return new URL(b.url).host; } catch { return b.url.slice(0, 40); } })()));
    const r = { control: hasReject, beacons: counted.length, granted };
    expect(r, measured(`reject control ${hasReject}; ${counted.length} beacons after Reject${what.length ? ` (${what.join(', ')})` : ''}, ${safety.beacons.length - counted.length} allowed; ${granted} "granted" signals`, 'a reject control, 0 beacons beyond errors and sessions, 0 granted')).toEqual({ control: true, beacons: 0, granted: 0 });
  });

  // The other half of the Reject target above, as a guard: the visitor has not chosen yet (the bar stays open the whole
  // time) and moves through the experience, which is when a page-load or navigation trace would be started. Fixed in
  // f9d20bc and d7a9140 (w1-fixes round 2: traces need analytics consent, and the Sentry SDK downloads only for an
  // error or a consented trace visit); on 35b6b0c a trace left after Reject on 6 runs of 6.
  test('[DATA] before any consent choice no performance trace or replay leaves, while the visitor moves through the experience', { tag: '@guard', annotation: [...finding('round f: a Sentry transaction envelope after Reject on 35b6b0c (tracesSampleRate regardless of consent); f9d20bc gates traces on consent'), ...plan('DATA-01')] }, async ({ page, safety, request }, info) => {
    prodOnly();
    await regionalOnly(request);
    await page.addInitScript(SAMPLE_EVERY_TRACE);
    await openExperience(page, '/');
    const choice = page.getByRole('button', { name: /reject|decline|deny|only necessary|拒绝/i }).filter({ visible: true }).first();
    const barAtStart = (await choice.count()) > 0;
    // Move through the experience without touching the bar: a nav jump on the desktop deck, START and one arrow on the phone.
    if (info.project.name === 'phone') { await tapStart(page); await page.waitForTimeout(2500); await tapNext(page); }
    else { await page.locator('#nav a.nav-item').filter({ hasText: /^portfolio/i }).first().click(); await page.waitForTimeout(2500); await page.locator('#nav a.nav-item').filter({ hasText: /^insights/i }).first().click(); }
    await waitNetworkQuiet(safety, { quietMs: 4000, maxMs: 20_000 });
    const barAtEnd = (await choice.count()) > 0 && (await choice.isVisible());
    const TRACE = /^(transaction|span|profile|profile_chunk|replay_event|replay_recording)$/;
    const traces = safety.beacons.filter((b) => isSentryEnvelope(b) && envelopeItemTypes(b).some((t) => TRACE.test(t)));
    const sentry = safety.beacons.filter(isSentryEnvelope).map((b) => envelopeItemTypes(b).join('+'));
    expect({ barAtStart, barAtEnd, traces: traces.length }, measured(`consent bar open at the start ${barAtStart} and at the end ${barAtEnd}; ${traces.length} envelopes with a trace or replay; Sentry envelopes seen: ${sentry.join(', ') || 'none'}`, 'the bar open throughout, 0 trace or replay envelopes')).toEqual({ barAtStart: true, barAtEnd: true, traces: 0 });
  });

  test('[DATA] Consent Mode defaults are "denied" before any Google tag config', { tag: '@target', annotation: [...finding('analytics-code#1: no Consent Mode defaults'), ...plan('DATA-01')] }, async ({ page, request }) => {
    prodOnly();
    await regionalOnly(request);
    await page.addInitScript(DATALAYER_SPY);
    await openExperience(page, '/');
    const r = await page.evaluate(() => {
      const items = (window.__dl || []).map((d) => d.item);
      const iDefault = items.findIndex((x) => Array.isArray(x) && x[0] === 'consent' && x[1] === 'default' && /denied/.test(JSON.stringify(x[2] ?? {})));
      const iConfig = items.findIndex((x) => Array.isArray(x) && (x[0] === 'config' || (x[0] === 'event' && x[1] === 'page_view')));
      return { iDefault, iConfig };
    });
    const ok = r.iDefault >= 0 && (r.iConfig < 0 || r.iDefault < r.iConfig);
    expect(ok, measured(`consent default (denied) at dataLayer index ${r.iDefault}, first config at ${r.iConfig}`, 'a denied default before the first config')).toBe(true);
  });
});

test.describe('page views and privacy', () => {
  test('[DATA] phone: each arrow step to a new section sends one page_view with its location', { tag: '@target', annotation: [...finding('analytics-code#5: page views on phones (stale title, missing steps)'), ...plan('DATA-05')] }, async ({ page, safety }, info) => {
    prodOnly();
    test.skip(info.project.name !== 'phone', 'phone tree');
    await openExperience(page, '/');
    await acceptIfAsked(page); // judge what a consenting visitor's analytics says
    await tapStart(page);
    const visited = ['/portfolio'];
    for (let i = 0; i < 10 && visited.length < 3; i += 1) {
      await waitStable(page, { quietMs: 800, maxMs: 6000 });
      const before = `${(await phoneState(page)).path}|${await visibleTexts(page)}`;
      await tapNext(page);
      await expect.poll(async () => `${(await phoneState(page)).path}|${await visibleTexts(page)}`, { timeout: 5000 }).not.toBe(before).catch(() => {});
      const p = (await phoneState(page)).path;
      if (p !== visited[visited.length - 1]) visited.push(p);
    }
    // GA4 batches every hit after the first and flushes about 5 s later (lib/ga.mjs settleGa): read the wire only
    // once a batch window has passed with no new hit, so a late page_view or a duplicate both get counted.
    const want = ['/', ...visited];
    const views = (await settleGa(safety, { until: (ev) => ev.filter((e) => e.en === 'page_view').length >= want.length }))
      .filter((e) => e.en === 'page_view').map((e) => pathOf(e.dl));
    expect(views, measured(`page_view locations [${views.join(', ')}] for visits [${want.join(', ')}]`, `[${want.join(', ')}]`)).toEqual(want);
  });

  test('[DATA] a deep link to /connect sends no Mission page_view', { tag: '@target', annotation: [...finding('analytics-code#5: a phantom Mission view on every deep link'), ...plan('DATA-05')] }, async ({ page, safety }) => {
    prodOnly();
    await openExperience(page, '/connect');
    await acceptIfAsked(page); // judge what a consenting visitor's analytics says
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 15_000 });
    const views = gaEvents(safety.beacons).filter((e) => e.en === 'page_view').map((e) => ({ p: pathOf(e.dl), t: e.dt }));
    const mission = views.filter((v) => v.p === '/' || /mission/i.test(v.t));
    expect(mission.length, measured(`page_views: ${views.map((v) => `${v.p} "${v.t}"`).join(', ')}`, 'no Mission view')).toBe(0);
  });

  test('[DATA] the subscriber email never appears in a request URL', { tag: '@target', annotation: [...finding('analytics-code#15: emails travel in a GET JSONP URL that replay and tracing record'), ...plan('ENG-09')] }, async ({ page, safety }, info) => {
    test.skip(info.project.name !== 'laptop', 'one device is enough');
    const email = 'test-not-real@example.invalid';
    const hits = await mockNewsletter(page, 'success'); // JSONP or POST /api/subscribe, whichever this build uses
    await openExperience(page, '/');
    await openSubscribePopup(page);
    const form = page.locator('.page-footer:has(h3:text-is("SUBSCRIBE")) form').first();
    await form.locator('input[name="EMAIL"]').fill(email);
    await form.locator('input[type="submit"], button[type="submit"]').first().click();
    await expect.poll(() => newsletterHits(hits), { timeout: 10_000, message: 'a mocked subscribe endpoint must be hit' }).toBeGreaterThan(0);
    const leaks = [...safety.all.map((r) => r.url), ...safety.mocks.map((m) => m.url)].filter((u) => decodeURIComponent(u).includes(email));
    expect(leaks.length, measured(`${leaks.length} request URLs carry the email (${leaks.slice(0, 2).map((u) => new URL(u).host).join(', ')})`, '0')).toBe(0);
  });
});
