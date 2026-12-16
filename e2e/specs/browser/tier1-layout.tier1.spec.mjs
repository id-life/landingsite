// RWD-08: the layout-assertion spec, run on every tier-1 class of the site's docs/support-matrix.md that the device
// projects do not already cover (the tier1-* projects, lib/site.mjs TIER1). One walk of the experience per project
// (the desktop deck by its nav, the phone deck by START and the next arrow), measured at every rest and shared by the
// tests below (lib/layout-walk.mjs). What "flawless" means is the matrix's own list: nothing cut by the viewport, no
// horizontal page scroll, no text under the fixed header. Its "no visible text under 12 px" is the owner's to set, and
// he set it on 2026-11-18 (two decks, each scaled): the font guards of wave1-font.all hold it.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { HEADER_KNOWN, headerCheck, layoutWalk as walk, restSummary as summary } from '../../lib/layout-walk.mjs';

const onlyTier1 = (info) => test.skip(!info.project.name.startsWith('tier1-'), 'tier-1 projects only');

test.describe('tier-1 layout', () => {
  // Retired 2026-11-18: '[RWD] tier-1 layout, tablet tiers (below 1200 px): no visible text under 12 px at any rest of
  // the experience' (narrowed on 2026-11-16 from the floor at every tier-1 class). Overruled by the owner's decision on
  // question 23 (waves/owner-qa.md): "don't need fucking tablet specific version. NO MORE VERSIONS. it's more elegant
  // just mobile and desktop": below 1200 px a tablet on its side gets his laptop version scaled as on his site (about
  // 82 % at 1180 px), and an upright tablet the phone version scaled up. The floor that remains is his own
  // (wave1-font.all: nothing smaller than on his site at the same window on its side, nothing smaller than on the phone
  // upright). Recorded in the plan by scripts/plan-overruled-2026-11-18.mjs.

  test('[RWD] tier-1 layout: no text cut by the viewport and no horizontal page scroll at any rest', { tag: '@target', annotation: [...finding('RWD-08: landscape overflow and clipped headlines passed every sweep guard'), ...plan('RWD-08', 'RWD-02')] }, async ({ browser }, info) => {
    onlyTier1(info); test.setTimeout(300_000);
    const { deck, rests } = await walk(browser, info);
    const bad = rests.filter((r) => r.cut.length || r.hscroll || r.unreached);
    const scrolls = rests.filter((r) => r.hscroll).map((r) => r.name);
    const unreached = rests.filter((r) => r.unreached).map((r) => r.name);
    expect(bad.length, measured(`${deck} deck, ${rests.length} rests; cut: ${summary(rests, 'cut') || 'none'}; sideways scroll: ${scrolls.join(', ') || 'none'}; ${unreached.join(', ') || 'every section reached'}`, '0 rests with cut text or sideways scroll, every section reached')).toBe(0);
  });

  // Its item is RWD-03 (wave 2: "short and very wide windows push content under the fixed UI"), moved there on
  // 2026-11-20 from RWD-08 and NAV-04, neither of which promises it: RWD-08 A2 asks for this spec to be red first with
  // each failure mapped to an item, NAV-04 for one header and footer. The guard below keeps the text no higher than his.
  test('[RWD] tier-1 layout: no section text under the fixed header at any rest', { tag: '@target', annotation: [...finding('RWD-08: the support matrix promises no text overlapping the fixed UI'), ...plan('RWD-03')] }, async ({ browser }, info) => {
    onlyTier1(info); test.setTimeout(300_000);
    const { deck, rests } = await walk(browser, info);
    const bad = rests.filter((r) => r.under.length);
    expect(bad.length, measured(`${deck} deck, ${rests.length} rests; under the header: ${summary(rests, 'under') || 'none'}`, '0 rests with section text under the header')).toBe(0);
  });

  // The same guard runs on the three device projects (wave1-guards.all.spec.mjs). Which classes it holds at is in
  // lib/layout-walk.mjs HEADER_KNOWN, with the reason for each class left out.
  // Its bar is the original since 2026-11-17 (the lead): it was "section text starts below the published header height
  // (--site-header-h)", which asked for our variable's 96 px while the original's own Spectrum title starts at 81 px.
  test('[RWD] section text near the header starts no higher than on the original, at every rest', { tag: '@guard', annotation: [...finding('w1-tree 82169c5 and the section workers: hero, Portfolio, Connect and the sections placed below the published header height'), ...plan('NAV-04', 'RWD-08')] }, async ({ browser }, info) => {
    onlyTier1(info);
    test.skip(HEADER_KNOWN.has(info.project.name), HEADER_KNOWN.get(info.project.name));
    test.setTimeout(300_000);
    const r = await headerCheck(browser, info);
    if (!r) return; // reference mode (IDLIFE_HEADER_REFERENCE): recorded, nothing judged
    expect(r.bad, measured(r.text, 'no text near the header starts more than 2 px higher than on the original (header-reference.json, 4540), every section reached')).toBe(0);
  });
});
