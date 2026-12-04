// WebKit depth (Playwright's patched WebKit build with iPhone 15 / iPad Pro 11 emulation; NOT branded
// Safari and not a device: playwright.dev/docs/browsers). Touch through page.touchscreen.tap only (no
// CDP in WebKit). Runs only in the webkit-* projects (@webkit).
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { activeSection, expectSectionInView, navItems, openExperience, phoneState, POPUP_OPEN, tapNext, tapStart, waitScrollIdle } from '../../lib/experience.mjs';
import { visibleTexts, waitStable } from '../../lib/phone.mjs';
import { SECTIONS, SITE } from '../../lib/site.mjs';

const WK = 'gsap-scroll#3, quality-hygiene-a11y#2, gl-3d#8: Safari/WebKit is the iPhone and iPad engine';
const onlyOn = (name) => test.skip(test.info().project.name !== name, `${name} only`);
/** The iPad held on its side: Playwright's iPad Pro 11 is upright (834x1194), which by the owner's rule of 2026-11-18
 *  gets the phone version (no #nav; the phone's rows cover it); turned, 1194x834, it gets the laptop version and its
 *  nav, which these rows tap. */
const onItsSide = (page) => { const v = page.viewportSize(); return v.height > v.width ? page.setViewportSize({ width: v.height, height: v.width }) : null; };

test.describe('webkit depth', () => {
  test('[NAV] WebKit iPhone: the next arrow walks the six sections in order @webkit', { tag: '@guard', annotation: finding(WK, 'lib/mobile-nav.mjs walk (Chrome twin: experience.phone.spec.mjs)') }, async ({ page }) => {
    onlyOn('webkit-iphone');
    await openExperience(page, '/');
    await tapStart(page);
    await expect.poll(async () => (await phoneState(page)).path, { timeout: 10_000 }).toBe('/portfolio');
    const seen = ['/portfolio'];
    const sig = async () => `${(await phoneState(page)).path}|${await visibleTexts(page)}`;
    for (let i = 0; i < 24 && seen[seen.length - 1] !== '/connect'; i += 1) {
      await waitStable(page, { quietMs: 1000 });
      const before = await sig();
      await expect(async () => { await tapNext(page); await expect.poll(sig, { timeout: 4000 }).not.toBe(before); }).toPass({ timeout: 20_000, intervals: [500] });
      const p = (await phoneState(page)).path;
      if (p !== seen[seen.length - 1]) seen.push(p);
    }
    expect(seen).toEqual(['/portfolio', '/insights', '/spectrum', '/presence', '/digitaltwin', '/connect']);
  });

  for (const s of SECTIONS.slice(1)) {
    test(`[NAV] WebKit iPhone: deep link ${s.href} shows that section @webkit`, { tag: '@guard', annotation: finding(WK, 'Chrome twin: experience.phone.spec.mjs deep links') }, async ({ page }) => {
      onlyOn('webkit-iphone');
      await openExperience(page, s.href);
      await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe(s.id);
    });
  }

  test('[CON] WebKit iPhone: /news, an article and an episode render their text @webkit', { tag: '@guard', annotation: finding(WK, 'RUN/webkit/*-news-10s.png') }, async ({ page }) => {
    onlyOn('webkit-iphone');
    for (const p of ['/news', '/news/immortal-dragons-news-and-updates', '/podcast/56']) {
      await page.goto(`${SITE}${p}`);
      await page.waitForLoadState('load');
      await expect(page.locator('h1').first()).toBeVisible({ timeout: 15_000 });
      expect(await page.evaluate(() => document.body.innerText.length), p).toBeGreaterThan(400);
    }
  });

  test('[NAV] WebKit iPad on its side: nav taps reach each section and set the URL @webkit', { tag: '@guard', annotation: finding(WK, 'Chrome twin: experience.tablet.spec.mjs nav taps') }, async ({ page }) => {
    onlyOn('webkit-ipad');
    await onItsSide(page);
    await openExperience(page, '/');
    for (const s of [...SECTIONS.slice(1), SECTIONS[0]]) {
      await navItems(page).filter({ hasText: s.label }).first().tap();
      await expect(page).toHaveURL(new RegExp(s.href === '/' ? '/$' : `${s.href}$`));
      await expectSectionInView(page, s.id);
      await waitScrollIdle(page);
    }
  });

  test('[NAV] WebKit iPad on its side: after nav taps Portfolio then Insights, Back returns to Portfolio @webkit', { tag: '@target', annotation: finding('routing-nav-state#2, routing-nav-state#14', WK) }, async ({ page }) => {
    onlyOn('webkit-ipad');
    await onItsSide(page);
    await openExperience(page, '/');
    const go = async (s) => { await navItems(page).filter({ hasText: s.label }).first().tap(); await expectSectionInView(page, s.id); await waitScrollIdle(page); };
    await go(SECTIONS[1]);
    const at = await page.evaluate(() => Math.round(scrollY));
    await go(SECTIONS[2]);
    await page.goBack();
    await waitScrollIdle(page, { quietMs: 1500 });
    const s = await page.evaluate(() => ({ y: Math.round(scrollY), path: location.pathname }));
    const ok = s.path === '/portfolio' && Math.abs(s.y - at) <= 60 && (await activeSection(page)) === 'portfolio_page';
    expect(ok, measured(`after Back: ${s.path} at scrollY ${s.y} (landing ${at})`, `/portfolio at scrollY ${at} +-60`)).toBe(true);
  });
});

test.describe('webkit popup', () => {
  test.use({ popup: true });
  // Retired 2026-11-18 (round q), overruled by the owner, answer 5c: "5c opens by itself)."
});
