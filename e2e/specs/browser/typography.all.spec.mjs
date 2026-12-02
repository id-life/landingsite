// Language and typography as the visitor sees it (laptop, phone, tablet).
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { expectSectionInView, navItems, openExperience, tree, waitScrollIdle, wheelFlick } from '../../lib/experience.mjs';
import { platformFonts } from '../../lib/fonts.mjs';
import { deckOf, SECTIONS } from '../../lib/site.mjs';

test.describe('language and typography', () => {
  // Retired 2026-11-18 (round q), overruled by the owner, answer 1A: "1A" (restore the Chinese and English alternation as on his site). The alternation is held to
  // his site by specs/browser/owner-1a-alternation.lp.spec.mjs.

  test('[VIS] the Chinese part of the nav labels is drawn by one typeface', { tag: '@target', annotation: [...finding('assets-images-fonts#4: Source Han subsets hold 54 and 112 characters; the rest falls back to a system font'), ...plan('VIS-07')] }, async ({ page }, info) => {
    test.skip(deckOf(info) === 'phone', 'the phone menu draws its Chinese with one face (observed 2026-11-15: PingFang plus Poppins for Latin)');
    await openExperience(page, '/');
    const desktop = (await tree(page)) === 'desktop';
    if (!desktop) {
      await page.locator('#mobile-nav div.ml-5, #mobile-nav button[aria-label*="menu" i]').first().click();
      await page.waitForFunction(() => /投资/.test(document.body.innerText), null, { timeout: 5000 }).catch(() => {});
    }
    // Every element whose own text has CJK characters inside the nav (desktop) or the menu (phone).
    await page.evaluate((isDesktop) => {
      const root = isDesktop ? document.getElementById('nav') : document.body;
      // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
      const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
      let n = 0;
      for (const el of root.querySelectorAll('*')) {
        const own = [...el.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join('');
        const r = el.getBoundingClientRect();
        if (/[一-鿿]/.test(own) && /^[a-z ]*[一-鿿]{2,4}\s*$/i.test(el.textContent.trim()) && r.width > 0 && !hidden(el)) { el.dataset.idlifeCjk = String(n); n += 1; }
      }
    }, desktop);
    const runs = await platformFonts(page, '[data-idlife-cjk]', { max: 14 });
    expect(runs.length, 'nav labels with Chinese text').toBeGreaterThan(0);
    // Families that draw the labels; a Latin-only family is excluded by checking which families appear
    // on a Latin-only label is not possible here, so the bar is: at most 2 families (one Latin, one CJK).
    const families = [...new Set(runs.flatMap((r) => r.fonts.map((f) => f.familyName)))];
    expect(families.length, measured(`${families.length} typefaces draw the ${runs.length} labels (${families.join(', ')})`, '<= 2 (one Latin, one Chinese)')).toBeLessThanOrEqual(2);
  });

  // RWD-01 A4. Chrome's zoom divides the CSS viewport by the zoom and multiplies the device pixel ratio by it, so what a
  // visitor sees grow is the label's device-pixel size: CSS px x zoom. Until round h this compared CSS px alone against
  // x1.4, a bar no honest zoom can meet (fixed text keeps its CSS size; only the pixels per CSS px grow).
  // Not counted for RWD-01 since 2026-11-20: overruled by the lead's reading, 2026-11-20, of the owner, 2026-11-16: "the font size - you want it to be visible maybe. But on some pages like spectrum, it's way too big. Do you have to change all font sizes?? is it that small? don't fix if not broken, just for font size topic": text that scales with the window, as his does, does not grow with browser zoom. The lead tells him this consequence plainly; if he asks for zoom, this entry is removed and A4 stands again.. Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[RWD] browser zoom at 125, 150 and 175 % enlarges the nav label at least 1.2, 1.45 and 1.7 times in device pixels', { tag: '@target', annotation: [...finding('assets-images-fonts#5, quality-hygiene-a11y#13: root font 0.8333vw defeats browser zoom')] }, async ({ page }, info) => {
    test.skip(info.project.name !== 'laptop', 'laptop only: zoom is simulated as the CSS viewport of 1440x900 at each zoom level');
    await openExperience(page, '/');
    const size = () => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#nav a.nav-item')).fontSize));
    const at100 = await size();
    const res = [];
    for (const [z, bar] of [[1.25, 1.2], [1.5, 1.45], [1.75, 1.7]]) {
      await page.setViewportSize({ width: Math.round(1440 / z), height: Math.round(900 / z) });
      await expect.poll(() => page.evaluate(() => Boolean(document.querySelector('#nav a.nav-item'))), { timeout: 20_000 }).toBe(true);
      await page.waitForTimeout(300);
      const px = await size();
      res.push({ z, bar, px, ratio: (px * z) / at100 });
    }
    const short = res.filter((r) => r.ratio < r.bar);
    expect(short.length, measured(`nav label ${at100.toFixed(2)} px at 100 %; ${res.map((r) => `${r.z * 100} %: ${r.px.toFixed(2)} CSS px = x${r.ratio.toFixed(3)} (bar x${r.bar})`).join('; ')}`, 'every level at or over its bar')).toBe(0);
  });

  // Not counted for VIS-02 since 2026-11-20: overruled by the owner, 2026-11-16: "the font size - you want it to be visible maybe. But on some pages like spectrum, it's way too big. Do you have to change all font sizes?? is it that small? don't fix if not broken, just for font size topic" (recorded on RWD-01 A10, the same measure). Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  // Not counted for RWD-01 since 2026-11-20: overruled by the owner, 2026-11-16: "the font size - you want it to be visible maybe. But on some pages like spectrum, it's way too big. Do you have to change all font sizes?? is it that small? don't fix if not broken, just for font size topic" (RWD-01 A10). Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[VIS] the experience uses at most 9 text sizes', { tag: '@target', annotation: [...finding('assets-images-fonts#17: no type scale')] }, async ({ page }, info) => {
    test.skip(info.project.name !== 'laptop', 'laptop walk by wheel and nav clicks');
    test.setTimeout(240_000);
    await openExperience(page, '/');
    const sizes = new Set();
    const collect = async () => { for (const s of await page.evaluate(() => { const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing'); return [...document.querySelectorAll('body *')].filter((e) => { if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false; const r = e.getBoundingClientRect(); if (r.width < 2 || r.bottom <= 0 || r.top >= innerHeight || hidden(e)) return false; let q = e; while (q) { const c = getComputedStyle(q); if (+c.opacity < 0.5 || c.visibility === 'hidden') return false; q = q.parentElement; } return true; }).map((e) => Math.round(parseFloat(getComputedStyle(e).fontSize))); })) sizes.add(s); };
    await collect();
    // Walk the whole experience the way a visitor does (wheel steps, every inner page), not only the
    // six section landings, then the six landings by nav click.
    for (let i = 0; i < 40; i += 1) {
      await wheelFlick(page);
      await waitScrollIdle(page, { quietMs: 1000 });
      await collect();
      if (await page.evaluate(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 4)) break;
    }
    for (const s of SECTIONS.slice(1)) {
      await navItems(page).filter({ hasText: s.label }).first().click();
      await expectSectionInView(page, s.id);
      await waitScrollIdle(page, { quietMs: 1200 });
      await collect();
    }
    const list = [...sizes].sort((a, b) => a - b);
    expect(list.length, measured(`${list.length} distinct text sizes (${list.join(', ')} px)`, '<= 9')).toBeLessThanOrEqual(9);
  });
});
