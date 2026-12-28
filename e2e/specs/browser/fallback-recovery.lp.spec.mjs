// Exercise the failed resource, not just the absence of a loader. Playwright's toBeVisible also matches
// opacity:0, so check the actual backing art after its canvas goes away.
import { test, expect } from '../../lib/fixtures.mjs';
import { plan } from '../../lib/annotate.mjs';
import { deckOf, SITE } from '../../lib/site.mjs';
import { NO_WEBGL } from '../../lib/spies.mjs';

const guard = { tag: '@guard', annotation: plan('ENG-02') };
const open = (page, path = '/') => page.goto(SITE + path, { waitUntil: 'domcontentloaded' });
const dragon = (page) => page.locator('.hero-art:visible > span');
const hasPicture = (img) => img.naturalWidth > 0 && img.checkVisibility({ opacityProperty: true, visibilityProperty: true });

async function expectStillHero(page) {
  await expect(page.locator('#hero-poster')).toHaveAttribute('data-shown', 'true', { timeout: 25_000 });
  await expect(page.locator('header[data-experience-header]')).toHaveCSS('opacity', '1');
  await expect(dragon(page)).toHaveCSS('background-image', /url\(.+hero-dragon-/);
  await dragon(page).evaluate(async (el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) throw new Error('Dragon is hidden');
    const img = new Image();
    img.src = getComputedStyle(el).backgroundImage.slice(5, -2);
    await img.decode();
  });
}

async function failAsset(page, pattern) {
  const failed = page.waitForResponse((res) => pattern.test(res.url()) && res.status() === 503);
  await page.route(pattern, (route) => route.fulfill({ status: 503, body: 'Unavailable' }));
  await Promise.all([open(page), failed]);
}

test('[ENG] the poster and navigation survive a missing animation script', guard, async ({ page }, info) => {
  await page.addInitScript(NO_WEBGL);
  await failAsset(page, /\/static-motion(?:\.[^/?]+)?\.js(?:\?|$)/);
  await expectStillHero(page);
  if (deckOf(info) === 'phone') await page.getByText('START', { exact: true }).tap();
  else await page.locator('header a[href="/portfolio"]').click();
  await expect(page).toHaveURL(/\/portfolio\/?$/);
});

for (const path of ['/', '/connect']) {
  test(`[MOT] switching to reduced motion restores the still on ${path}`, guard, async ({ page }) => {
    await page.addInitScript(NO_WEBGL);
    await open(page, path);
    const hero = path === '/';
    const still = hero ? dragon(page) : page.locator('[data-connect-still] img');
    const canvas = page.locator(hero ? '.hero-art canvas' : '[data-connect-still] canvas');
    await expect(canvas).toBeVisible();
    // First wait for the player to replace the still, otherwise the test only covers reduced motion at startup.
    if (hero) await expect(still).toHaveCSS('background-image', 'none');
    else await expect(still).toHaveCSS('opacity', '0');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(canvas).toHaveCount(0);
    if (hero) await expectStillHero(page);
    else {
      await expect(still).toHaveCSS('opacity', '1');
      await expect.poll(() => still.evaluate(hasPicture)).toBe(true);
    }
  });
}

test('[ENG] a stalled dragon shows a poster until the real model arrives', guard, async ({ page }) => {
  const release = Promise.withResolvers();
  let held = false;
  await page.route(/\/models\/hero(?:\.[^/?]+)?\.glb(?:\?|$)/, async (route) => {
    held = true;
    await release.promise;
    await route.fallback();
  });
  try {
    await open(page);
    await expectStillHero(page);
    expect(held).toBe(true);
  } finally {
    release.resolve();
  }
  await expect(page.locator('#hero-poster')).toHaveCSS('opacity', '0');
  await expect(page.locator('#vision-canvas canvas')).toBeVisible();
  await expect(page.locator('header[data-experience-header]')).toHaveCSS('opacity', '1');
});

test('[ENG] a broken phone wordmark reveals the poster without waiting for the 15 s timeout', guard, async ({ page }, info) => {
  test.skip(deckOf(info) !== 'phone', 'Phone SVG loader');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await failAsset(page, /\/svgs\/logo-en\.svg(?:\?|$)/);
  await expect(page.locator('#hero-poster')).toHaveAttribute('data-shown', 'true', { timeout: 10_000 });
  await expectStillHero(page);
});

test('[ENG] a failed Twin renderer shows the avatar without the 3D controls', guard, async ({ page }, info) => {
  test.skip(deckOf(info) !== 'desktop', 'Only the desktop avatar has a WebGL canvas');
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (/webgl/i.test(kind) && this.closest('#model-canvas')) {
        window.__twinContextDenied = true;
        return null;
      }
      return get.call(this, kind, ...args);
    };
  });
  await open(page, '/digitaltwin');
  const portrait = page.locator('img[src$="/twin/model/safari/M0.png"]');
  await expect(portrait).toBeInViewport();
  await expect.poll(() => portrait.evaluate(hasPicture)).toBe(true);
  expect(await page.evaluate(() => window.__twinContextDenied)).toBe(true);
  await expect(page.locator('#switch-skin')).toHaveCount(0);
  await expect(page.locator('header[data-experience-header]')).toHaveCSS('opacity', '1');
});
