// Wave-0 roadmap items on laptop and phone (390x844): podcast Back scroll (NAV-03 guard), Spectrum hash
// deep links (NAV-16), text that changes language by itself (CON-12) and the clipped phone VIEW ALL
// (NAV-09). Each test names its plan item; the wave gate links items to tests by these exact titles.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, openExperience, phoneState, tree, visibleText, waitScrollIdle } from '../../lib/experience.mjs';
import { SITE } from '../../lib/site.mjs';
import { LANG_SAMPLE } from '../../lib/drawn-readers.mjs';


/** Sample LANG_SAMPLE every stepMs for totalMs; returns { flips: [...], samples } where a flip is an element
 *  whose script class changed, or a change of the visible header logo. */
async function languageFlips(page, totalMs, stepMs = 2000) {
  const seen = new Map(); let logo = null; const flips = [];
  for (let t = 0; t <= totalMs; t += stepMs) {
    const s = await page.evaluate(LANG_SAMPLE);
    if (logo !== null && s.logo !== logo) flips.push(`logo ${logo || 'none'} -> ${s.logo || 'none'} at ${t / 1000}s`);
    logo = s.logo;
    for (const [id, v] of Object.entries(s.texts)) {
      const prev = seen.get(id);
      if (prev && prev.lang !== v.lang) flips.push(`"${prev.text}" (${prev.lang}) -> "${v.text}" (${v.lang}) at ${t / 1000}s`);
      seen.set(id, v);
    }
    if (t < totalMs) await page.waitForTimeout(stepMs);
  }
  return flips;
}

/** Scroll /podcast to 1600, open an episode the way the list renders it, come back; returns the list state. */
async function podcastRoundTrip(page, context, info) {
  await page.goto(`${SITE}/podcast`, { waitUntil: 'load' });
  await expect.poll(() => page.locator('a[href^="/podcast/"]').count(), { timeout: 20_000, message: 'episode links' }).toBeGreaterThan(5);
  await page.waitForTimeout(2500);
  const restorationOnLoad = await page.evaluate(() => history.scrollRestoration);
  await page.evaluate(() => window.scrollTo(0, 1600));
  await page.waitForTimeout(1500);
  const listY = await page.evaluate(() => Math.round(scrollY));
  expect(Math.abs(listY - 1600), `the list should scroll to 1600 (got ${listY})`).toBeLessThanOrEqual(50);
  const box = await page.evaluate(() => {
    const a = [...document.querySelectorAll('a[href^="/podcast/"]')].find((x) => { const r = x.getBoundingClientRect(); return /^\/podcast\/\d+/.test(x.getAttribute('href')) && r.top > 100 && r.bottom < innerHeight - 60 && r.height > 8; });
    if (!a) return null;
    const r = a.getBoundingClientRect();
    return { href: a.getAttribute('href'), target: a.getAttribute('target'), x: Math.round(r.left + Math.min(80, r.width / 2)), y: Math.round(r.top + r.height / 2) };
  });
  expect(box, 'an episode link on screen at y 1600').not.toBeNull();
  const popup = context.waitForEvent('page', { timeout: 4000 }).catch(() => null);
  if (info.project.name === 'phone') await page.touchscreen.tap(box.x, box.y); else await page.mouse.click(box.x, box.y);
  const opened = await popup;
  let how;
  if (opened) {
    // Baseline: the list links open a new tab, so the list tab never left; that is the state to keep.
    how = 'new tab (list tab stayed)';
    await opened.close();
  } else {
    await expect.poll(() => page.evaluate(() => location.pathname), { timeout: 20_000, message: 'the episode opens' }).toMatch(/^\/podcast\/\d+/);
    await page.waitForTimeout(3000);
    how = 'same tab, then Back';
    await page.evaluate(() => history.back());
    await expect.poll(() => page.evaluate(() => location.pathname), { timeout: 20_000 }).toBe('/podcast');
  }
  let s = { y: -1, restoration: '' };
  try { await expect.poll(async () => { s = await page.evaluate(() => ({ y: Math.round(scrollY), restoration: history.scrollRestoration })); return Math.abs(s.y - 1600) <= 50; }, { timeout: 6000, intervals: [250] }).toBe(true); } catch { /* measured */ }
  s = await page.evaluate(() => ({ y: Math.round(scrollY), restoration: history.scrollRestoration }));
  return { ...s, listY, how, href: box.href, restorationOnLoad };
}

test.describe('wave 0: podcast Back keeps the list position', () => {
  test('[NAV] returning from a podcast episode leaves /podcast at the same scroll position', { tag: '@guard', annotation: [...finding('NAV-03 (2): Back from an episode lands at the top of /podcast on wave 0 (1600 px to 0)'), ...plan('NAV-03')] }, async ({ page, context }, info) => {
    const r = await podcastRoundTrip(page, context, info);
    expect(Math.abs(r.y - 1600) <= 50, measured(`list at ${r.listY}, ${r.href}: ${r.how}; back on the list scrollY ${r.y}`, 'scrollY 1600 +-50')).toBe(true);
  });

  // Not a guard: the baseline already reads "manual" on a fresh /podcast load (2026-11-15, laptop and phone).
  test('[NAV] /podcast uses history.scrollRestoration auto', { tag: '@target', annotation: [...finding('NAV-03 (2): manual scroll restoration sticks on every route'), ...plan('NAV-03')] }, async ({ page }) => {
    await page.goto(`${SITE}/podcast`, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
    const r = await page.evaluate(() => history.scrollRestoration);
    expect(r, measured(`history.scrollRestoration ${r} on a fresh /podcast load`, 'auto')).toBe('auto');
  });
});

test.describe('wave 0: Spectrum hash deep links', () => {
  test('[NAV] /presence#the-network-state shows Presence with the book active, keeps the URL and adds no history entry', { tag: '@target', annotation: [...finding('NAV-16: positional NAV_LIST keys send hash deep links to Spectrum and rewrite the address', 'routing-nav-state#16'), ...plan('NAV-16')] }, async ({ page }) => {
    // Count history writes from the first script on (a deep link should replace, never push).
    await page.addInitScript(() => { window.__pushes = 0; window.__hist0 = history.length; const p = history.pushState.bind(history); history.pushState = (...x) => { window.__pushes += 1; return p(...x); }; });
    await page.goto(`${SITE}/presence#the-network-state`, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => page.evaluate(() => Boolean(document.querySelector('#nav, #mobile-nav')) && !document.querySelector('[class*="z-[500]"]')), { timeout: 60_000 }).toBe(true);
    await waitScrollIdle(page, { quietMs: 2000 });
    await page.waitForTimeout(3000);
    const desktop = (await tree(page)) === 'desktop';
    const r = await page.evaluate(() => {
      const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
      const sec = document.getElementById('engagement_page');
      const b = sec?.getBoundingClientRect();
      const onScreen = Boolean(b && b.width > 0 && b.top <= innerHeight / 2 && b.bottom > innerHeight / 2);
      // The book dot is active when its card ("The Network State") is visible on the map.
      const book = [...document.querySelectorAll('body *')].some((e) => {
        if (e.children.length > 3 || !/network state/i.test(e.textContent)) return false;
        const rr = e.getBoundingClientRect(); if (rr.width < 2 || rr.bottom <= 0 || rr.top >= innerHeight || hidden(e)) return false;
        for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (+c.opacity < 0.5 || c.visibility === 'hidden') return false; }
        return true;
      });
      return { url: location.pathname + location.hash, title: document.title, histLen: history.length - (window.__hist0 ?? 0), pushes: window.__pushes ?? -1, onScreen, book };
    });
    const section = desktop ? await activeSection(page) : (await phoneState(page)).path;
    const ok = (desktop ? section === 'engagement_page' : section === '/presence') && r.book && r.url === '/presence#the-network-state' && /presence/i.test(r.title) && r.histLen === 0 && r.pushes === 0;
    expect(ok, measured(`section ${section}, book card visible ${r.book}, URL ${r.url}, title "${r.title}", history entries added by the load ${r.histLen}, pushState calls ${r.pushes}`, 'Presence on screen, book active, URL unchanged, Presence title, no history entry added, no pushState')).toBe(true);
  });
});

test.describe('wave 0: one language per element', () => {
  // Retired 2026-11-18 (round q), overruled by the owner, answers 1A and 5b: "1A", "5b swap logo". Held to his site by specs/browser/owner-1a-alternation.lp.spec.mjs.

  // Retired 2026-11-18 (round q), overruled by the owner, answer 1A: "1A" (Connect's red words alternate as on his site). Held by specs/browser/owner-1a-alternation.lp.spec.mjs.
});

// Narrowed in round i (the lead, 2026-11-17, on the owner's rule "do not add new text that I never present before";
// "I need all my original menu items to be on top"): the original's phone shows no NEWS & TALKS row on Insights (its row
// sits above the scroll box, behind the header, the very defect NAV-09 named) and its menu lists the seven sections
// only. So this checks what the original's phone shows: the VIEW ALL of the PODCAST row and of the 长生周报 (weekly) row,
// each reachable by a tap. The NEWS & TALKS heading and the menu's /news and /podcast are no longer asked for (NAV-09
// A1 in part, A3, A6 and A7 overruled in doc/plan/master-plan.json, scripts/plan-overruled-2026-11-17.mjs); the
// restored guard keeps the menu.
// Later the same day the owner decided that the phone must have a way to the news list ("this should be fixed";
// lib/owner-decisions.mjs phone-news-list): the NEWS & TALKS row and its VIEW ALL are back on the phone by his own word,
// and specs/browser/owner-insights.phone.spec.mjs guards them (on screen below the header, a tap opens /news, Back
// returns). The text guard no longer keeps that row off the phone: it lets exactly the string "NEWS & TALKS" through
// there. This target still covers the other two rows. The plan's record of NAV-09 A1, A6 and A7 as overruled predates
// that decision and is the lead's to bring up to date.
test.describe('wave 0: phone Insights VIEW ALL', () => {
  test('[NAV] phone: the VIEW ALL of the podcast row and of the weekly row on /insights are reachable at 390x844, 360x800 and 375x667', { tag: '@target', annotation: [...finding('NAV-09: a VIEW ALL of the phone Insights sat above the scroll box, out of reach (the NEWS & TALKS one; the podcast and weekly rows are the ones the original shows)'), ...plan('NAV-09')] }, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'phone tree');
    test.setTimeout(180_000);
    const bad = [];
    for (const [w, h] of [[390, 844], [360, 800], [375, 667]]) {
      await page.setViewportSize({ width: w, height: h });
      await openExperience(page, '/insights');
      await expect.poll(async () => (await phoneState(page)).path, { timeout: 20_000 }).toBe('/insights');
      await page.waitForTimeout(2500);
      const rows = await page.evaluate(() => {
        const views = [...document.querySelectorAll('body *')].filter((e) => /^view all$/i.test(e.textContent.trim()) && e.getBoundingClientRect().width > 0 && ![...e.children].some((c) => /^view all$/i.test(c.textContent.trim())));
        return views.map((v) => {
          // The row a VIEW ALL belongs to: the nearest ancestor with text of its own besides "VIEW ALL".
          let row = v.parentElement; while (row && row.textContent.replace(/view all/ig, '').trim().length < 3) row = row.parentElement;
          const label = row ? row.textContent.replace(/view all/ig, ' ').replace(/\s+/g, ' ').trim() : '';
          const which = /^podcast|^播客/i.test(label) ? 'podcast' : /^长生周报|^(longevity )?weekly/i.test(label) ? 'weekly' : 'other';
          // Bring it into view inside its scroll box first: one below the box is reachable by scrolling; one clipped
          // ABOVE the box origin (the defect) is not, and stays unreachable.
          v.scrollIntoView({ block: 'center', inline: 'nearest' });
          const b = v.getBoundingClientRect(); const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          return { which, y: Math.round(b.top + b.height / 2), ok: Boolean(hit && (v === hit || v.contains(hit))), hit: hit ? `${hit.tagName}.${String(hit.className).slice(0, 30)}` : 'none' };
        });
      });
      for (const which of ['podcast', 'weekly']) {
        const mine = rows.filter((r) => r.which === which);
        if (!mine.length) bad.push(`${w}x${h}: no VIEW ALL in the ${which} row`);
        for (const v of mine.filter((x) => !x.ok)) bad.push(`${w}x${h}: the ${which} row's VIEW ALL at y ${v.y} hits ${v.hit}`);
      }
    }
    expect(bad.length, measured(`${bad.length} problems${bad.length ? ` (${bad.slice(0, 4).join('; ')})` : ''}`, 'the podcast and the weekly rows each have a VIEW ALL a tap reaches, at all three sizes')).toBe(0);
  });
});
