// The owner's rule on font sizes (2026-11-16 night), as guards. His words, after an hour on the UAT: "the font size -
// you want it to be visible maybe. But on some pages like spectrum, it's way too big. Do you have to change all font
// sizes?? is it that small? don't fix if not broken, just for font size topic". The rule
// (the wave brief, "The owner's rule on font sizes"):
// - [VIS] font sizes on <route> at <window> are the original's: every visible text run on the first screen at
//   1920x1080, 1440x900, 1280x800 (desktop deck, 1200 px and wider) and 390x844 (phone deck) has the computed size the
//   original (4540, specs/browser/font-reference.json) has for the same run, within 0.5 px. Runs are paired by text,
//   within the region they sit in first (header, footer, fixed, main), then by size where a text repeats
//   (lib/font-parity.mjs pairRuns, since 2026-11-17); a run without a counterpart is the text guards' business. Text
//   inputs on touch devices may stay at 16 px. A string the owner himself renamed (lib/owner-decisions.mjs
//   decidedRenames: Spectrum's "Papers & Reviews", once "Peer Reviews") is paired with the string it replaced, so it
//   keeps the original's size.
// - Two decks, each scaled (the owner, 2026-11-18): the tablet tier rule (820x1180 no larger than the original at
//   1440 px, with its allowlist) is retired. [VIS] font sizes on <route> on an upright tablet are the build's own phone
//   deck's at the window the tablet stands for, all scaled by one factor read from the page, at least 1 (the lead,
//   2026-11-18); [VIS] on a tablet on its side they are the original's in the
//   same window, text by text (font-reference.json "1180x820", from reference mode on the original).
// Every test prints its table (original, build, difference, text), worst first, so a layout worker can run one route:
//   AUDIT_SITE=<site> npx playwright test specs/browser/wave1-font.all.spec.mjs -g "font sizes on /spectrum "
// Reference mode (IDLIFE_FONT_REFERENCE=<dir>, on the original): every run is written, no assertion; then
// node scripts/font-reference.mjs <dir> --commit <sha>.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt, FONT_ROUTES, median, pairRuns, SIDE_WINDOW, table, TOLERANCE, UPRIGHT_WINDOW, WINDOWS } from '../../lib/font-parity.mjs';
import { decidedRenames } from '../../lib/owner-decisions.mjs';
import { VISIBLE_RUNS } from '../../lib/visible-text.mjs';
import { SITE, TESTS_DIR } from '../../lib/site.mjs';

const REF_FILE = join(TESTS_DIR, 'specs', 'browser', 'font-reference.json');
const REF_OUT = process.env.IDLIFE_FONT_REFERENCE;
const REF = existsSync(REF_FILE) ? JSON.parse(readFileSync(REF_FILE, 'utf8')) : { windows: {} };
const OWNER = 'the owner, 2026-11-16: "don\'t fix if not broken, just for font size topic"';
const TWO = 'the owner, 2026-11-18 (question 23): "NO MORE VERSIONS. it\'s more elegant just mobile and desktop"; the brief two-versions.md, item 6: "his sizes at 1440 px and on the phone; everything else is those two, scaled"';
const SECTIONS_PATHS = ['/', '/portfolio', '/insights', '/spectrum', '/presence', '/digitaltwin', '/connect'];
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);

/** The runs of one route at one window: desktop windows in a context of that size (laptop project), others on the page. */
async function runsAt(browser, page, info, route, size) {
  const [width, height] = size.split('x').map(Number);
  if (info.project.name !== 'laptop') { await arriveAt(page, route); return page.evaluate(VISIBLE_RUNS); }
  const g = await guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name }, info.workerIndex, `fonts ${size}`);
  try {
    const p = await g.context.newPage();
    await arriveAt(p, route);
    return await p.evaluate(VISIBLE_RUNS);
  } finally { await g.close(); }
}

for (const route of FONT_ROUTES) {
  for (const [size, deck] of Object.entries(WINDOWS)) {
    test(`[VIS] font sizes on ${route} at ${size} are the original's (within 0.5 px)`, {
      tag: ['@guard', '@font-parity'],
      annotation: [...finding(`round i: ${OWNER}; the UAT of 2026-11-16 measured smallest 12.0 px, median 14.8 at 1440x900 against the original's 9.0 and 12.0`), ...plan('RWD-01', 'VIS-02')],
    }, async ({ browser, page }, info) => {
      only(info, [deck === 'phone' ? 'phone' : 'laptop']);
      test.setTimeout(150_000);
      const runs = await runsAt(browser, page, info, route, size);
      if (REF_OUT) {
        mkdirSync(REF_OUT, { recursive: true });
        writeFileSync(join(REF_OUT, `${size}__${encodeURIComponent(route)}.json`), JSON.stringify({ site: SITE, size, route, runs }));
        return;
      }
      const reference = REF.windows?.[size]?.[route];
      expect(reference, `no reference for ${route} at ${size} in specs/browser/font-reference.json`).toBeTruthy();
      const pairs = pairRuns(reference, runs, decidedRenames(route));
      // Text inputs on touch devices stay at 16 px (iOS zooms the page when a smaller input takes focus).
      const off = pairs.filter((p) => Math.abs(p.diff) > TOLERANCE && !(p.input && deck === 'phone' && p.build === 16)).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
      console.log(table(off, `${route} at ${size}: ${off.length} of ${pairs.length} paired runs off the original's size by more than ${TOLERANCE} px`));
      expect(off.length, measured(`${off.length} of ${pairs.length} runs off by more than ${TOLERANCE} px${off.length ? `: ${off.slice(0, 8).map((p) => `"${p.text.slice(0, 28)}" ${p.original} -> ${p.build}`).join('; ')}${off.length > 8 ? '; ...' : ''}` : ''}`, `every run at the original's size within ${TOLERANCE} px (${REF.measured?.site ?? 'the original'}, ${REF.measured?.commit ?? ''})`)).toBe(0);
    });
  }
  // The tablet held upright gets the phone deck, scaled up with the window by one factor (the brief: width, bounded by
  // height). Re-pointed by the lead (2026-11-18), as the upright box guard: each text is held to the build's OWN phone
  // deck at the window the tablet stands for, (W/f) x (H/f), in the same browser profile, times f; parity with his
  // phone stays with the phone's own font rows above. f is read from the page's pictures and controls (the median of
  // tablet / phone over their widths: they scale with the deck whatever its texts do), first against the build at
  // 390x844, then against the window that gives; the two must agree within 1 %, f at least 1 and no wider than the
  // window allows. Runs are gathered over three reads in 12 s (the slogans turn). Text inputs (16 px on touch) are left out.
  test(`[VIS] font sizes on ${route} on an upright tablet are the phone deck's at the window it stands for, all scaled by one factor, at least 1`, {
    tag: ['@guard', '@font-parity'],
    annotation: [...finding(`${TWO}; an upright tablet gets the phone deck scaled with the window; the lead, 2026-11-18: held to the build's own phone deck at (W/f) x (H/f) in the same browser`), ...plan('RWD-01', 'RWD-02')],
  }, async ({ browser, page }, info) => {
    only(info, ['tablet-upright']);
    test.setTimeout(240_000);
    const [width, height] = UPRIGHT_WINDOW.split('x').map(Number);
    /** Every visible run seen in three reads over 12 s (five over 24 s on the home page, whose slogans turn in a new
     *  order on each load, so both sides see enough of them to pair); a run is kept at the first size seen. */
    // Held by the DRAWN size (computed size times zoom and transform scale from the element up; the lead, 2026-11-18:
    // the Influence Network's graph scales by its zoom, so its computed size stays put while the text drawn grows).
    const runsOver = async (p) => { const seen = new Map(); for (const wait of route === '/' ? [0, 6000, 6000, 6000, 6000] : [0, 6000, 6000]) { await p.waitForTimeout(wait); for (const r of await p.evaluate(VISIBLE_RUNS)) if (!seen.has(r.text)) seen.set(r.text, { ...r, computed: r.size, size: r.drawn ?? r.size }); } return [...seen.values()]; };
    /** The widths of the page's pictures and controls (images, buttons, svgs, named by file or label). */
    const WIDTHS = () => { const o = {}; for (const e of document.querySelectorAll('img, button, svg')) { const r = e.getBoundingClientRect(); if (r.width < 8 || r.bottom <= 0 || r.top >= innerHeight) continue; const k = `${e.tagName}|${(e.getAttribute('src') || e.getAttribute('aria-label') || e.getAttribute('viewBox') || '').split('/').pop().slice(0, 40)}`; if (k.endsWith('|') || o[k]) continue; o[k] = r.width; } return o; };
    await arriveAt(page, route);
    const runs = await runsOver(page); const tabletW = await page.evaluate(WIDTHS);
    /** The build in the tablet's own browser profile at `size`, on a fresh page: its runs and its pictures' widths. */
    const own = async (size) => {
      const [w, h] = size.split('x').map(Number);
      const g = await guardedContext(browser, { ...info.project.use, viewport: { width: w, height: h }, __projectName: info.project.name }, info.workerIndex, `fonts ${size}`);
      try { const p = await g.context.newPage(); await arriveAt(p, route); return { runs: await runsOver(p), widths: await p.evaluate(WIDTHS) }; } finally { await g.close(); }
    };
    const usable = (ref) => pairRuns(ref, runs).filter((p) => !p.input && p.original > 0);
    // The deck's factor from the page's pictures and controls (they scale with the deck whatever its texts do), so a
    // page whose texts do not scale is not read as a page with factor 1.
    const at390 = await own('390x844');
    const f0 = Math.round(median(Object.keys(at390.widths).filter((k) => tabletW[k]).map((k) => tabletW[k] / at390.widths[k])) * 1000) / 1000;
    const vsize = Number.isFinite(f0) ? `${Math.round(width / f0)}x${Math.round(height / f0)}` : null;
    const ref = vsize ? await own(vsize) : null;
    const pairs = ref ? usable(ref.runs) : [];
    const factor = Math.round(median(Object.keys(ref?.widths ?? {}).filter((k) => tabletW[k]).map((k) => tabletW[k] / ref.widths[k])) * 1000) / 1000;
    const off = pairs.filter((p) => Math.abs(p.build - p.original * factor) > TOLERANCE * Math.max(1, factor)).sort((a, b) => Math.abs(b.build - b.original * factor) - Math.abs(a.build - a.original * factor));
    // A page whose visible text is almost all pictures (the Digital Twin) has too few texts to judge: a named skip, not a
    // red (the lead, 2026-11-18); its drawing is held by its picture boxes in w1-two-decks.
    if (ref && pairs.length < 3 && (runs.length < 3 || ref.runs.length < 3)) test.skip(true, `too few texts to judge: ${runs.length} on the tablet, ${ref.runs.length} at ${vsize} (the page is held by its picture boxes, w1-two-decks)`);
    const bad = [];
    if (!vsize) bad.push('no picture or control paired between the tablet and 390x844, no factor to read');
    else if (pairs.length < 3) bad.push(`only ${pairs.length} runs paired with the phone deck at ${vsize} (of ${runs.length} on the tablet, ${ref.runs.length} there)`);
    else {
      if (!(Math.abs(factor - f0) <= 0.01 * f0)) bad.push(`the factor read against 390x844 (${f0}) and against ${vsize} (${factor}) disagree`);
      if (factor < 0.99) bad.push(`the page's factor ${factor} makes text smaller than on the phone`);
      if (factor > width / 390 + 0.01) bad.push(`the page's factor ${factor} is wider than the window allows (${width} / 390 = ${Math.round((width / 390) * 100) / 100})`);
      if (off.length) bad.push(`${off.length} of ${pairs.length} runs off the phone deck's size at ${vsize} times ${factor} by more than ${TOLERANCE} px times the factor: ${off.slice(0, 8).map((p) => `"${p.text.slice(0, 28)}" ${p.original} -> ${p.build} (${Math.round(p.original * factor * 10) / 10} expected)`).join('; ')}${off.length > 8 ? '; ...' : ''}`);
    }
    console.log(table(off.map((p) => ({ ...p, original: Math.round(p.original * factor * 10) / 10, diff: Math.round((p.build - p.original * factor) * 10) / 10 })), `${route} at ${UPRIGHT_WINDOW} against ${vsize}: factor ${factor} read from ${pairs.length} runs; ${off.length} off it`));
    expect(bad, measured(bad.join('; ') || `${pairs.length} runs, all the phone deck's size at ${vsize} times ${factor}`, 'one factor for every run, at least 1 and no wider than the window allows, each run within 0.5 px times the factor of the phone deck at the window the tablet stands for')).toEqual([]);
  });

  // The tablet on its side gets the laptop deck, which draws every text as his site draws it in the same window (the
  // lead, 2026-11-18): his Spectrum text is fixed in px, his header and Portfolio scale with the window, so no one
  // factor holds for a page. Each text is held to the original in the same window (4540 at 1180x820, taken in reference
  // mode into specs/browser/font-reference.json), text by text: a text he fixes in px keeps its px, a text he scales
  // has the same computed size, within 0.5 px. The original's median factor there (0.8192 of 1440x900) is recorded only.
  test(`[VIS] font sizes on ${route} on a tablet on its side are the original's in the same window, text by text (within 0.5 px)`, {
    tag: ['@guard', '@font-parity'],
    annotation: [...finding(`${TWO}; a tablet on its side gets the laptop deck, every text as his site draws it in that window`), ...plan('RWD-01', 'RWD-02')],
  }, async ({ browser, page }, info) => {
    only(info, ['tablet-side']);
    test.setTimeout(150_000);
    const runs = await runsAt(browser, page, info, route, SIDE_WINDOW);
    if (REF_OUT) {
      mkdirSync(REF_OUT, { recursive: true });
      writeFileSync(join(REF_OUT, `${SIDE_WINDOW}__${encodeURIComponent(route)}.json`), JSON.stringify({ site: SITE, size: SIDE_WINDOW, route, runs }));
      return;
    }
    const reference = REF.windows?.[SIDE_WINDOW]?.[route];
    expect(reference, `no ${SIDE_WINDOW} reference for ${route} in specs/browser/font-reference.json: take it on the original in reference mode (IDLIFE_FONT_REFERENCE with --project=tablet-side, then scripts/font-reference.mjs --add)`).toBeTruthy();
    const pairs = pairRuns(reference, runs, decidedRenames(route)).filter((p) => !p.input);
    const off = pairs.filter((p) => Math.abs(p.diff) > TOLERANCE).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
    console.log(table(off, `${route} at ${SIDE_WINDOW}: ${off.length} of ${pairs.length} paired runs off the original's size in the same window by more than ${TOLERANCE} px`));
    const by = REF.added?.[SIDE_WINDOW];
    expect(off.length, measured(`${off.length} of ${pairs.length} runs off the original's size at ${SIDE_WINDOW} by more than ${TOLERANCE} px${off.length ? `: ${off.slice(0, 8).map((p) => `"${p.text.slice(0, 28)}" ${p.original} -> ${p.build}`).join('; ')}${off.length > 8 ? '; ...' : ''}` : ''}`, `every run at the original's size at ${SIDE_WINDOW} within ${TOLERANCE} px (${by?.site ?? 'the original'}, ${by?.commit ?? ''})`)).toBe(0);
  });
}

// The content pages on a tablet on its side at 1024x768 too (the layout worker's list, 2026-11-18): the same rule as
// 1180x820, text by text against the original in the same window (taken in reference mode on 4540 into
// font-reference.json "1024x768"). The seven sections are held at 1180x820 above; these pages have no deck.
const CONTENT_SIDE = '1024x768';
for (const route of FONT_ROUTES.filter((r) => !SECTIONS_PATHS.includes(r.split('?')[0]))) {
  test(`[VIS] font sizes on ${route} at ${CONTENT_SIDE} on a touch tablet are the original's in the same window, text by text (within 0.5 px)`, {
    tag: ['@guard', '@font-parity'],
    annotation: [{ type: 'waited', description: 'roadmap/w1-tree 24fc809 (the content pages scaled as on his site)' }, ...finding(`${TWO}; the layout worker's list, 2026-11-18: the content pages per text at 1024x768 and 1180x820`), ...plan('RWD-01', 'RWD-02')],
  }, async ({ browser }, info) => {
    only(info, ['tablet-side']);
    test.setTimeout(150_000);
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width: 1024, height: 768 }, __projectName: info.project.name }, info.workerIndex, `fonts ${CONTENT_SIDE}`);
    let runs;
    try { const p = await g.context.newPage(); await arriveAt(p, route); runs = await p.evaluate(VISIBLE_RUNS); } finally { await g.close(); }
    if (REF_OUT) {
      mkdirSync(REF_OUT, { recursive: true });
      writeFileSync(join(REF_OUT, `${CONTENT_SIDE}__${encodeURIComponent(route)}.json`), JSON.stringify({ site: SITE, size: CONTENT_SIDE, route, runs }));
      return;
    }
    const reference = REF.windows?.[CONTENT_SIDE]?.[route];
    expect(reference, `no ${CONTENT_SIDE} reference for ${route} in specs/browser/font-reference.json: take it on the original in reference mode (IDLIFE_FONT_REFERENCE with --project=tablet-side, then scripts/font-reference.mjs --add)`).toBeTruthy();
    const pairs = pairRuns(reference, runs, decidedRenames(route)).filter((p) => !p.input);
    const off = pairs.filter((p) => Math.abs(p.diff) > TOLERANCE).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
    console.log(table(off, `${route} at ${CONTENT_SIDE}: ${off.length} of ${pairs.length} paired runs off`));
    expect(off.length, measured(`${off.length} of ${pairs.length} runs off the original's size at ${CONTENT_SIDE} by more than ${TOLERANCE} px${off.length ? `: ${off.slice(0, 8).map((p) => `"${p.text.slice(0, 28)}" ${p.original} -> ${p.build}`).join('; ')}` : ''}`, `every run at the original's size at ${CONTENT_SIDE} within ${TOLERANCE} px (${SITE})`)).toBe(0);
  });
}
