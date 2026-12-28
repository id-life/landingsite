// A narrow desktop window uses the phone deck but still has a mouse and keyboard.
import { test, expect } from '../../lib/fixtures.mjs';
import { plan } from '../../lib/annotate.mjs';
import { expectSectionInView, openExperience, waitExperienceReady, waitScrollIdle, wheelFlick } from '../../lib/experience.mjs';
import { waitStable } from '../../lib/phone.mjs';
import { SITE } from '../../lib/site.mjs';
import { NO_WEBGL } from '../../lib/spies.mjs';

test.use({ viewport: { width: 674, height: 505 } });
const guard = { tag: '@guard', annotation: plan('RWD-02', 'NAV-03', 'NAV-06') };

async function wheelBurst(page) {
  // One trackpad flick, including its tail. Explicit timestamps keep a slow runner from splitting the gesture.
  const cdp = await page.context().newCDPSession(page);
  try {
    const start = Date.now() / 1000;
    for (const [i, deltaY] of [150, 110, 75, 48, 30, 20, 12, 6].entries()) {
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseWheel', x: 337, y: 252, deltaX: 0, deltaY, timestamp: start + i * 0.02,
      });
    }
  } finally {
    await cdp.detach();
  }
}

async function firstPortfolioPage(page) {
  await expect(page).toHaveURL(/\/portfolio\/?$/);
  // Portfolio's inner pages share a URL. Give a wrongly queued second step time to land before checking the pager.
  await waitStable(page, { quietMs: 1300 });
  await expect(page.getByRole('button', { name: 'Previous: Mission section' })).toBeVisible();
}

async function backOnHero(page) {
  await expect(page).toHaveURL(SITE + '/');
  await expect(page.getByRole('button', { name: 'START' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-section-phase', 'idle');
}

for (const webgl of [true, false]) {
  test(`[NAV] 674x505 ${webgl ? '3D' : 'poster'}: one wheel gesture steps once and the reverse returns home`, guard, async ({ page }) => {
    if (!webgl) await page.addInitScript(NO_WEBGL);
    await openExperience(page);
    await expect(page.locator('html')).toHaveAttribute('data-webgl', webgl ? '1' : '0');
    await expect(page.locator('#mobile-nav')).toBeVisible();
    await wheelBurst(page);
    await firstPortfolioPage(page);
    await wheelFlick(page, -300);
    await backOnHero(page);
  });
}

test('[NAV] keyboard steps in a narrow window and widening restores a single desktop wheel step', guard, async ({ page }) => {
  await openExperience(page);
  await expect(page.locator('#mobile-nav')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await firstPortfolioPage(page);
  await page.keyboard.press('PageUp');
  await backOnHero(page);
  await page.setViewportSize({ width: 1060, height: 650 });
  await expect(page.locator('#nav')).toBeVisible();
  await waitExperienceReady(page);
  await waitScrollIdle(page);
  await wheelFlick(page);
  await waitScrollIdle(page);
  await expectSectionInView(page, 'portfolio_page');
  await expect(page).toHaveURL(/\/portfolio\/?$/);
});
