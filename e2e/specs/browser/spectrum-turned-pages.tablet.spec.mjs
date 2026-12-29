// A tablet turned to landscape and back keeps the inner page of a paged section, and its arrows still know the pages
// (2026-12-29: back upright on Spectrum's fifth or sixth page, the first tap on the up arrow left Spectrum for
// Insights. The phone deck, put back on its section after the turn, reset the section's page count to none).
import { test, expect } from '../../lib/fixtures.mjs';
import { plan } from '../../lib/annotate.mjs';
import { SITE } from '../../lib/site.mjs';

const guard = { tag: '@guard', annotation: plan('NAV-02') };
const arrow = (page, name) => page.getByRole('button', { name });

for (const target of [5, 6]) {
  test(`[NAV] turned and turned back on Spectrum's page ${target}, the arrows still turn its pages`, guard, async ({ page }, info) => {
    test.skip(info.project.name !== 'tablet-upright', 'An upright tablet shows the phone deck and turns into the laptop deck');
    const upright = page.viewportSize();
    await page.goto(`${SITE}/spectrum`, { waitUntil: 'domcontentloaded' });
    await expect(arrow(page, /^Next page, 2 of \d+ in this section$/)).toBeVisible({ timeout: 30_000 });
    const total = Number((await arrow(page, /^Next page, 2 of/).getAttribute('aria-label')).match(/of (\d+)/)[1]);
    expect(total).toBeGreaterThanOrEqual(target);
    for (let at = 1; at < target; at += 1) {
      await arrow(page, new RegExp(`^Next page, ${at + 1} of ${total} in this section$`)).tap();
      await expect(arrow(page, new RegExp(`^Previous page, ${at} of ${total} in this section$`))).toBeVisible();
    }

    await page.setViewportSize({ width: upright.height, height: upright.width });
    await expect(page.locator('html')).toHaveAttribute('data-tree', 'desktop');
    await page.setViewportSize(upright);
    await expect(page.locator('html')).toHaveAttribute('data-tree', 'phone');

    // Still on the same page of Spectrum, and the arrows name its pages, not the neighbouring sections.
    const up = arrow(page, new RegExp(`^Previous page, ${target - 1} of ${total} in this section$`));
    await expect(up).toBeVisible();
    if (target < total) await expect(arrow(page, new RegExp(`^Next page, ${target + 1} of ${total} in this section$`))).toBeVisible();
    else await expect(arrow(page, /^Next: Presence section$/)).toBeVisible();

    await up.tap();
    await expect(arrow(page, new RegExp(`^Next page, ${target} of ${total} in this section$`))).toBeVisible();
    await expect(page).toHaveURL(/\/spectrum\/?$/);
    // And down again: the page the tablet was turned on. Steps are at least 1 s apart, and a tap on the other arrow
    // inside that second is ignored (src/motion/phoneStep.ts), so the second tap waits it out.
    await page.waitForTimeout(1200);
    await arrow(page, new RegExp(`^Next page, ${target} of ${total} in this section$`)).tap();
    await expect(up).toBeVisible();
    await expect(page).toHaveURL(/\/spectrum\/?$/);
  });
}
