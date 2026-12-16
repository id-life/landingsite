// Guards for what the wave-1 layout and section work fixed (UAT 4f13912) and nothing else protected (round h):
// section text below the published header height, Spectrum's logos loaded on approach yet present when the visitor
// gets there, and the Digital Twin headline named exactly once. Laptop, phone and tablet; each test picks its devices.
// The fourth guard of the round (no performance trace before a consent choice) is analytics-only and lives beside the
// Reject test in analytics-consent.lp.spec.mjs.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { expectSectionInView, navItems, openExperience, phoneState, tapNext, waitScrollIdle } from '../../lib/experience.mjs';
import { HEADER_KNOWN, headerCheck } from '../../lib/layout-walk.mjs';
import { deckOf, SECTIONS } from '../../lib/site.mjs';

const only = (info, names, why) => test.skip(!names.includes(info.project.name), why ?? `${names.join(' and ')} only`);
const DESK = ['laptop', 'tablet-side']; // the desktop deck's projects (lib/site.mjs DECK_OF)

// ---------------- the published header height ----------------
test.describe('header height', () => {
  // Its bar is the original since 2026-11-17 (the lead): it was "section text starts below the published header height
  // (--site-header-h)", which on de68718 asked for 96 px while the original's own Spectrum title starts at 81 px.
  test('[RWD] section text near the header starts no higher than on the original, at every rest', { tag: '@guard', annotation: [...finding('w1-tree 82169c5 and the section workers: hero, Portfolio, Connect and the sections placed below the published header height'), ...plan('NAV-04', 'RWD-08')] }, async ({ browser }, info) => {
    test.skip(HEADER_KNOWN.has(info.project.name), HEADER_KNOWN.get(info.project.name));
    test.setTimeout(300_000);
    const r = await headerCheck(browser, info);
    if (!r) return; // reference mode (IDLIFE_HEADER_REFERENCE): recorded, nothing judged
    expect(r.bad, measured(r.text, 'no text near the header starts more than 2 px higher than on the original (header-reference.json, 4540), every section reached')).toBe(0);
  });
});

// ---------------- Spectrum's logos: on approach, and present on arrival ----------------
// The wall's logos are served from this folder (4f13912). Every test also reads the wall's <img> elements, so a moved
// folder cannot make one pass vacuously: the idle check also demands placeholders, the approach check demands requests.
const LOGO_PATH = /\/imgs\/investments\/sponsors\//;
/**
 * The Spectrum logo images in the page: rendered ones (display not none), with whether each is on screen and loaded.
 * The desktop deck names them "<institution> logo" and shows a 1x1 placeholder until approach; the phone deck names
 * them by the institution alone and renders them only on Spectrum's last two pages, ten a page.
 */
const LOGOS = () => {
  const root = document.getElementById('spectrum_page') ?? document;
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const isHidden = window.__idlifeHidden; if (!isHidden) throw new Error('harness: window.__idlifeHidden is missing');
  return [...root.querySelectorAll('img[alt$=" logo"], img[src*="/imgs/investments/sponsors/"]')].filter((i) => i.getClientRects().length).map((i) => {
    const r = i.getBoundingClientRect();
    let hidden = isHidden(i);
    for (let q = i; q && !hidden; q = q.parentElement) { const c = getComputedStyle(q); if (c.visibility === 'hidden' || +c.opacity < 0.05) { hidden = true; break; } }
    return { alt: i.alt.slice(0, 30), placeholder: (i.getAttribute('src') || '').startsWith('data:'), loaded: i.complete && i.naturalWidth > 1, onScreen: !hidden && r.width > 1 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth };
  });
};
const logoSummary = (l) => `${l.length} logos (${l.filter((x) => x.onScreen).length} on screen): ${l.filter((x) => x.loaded && !x.placeholder).length} loaded, ${l.filter((x) => x.placeholder).length} placeholders`;

test.describe('spectrum logos', () => {
  test('[PERF] Spectrum\'s logos are requested only on approach: none while the hero idles, every one once the visitor heads for Spectrum', { tag: '@guard', annotation: [...finding('ff8d48a (w1-sec-a): the twenty logos, about 190 kB of PNG, were fetched on every first visit to /'), ...plan('PERF-01', 'PERF-14')] }, async ({ page }, info) => {
    test.setTimeout(120_000);
    const asked = [];
    page.on('request', (r) => { if (LOGO_PATH.test(r.url())) asked.push(r.url()); });
    await openExperience(page, '/');
    await page.waitForTimeout(8000); // the hero idles: no input at all
    const idle = await page.evaluate(LOGOS);
    const atIdle = asked.length;
    const idleOk = atIdle === 0 && idle.every((x) => x.placeholder || !x.loaded);
    if (deckOf(info) === 'phone') {
      // The phone deck renders the wall only on Spectrum's logo pages, so approach is the walk itself (next test).
      expect(idleOk, measured(`idle hero: ${atIdle} logo requests; ${logoSummary(idle)}`, '0 requests and no logo loaded while the hero idles')).toBe(true);
      return;
    }
    // Head for Spectrum: one nav jump to Insights, the section before it.
    await navItems(page).filter({ hasText: SECTIONS[2].label }).first().click();
    await expectSectionInView(page, SECTIONS[2].id);
    await expect.poll(async () => (await page.evaluate(LOGOS)).filter((x) => x.loaded && !x.placeholder).length, { timeout: 20_000 }).toBe(idle.length).catch(() => {});
    const near = await page.evaluate(LOGOS);
    const nearOk = near.length > 0 && near.length === idle.length && near.every((x) => x.loaded && !x.placeholder) && asked.length >= near.length;
    expect({ idleOk, nearOk }, measured(`idle hero: ${atIdle} logo requests, ${logoSummary(idle)}; after the jump to Insights: ${asked.length} logo requests, ${logoSummary(near)}`, 'none requested or loaded while the hero idles; every logo loaded once Insights is reached')).toEqual({ idleOk: true, nearOk: true });
  });

  for (const motion of ['no-preference', 'reduce']) {
    test.describe(motion === 'reduce' ? 'with reduced motion' : 'with motion', () => {
      test.use({ reducedMotion: motion === 'reduce' ? 'reduce' : undefined });
      test(`[RWD] ${motion === 'reduce' ? 'with reduced motion ' : ''}a /spectrum deep link shows every Spectrum logo loaded`, { tag: '@guard', annotation: [...finding('ff8d48a (w1-sec-a): the logos load on approach; a deep link to Spectrum or beyond must still bring them, also with reduced motion'), ...plan('RWD-02', 'PERF-01')] }, async ({ page }, info) => {
        test.setTimeout(150_000);
        await openExperience(page, '/spectrum');
        const allLoaded = (l) => l.length > 0 && l.every((x) => x.loaded && !x.placeholder);
        if (deckOf(info) === 'phone') {
          // The phone deck shows the wall on Spectrum's last pages: walk forward from the deep link through Spectrum and
          // judge every page that shows logos (each one's logos on screen, all loaded).
          const seen = new Set(); const missing = []; let pages = 0;
          for (let i = 0; i < 8; i += 1) {
            const on = (await page.evaluate(LOGOS)).filter((x) => x.onScreen);
            if (on.length) {
              pages += 1;
              await expect.poll(async () => allLoaded((await page.evaluate(LOGOS)).filter((x) => x.onScreen)), { timeout: 15_000 }).toBe(true).catch(() => {});
              for (const x of (await page.evaluate(LOGOS)).filter((y) => y.onScreen)) { seen.add(x.alt); if (!x.loaded || x.placeholder) missing.push(x.alt); }
            }
            const s = await phoneState(page);
            if (s.path !== '/spectrum' || !s.arrows.some((a) => !a.up)) break;
            await tapNext(page);
            await page.waitForTimeout(1200);
            if ((await phoneState(page)).path !== '/spectrum') break;
          }
          expect({ pages: pages > 0, missing: missing.length }, measured(`${pages} Spectrum pages with logos, ${seen.size} distinct logos seen; not loaded: ${missing.slice(0, 3).join(', ') || 'none'}`, 'at least one page of logos, every logo on screen loaded')).toEqual({ pages: true, missing: 0 });
          return;
        }
        await waitScrollIdle(page);
        await expect.poll(async () => allLoaded(await page.evaluate(LOGOS)), { timeout: 20_000 }).toBe(true).catch(() => {});
        const l = await page.evaluate(LOGOS);
        const missing = l.filter((x) => !x.loaded || x.placeholder).slice(0, 3).map((x) => x.alt);
        expect(allLoaded(l), measured(`${await page.evaluate(() => location.pathname)}: ${logoSummary(l)}${missing.length ? `; not loaded: ${missing.join(', ')}` : ''}`, 'every logo of the wall loaded')).toBe(true);
      });
    });
  }
});

// ---------------- the Digital Twin headline ----------------
// The headline is an image (an owner question is open on making it display text); either way the accessibility tree
// must hold it exactly once per deck: one heading with that name, and no copy of the name anywhere outside it (before,
// the phone deck set it as four word images with alt="", so it had no name at all).
const HEADLINE = /digital\s*twin\W+biomarker\s+visuali[sz]ation/i;
test.describe('digital twin headline', () => {
  test('[RWD] the Digital Twin headline has an accessible name exactly once on this deck', { tag: '@guard', annotation: [...finding('w1-sec-b c891138: the Digital Twin headline named for screen readers on both decks (round f: the phone deck had four word images with alt="")'), ...plan('RWD-02', 'RWD-01')] }, async ({ page }) => {
    test.setTimeout(120_000);
    await openExperience(page, '/digitaltwin');
    await page.waitForTimeout(1500);
    const cdp = await page.context().newCDPSession(page);
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    await cdp.detach();
    const live = nodes.filter((n) => !n.ignored);
    const byId = new Map(live.map((n) => [n.nodeId, n]));
    const named = live.filter((n) => HEADLINE.test(n.name?.value ?? ''));
    const headings = named.filter((n) => n.role?.value === 'heading');
    const inside = (n, h) => { for (let p = n; p; p = byId.get(p.parentId)) if (p === h) return true; return false; };
    const outside = headings.length === 1 ? named.filter((n) => !inside(n, headings[0])) : named;
    const what = named.slice(0, 4).map((n) => `${n.role?.value} "${(n.name?.value ?? '').slice(0, 40)}"`);
    expect({ headings: headings.length, elsewhere: outside.length }, measured(`${headings.length} headings named for it, ${outside.length} other nodes outside it carry the name (${what.join('; ') || 'none'})`, 'exactly 1 heading, 0 copies elsewhere')).toEqual({ headings: 1, elsewhere: 0 });
  });
});
