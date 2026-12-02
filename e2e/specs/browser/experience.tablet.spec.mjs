// The desktop tree driven by touch: a tablet on its side (1180x820, touch, iPadOS desktop-class UA). Written for the
// tablet profile of 820x1180, which got the desktop deck until the owner's rule of 2026-11-18 (an upright tablet gets
// the phone deck); so these run on the tablet on its side only, the one tablet that keeps the desktop deck.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { activeSection, contentChars, expectSectionInView, navItems, openExperience, screenTexts, waitScrollIdle } from '../../lib/experience.mjs';
import { edgeInk } from '../../lib/pixels.mjs';
import { deckOf, SECTIONS } from '../../lib/site.mjs';

test.beforeEach(({}, info) => { test.skip(deckOf(info) !== 'desktop', 'the desktop tree on a touch tablet: the tablet on its side'); });

async function swipe(page, x, y, dx, dy, ms = 300) {
  const cdp = await page.context().newCDPSession(page);
  const steps = 12;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i += 1) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }] });
    await new Promise((r) => setTimeout(r, ms / steps));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test.describe('experience (tablet)', () => {
  test('[NAV] nav taps reach each section and set the URL', { tag: ['@guard', '@gpu'], annotation: finding('RUN/videos/nav-clicks-tablet.mp4: arrival under 0.5 s') }, async ({ page }) => {
    await openExperience(page, '/');
    for (const s of [...SECTIONS.slice(1), SECTIONS[0]]) {
      await navItems(page).filter({ hasText: s.label }).first().tap();
      await expect(page).toHaveURL(new RegExp(s.href === '/' ? '/$' : `${s.href}$`));
      await expectSectionInView(page, s.id);
      await waitScrollIdle(page);
    }
  });

  test('[NAV] tablet: after nav taps Portfolio then Insights, Back returns to the Portfolio landing position', { tag: '@target', annotation: finding('routing-nav-state#2, routing-nav-state#14: popstate never moves the view (laptop twin: interaction.laptop.spec.mjs)') }, async ({ page }) => {
    await openExperience(page, '/');
    const go = async (s) => { await navItems(page).filter({ hasText: s.label }).first().tap(); await expectSectionInView(page, s.id); await waitScrollIdle(page); };
    await go(SECTIONS[1]);
    const atPortfolio = await page.evaluate(() => Math.round(scrollY));
    await go(SECTIONS[2]);
    await page.goBack();
    await waitScrollIdle(page, { quietMs: 1500 });
    const s = await page.evaluate(() => ({ y: Math.round(scrollY), path: location.pathname }));
    const active = await page.locator('#nav a.nav-item.nav-active').count();
    const ok = s.path === '/portfolio' && Math.abs(s.y - atPortfolio) <= 60 && active === 1 && (await activeSection(page)) === 'portfolio_page';
    expect(ok, measured(`after Back: ${s.path} at scrollY ${s.y} (Portfolio landing ${atPortfolio}), ${active} nav items active`, `/portfolio at scrollY ${atPortfolio} +-60, 1 active item`)).toBe(true);
  });

  test('[NAV] with touch only, at most 12 swipes reach Connect and no swipe lands on a blank screen', { tag: '@target', annotation: finding('EVIDENCE.md: an iPad scrolls freely through 22-30k px of transition states', 'RUN/pages/tablet/home/journey-NN.jpg: 43 swipes never reach Connect') }, async ({ page }) => {
    await openExperience(page, '/');
    await waitScrollIdle(page);
    let reached = 0; const secs = []; const screens = [await screenTexts(page)];
    for (let i = 1; i <= 12; i += 1) {
      await swipe(page, 410, 900, 0, -700);
      await waitScrollIdle(page, { quietMs: 1200 });
      const sec = await activeSection(page);
      secs.push(sec ?? 'none');
      screens.push(await screenTexts(page));
      if (sec === 'connect_page') { reached = i; break; }
    }
    // Content = visible text not on every screen of the walk, so the header, player and other fixed UI drop out
    // (lib/experience.mjs contentChars); the hero screen before the first swipe is in the set but not judged.
    const chars = contentChars(screens).slice(1);
    const blank = chars.filter((c) => c < 20).length;
    const trail = secs.map((s, i) => `${s}:${chars[i]}`);
    const y = await page.evaluate(() => Math.round(scrollY));
    expect({ reached: reached > 0, blank }, measured(`${reached ? `Connect after ${reached} swipes` : `Connect not reached in 12 swipes (scrollY ${y}, last ${trail[trail.length - 1]})`}; ${blank} blank screens (${trail.join(', ')})`, 'Connect within 12 swipes, 0 blank screens')).toEqual({ reached: true, blank: 0 });
  });

  // Retired 2026-11-18: '[RWD] root font-size is at least 14 px at 820 and 1024 wide'. Overruled by the owner's decision
  // on question 23 (waves/owner-qa.md): "don't need fucking tablet specific version. NO MORE VERSIONS. it's more elegant
  // just mobile and desktop". 820 and 1024 wide are upright tablets, which get the phone deck scaled up; the floor that
  // remains is his own (wave1-font.all: nothing smaller than on the phone upright, nothing smaller than on his site at
  // the same window on its side). Recorded in the plan by scripts/plan-overruled-2026-11-18.mjs.

  test('[VIS] the hero wordmark is not clipped by the viewport', { tag: '@target', annotation: finding('EVIDENCE.md WebKit: hero wordmark clipped on both sides at iPad widths') }, async ({ page }) => {
    await openExperience(page, '/');
    await waitScrollIdle(page);
    const ink = await edgeInk(page, { yFrom: 0.35, yTo: 0.65 });
    expect(ink.bandInk, 'the wordmark must be rendered (dark pixels in the band) before its edges are judged').toBeGreaterThan(2000);
    expect(ink.left + ink.right, measured(`${ink.left}/${ink.right} dark px on the left/right edge`, '0 (wordmark inside the viewport)')).toBeLessThanOrEqual(20);
  });

  test('[VIS] the Digital Twin headline is not clipped by the viewport', { tag: '@target', annotation: finding('EVIDENCE.md WebKit: Digital Twin headline clipped and covered by the avatar') }, async ({ page }) => {
    await openExperience(page, '/digitaltwin');
    await expectSectionInView(page, 'twin_page', 20_000);
    await waitScrollIdle(page, { quietMs: 1500 });
    // The headline is an <img> of a fixed 964 px width (src/app/twin/Twin.tsx: .twin-title img
    // /svgs/twin/title-page.svg); also check HTML text and inline SVG.
    const clipped = await page.evaluate(() => { const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing'); return [...document.querySelectorAll('#twin_page *')].filter((e) => {
      const isGraphic = (e.tagName.toLowerCase() === 'svg' && !e.parentElement.closest('svg')) || (e.tagName === 'IMG' && e.closest('.twin-title'));
      if (!isGraphic && ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false;
      const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
      if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth || +cs.opacity < 0.05 || cs.visibility === 'hidden' || hidden(e)) return false;
      let q = e; while (q) { if (+getComputedStyle(q).opacity < 0.05) return false; q = q.parentElement; }
      // On screen but cut by the left or right edge.
      return r.left < -1 || r.right > innerWidth + 1;
    }).map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName.toLowerCase()} "${(e.textContent || e.getAttribute('src') || e.getAttribute('class') || '').trim().slice(0, 30)}" ${Math.round(r.left)}..${Math.round(r.right)}`; }); });
    expect(clipped.length, measured(`${clipped.length} text elements cross the viewport edge (${clipped.slice(0, 3).join('; ')})`, '0')).toBe(0);
  });
});
