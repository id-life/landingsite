// Event semantics (laptop and phone): what the tracked events SAY, read from the dataLayer
// (sendGAEvent pushes `arguments`, recorded by DATALAYER_SPY) and from the recorded GA beacons.
// The GA-backed checks need an analytics build (ANALYTICS_BUILD, lib/site.mjs): sendGAEvent does nothing without the tag.
// The DOM-level checks (Clarity masking, YouTube on hover) run on every build.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, expectSectionInView, navItems, openExperience, openSubscribePopup, waitNetworkQuiet } from '../../lib/experience.mjs';
import { gaEvents } from '../../lib/ga.mjs';
import { heroReady } from '../../lib/phone.mjs';
import { DATALAYER_SPY } from '../../lib/spies.mjs';
import { acceptIfAsked } from '../../lib/consent.mjs';
import { ANALYTICS_BUILD, ANALYTICS_SKIP } from '../../lib/site.mjs';
import { exists, grep, read } from '../../lib/source.mjs';

const prodOnly = () => test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
/** dataLayer gtag('event', name, params) calls recorded by DATALAYER_SPY. */
const dlEvents = (page) => page.evaluate(() => (window.__dl || []).filter((d) => Array.isArray(d.item) && d.item[0] === 'event').map((d) => ({ name: d.item[1], params: d.item[2] ?? {}, t: d.t })));

/** Lets a test flip document.visibilityState to "hidden" (the tracker reads it on every heartbeat). */
const VISIBILITY_CONTROL = () => {
  window.__hidden = false;
  Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get() { return window.__hidden ? 'hidden' : 'visible'; } });
  Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get() { return window.__hidden; } });
};

test.describe('event semantics', () => {
  test.beforeEach(async ({ page }) => { await page.addInitScript(DATALAYER_SPY); });

  test('[DATA] phone: 20 taps on the page with the popup closed send no subscribe_close', { tag: '@target', annotation: finding('analytics-code#7: subscribe_close fires on every mobile tap') }, async ({ page, safety }, info) => {
    prodOnly();
    test.skip(info.project.name !== 'phone', 'the mobile tap path');
    await openExperience(page, '/');
    await acceptIfAsked(page); // judge what a consenting visitor's analytics says
    await heroReady(page);
    const vp = page.viewportSize();
    for (let i = 0; i < 20; i += 1) await page.touchscreen.tap(30 + (i % 4) * 10, Math.round(vp.height * 0.45) + (i % 5) * 12);
    await waitNetworkQuiet(safety, { quietMs: 2500, maxMs: 10_000 });
    const n = (await dlEvents(page)).filter((e) => e.name === 'subscribe_close').length + gaEvents(safety.beacons).filter((e) => e.en === 'subscribe_close').length;
    expect(n, measured(`${n} subscribe_close events after 20 taps with the popup closed`, '0')).toBe(0);
  });

  test('[DATA] the 3D load is reported once, with a numeric duration', { tag: '@target', annotation: [...finding('analytics-code#11: duration sent as a string label, repeated page_load_end'), ...plan('DATA-06')] }, async ({ page, safety }) => {
    prodOnly();
    await openExperience(page, '/');
    await acceptIfAsked(page); // judge what a consenting visitor's analytics says
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 15_000 });
    // page_load_end until DATA-06, experience_ready after it (the event that replaces the page_load_* family).
    const ends = (await dlEvents(page)).filter((e) => e.name === 'page_load_end' || e.name === 'experience_ready');
    const numeric = ends.filter((e) => Object.entries(e.params).some(([k, v]) => k !== 'event_label' && typeof v === 'number' && v > 0));
    expect({ ends: ends.length, numeric: numeric.length }, measured(`${ends.length} page_load_end (params: ${ends.slice(0, 2).map((e) => JSON.stringify(e.params)).join('; ')})`, 'exactly 1, carrying a numeric duration')).toEqual({ ends: 1, numeric: 1 });
  });

  test('[DATA] a hidden tab sends at most one visibility event in its first 65 s hidden', { tag: '@target', annotation: [...finding('analytics-code#19: session_invisible_time heartbeat every minute from hidden tabs, uncapped'), ...plan('DATA-11')] }, async ({ page, safety }, info) => {
    prodOnly();
    test.skip(info.project.name !== 'laptop', 'one device is enough; the tracker is shared code');
    test.setTimeout(150_000);
    await page.addInitScript(VISIBILITY_CONTROL);
    await openExperience(page, '/');
    await acceptIfAsked(page); // judge what a consenting visitor's analytics says
    await waitNetworkQuiet(safety, { quietMs: 2500, maxMs: 15_000 });
    const VIS = /^(session_invisible_time|visibility_summary)$/; // before DATA-11 / after it
    const before = (await dlEvents(page)).filter((e) => VIS.test(e.name)).length;
    await page.evaluate(() => { window.__hidden = true; document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForTimeout(65_000); // one heartbeat interval (60 s) plus margin
    const sent = (await dlEvents(page)).filter((e) => VIS.test(e.name)).length - before;
    expect(sent, measured(`${sent} visibility events (session_invisible_time / visibility_summary) during 65 s hidden`, '<= 1 (the hide itself)')).toBeLessThanOrEqual(1);
  });

  test('[DATA] Web Vitals carry no FID, no metric-id label and no non_interaction', { tag: '@target', annotation: [...finding('analytics-code#18: UA-era Web Vitals payload'), ...plan('PERF-08')] }, async ({ page, safety }, info) => {
    prodOnly();
    test.skip(info.project.name !== 'laptop', 'one device is enough');
    await openExperience(page, '/');
    await acceptIfAsked(page); // judge what a consenting visitor's analytics says
    await navItems(page).filter({ hasText: /^portfolio/i }).first().click(); // an interaction, so INP/FID can report
    await expectSectionInView(page, 'portfolio_page');
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 15_000 });
    // Before PERF-08 each metric is its own event (CLS, LCP, ...); after it one web_vital event names it in metric_name.
    const metric = (e) => (e.name === 'web_vital' ? e.params.metric_name : e.name);
    const vitals = (await dlEvents(page)).filter((e) => /^(CLS|LCP|FCP|TTFB|INP|FID|web_vital)$/.test(e.name));
    expect(vitals.length, 'at least one Web Vital was reported').toBeGreaterThan(0);
    const bad = vitals.filter((e) => metric(e) === 'FID' || 'event_label' in e.params || 'non_interaction' in e.params);
    expect(bad.length, measured(`${bad.length}/${vitals.length} vitals with FID / event_label / non_interaction (${bad.slice(0, 2).map((e) => `${metric(e)} ${JSON.stringify(e.params)}`).join('; ')})`, '0')).toBe(0);
  });

  test('[DATA] custom events carry no event_label and send numbers as numbers', { tag: '@target', annotation: [...finding('analytics-code#20: UA-style event_label everywhere, numbers as strings'), ...plan('DATA-11')] }, async ({ page, safety }, info) => {
    prodOnly();
    test.skip(info.project.name !== 'laptop', 'desktop tree walk');
    await openExperience(page, '/');
    await acceptIfAsked(page); // judge what a consenting visitor's analytics says
    for (const label of [/^portfolio/i, /^insights/i, /^connect/i]) await navItems(page).filter({ hasText: label }).first().click();
    await waitNetworkQuiet(safety, { quietMs: 3000, maxMs: 15_000 });
    const custom = (await dlEvents(page)).filter((e) => !/^(page_view|CLS|LCP|FCP|TTFB|INP|FID|web_vital)$/.test(e.name) && !/^gtm\./.test(e.name));
    const labelled = custom.filter((e) => 'event_label' in e.params);
    const stringNums = custom.flatMap((e) => Object.entries(e.params).filter(([k, v]) => k !== 'event_label' && typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v)).map(([k, v]) => `${e.name}.${k}=${JSON.stringify(v)}`));
    expect(custom.length, 'custom events were tracked').toBeGreaterThan(0);
    expect({ labelled: labelled.length, stringNums: stringNums.length }, measured(`${labelled.length}/${custom.length} custom events carry event_label (${[...new Set(labelled.map((e) => e.name))].slice(0, 4).join(', ')}); numeric strings: ${stringNums.slice(0, 3).join(', ') || 'none'}`, '0 and 0')).toEqual({ labelled: 0, stringNums: 0 });
  });

  test('[DATA] a portfolio mouse sweep sends no per-card hover events', { tag: '@target', annotation: [...finding('analytics-code#25: unthrottled per-card portfolio_view on mouseenter'), ...plan('DATA-11')] }, async ({ page, safety }, info) => {
    prodOnly();
    test.skip(info.project.name !== 'laptop', 'hover needs a mouse');
    await openExperience(page, '/portfolio');
    await acceptIfAsked(page); // judge what a consenting visitor's analytics says
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('portfolio_page');
    const HOVER = /^(portfolio_view|item_inspect)$/; // before DATA-11 / after it (item_inspect needs a 600 ms dwell)
    const before = (await dlEvents(page)).filter((e) => HOVER.test(e.name)).length;
    const vp = page.viewportSize();
    for (let y = 0.3; y <= 0.8; y += 0.25) { await page.mouse.move(20, vp.height * y); await page.mouse.move(vp.width - 20, vp.height * y, { steps: 40 }); }
    await waitNetworkQuiet(safety, { quietMs: 2500, maxMs: 10_000 });
    const n = (await dlEvents(page)).filter((e) => HOVER.test(e.name)).length - before;
    expect(n, measured(`${n} hover events (portfolio_view / item_inspect) from three mouse sweeps without a click`, '0')).toBe(0);
  });
});

test.describe('privacy and embeds (every build)', () => {
  // Two ways to close it: remove Clarity (DATA-02's end state), or keep it and mask the field. The source of the
  // build under test (SITE_REPO) says which applies, since a local build compiles Clarity out either way.
  test('[DATA] Clarity cannot record the subscribe email: Clarity is gone, or the input carries data-clarity-mask', { tag: '@target', annotation: [...finding('analytics-code#22: Clarity runs with no masking attributes'), ...plan('DATA-02')] }, async ({ page }, info) => {
    test.skip(info.project.name !== 'laptop', 'the popup form is shared markup');
    const pkg = exists('package.json') ? JSON.parse(read('package.json')) : {};
    const dep = Boolean({ ...pkg.dependencies, ...pkg.devDependencies }['@microsoft/clarity']);
    const code = grep(/@microsoft\/clarity|clarity\.ms|window\.clarity\b|Clarity\.(init|consent)\(/).length;
    if (!dep && !code) {
      expect(true, measured('no @microsoft/clarity dependency and no Clarity code in src: nothing records the field', 'Clarity removed, or the email masked')).toBe(true);
      return;
    }
    await openExperience(page, '/');
    await openSubscribePopup(page);
    const r = await page.evaluate(() => [...document.querySelectorAll('input[name="EMAIL"], input[type="email"]')].map((i) => Boolean(i.closest('[data-clarity-mask="true"], [data-clarity-mask="True"]'))));
    expect(r.length, 'email inputs in the page').toBeGreaterThan(0);
    expect(r.filter((x) => !x).length, measured(`Clarity ships (dependency ${dep}, ${code} source lines); ${r.filter((x) => !x).length}/${r.length} email inputs without data-clarity-mask`, '0')).toBe(0);
  });

  test('[PERF] hovering a talk thumbnail loads no YouTube player', { tag: '@target', annotation: finding('analytics-code#24: hover loads an autoplaying YouTube player') }, async ({ page, safety }, info) => {
    test.skip(info.project.name !== 'laptop', 'hover needs a mouse');
    await openExperience(page, '/insights');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('insights_page');
    const thumb = page.locator('img[src*="img.youtube.com"]').filter({ visible: true }).first();
    await expect(thumb, 'a talk thumbnail on screen').toBeVisible({ timeout: 15_000 });
    const n0 = safety.all.filter((r) => /youtube(-nocookie)?\.com\/embed/.test(r.url)).length;
    await thumb.hover();
    await page.waitForTimeout(1500); // the component waits 500 ms before mounting the player
    const frames = await page.locator('iframe[src*="youtube"]').count();
    const reqs = safety.all.filter((r) => /youtube(-nocookie)?\.com\/embed/.test(r.url)).length - n0;
    expect(frames + reqs, measured(`after a hover: ${frames} YouTube iframes, ${reqs} embed requests`, '0 before a click')).toBe(0);
  });
});
