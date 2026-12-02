// Content-page defects (device-independent, measured on the laptop profile).
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { SITE } from '../../lib/site.mjs';

test.describe('content page targets', () => {
  // Retired 2026-11-18 (round q), overruled by the owner, answer 5d: "5d open new tab" (episode links open a new tab, as on his site). Held by
  // specs/browser/owner-5d-new-tab.lp.spec.mjs, with the held bar that every new tab carries noopener.

  test('[NAV] news cards are real anchors', { tag: '@target', annotation: finding('analysis quality-hygiene-a11y#5: news cards are onClick divs', 'analysis seo-geo-code#5') }, async ({ page }) => {
    await page.goto(`${SITE}/news`);
    await expect.poll(() => page.locator('h3').filter({ visible: true }).count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(6);
    const r = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('h2, h3')].filter((h) => h.getBoundingClientRect().height > 0 && h.textContent.trim().length > 8 && !/join our|subscribe/i.test(h.textContent));
      return { total: cards.length, linked: cards.filter((h) => h.closest('a[href]')).length };
    });
    expect(r.linked, measured(`${r.linked}/${r.total} card headings sit inside an <a href>`, `all ${r.total}`)).toBe(r.total);
  });

  test('[NAV] an unknown podcast id shows a designed not-found page', { tag: '@target', annotation: finding('EVIDENCE.md: unknown /podcast/<id> returns HTTP 500') }, async ({ page }) => {
    const res = await page.goto(`${SITE}/podcast/999999`);
    const status = res.status();
    const back = await page.locator('a[href="/podcast"], a[href="/"], a[href^="/podcast?"]').count();
    const ok = status === 404 && back > 0;
    expect(ok, measured(`HTTP ${status}, ${back} links back into the site`, 'HTTP 404 with a link back to /podcast or /')).toBe(true);
  });
});
