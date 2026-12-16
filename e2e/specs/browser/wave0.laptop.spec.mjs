// Wave-0 roadmap items, laptop only: the NAV-03 regressions as guards (green on the baseline build, red
// while improve/roadmap still has them) and the ENG-06 javascript: URL target. Each test names its plan
// item in a 'plan' annotation; the wave gate links items to tests by these exact titles.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, measureScroll, openExperience, waitScrollIdle } from '../../lib/experience.mjs';
import { SECTIONS } from '../../lib/site.mjs';

const ORDER = SECTIONS.map((s) => s.id);
/** Index of the section holding the viewport centre (desktop tree), -1 if none. */
const sectionIndex = async (page) => ORDER.indexOf(await activeSection(page));

const INSIGHTS_OK = () => {
  const s = document.getElementById('insights_page');
  const r = s?.getBoundingClientRect();
  const nav = document.getElementById('nav');
  return {
    path: location.pathname,
    centre: Boolean(r && r.top <= innerHeight / 2 && r.bottom > innerHeight / 2 && r.left <= innerWidth / 2 && r.right > innerWidth / 2),
    navOpacity: nav ? getComputedStyle(nav).opacity : null,
  };
};

test.describe('wave 0 navigation (laptop)', () => {
  test('[NAV] after News & Talks VIEW ALL and Back, /insights shows its section and the nav within 2 s', { tag: ['@guard', '@timing'], annotation: [...finding('NAV-03 (1): wave 0 opens /news in the same tab; Back returns to a hero with no nav'), ...plan('NAV-03')] }, async ({ page, context }) => {
    await openExperience(page, '/insights');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('insights_page');
    await waitScrollIdle(page, { quietMs: 1500 });
    const btn = page.getByText(/^view all$/i).filter({ visible: true }).first();
    await expect(btn).toBeVisible({ timeout: 10_000 });
    const popup = context.waitForEvent('page', { timeout: 4000 }).catch(() => null);
    await btn.click();
    const opened = await popup;
    let how;
    if (opened) {
      // Baseline: /news opens in a new tab, so this tab never left /insights; there is nothing to go Back from.
      how = 'new tab (this tab stayed)';
      await opened.close();
    } else {
      await expect.poll(() => page.evaluate(() => location.pathname), { timeout: 15_000, message: 'VIEW ALL should open /news' }).toBe('/news');
      await page.waitForLoadState('load');
      await page.waitForTimeout(1000);
      how = 'same tab, then Back';
      await page.goBack({ waitUntil: 'commit' });
    }
    const t0 = Date.now();
    let s = await page.evaluate(INSIGHTS_OK);
    try { await expect.poll(async () => { s = await page.evaluate(INSIGHTS_OK); return s.path === '/insights' && s.centre && s.navOpacity === '1'; }, { timeout: 2000, intervals: [100] }).toBe(true); } catch { /* measured below */ }
    expect(s.path === '/insights' && s.centre && s.navOpacity === '1', measured(`${how}: after ${Date.now() - t0} ms path ${s.path}, #insights_page at the centre ${s.centre}, #nav opacity ${s.navOpacity}`, '/insights, centred, nav opacity 1 within 2 s')).toBe(true);
  });

  // 6 notches of 120 px, back to back like a fast mouse-wheel spin (probes/NAV/w2-desk-4541.log B). Dispatched through
  // CDP with an explicit timestamp per event, exactly 10 ms apart, as the stream test below does: the site ends a
  // gesture after 200 ms of wheel silence by event.timeStamp, and with page.mouse.wheel a runner stall under load
  // showed up as a gap, so a loaded machine saw two gestures ([2, 1, 2] in full runs, [1, 1, 1] alone). The bar is
  // unchanged; the page-side gap check proves the timestamps arrived.
  test('[NAV] a 6 x 120 px wheel burst moves exactly one section (3 of 3)', { tag: '@guard', annotation: [...finding('NAV-03 (3): the input lock ends after 0.9 s; a 6-notch burst moved 2 sections on wave 0 (production 1)'), ...plan('NAV-03', 'MOT-01')] }, async ({ page }) => {
    test.setTimeout(240_000);
    const moves = []; const gaps = [];
    for (let run = 0; run < 3; run += 1) {
      await openExperience(page, '/');
      await waitScrollIdle(page, { quietMs: 1500 });
      const i0 = await sectionIndex(page);
      await page.mouse.move(720, 450);
      await page.evaluate(() => { window.__wheelTs = []; addEventListener('wheel', (e) => window.__wheelTs.push(e.timeStamp), { capture: true, passive: true }); });
      const cdp = await page.context().newCDPSession(page);
      const t0 = Date.now() / 1000;
      await measureScroll(page, async () => {
        for (let k = 0; k < 6; k += 1) await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 720, y: 450, deltaX: 0, deltaY: 120, timestamp: t0 + k * 0.01 });
      }, { quietMs: 1500, maxMs: 9000 });
      await cdp.detach();
      const ts = await page.evaluate(() => window.__wheelTs);
      gaps.push(Math.max(0, ...ts.slice(1).map((t, i) => t - ts[i])));
      moves.push((await sectionIndex(page)) - i0);
    }
    expect(Math.max(...gaps), `page-side gap between burst events (ms): ${gaps.map((g) => g.toFixed(1)).join(', ')}`).toBeLessThan(25);
    expect(moves, measured(`sections moved per burst: [${moves.join(', ')}] (largest page-side event gap ${Math.max(...gaps).toFixed(1)} ms)`, '[1, 1, 1]')).toEqual([1, 1, 1]);
  });

  // The 45-event decaying stream of probes/NAV/w2-desk-wheel2.mjs (80 px decaying by 0.92 per event): a
  // trackpad flick. Production moved 2 sections, wave 0 moved 4. Dispatched through CDP with an explicit
  // timestamp per event, exactly 20 ms apart: the site ends a gesture after 200 ms of wheel silence measured
  // on event.timeStamp, so a runner stall under load must not show up as a gap (verified 2026-11-15: explicit
  // timestamps reach event.timeStamp, 20 ms apart even across a 600 ms stall in the runner).
  test('[NAV] a 3 s trackpad-style wheel stream moves exactly one section (3 of 3)', { tag: ['@target', '@timing'], annotation: [...finding('NAV-03 (3): a long gesture steps again after the lock ends (production 2 sections, wave 0 4)'), ...plan('NAV-03')] }, async ({ page }) => {
    test.setTimeout(240_000);
    const moves = []; const gaps = [];
    for (let run = 0; run < 3; run += 1) {
      await openExperience(page, '/');
      await waitScrollIdle(page, { quietMs: 1500 });
      const i0 = await sectionIndex(page);
      await page.mouse.move(720, 450);
      await page.evaluate(() => { window.__wheelTs = []; addEventListener('wheel', (e) => window.__wheelTs.push(e.timeStamp), { capture: true, passive: true }); });
      const cdp = await page.context().newCDPSession(page);
      const t0 = Date.now() / 1000;
      await measureScroll(page, async () => {
        for (let k = 0; k < 45; k += 1) await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 720, y: 450, deltaX: 0, deltaY: Math.round(80 * 0.92 ** k) + 1, timestamp: t0 + k * 0.02 });
      }, { quietMs: 1500, maxMs: 12_000 });
      await cdp.detach();
      const ts = await page.evaluate(() => window.__wheelTs);
      gaps.push(Math.max(0, ...ts.slice(1).map((t, i) => t - ts[i])));
      moves.push((await sectionIndex(page)) - i0);
    }
    expect(Math.max(...gaps), `page-side gap between stream events (ms): ${gaps.map((g) => g.toFixed(1)).join(', ')}`).toBeLessThan(25);
    expect(moves, measured(`sections moved per stream: [${moves.join(', ')}] (largest page-side event gap ${Math.max(...gaps).toFixed(1)} ms)`, '[1, 1, 1]')).toEqual([1, 1, 1]);
  });
});

test.describe('wave 0 content safety (laptop)', () => {
  // /insights fetches /insights/with-geo in the browser, so route.fulfill reaches it. The real payload is
  // fetched and one press item gets a javascript: URL (no other change), shown first.
  test('[ENG] a javascript: URL in the Insights data renders as a non-link and clicking it navigates nowhere', { tag: '@target', annotation: [...finding('ENG-06: API URLs go straight into window.open and location.href'), ...plan('ENG-06')] }, async ({ page, context }) => {
    const TITLE = 'Probe item with a javascript URL';
    let injected = false;
    await page.route(/\/insights\/with-geo(\?|$)/, async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      const items = Array.isArray(body?.data) ? body.data : [];
      const it = items.find((x) => x.contentType !== 'geo' && x.url && !/youtu/.test(x.url));
      if (it) { it.url = 'javascript:window.__jsUrlRan=1;alert(1)'; it.title = TITLE; it.isTop = true; it.sequence = -1; injected = true; }
      await route.fulfill({ response: res, json: body });
    });
    const dialogs = [];
    page.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
    const pages0 = context.pages().length;
    await openExperience(page, '/insights');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('insights_page');
    await expect.poll(() => injected, { timeout: 15_000, message: 'the Insights payload should be intercepted' }).toBe(true);
    const card = page.getByText(TITLE).filter({ visible: true }).first();
    await expect(card, 'the probe item is rendered').toBeVisible({ timeout: 15_000 });
    const asLink = await card.evaluate((el) => Boolean(el.closest('a[href^="javascript:" i]')));
    const url0 = page.url();
    const popup = context.waitForEvent('page', { timeout: 3000 }).catch(() => null);
    await card.click();
    const opened = await popup;
    await page.waitForTimeout(1500);
    const ran = await page.evaluate(() => Boolean(window.__jsUrlRan)).catch(() => false);
    const r = { asLink, newTab: Boolean(opened) || context.pages().length > pages0, navigated: page.url() !== url0, dialogs: dialogs.length, ran };
    if (opened) await opened.close().catch(() => {});
    expect(r, measured(`javascript: link element ${r.asLink}; click opened a tab ${r.newTab}, navigated ${r.navigated}, dialogs ${r.dialogs}, script ran ${r.ran}`, 'non-link, no tab, no navigation, no dialog')).toEqual({ asLink: false, newTab: false, navigated: false, dialogs: 0, ran: false });
  });
});
