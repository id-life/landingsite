// Phone twins of the laptop interaction checks (history, reduced motion, touch targets, taps).
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, openExperience, phoneState, tapNext, tapStart } from '../../lib/experience.mjs';
import { heroReady, measureSettle, visibleTexts, waitStable } from '../../lib/phone.mjs';
import { TOUCH_AREAS, describeSmall } from '../../lib/touch-area.mjs';

const pathOf = async (page) => (await phoneState(page)).path;

/** Tap next until the URL changes (inner pages change only text); returns the new path. */
async function nextSection(page, maxTaps = 8) {
  const start = await pathOf(page);
  for (let i = 0; i < maxTaps; i += 1) {
    await waitStable(page, { quietMs: 800, maxMs: 6000 });
    const before = `${await pathOf(page)}|${await visibleTexts(page)}`;
    await expect(async () => {
      await tapNext(page);
      await expect.poll(async () => `${await pathOf(page)}|${await visibleTexts(page)}`, { timeout: 4000 }).not.toBe(before);
    }).toPass({ timeout: 20_000, intervals: [500] });
    const p = await pathOf(page);
    if (p !== start) return p;
  }
  return pathOf(page);
}

/** In-page: visible tappable controls smaller than 44x44 CSS px, or not a button/link. */
const SMALL_CONTROLS = () => {
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const out = [];
  const interactive = (e) => e.matches('a[href], button, [role="button"], input, select, textarea, summary') || getComputedStyle(e).cursor === 'pointer';
  for (const e of document.querySelectorAll('body *')) {
    if (!interactive(e)) continue;
    // Count the outermost control only (a pointer-cursor child inside a link is the same target).
    if (e.parentElement && e.parentElement.closest('a[href], button, [role="button"]')) continue;
    if (getComputedStyle(e).cursor === 'pointer' && e.parentElement && getComputedStyle(e.parentElement).cursor === 'pointer' && !e.matches('a,button')) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    let q = e; let hid = hidden(e); while (q && !hid) { const c = getComputedStyle(q); if (+c.opacity < 0.1 || c.visibility === 'hidden') { hid = true; break; } q = q.parentElement; }
    if (hid) continue;
    const small = r.width < 44 || r.height < 44;
    const semantic = e.matches('a[href], button, input, select, textarea, summary, [role="button"]');
    if (small || !semantic) out.push(`${e.tagName.toLowerCase()}${semantic ? '' : '(div-like)'} ${Math.round(r.width)}x${Math.round(r.height)} "${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 16)}"`);
  }
  return out;
};

test.describe('phone parity', () => {
  test('[NAV] phone: Back after an arrow step returns to the previous section', { tag: '@target', annotation: finding('routing-nav-state#2: pushState spam, popstate never moves the view', 'routing-nav-state#14') }, async ({ page }) => {
    await openExperience(page, '/');
    await tapStart(page);
    await expect.poll(() => pathOf(page), { timeout: 10_000 }).toBe('/portfolio');
    const next = await nextSection(page);
    expect(next, 'the arrows should reach the next section').toBe('/insights');
    await page.goBack();
    let sec = null; let p = '';
    try { await expect.poll(async () => { p = await pathOf(page); sec = await activeSection(page); return `${p}|${sec}`; }, { timeout: 8000 }).toBe('/portfolio|portfolio_page'); } catch { /* measured */ }
    expect(`${p}|${sec}`, measured(`after Back: path ${p}, section on screen ${sec}`, '/portfolio with the Portfolio section on screen')).toBe('/portfolio|portfolio_page');
  });

  test('[NAV] phone: a next-arrow tap during a transition is queued, not dropped', { tag: '@target', annotation: finding('gsap-scroll#16: silently dropped taps on mobile page changes') }, async ({ page }) => {
    await openExperience(page, '/presence');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('engagement_page');
    await waitStable(page, { quietMs: 800 });
    await tapNext(page);
    await new Promise((r) => setTimeout(r, 150)); // the second tap lands mid-transition on purpose
    await tapNext(page).catch(() => {});
    await waitStable(page, { quietMs: 1500, maxMs: 12_000 });
    const p = await pathOf(page);
    expect(p, measured(`two taps 150 ms apart from /presence end on ${p}`, '/connect (both taps honoured)')).toBe('/connect');
  });

  test('[NAV] phone: the menu waits for its 600 ms exit and every tap navigates (6 trials)', { tag: ['@target', '@timing'], annotation: finding('routing-nav-state#23, gsap-scroll#16: Q31 restores the menu exit delay; every tap still reaches its section') }, async ({ page }) => {
    await openExperience(page, '/');
    await heroReady(page);
    const targets = [['portfolio', '/portfolio'], ['insights', '/insights'], ['spectrum', '/spectrum'], ['presence', '/presence'], ['connect', '/connect'], ['portfolio', '/portfolio']];
    // (A menu tap already on the target route would not change the URL; the list never repeats a neighbour.)
    const times = []; let dropped = 0;
    for (const [label, path] of targets) {
      await page.locator('#mobile-nav div.ml-5, #mobile-nav button[aria-label*="menu" i]').first().click();
      // The menu entry ("portfolio 投资"), not the sr-only SSR heading "Portfolio" that also matches.
      // Menu entries: the old div entries ("portfolio 投资") or, since NAV-06, links in the opened menu.
      const item = page.locator('div.uppercase.text-center, nav a, [role="menu"] a, [role="dialog"] a').filter({ hasText: new RegExp(`^\\s*${label}`, 'i') }).filter({ visible: true }).first();
      await expect(item).toBeVisible({ timeout: 5000 });
      // Measured IN THE PAGE (pointerdown to the URL change, by rAF): a runner-side clock adds the tap and
      // polling round trips, which on a loaded machine alone exceed the bar.
      await page.evaluate((target) => {
        window.__menuT = { down: null, url: null };
        addEventListener('pointerdown', () => { if (window.__menuT.down === null) window.__menuT.down = performance.now(); }, { capture: true, once: true });
        const t0 = performance.now();
        const tick = () => { if (location.pathname === target && window.__menuT.down !== null) { window.__menuT.url = performance.now(); return; } if (performance.now() - t0 < 6000) requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      }, path);
      await item.tap();
      try {
        await expect.poll(() => page.evaluate(() => window.__menuT.url !== null), { timeout: 4000 }).toBe(true);
        times.push(await page.evaluate(() => Math.round(window.__menuT.url - window.__menuT.down)));
      } catch { dropped += 1; times.push(null); }
      await waitStable(page, { quietMs: 800, maxMs: 6000 });
    }
    const worst = Math.max(...times.filter((t) => t !== null), 0);
    expect({ dropped, outsideWindow: times.filter((t) => t !== null && (t < 550 || t > 1000)).length }, measured(`times ${times.map((t) => (t === null ? 'dropped' : `${t}ms`)).join(', ')}; worst ${worst} ms`, '550 to 1000 ms each, none dropped')).toEqual({ dropped: 0, outsideWindow: 0 });
  });

  test('[NAV] phone: every visible control on the hero, Portfolio, the menu and the player is >= 44x44 and a button or link', { tag: '@target', annotation: [...finding('routing-nav-state#8, quality-hygiene-a11y#21: 40 px div controls', 'fact:phone-controls-only, ui:arrows'), ...plan('RWD-06')] }, async ({ page }) => {
    const bad = [];
    await openExperience(page, '/');
    await heroReady(page);
    bad.push(...(await page.evaluate(SMALL_CONTROLS)).filter((s) => s.includes('(div-like)')).map((s) => `hero: ${s}`), ...describeSmall(await page.evaluate(TOUCH_AREAS)).map((s) => `hero: ${s}`));
    await page.locator('#mobile-nav div.ml-5, #mobile-nav button[aria-label*="menu" i]').first().click();
    await page.waitForFunction(() => /portfolio/i.test(document.body.innerText), null, { timeout: 5000 }).catch(() => {});
    bad.push(...(await page.evaluate(SMALL_CONTROLS)).filter((s) => s.includes('(div-like)')).map((s) => `menu: ${s}`), ...describeSmall(await page.evaluate(TOUCH_AREAS)).map((s) => `menu: ${s}`));
    await openExperience(page, '/portfolio');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('portfolio_page');
    bad.push(...(await page.evaluate(SMALL_CONTROLS)).filter((s) => s.includes('(div-like)')).map((s) => `portfolio: ${s}`), ...describeSmall(await page.evaluate(TOUCH_AREAS)).map((s) => `portfolio: ${s}`));
    // Size by the real touch area (lib/touch-area.mjs, 2026-11-20): the drawn box of a control with a coarse pointer's
    // ::before is not what a finger hits. A control that is no button or link is still listed by SMALL_CONTROLS.
    const uniq = [...new Set(bad)];
    expect(uniq.length, measured(`${uniq.length} controls (${uniq.slice(0, 4).join('; ')})`, '0')).toBe(0);
  });
});

test.describe('phone, reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('[MOT] phone: with prefers-reduced-motion an arrow step settles in 300 ms or less', { tag: ['@target', '@timing'], annotation: [...finding('gsap-scroll#6: reduced motion honoured in exactly one component', 'quality-hygiene-a11y#15, fact:reduced-motion-ignored'), ...plan('MOT-02')] }, async ({ page }) => {
    await openExperience(page, '/insights');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('insights_page');
    await page.waitForTimeout(3000); // let the section entrance finish, or the measure starts inside it
    await waitStable(page, { quietMs: 1500 });
    const ms = await measureSettle(page, () => tapNext(page));
    expect(ms, 'the tap should change the screen').toBeGreaterThan(0);
    // Observed 2026-11-15: ~900 ms with and without reduce (probe), i.e. the preference is ignored.
    expect(ms, measured(`${ms} ms from the tap to the last on-screen change`, '<= 300 ms')).toBeLessThanOrEqual(300);
  });
});
