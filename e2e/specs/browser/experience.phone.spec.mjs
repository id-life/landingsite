// The phone tree (390x844, touch, iPhone UA): START pill, two arrow circles, menu; no swipe.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, openExperience, phoneState, tapNext, tapStart } from '../../lib/experience.mjs';
import { edgeInk } from '../../lib/pixels.mjs';
import { SECTIONS, SITE } from '../../lib/site.mjs';

/** A trusted finger swipe through CDP (Chromium). */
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

const visibleTexts = (page) => page.evaluate(() => [...document.querySelectorAll('h1,h2,h3,h4,p,span,a,li,div')].filter((e) => {
  if (e.children.length) return false;
  const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
  return r.width > 2 && r.height > 2 && r.top >= 0 && r.bottom <= innerHeight && cs.visibility !== 'hidden' && +cs.opacity > 0.05 && e.textContent.trim();
}).map((e) => e.textContent.trim().slice(0, 40)).sort().join('|'));

/** Wait until the visible text has not changed for 1.5 s (entrance animations done). */
async function waitStable(page, { quietMs = 1500, maxMs = 10_000 } = {}) {
  const t0 = Date.now(); let last = await visibleTexts(page); let since = Date.now();
  while (Date.now() - t0 < maxMs) {
    await new Promise((r) => setTimeout(r, 250));
    const now = await visibleTexts(page);
    if (now !== last) { last = now; since = Date.now(); } else if (Date.now() - since >= quietMs) return;
  }
}

/** Phone hero is ready when the START pill is on screen. */
const heroReady = (page) => expect.poll(async () => Boolean((await phoneState(page)).start), { timeout: 20_000, message: 'START pill visible' }).toBe(true);

test.describe('experience (phone)', () => {
  test('[NAV] START leads to /portfolio', { tag: '@guard', annotation: finding('lib/mobile-nav.mjs; RUN/pages/mobile/home/mjourney-NN.jpg') }, async ({ page }) => {
    await openExperience(page, '/');
    await tapStart(page);
    await expect(page).toHaveURL(/\/portfolio$/, { timeout: 10_000 });
    await expect.poll(() => activeSection(page), { timeout: 10_000 }).toBe('portfolio_page');
  });

  test('[NAV] the next arrow walks the six sections in order with the URL following', { tag: '@guard', annotation: finding('lib/mobile-nav.mjs walkMobile; RUN/pages/mobile/home/mjourney.json') }, async ({ page }) => {
    await openExperience(page, '/');
    await tapStart(page);
    await expect(page).toHaveURL(/\/portfolio$/, { timeout: 10_000 });
    const seen = ['/portfolio'];
    const sig = async () => `${(await phoneState(page)).path}|${await visibleTexts(page)}`;
    for (let i = 0; i < 24 && seen[seen.length - 1] !== '/connect'; i += 1) {
      await waitStable(page);
      const before = await sig();
      // Each tap either changes the inner page (text) or the section (URL). A tap during a
      // transition can be dropped (analysis gsap-scroll#16), so retry up to 3 times.
      await expect(async () => {
        await tapNext(page);
        await expect.poll(sig, { timeout: 4000 }).not.toBe(before);
      }).toPass({ timeout: 20_000, intervals: [500] });
      const p = (await phoneState(page)).path;
      if (p !== seen[seen.length - 1]) seen.push(p);
    }
    expect(seen).toEqual(['/portfolio', '/insights', '/spectrum', '/presence', '/digitaltwin', '/connect']);
  });

  test('[NAV] the menu opens and lists the seven sections', { tag: '@guard', annotation: finding('landingsite/src/components/nav/MobileNav.tsx + dialog/MobileNavDialog.tsx') }, async ({ page }) => {
    await openExperience(page, '/');
    // The menu control by its accessible name first (one responsive tree may drop #mobile-nav), today's markup second.
    const btn = page.getByRole('button', { name: /^(open )?(menu|navigation|菜单)/i }).filter({ visible: true }).first();
    if (await btn.count()) await btn.click(); else await page.locator('#mobile-nav div.ml-5').click();
    for (const s of SECTIONS) await expect(page.getByText(s.label).filter({ visible: true }).first(), s.name).toBeVisible();
  });

  for (const s of SECTIONS.slice(1)) {
    test(`[NAV] deep link ${s.href} shows that section on the phone`, { tag: '@guard', annotation: finding('RUN/figures/overview deep links (mobile)') }, async ({ page }) => {
      await openExperience(page, s.href);
      await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe(s.id);
      expect((await phoneState(page)).path).toBe(s.href);
    });
  }

  test('[NAV] a swipe up on the hero advances to the next section', { tag: '@target', annotation: finding('EVIDENCE.md: phones have no swipe handler', 'analysis routing-nav-state#8, gsap-scroll#16') }, async ({ page }) => {
    await openExperience(page, '/');
    await swipe(page, 195, 640, 0, -420);
    let path = '/';
    try { await expect.poll(async () => (await phoneState(page)).path, { timeout: 5000 }).toBe('/portfolio'); path = '/portfolio'; } catch { path = (await phoneState(page)).path; }
    expect(path, measured(`after a swipe up on the hero: ${path}`, '/portfolio')).toBe('/portfolio');
  });

  test('[NAV] section content is reachable by touch scrolling', { tag: '@target', annotation: finding('EVIDENCE.md: no document scroll and no swipe on phones; Portfolio tiles beyond the first six need the arrow') }, async ({ page }) => {
    await openExperience(page, '/portfolio');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('portfolio_page');
    await waitStable(page);
    const before = await visibleTexts(page);
    await swipe(page, 195, 600, 0, -350);
    let changed = false;
    try { await expect.poll(() => visibleTexts(page), { timeout: 4000 }).not.toBe(before); changed = true; } catch { /* nothing moved */ }
    expect(changed, measured(changed ? 'content moved' : 'a swipe inside Portfolio changed nothing on screen', 'new content comes into view')).toBe(true);
  });

  test('[NAV] interactive targets are at least 44 px and are real buttons or links', { tag: '@target', annotation: finding('EVIDENCE.md: two 40 px arrow circles (clickable divs)', 'analysis gsap-scroll#16') }, async ({ page }) => {
    await openExperience(page, '/portfolio');
    await expect.poll(async () => (await phoneState(page)).arrows.length, { timeout: 20_000 }).toBeGreaterThan(0);
    const arrows = (await phoneState(page)).arrows;
    // The hit AREA is what counts (RWD-06 acceptance): probe elementFromPoint 21 px left, right, above and below the
    // centre, so a 40 px button whose ::before grows the target to 44 px passes and a bare 40 px div does not.
    const hits = await page.evaluate((pts) => pts.map(({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      const ctl = el?.closest('button, a, [role="button"], div.h-10.w-10.rounded-full');
      return [[-21, 0], [21, 0], [0, -21], [0, 21]].filter(([dx, dy]) => { const h = document.elementFromPoint(x + dx, y + dy); return h && ctl && (h === ctl || ctl.contains(h)); }).length;
    }), arrows.map((a) => ({ x: a.x, y: a.y })));
    const bad = arrows.filter((a, i) => hits[i] < 4 || !['BUTTON', 'A'].includes(a.tag));
    expect(bad.length, measured(`${bad.length}/${arrows.length} arrow controls fail (${arrows.map((a, i) => `${a.tag.toLowerCase()} ${Math.round(a.w)}x${Math.round(a.h)} hit ${hits[i]}/4 at 21 px`).join(', ')})`, 'hit at all four 21 px offsets and <button>/<a>')).toBe(0);
  });

  test('[RWD] the viewport meta does not disable zoom', { tag: '@target', annotation: finding('landingsite/src/app/layout.tsx viewport', 'Lighthouse: meta-viewport fails') }, async ({ page }) => {
    await page.goto(`${SITE}/podcast`, { waitUntil: 'domcontentloaded' });
    const content = await page.locator('meta[name="viewport"]').getAttribute('content');
    const bad = /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?(\D|$)/i.test(content ?? '');
    expect(bad, measured(`"${content}"`, 'no user-scalable=no, maximum-scale >= 2')).toBe(false);
  });

  // Retired 2026-11-16 (round i), overruled by the owner, 2026-11-16: "don't fix if not broken, just for font size topic": on the phone deck every text keeps the original's size (8 px
  // included). '[VIS] no visible text below 12 px on the hero and in Portfolio' asked for a floor the original does not have.
  // Font sizes: specs/browser/wave1-font.all.spec.mjs.

  test('[VIS] the hero wordmark lies inside the viewport at 360, 390 and 430 px', { tag: '@target', annotation: finding('RUN/sweep/home-w390.png: IMMORTAL DRAGONS clipped on both sides', 'EVIDENCE.md WebKit: wordmark clipped') }, async ({ page }) => {
    const res = [];
    for (const w of [360, 390, 430]) {
      await page.setViewportSize({ width: w, height: Math.round(w * 2.16) });
      await openExperience(page, '/');
      await heroReady(page);
      await waitStable(page);
      const ink = await edgeInk(page, { yFrom: 0.38, yTo: 0.62 });
    expect(ink.bandInk, 'the wordmark must be rendered (dark pixels in the band) before its edges are judged').toBeGreaterThan(2000);
      res.push({ w, ...ink });
    }
    const clipped = res.filter((r) => r.left > 20 || r.right > 20);
    expect(clipped.length, measured(res.map((r) => `${r.w}px: ${r.left}/${r.right} dark edge px`).join(', '), '0 widths with ink on the edge')).toBe(0);
  });

  test('[RWD] landscape phone (844x390) gets a usable layout (root font >= 14 px)', { tag: '@target', annotation: [...finding('EVIDENCE.md: landscape phones get the desktop tree; RUN/sweep/home-w844l.png 7 px root font'), ...plan('RWD-02', 'RWD-01')] }, async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await openExperience(page, '/');
    const px = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    const t = await page.evaluate(() => (document.querySelector('#nav') ? 'desktop' : 'phone'));
    expect(px, measured(`${t} tree, root font ${px.toFixed(1)} px`, '>= 14 px')).toBeGreaterThanOrEqual(14);
  });
});
