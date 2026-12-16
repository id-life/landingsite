// One walk of the experience per project, measured at every rest (RWD-08's layout assertions and the guards built on
// them). The desktop deck is walked by its nav, the phone deck by START and the next arrow. Memoised per run, project
// and repeat (lib/runmemo.mjs), so every test of a project shares one walk.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { guardedContext } from './fixtures.mjs';
import { expectSectionInView, navItems, openExperience, phoneState, tapNext, tapStart, tree, waitScrollIdle } from './experience.mjs';
import { waitStable } from './phone.mjs';
import { decidedPlace } from './owner-decisions.mjs';
import { runMemo } from './runmemo.mjs';
import { SECTIONS, SITE, TESTS_DIR } from './site.mjs';

/**
 * In the page, at a rest: visible text runs (size, box), the fixed header's box, and whether the page scrolls
 * sideways. Also the published header height (`--site-header-h` on <html>, written by the site header), the section
 * text that starts above it while the header shows (reported, no longer a bar), and `tops`: where each section text
 * (outside the header) starts, its line box top in px, the least per text, which the header guard compares with the
 * original's (header-reference.json).
 */
export const LAYOUT = () => {
  const vw = innerWidth; const vh = innerHeight;
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const isHidden = window.__idlifeHidden; if (!isHidden) throw new Error('harness: window.__idlifeHidden is missing');
  const header = document.querySelector('#nav, #mobile-nav, header');
  const shown = header && getComputedStyle(header).position === 'fixed' && +getComputedStyle(header).opacity > 0.3;
  const hb = shown ? header.getBoundingClientRect() : null;
  const published = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--site-header-h'));
  const out = { small: [], cut: [], under: [], above: [], tops: {}, hscroll: document.documentElement.scrollWidth > vw + 1, headerH: Number.isFinite(published) ? published : null, headerShown: Boolean(shown), headerBottom: hb ? Math.round(hb.bottom) : null };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const t = w.currentNode.textContent.replace(/\s+/g, ' ').trim(); const el = w.currentNode.parentElement;
    if (!t || t.length < 2 || !el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
    const r = el.getBoundingClientRect();
    // Off screen entirely (an off-canvas panel at rest) is not visible, so neither small nor cut; cut means partly shown.
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
    let hide = isHidden(el);
    for (let q = el; q && !hide; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.3 || q.getAttribute?.('aria-hidden') === 'true') { hide = true; break; } }
    if (hide) continue;
    const px = parseFloat(getComputedStyle(el).fontSize);
    const label = `${px}px "${t.slice(0, 24)}"`;
    if (px < 12) out.small.push(label);
    // Cut by the viewport: past its left or right edge and not inside a scroller or a clipping box (a horizontal
    // carousel's off-screen cards are clipped by their track, which is what the visitor sees; the first run of this
    // spec counted Insights' news strip as 313 cut runs).
    if ((r.left < -1 || r.right > vw + 1) && !(() => { for (let q = el.parentElement; q && q !== document.body; q = q.parentElement) { const c = getComputedStyle(q); if (/hidden|auto|scroll|clip/.test(c.overflowX)) { const b = q.getBoundingClientRect(); if (b.left >= -1 && b.right <= vw + 1) return true; } } return false; })()) out.cut.push(label);
    if (!header || !header.contains(el)) {
      // Where the text starts: its line boxes, not the element box, whose half-leading can sit above the glyphs.
      const rg = document.createRange(); rg.selectNodeContents(w.currentNode);
      const lines = [...rg.getClientRects()].filter((x) => x.width > 0.5 && x.height > 0.5 && x.bottom > 0);
      const top = Math.round((lines.length ? Math.min(...lines.map((x) => x.top)) : r.top) * 10) / 10;
      const key = t.slice(0, 60);
      if (!(key in out.tops) || top < out.tops[key]) out.tops[key] = top;
      if (hb) {
        const ix = Math.min(r.right, hb.right) - Math.max(r.left, hb.left); const iy = Math.min(r.bottom, hb.bottom) - Math.max(r.top, hb.top);
        if (ix > 2 && iy > 2) out.under.push(label);
        // Starts above the published height, whatever its horizontal position (reported; the header guard's bar is the
        // original's own place for the same text since 2026-11-17).
        if (out.headerH !== null && top < out.headerH - 2) out.above.push(`${label} text top ${top}`);
      }
    }
  }
  return out;
};

/** One walk per project: every rest with its layout reading. `info` is the test's TestInfo. */
export const layoutWalk = (browser, info) => runMemo(`tier1walk|${info.project.name}|r${info.repeatEachIndex}`, async () => {
  const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, 'tier1 walk');
  try {
    const page = await g.context.newPage();
    await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
    await openExperience(page, '/');
    const deck = await tree(page);
    const rests = [];
    // Where texts start is read twice, a second apart, and a text keeps the lower of its two places (texts in one read
    // only are dropped): a deck caught still moving put the phone Insights' news at 9 px once on de68718 under load,
    // 167 px in every other walk. The other readings come from the first read.
    const read = async (name) => {
      const first = await page.evaluate(LAYOUT);
      await page.waitForTimeout(1000);
      const second = await page.evaluate(LAYOUT).catch(() => first);
      const tops = Object.fromEntries(Object.entries(first.tops).filter(([t]) => t in second.tops).map(([t, top]) => [t, Math.max(top, second.tops[t])]));
      rests.push({ name, ...first, tops, scrollY: await page.evaluate(() => Math.round(scrollY)).catch(() => null) });
      // IDLIFE_WALK_SHOTS=<dir>: a picture of every rest, to see what a reading describes.
      if (process.env.IDLIFE_WALK_SHOTS) await page.screenshot({ path: join(process.env.IDLIFE_WALK_SHOTS, `${info.project.name}__${name.replace(/[^a-z0-9]+/gi, '_')}.png`) }).catch(() => {});
    };
    await waitStable(page, { quietMs: 1000, maxMs: 8000 });
    await read('/');
    if (deck === 'desktop') {
      for (const s of SECTIONS.slice(1)) {
        try { await navItems(page).filter({ hasText: s.label }).first().click({ timeout: 10_000 }); await expectSectionInView(page, s.id); await waitScrollIdle(page); } catch { rests.push({ name: `${s.href} not reached`, small: [], cut: [], under: [], above: [], hscroll: false, headerH: null, headerShown: false, unreached: true }); continue; }
        await waitStable(page, { quietMs: 1000, maxMs: 8000 });
        await read(s.href);
      }
    } else {
      await tapStart(page);
      for (let i = 0; i < 24; i += 1) {
        await waitStable(page, { quietMs: 1000, maxMs: 8000 });
        const s = await phoneState(page);
        await read(`${s.path} step ${i}`);
        if (!s.arrows.some((a) => !a.up)) break;
        await tapNext(page);
      }
    }
    await page.close();
    return { deck, rests };
  } finally { await g.close(); }
});

// The original's places (specs/browser/header-reference.json, from 4540; scripts/header-reference.mjs).
const REF_FILE = join(TESTS_DIR, 'specs', 'browser', 'header-reference.json');
export const HEADER_REF = existsSync(REF_FILE) ? JSON.parse(readFileSync(REF_FILE, 'utf8')) : { projects: {} };
/** The section a rest belongs to: the desktop deck names a rest by its path, the phone deck "<path> step <n>". */
export const sectionOf = (name) => name.split(' step ')[0];
/** How far below the header's bottom a text still counts as near the header. */
export const HEADER_BAND = 40;

/**
 * The header guard over one walk, with the original as the bar (the lead, 2026-11-17: "the guard's bar should be the
 * original, not our variable ... Then it can never again demand that we push the owner's layout down"). At every rest
 * where the header shows, no section text near the header (starting less than HEADER_BAND px below its bottom, or
 * higher) starts more than 2 px higher than the same text does on the original, in the same section at the same window
 * (the least top over the original's rests of that section). A text the original does not show there is the text
 * guards' business. A rest that was never reached counts (the walk could not judge it). --site-header-h is reported,
 * not judged: on de68718 it still said 96 px while the header was back at the original's size, and the original's own
 * Spectrum title starts at 81 px.
 * Where the owner himself changed a section's arrangement, a text he thereby moved up is held to his decision instead
 * (lib/owner-decisions.mjs decidedPlace: that string, in that section, at the window of `project`, at most so many px
 * higher than the original); such texts are listed in the result's text. Anything higher than that still fails.
 */
export const headerGuard = ({ deck, rests }, reference, project = '') => {
  const shown = rests.filter((r) => r.headerShown || r.unreached);
  const unreached = rests.filter((r) => r.unreached).map((r) => r.name);
  const higher = []; const decided = [];
  let compared = 0;
  for (const r of shown.filter((x) => !x.unreached)) {
    const orig = reference?.sections?.[sectionOf(r.name)] ?? {};
    const band = (r.headerBottom ?? 0) + HEADER_BAND;
    for (const [text, top] of Object.entries(r.tops ?? {})) {
      if (top >= band || !(text in orig)) continue;
      compared += 1;
      if (top >= orig[text] - 2) continue;
      const d = decidedPlace(project, sectionOf(r.name), text);
      if (d && top >= orig[text] - d.higherBy) decided.push(`${r.name}: "${text.slice(0, 24)}" at ${top} px, ${+(orig[text] - top).toFixed(1)} px higher than the original's ${orig[text]} px (${d.decision.id}, ${d.decision.date}, at most ${d.higherBy} px)`);
      else higher.push(`${r.name}: "${text.slice(0, 24)}" starts at ${top} px, on the original at ${orig[text]} px`);
    }
  }
  const heights = [...new Set(shown.map((r) => r.headerH).filter((h) => h !== null))];
  return {
    bad: higher.length + unreached.length + (reference ? 0 : 1),
    text: `${deck} deck, ${rests.length} rests (${shown.length} with the header showing); ${reference ? `${compared} texts near the header compared with the original` : 'NO REFERENCE for this window in specs/browser/header-reference.json'}; higher than on the original: ${higher.slice(0, 6).join(' | ') || 'none'}${higher.length > 6 ? ` | and ${higher.length - 6} more` : ''}${decided.length ? `; placed higher by the owner's own decision (lib/owner-decisions.mjs): ${decided.join(' | ')}` : ''}; ${unreached.join(', ') || 'every section reached'}; --site-header-h ${heights.join('/') || 'unset'} px (reported, not judged)`,
  };
};

/**
 * The header guard for one test: the project's walk, then either the record for the reference (IDLIFE_HEADER_REFERENCE
 * set: written to <dir>/<project>.json, nothing judged) or the guard's result against it.
 */
export async function headerCheck(browser, info) {
  const walk = await layoutWalk(browser, info);
  const out = process.env.IDLIFE_HEADER_REFERENCE;
  if (out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, `${info.project.name}.json`), JSON.stringify({ site: SITE, project: info.project.name, viewport: info.project.use.viewport, deck: walk.deck, rests: walk.rests.map((r) => ({ name: r.name, headerShown: r.headerShown, headerBottom: r.headerBottom, unreached: Boolean(r.unreached), scrollY: r.scrollY ?? null, tops: r.tops ?? {} })) }));
    return null;
  }
  return headerGuard(walk, HEADER_REF.projects?.[info.project.name] ?? HEADER_REF.projects?.[HEADER_SAME_WINDOW[info.project.name]], info.project.name);
}

/**
 * A project whose window the reference already holds under another name: the tablet on its side is the tier-1 iPad
 * Air on its side (1180x820, touch), where the original draws its laptop version, as the laptop deck now does.
 */
const HEADER_SAME_WINDOW = { 'tablet-side': 'tier1-ipad-air-landscape' };

/**
 * Classes the header-height guard leaves out, each with its reason; they stay covered by the tier-1 target "no
 * section text under the fixed header", which is red there. None on the UAT 4f13912 (round h): every tier-1 class
 * and the three device projects hold.
 */
export const HEADER_KNOWN = new Map([
  // The owner's rule of 2026-11-18: an upright tablet gets the phone deck, scaled with the window, while the original
  // at 820x1180 draws its laptop version, so no window of the original is this deck's bar. The bar is the phone's
  // reference scaled by the deck's own factor, read from the page as the font guard does (wave1-font.all): to be
  // built on the first build with the rule.
  ['tablet-upright', 'no reference: the original draws its laptop version at 820x1180; the phone\'s, scaled, comes with the first build of the two-versions rule'],
  // The same for the tier-1 iPad Pro held upright (1024x1366): the rule gives it the phone deck, the original its laptop version.
  ['tier1-ipad-pro', 'no reference: under the two-versions rule 1024x1366 gets the phone deck, where the original draws its laptop version'],
]);

/** "name: count (first two)" for every rest with entries under `key`. */
export const restSummary = (rests, key) => rests.filter((r) => r[key].length).map((r) => `${r.name}: ${r[key].length} (${r[key].slice(0, 2).join('; ')})`).join(' | ');
