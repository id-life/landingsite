// The WebGL experience on the laptop profile (1440x900, mouse + wheel, desktop tree).
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { activeSection, expectSectionInView, measureScroll, navItems, openExperience, state, waitScrollIdle, wheelFlick } from '../../lib/experience.mjs';
import { SECTIONS } from '../../lib/site.mjs';

const median = (xs) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];

test.describe('experience (laptop)', () => {
  test('[NAV] hero and nav appear after the loader', { tag: '@guard', annotation: finding('RUN/pages/desktop/home/timeline-*.jpg', 'src/components/nav/PCNav.tsx') }, async ({ page }) => {
    await openExperience(page, '/');
    await expect(navItems(page)).toHaveCount(7);
    await expect(navItems(page).first()).toBeVisible();
    expect(await activeSection(page)).toBe('vision_page');
  });

  test('[NAV] nav has the seven items with the hrefs of nav.ts', { tag: '@guard', annotation: finding('landingsite/src/components/nav/nav.ts NAV_LIST') }, async ({ page }) => {
    await openExperience(page, '/');
    // The seven section links, in order. Other items may sit beside them: NAV-04 adds News and Podcast.
    const all = await navItems(page).evaluateAll((as) => as.map((a) => ({ text: a.textContent.trim(), href: a.getAttribute('href') })));
    const hrefs = new Set(SECTIONS.map((s) => s.href));
    const items = all.filter((i) => hrefs.has(i.href));
    expect(items.map((i) => i.href)).toEqual(SECTIONS.map((s) => s.href));
    SECTIONS.forEach((s, i) => expect(items[i].text).toMatch(s.label));
  });

  test('[NAV] clicking each nav item sets its URL and brings its section into view', { tag: ['@guard', '@gpu'], annotation: finding('EVIDENCE.md: nav click arrives in under 0.5 s and pushes the section URL') }, async ({ page }) => {
    await openExperience(page, '/');
    for (const s of [...SECTIONS.slice(1), SECTIONS[0]]) {
      await navItems(page).filter({ hasText: s.label }).first().click();
      await expect(page).toHaveURL(new RegExp(`${s.href === '/' ? '/$' : `${s.href}$`}`));
      await expectSectionInView(page, s.id);
      await waitScrollIdle(page);
    }
  });

  for (const s of SECTIONS.slice(1)) {
    test(`[NAV] deep link ${s.href} lands on #${s.id}`, { tag: '@guard', annotation: finding('RUN/figures/overview deep links; lib/devices.mjs ROUTES') }, async ({ page }) => {
      await openExperience(page, s.href);
      await expectSectionInView(page, s.id, 20_000);
    });
  }

  test('[NAV] one wheel flick advances exactly one section', { tag: '@guard', annotation: finding('src/hooks/anim/useScrollSmootherAction.tsx', 'RUN/pages/desktop/home/journey-NN.jpg') }, async ({ page }) => {
    await openExperience(page, '/');
    await waitScrollIdle(page);
    await measureScroll(page, () => wheelFlick(page), { quietMs: 1200 });
    expect(await activeSection(page)).toBe('portfolio_page');
  });

  test('[MOT] a laptop wheel step follows the original two-second timing (median of 3)', { tag: ['@target', '@timing'], annotation: finding('EVIDENCE.md: one flick settles after 2.5-3.5 s', 'analysis gsap-scroll#1') }, async ({ page }) => {
    await openExperience(page, '/');
    await waitScrollIdle(page);
    const times = [];
    for (let i = 0; i < 3; i += 1) {
      const r = await measureScroll(page, () => wheelFlick(page), { quietMs: 1200 });
      expect(r.moved, 'the wheel flick should move the page').toBe(true);
      times.push(r.settleMs);
    }
    const m = median(times);
    expect(m, measured(times.join(', '), '1650 to 2450 ms')).toBeGreaterThanOrEqual(1650);
    expect(m).toBeLessThanOrEqual(2450);
  });

  test('[NAV] document.title follows the section after a wheel step', { tag: '@target', annotation: finding('EVIDENCE.md: document.title stays the same for every section', 'analysis routing-nav-state#3') }, async ({ page }) => {
    await openExperience(page, '/');
    await waitScrollIdle(page);
    const t0 = (await state(page)).title;
    await measureScroll(page, () => wheelFlick(page), { quietMs: 1200 });
    const s1 = await state(page);
    expect(await activeSection(page)).toBe('portfolio_page');
    expect(s1.title, measured(`title "${s1.title}" (was "${t0}")`, 'title changes and names Portfolio')).toMatch(/portfolio/i);
  });

  test('[NAV] the URL follows the section after a wheel step', { tag: '@target', annotation: finding('EVIDENCE.md: the URL stays / while wheel-scrolling', 'analysis routing-nav-state#3') }, async ({ page }) => {
    await openExperience(page, '/');
    await waitScrollIdle(page);
    await measureScroll(page, () => wheelFlick(page), { quietMs: 1200 });
    expect(await activeSection(page)).toBe('portfolio_page');
    const { path } = await state(page);
    expect(path, measured(`path ${path} with #portfolio_page in view`, '/portfolio')).toBe('/portfolio');
  });
});
