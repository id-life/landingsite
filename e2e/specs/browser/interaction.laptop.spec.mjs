// Laptop interaction defects and guards: history, keyboard, focus, names, reduced motion, popup,
// audio, subscribe form (mocked), resize.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, expectSectionInView, measureScroll, navItems, openExperience, POPUP_OPEN, state, waitExperienceReady, waitScrollIdle, wheelFlick } from '../../lib/experience.mjs';
import { SECTIONS } from '../../lib/site.mjs';
import { mockNewsletter, newsletterHits } from '../../lib/newsletter.mjs';

const goSection = async (page, s) => {
  await navItems(page).filter({ hasText: s.label }).first().click();
  await expectSectionInView(page, s.id);
  await waitScrollIdle(page);
};

test.describe('history and keyboard (laptop)', () => {
  test('[NAV] after nav Portfolio then Insights, Back returns to the Portfolio landing position', { tag: '@target', annotation: finding('EVIDENCE.md: history.back() stops at scrollY 5390 between sections, two nav items active', 'RUN/probes/main/back-button.mjs', 'analysis routing-nav-state#2') }, async ({ page }) => {
    await openExperience(page, '/');
    await goSection(page, SECTIONS[1]);
    const atPortfolio = (await state(page)).y;
    await goSection(page, SECTIONS[2]);
    await page.goBack();
    await waitScrollIdle(page, { quietMs: 1500 });
    const s = await state(page);
    const active = await page.locator('#nav a.nav-item.nav-active').count();
    const ok = s.path === '/portfolio' && Math.abs(s.y - atPortfolio) <= 60 && active === 1 && (await activeSection(page)) === 'portfolio_page';
    expect(ok, measured(`after Back: ${s.path} at scrollY ${s.y} (Portfolio landing ${atPortfolio}), ${active} nav items active`, `/portfolio at scrollY ${atPortfolio} +-60, 1 active item`)).toBe(true);
  });

  for (const [key, label] of [['ArrowDown', 'ArrowDown'], ['PageDown', 'PageDown'], ['Space', 'Space']]) {
    test(`[NAV] from a fresh load ${label} steps to the next section`, { tag: '@target', annotation: finding('EVIDENCE.md: ArrowDown creeps 40 px, PageDown lands mid-transition at 941, Space does nothing', 'RUN/probes/main/keyboard-scroll.mjs') }, async ({ page }) => {
      await openExperience(page, '/');
      await waitScrollIdle(page);
      const r = await measureScroll(page, () => page.keyboard.press(key), { quietMs: 1500 });
      const sec = await activeSection(page);
      expect(sec, measured(`${label}: scrollY ${r.from} -> ${r.to}, section ${sec}`, 'portfolio_page (one section step)')).toBe('portfolio_page');
    });
  }

  test('[NAV] the first Tab stop is a visible skip link', { tag: '@target', annotation: finding('EVIDENCE.md: the first Tab stop is an invisible off-screen span', 'RUN/videos/index.json journey keyboard') }, async ({ page }) => {
    await openExperience(page, '/');
    await page.keyboard.press('Tab');
    const f = await page.evaluate(() => {
      const el = document.activeElement;
      const r = el.getBoundingClientRect();
      return { tag: el.tagName, text: (el.textContent || '').trim().slice(0, 40), href: el.getAttribute('href') || '', visible: r.width > 4 && r.height > 4 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth };
    });
    const ok = f.tag === 'A' && f.href.startsWith('#') && /skip|main|content|跳/i.test(f.text) && f.visible;
    expect(ok, measured(`first Tab stop: <${f.tag.toLowerCase()}> "${f.text}" href="${f.href}" visible=${f.visible}`, 'a visible skip link to #main')).toBe(true);
  });

  test('[NAV] every nav link shows a visible focus indicator', { tag: '@target', annotation: finding('EVIDENCE.md: the seven nav links take focus with outline: none and no other focus style', 'analysis routing-nav-state#7') }, async ({ page }) => {
    await openExperience(page, '/');
    await page.keyboard.press('Tab'); // make the session keyboard-modality so :focus-visible applies
    const n = await navItems(page).count();
    let without = 0;
    for (let i = 0; i < n; i += 1) {
      const link = navItems(page).nth(i);
      // Any VISIBLE change on focus counts: a drawn outline (checked separately), shadow, background, colour,
      // decoration, border, or a ::before/::after pseudo element. Outline width/offset alone are not
      // visible while outline-style is none (Chrome's UA :focus-visible bumps the offset to 1 px).
      const SIG = (el) => { const c = getComputedStyle(el); const b = getComputedStyle(el, '::before'); const a = getComputedStyle(el, '::after'); return [c.boxShadow, c.backgroundColor, c.color, c.textDecorationLine, c.borderBottomWidth, c.borderBottomColor, b.content, b.backgroundColor, b.width, a.content, a.backgroundColor, a.width, a.transform].join('|'); };
      const before = await link.evaluate(SIG);
      await link.focus();
      const after = await link.evaluate((el, sigSrc) => { const sig = new Function(`return (${sigSrc})`)()(el); const c = getComputedStyle(el); return { sig, outline: c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0 }; }, SIG.toString());
      if (!after.outline && after.sig === before) without += 1;
    }
    expect(without, measured(`${without}/${n} nav links without a focus indicator`, '0')).toBe(0);
  });

  test('[NAV] no icon-only control lacks an accessible name', { tag: '@target', annotation: finding('Lighthouse home: button-name fails', 'EVIDENCE.md: several stops are icon-only buttons with no accessible name') }, async ({ page }) => {
    await openExperience(page, '/');
    const unnamed = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('button, a[href], [role="button"], input[type="submit"], input[type="button"]')) {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        const name = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.value || '').trim()
          || [...el.querySelectorAll('img[alt]')].map((i) => i.alt).join('').trim()
          || (el.getAttribute('aria-labelledby') ? 'labelledby' : '')
          || [...el.querySelectorAll('svg title')].map((t) => t.textContent).join('').trim();
        if (!name) out.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`);
      }
      return out;
    });
    expect(unnamed.length, measured(`${unnamed.length} unnamed controls (${unnamed.slice(0, 3).join('; ')})`, '0')).toBe(0);
  });
});

test.describe('reduced motion (laptop)', () => {
  test.use({ reducedMotion: 'reduce' });
  test('[MOT] with prefers-reduced-motion a section change is instant or under 300 ms', { tag: ['@target', '@timing'], annotation: [...finding('EVIDENCE.md: with reduced motion the experience behaves exactly as without it', 'analysis gsap-scroll#6'), ...plan('MOT-02')] }, async ({ page }) => {
    await openExperience(page, '/');
    await waitScrollIdle(page);
    const r = await measureScroll(page, () => wheelFlick(page), { quietMs: 1200 });
    expect(r.moved, 'the wheel should still change section').toBe(true);
    expect(r.settleMs, measured(`${r.settleMs} ms (scrollY ${r.from} -> ${r.to})`, '<= 300 ms')).toBeLessThanOrEqual(300);
  });
});

test.describe('popup and audio (laptop, true first visit)', () => {
  test.use({ popup: true });

  // Retired 2026-11-18 (round q), overruled by the owner, answer 5c: "5c opens by itself)." Held to his site by specs/browser/owner-5c-popup.lp.spec.mjs.

});

test.describe('subscribe popup (laptop)', () => {
  // "When shown, it can be closed": opened on demand through the nav SUBSCRIBE button, so the guard holds
  // whether or not the popup still opens by itself (that is the separate target above).
  test('[NAV] the SUBSCRIBE popup can be closed', { tag: '@guard', annotation: finding('landingsite/src/components/layout/footer/Footer.tsx close button') }, async ({ page }) => {
    await openExperience(page, '/');
    await expect(async () => {
      if (!(await page.evaluate(POPUP_OPEN))) await page.locator('#subscribe-btn').getByText(/subscribe/i).first().click();
      await expect.poll(() => page.evaluate(POPUP_OPEN), { timeout: 2500 }).toBe(true);
    }).toPass({ timeout: 30_000, intervals: [1000] });
    const close = page.locator('.page-footer').getByRole('button', { name: /close/i }).or(page.locator('.page-footer button').first()).first();
    await close.click();
    await expect.poll(() => page.evaluate(POPUP_OPEN), { timeout: 10_000 }).toBe(false);
  });
});

test.describe('subscribe form (laptop, Mailchimp mocked)', () => {
  test('[NAV] with Mailchimp answering an error, the form shows an error, not Success', { tag: '@target', annotation: finding('landingsite/src/hooks/useSubscribeAction.ts:164-166 marks done in .finally()', 'EVIDENCE.md last bullet') }, async ({ page, safety }) => {
    const hits = await mockNewsletter(page, 'error'); // JSONP or POST /api/subscribe, whichever this build uses
    await openExperience(page, '/');
    // The button does nothing until the intro animation has completed (fadeInAnimCompleted builds the
    // timeline), so retry the click until the form is up.
    await expect(async () => {
      if (!(await page.evaluate(POPUP_OPEN))) await page.locator('#subscribe-btn').getByText(/subscribe/i).first().click();
      await expect.poll(() => page.evaluate(POPUP_OPEN), { timeout: 2500 }).toBe(true);
    }).toPass({ timeout: 30_000, intervals: [1000] });
    const form = page.locator('.page-footer #subscribe-form, .page-footer form, [role="dialog"] form').filter({ visible: true }).first();
    await form.locator('input[name="EMAIL"], input[type="email"], input[name="email"]').first().fill('test-not-real@example.invalid');
    await form.locator('input[type="submit"], button[type="submit"]').first().click();
    await expect.poll(() => newsletterHits(hits), { timeout: 10_000, message: 'a mocked subscribe endpoint must be hit' }).toBeGreaterThan(0);
    const success = page.locator('.page-footer').getByText('Success');
    const feedback = page.locator('.page-footer').getByText(/valid email|error|invalid|try again|失败|错误/i);
    // Either outcome must appear; 8 s is the window for the UI to react to the mocked answer.
    await expect.poll(async () => (await success.isVisible()) || (await feedback.first().isVisible()), { timeout: 8000 }).toBe(true).catch(() => {});
    const showedSuccess = await success.isVisible();
    const showedError = await feedback.first().isVisible();
    expect({ success: showedSuccess, error: showedError }, measured(showedSuccess ? 'showed "Success" after an error answer' : showedError ? 'showed an error' : 'showed neither', 'an error message, no Success')).toEqual({ success: false, error: true });
  });
});

test.describe('resize (laptop)', () => {
  test('[RWD] resizing 1440 -> 700 -> 1440 keeps the visitor in the same section', { tag: '@target', annotation: [...finding('EVIDENCE.md: resizing across 768 px resets the visitor to the top (scrollY 14580 -> 0)', 'RUN/videos/resize-across-breakpoint-desktop.mp4'), ...plan('RWD-02')] }, async ({ page }) => {
    await openExperience(page, '/insights');
    await expectSectionInView(page, 'insights_page', 20_000);
    await page.setViewportSize({ width: 700, height: 900 });
    // Let the narrow layout take over: today a separate phone tree mounts (#mobile-nav); one responsive tree (RWD-02)
    // just reflows. Either way give it up to 30 s, then widen again.
    await expect.poll(() => page.evaluate(() => Boolean(document.querySelector('#mobile-nav')) || !document.querySelector('[class*="z-[500]"]')), { timeout: 30_000 }).toBe(true).catch(() => {});
    await page.waitForTimeout(1500);
    await page.setViewportSize({ width: 1440, height: 900 });
    // Back at 1440 with the loader gone and a navigation present. (Not waitExperienceReady: today the nav stays
    // hidden after the swap, which is part of the defect, not a reason to time out.)
    await expect.poll(() => page.evaluate(() => Boolean(document.querySelector('#nav, nav, header')) && !document.querySelector('[class*="z-[500]"]')), { timeout: 45_000 }).toBe(true);
    await waitScrollIdle(page, { quietMs: 2000 });
    const sec = await activeSection(page);
    const s = await state(page);
    expect(sec, measured(`after resize: section ${sec}, ${s.path} scrollY ${s.y}`, 'insights_page')).toBe('insights_page');
  });
});
