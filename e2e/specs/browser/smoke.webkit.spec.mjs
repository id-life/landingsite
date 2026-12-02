// WebKit smoke subset (Playwright WebKit with iPhone 15 and iPad Pro 11 emulation; macOS WebKit,
// not a physical device). Runs only in the webkit-* projects.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { openExperience } from '../../lib/experience.mjs';
import { edgeInk } from '../../lib/pixels.mjs';
import { ruleDeck, SITE } from '../../lib/site.mjs';

test.describe('webkit smoke', () => {
  // The deck each profile gets is the owner's rule of 2026-11-18 (lib/site.mjs ruleDeck): the iPhone and the iPad Pro
  // 11, held upright (834x1194), both get the phone deck. Until then the iPad got the desktop deck.
  test('[RWD] the experience loads in WebKit @webkit', { tag: '@guard', annotation: finding('RUN/webkit/summary.json') }, async ({ page }) => {
    await openExperience(page, '/');
    const tree = await page.evaluate(() => (document.querySelector('#nav') ? 'desktop' : 'phone'));
    const { width, height } = page.viewportSize();
    expect(tree, `the deck the owner's rule gives ${width}x${height}`).toBe(ruleDeck(width, height));
  });

  test('[CON] /podcast lists episodes in WebKit @webkit', { tag: '@guard', annotation: finding('RUN/webkit/*-podcast-10s.png') }, async ({ page }) => {
    await page.goto(`${SITE}/podcast`);
    // Numeric episode links only (the Long Talk tab is /podcast/long-talk since SEO-09).
    await expect.poll(() => page.locator('a[href^="/podcast/"]').evaluateAll((as) => as.filter((a) => /^\/podcast\/\d+/.test(a.getAttribute('href'))).length), { timeout: 15_000 }).toBeGreaterThanOrEqual(10);
  });

  // Kept on 2026-11-18 (the lead): the iPad here is held upright, which gets the phone deck under the owner's rule, where
  // text can only grow with the window; on a tablet on its side such a floor would contradict him, and the side font
  // guard (wave1-font.all) holds each text to his site in the same window instead.
  test('[RWD] root font-size is at least 14 px in WebKit @webkit', { tag: '@target', annotation: finding('EVIDENCE.md: WebKit desktop tree at iPad widths with a 6.9 px root font') }, async ({ page }) => {
    test.skip(test.info().project.name !== 'webkit-ipad', 'the iPad profile (held upright)');
    await openExperience(page, '/');
    const px = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    expect(px, measured(`${px.toFixed(1)} px`, '>= 14 px')).toBeGreaterThanOrEqual(14);
  });

  // Observed 2026-11-14: with Playwright's iPhone 15 profile (393x659, i.e. Safari with its toolbars) the
  // wordmark fits; it is clipped in the 390x844 Chrome phone profile and in WebKit at iPad width.
  test('[VIS] the hero wordmark stays inside the viewport on WebKit iPhone @webkit', { tag: '@guard', annotation: finding('observed 2026-11-14: wordmark inside the 393x659 viewport, rendered (band ink present)') }, async ({ page }) => {
    test.skip(test.info().project.name !== 'webkit-iphone', 'iPhone profile only');
    await openExperience(page, '/');
    await expect.poll(() => page.evaluate(() => scrollY), { timeout: 5000 }).toBeLessThan(5);
    const ink = await edgeInk(page, { yFrom: 0.35, yTo: 0.65 });
    expect(ink.bandInk, 'the wordmark must be rendered').toBeGreaterThan(2000);
    expect(ink.left + ink.right).toBeLessThanOrEqual(20);
  });

  test('[VIS] the hero wordmark is inside the viewport in WebKit @webkit', { tag: '@target', annotation: finding('EVIDENCE.md: WebKit hero wordmark clipped on both sides at iPad widths') }, async ({ page }) => {
    test.skip(test.info().project.name !== 'webkit-ipad', 'iPad profile (the iPhone profile is guarded above)');
    await openExperience(page, '/');
    await expect.poll(() => page.evaluate(() => scrollY), { timeout: 5000 }).toBeLessThan(5);
    const ink = await edgeInk(page, { yFrom: 0.35, yTo: 0.65 });
    expect(ink.bandInk, 'the wordmark must be rendered (dark pixels in the band) before its edges are judged').toBeGreaterThan(2000);
    expect(ink.left + ink.right, measured(`${ink.left}/${ink.right} dark px on the left/right edge`, '<= 20')).toBeLessThanOrEqual(20);
  });
});
