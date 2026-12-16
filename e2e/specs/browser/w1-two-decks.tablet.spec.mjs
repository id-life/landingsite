// Two decks only (round o, 2026-11-18). The owner, on question 23: "don't need fucking tablet specific version. NO MORE
// VERSIONS. it's more elegant just mobile and desktop", and on scaling the phone deck for an upright tablet: "MUST do
// it". The rule being built (the lead's brief "two versions only" of 2026-11-18; w1-tree builds the rule and the
// scales, w1-sec-a and w1-sec-b remove their tablet arrangements):
// - the phone deck when the window is at most 768 px wide, or under 480 px tall, or taller than wide and at most 1024 px
//   wide; the laptop deck for every other window;
// - the laptop deck scales with the window as on his site (his sizes at 1440 px, proportionally smaller), now down to
//   769 px; the phone deck scales up with the window above phone width, one scale for the whole deck.
// Here, the rule itself:
// 1. which deck a table of windows gets (read from the page: the navigation that is drawn, never the width);
// 2. on a tablet on its side, each section is the original's in the same window (4540, specs/browser/box-reference.json):
//    every named box at the original's place and size, the two wave-1 fixes that move boxes on purpose named and allowed;
//    Spectrum, which the owner rearranged on 2026-11-17, against the build's own 1440x900 laptop layout scaled;
// 3. on an upright tablet, each section is the phone deck at the window the tablet stands for ((W/f) x (H/f)), scaled by f;
// 4. turning the tablet keeps the section, its address, and draws it, and the deck changes with the rule.
// A box is an element of the page with its own text, or an image, button, input or video, named by its tag and text
// (or label, file or alt), drawn and in the window, and still: read twice 0.8 s apart, only the boxes that did not move
// count, so a tour or a carousel that moves between reads is not judged. Two readings are paired by name. The scaled
// arrangement is fitted, not computed: the factor is the median of the paired widths' ratios, the horizontal offset the
// median of what is left; the vertical axis gets its own factor and offset by least squares (a window of another shape
// may spread a section's height differently). Sizes follow the factor. Every guard here waits for the build with the
// rule, which no build has yet (aa44969 gives every window from 600 px wide and 480 px tall the laptop deck).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, tree } from '../../lib/experience.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { DEVICES, ORIGINAL, ORIGINAL_IS_LOCAL, ruleDeck, SECTIONS, SITE, TESTS_DIR } from '../../lib/site.mjs';
import { BOXES, KEYED } from '../../lib/drawn-readers.mjs';

const BRIEF = 'the owner, 2026-11-18 (question 23): "NO MORE VERSIONS. it\'s more elegant just mobile and desktop"; the rule in the lead\'s brief "two versions only" of 2026-11-18';
const WAITING = { type: 'waited', description: 'the two-versions rule and its scales (roadmap/w1-tree, with the section lanes w1-sec-a and w1-sec-b removing their tablet arrangements); no build has it yet' };
const only = (info, name, why) => test.skip(info.project.name !== name, why);

/** The windows the lead named, each with the device it stands for (a phone, a tablet, a laptop window). */
const TABLE = [['390x844', 'phone'], ['600x900', 'tablet'], ['768x1024', 'tablet'], ['769x700', 'laptop'], ['820x1180', 'tablet'], ['1024x1366', 'tablet'], ['1024x768', 'tablet'], ['1180x820', 'tablet'], ['1366x1024', 'tablet'], ['1440x900', 'laptop'], ['844x390', 'phone']];
const PROFILE = { phone: DEVICES.phone, tablet: DEVICES['tablet-side'], laptop: DEVICES.laptop };

/** A context's options: the project's own, with a device's profile at a window. */
const use = (info, d, size) => {
  const [width, height] = size.split('x').map(Number);
  return { ...info.project.use, viewport: { width, height }, deviceScaleFactor: d.dpr, isMobile: d.mobile, hasTouch: d.touch, userAgent: d.ua ?? undefined, __projectName: info.project.name };
};

/** The still boxes: two readings 0.8 s apart, the boxes that moved by more than 1 px left out. */
async function stillBoxes(page, scope) {
  const a = await page.evaluate(BOXES, scope); await page.waitForTimeout(800); const b = await page.evaluate(BOXES, scope);
  if (!a || !b) return null;
  const boxes = Object.fromEntries(Object.entries(b.boxes).filter(([k, v]) => a.boxes[k] && v.every((x, i) => Math.abs(x - a.boxes[k][i]) <= 1)));
  return { vw: b.vw, vh: b.vh, boxes, clip: b.clip };
}
const med = (xs) => { const s = [...xs].sort((p, q) => p - q); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
/**
 * The arrangement of `ref` scaled onto `sub`: the factor (median of the paired widths' ratios) and the horizontal
 * offset (median), the vertical factor and offset (least squares); for every pair the largest of its four deviations
 * from where the fitted arrangement puts it. Returns null with fewer than `min` pairs.
 */
function fit(ref, sub, min = 6, { textSize = true } = {}) {
  const keys = Object.keys(ref.boxes).filter((k) => sub.boxes[k] && ref.boxes[k][2] >= 8);
  if (keys.length < min) return { pairs: keys.length, too: true };
  const scaling = keys.filter((k) => ['img', 'svg', 'video', 'button', 'input'].includes(k.split('|')[0]));
  const f = med((textSize || scaling.length < 3 ? keys : scaling).map((k) => sub.boxes[k][2] / ref.boxes[k][2]));
  const dx = med(keys.map((k) => sub.boxes[k][0] - f * ref.boxes[k][0]));
  const ys = keys.map((k) => ref.boxes[k][1]); const ys2 = keys.map((k) => sub.boxes[k][1]);
  const my = ys.reduce((s, v) => s + v, 0) / ys.length; const my2 = ys2.reduce((s, v) => s + v, 0) / ys2.length;
  const vy = ys.reduce((s, v) => s + (v - my) ** 2, 0);
  const fy = vy > 1 ? ys.reduce((s, v, i) => s + (v - my) * (ys2[i] - my2), 0) / vy : f;
  const dy = my2 - fy * my;
  const dev = keys.map((k) => {
    const [x, y, w, h] = ref.boxes[k]; const [x2, y2, w2, h2] = sub.boxes[k];
    // With `textSize` false a text's box is held by its place only (its size is the font guards' to judge).
    const sized = textSize || ['img', 'svg', 'video', 'button', 'input'].includes(k.split('|')[0]);
    return { key: k, d: Math.round(Math.max(Math.abs(x2 - (f * x + dx)), Math.abs(y2 - (fy * y + dy)), sized ? Math.abs(w2 - f * w) : 0, sized ? Math.abs(h2 - f * h) : 0) * 10) / 10 };
  }).sort((p, q) => q.d - p.d);
  return { pairs: keys.length, f: Math.round(f * 1000) / 1000, fy: Math.round(fy * 1000) / 1000, dx: Math.round(dx), dy: Math.round(dy), dev };
}
const webglError = (page) => page.evaluate(() => document.body.innerText.includes('WebGL loading error'));

test('[RWD] each window gets the deck of the owner\'s two-versions rule: the phone deck at most 768 px wide, under 480 px tall, or upright and at most 1024 px wide; the laptop deck otherwise', {
  tag: ['@guard'],
  annotation: [WAITING, ...finding(`${BRIEF}: on aa44969 every window from 600 px wide and 480 px tall gets the laptop deck (600x900, 768x1024, 820x1180 and 1024x1366 among them)`), ...plan('RWD-02')],
}, async ({ browser }, info) => {
  only(info, 'tablet-side', 'one run: the guard opens its own windows');
  test.setTimeout(420_000);
  const rows = []; const seen = [];
  for (const [size, kind] of TABLE) {
    const [w, h] = size.split('x').map(Number);
    const g = await guardedContext(browser, use(info, PROFILE[kind], size), info.workerIndex, `deck at ${size}`);
    try {
      const page = await g.context.newPage();
      await arriveAt(page, '/');
      const drawn = await tree(page);
      const want = ruleDeck(w, h);
      if (drawn !== want) rows.push(`${size} (${kind}): the ${drawn} deck, the rule gives the ${want} deck`);
      else seen.push(`${size} ${drawn}`);
      if (await webglError(page)) rows.push(`${size}: the site's WebGL loading error on the screen (this run does not count)`);
    } finally { await g.close(); }
  }
  expect(rows, measured(rows.join('; ') || seen.join(', '), 'every window the deck the rule gives it, read from the navigation that is drawn')).toEqual([]);
});

// Against the original in the same window (the lead, 2026-11-18): the owner's rule is "as his site draws it at the same
// window", and his site does not simply scale 1440x900 down (its padding steps at 1280 px, its Spectrum text is fixed
// in px: a box check against 1440x900 scaled is 4.17 % of the width off on Spectrum at 1024x768, 1180x820 and
// 1194x834, the original's own doing). So each section's named boxes at 1024x768, 1180x820 and 1366x1024 are held to
// the original's boxes in the same window (4540, taken in reference mode into specs/browser/box-reference.json), within
// 2 % of the window's width. Two wave-1 defect fixes move boxes on purpose and are named, each allowing exactly what it
// changes and nothing more: the header clear of the content lets a section's boxes all move down together by one
// offset; Spectrum's fit above the bottom controls lets its composition scale by one factor (and move by one offset).
// The rest is held, so a tablet arrangement coming back (the menu under the logo, four Portfolio columns, three Insights
// cards across, the smaller logo wall) fails.
const SIDE_WINDOWS = ['1024x768', '1180x820', '1366x1024'];
const SIDE_TOLERANCE = 0.02;
// Sections whose content comes from his API at visit time (Insights: the newsletter, news and podcast lists,
// LongevitySection, InsightsSummary and PodcastSection fetching from id-platform.id.life). A stored reference of those
// goes stale by itself: on 2026-11-20 the newsletter LW72-20261120 was published and every card of the row moved one
// slot right against the reference taken on 2026-11-19, 176.5 px at 1024x768, with no change of the build (the lead's
// ruling of 2026-11-21). So these are read on his site at the same window in the same run, the box-reference.json
// copy is not kept for them, and both sites are answered the lists from the run's own net cache (lib/netcache.mjs keeps
// a response for the run), so they hold the identical list; boxes pair by their text, card by card.
const LIVE = new Set(['insights_page']);
const BOX_REF_FILE = join(TESTS_DIR, 'specs', 'browser', 'box-reference.json');
const BOX_REF = existsSync(BOX_REF_FILE) ? JSON.parse(readFileSync(BOX_REF_FILE, 'utf8')) : { windows: {} };
const BOX_OUT = process.env.IDLIFE_BOX_REFERENCE;
/** The wave-1 fixes that move boxes on purpose: what each lets differ from the original. */
const NAMED_FIXES = {
  all: { dy: 'the header clear of the content (each section placed below the published header, w1-tree 82169c5)' },
  spectrum_page: { scale: 'Spectrum fitted above the bottom controls (the composition scaled against its open height, w1-sec-a a0d9091)' },
  // His map lets a label near the window's right edge run past it (Shanghai at 1024x768: 967 + 63 > 1024, cut there, a
  // real defect); the lane's edge rule (w1-sec-b d73b920) puts it on the left of its dot. So the dot is held to his
  // place like any box, and the label to being whole inside the window.
  engagement_page: { labelsInside: ['Shanghai, China'], reason: 'a label at the window\'s right edge drawn on the left of its dot, whole in the window, where his runs past the edge (w1-sec-b d73b920)' },
};
/** The boxes of `sub` against `ref` in the same window: by default one vertical offset; with `scale`, one factor and offsets. */
function against(ref, sub, { scale = false, min = 6 } = {}) {
  const keys = Object.keys(ref.boxes).filter((k) => sub.boxes[k] && ref.boxes[k][2] >= 8);
  if (keys.length < min) return { pairs: keys.length, too: true };
  const f = scale ? med(keys.map((k) => sub.boxes[k][2] / ref.boxes[k][2])) : 1;
  const dx = scale ? med(keys.map((k) => sub.boxes[k][0] - f * ref.boxes[k][0])) : 0;
  const dy = med(keys.map((k) => sub.boxes[k][1] - f * ref.boxes[k][1]));
  const dev = keys.map((k) => {
    const [x, y, w, h] = ref.boxes[k]; const [x2, y2, w2, h2] = sub.boxes[k];
    return { key: k, d: Math.round(Math.max(Math.abs(x2 - (f * x + dx)), Math.abs(y2 - (f * y + dy)), Math.abs(w2 - f * w), Math.abs(h2 - f * h)) * 10) / 10 };
  }).sort((p, q) => q.d - p.d);
  return { pairs: keys.length, f: Math.round(f * 1000) / 1000, dy: Math.round(dy), dev };
}
/**
 * Spectrum's padded content box, read from its logo wall (the institutions' logos: the images of the section between
 * 1 % and 15 % of the window wide): its left inset and right inset as shares of the window. The padding steps at
 * 1280 px on his site and on the build alike (the lead, 2026-11-18: the laptop deck's own rule).
 */
const PADDING = () => {
  const root = document.getElementById('spectrum_page'); if (!root) return null;
  const W = innerWidth; const H = innerHeight;
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const drawn = (el) => { if (hidden(el)) return false; let o = 1; for (let q = el; q && q.nodeType === 1; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return false; o *= +c.opacity; } return o > 0.5; };
  const logos = [...root.querySelectorAll('img')].map((i) => [i, i.getBoundingClientRect()]).filter(([i, r]) => r.width > 0.01 * W && r.width < 0.15 * W && r.height < 0.12 * H && r.bottom > 0 && r.top < H && drawn(i));
  if (logos.length < 3) return { n: logos.length };
  const left = Math.min(...logos.map(([, r]) => r.left)); const right = Math.max(...logos.map(([, r]) => r.right));
  return { n: logos.length, l: Math.round((left / W) * 10000) / 10000, r: Math.round(((W - right) / W) * 10000) / 10000, px: [Math.round(left), Math.round(W - right)] };
};
const PAD_WINDOWS = ['1024x768', '1180x820', '1440x900'];
const PAD_TOLERANCE = 0.01;
const PAD_REF_FILE = join(TESTS_DIR, 'specs', 'browser', 'spectrum-padding-reference.json');
const PAD_REF = existsSync(PAD_REF_FILE) ? JSON.parse(readFileSync(PAD_REF_FILE, 'utf8')) : { windows: {} };
const PAD_OUT = process.env.IDLIFE_PADDING_REFERENCE;
/**
 * Spectrum's boxes of `sub` against `ref` relative to each one's padded content box (the lead, 2026-11-18): a box's
 * centre across as a share of the content box's width, down as the fitted vertical spread (least squares on the
 * centres); a picture's or a control's size by the pictures' median ratio (the logos are the same share of the window at
 * every width); a text's box by its place only (its size is the font guards'). Deviations in px of `sub`.
 */
function inContent(ref, sub, pr, ps, min = 6) {
  const keys = Object.keys(ref.boxes).filter((k) => sub.boxes[k] && ref.boxes[k][2] >= 8);
  if (keys.length < min) return { pairs: keys.length, too: true };
  const L1 = pr.l * ref.vw; const C1 = ref.vw * (1 - pr.l - pr.r); const L2 = ps.l * sub.vw; const C2 = sub.vw * (1 - ps.l - ps.r);
  const cy1 = keys.map((k) => ref.boxes[k][1] + ref.boxes[k][3] / 2); const cy2 = keys.map((k) => sub.boxes[k][1] + sub.boxes[k][3] / 2);
  const m1 = cy1.reduce((a, v) => a + v, 0) / cy1.length; const m2 = cy2.reduce((a, v) => a + v, 0) / cy2.length;
  const v1 = cy1.reduce((a, v) => a + (v - m1) ** 2, 0); const fy = v1 > 1 ? cy1.reduce((a, v, i) => a + (v - m1) * (cy2[i] - m2), 0) / v1 : 1;
  const sized = (k) => ['img', 'svg', 'video', 'button', 'input'].includes(k.split('|')[0]);
  const f = med(keys.filter(sized).map((k) => sub.boxes[k][2] / ref.boxes[k][2]));
  const dev = keys.map((k, i) => {
    const [x, , w, h] = ref.boxes[k]; const [x2, , w2, h2] = sub.boxes[k];
    const dx = Math.abs(((x2 + w2 / 2 - L2) / C2 - (x + w / 2 - L1) / C1) * C2);
    const dy = Math.abs(cy2[i] - (m2 + fy * (cy1[i] - m1)));
    const ds = sized(k) && Number.isFinite(f) ? Math.max(Math.abs(w2 - f * w), Math.abs(h2 - f * h)) : 0;
    const r1 = (v) => Math.round(v * 10) / 10;
    return { key: k, d: r1(Math.max(dx, dy, ds)), dx: r1(dx), dy: r1(dy), ds: r1(ds) };
  }).sort((p, q) => q.d - p.d);
  return { pairs: keys.length, f: Math.round(f * 1000) / 1000, fy: Math.round(fy * 1000) / 1000, dev };
}
/**
 * Each section (or only `ids`) of `base` at a tablet-side window, in one context: its still boxes, the section on the
 * screen, the deck, Spectrum's padding. `noCache` and `list` are for the control below: the context does not use the
 * run's net cache, and the newsletter list is answered with `list` (a route mock, never the network).
 */
async function readSide(browser, info, size, base = SITE, ids = null, { noCache = false, list = null } = {}) {
  const g = await guardedContext(browser, use(info, DEVICES['tablet-side'], size), info.workerIndex, `boxes at ${size}${base === SITE ? '' : ' on his site'}`, {}, { noCache });
  try {
    if (list) await g.context.route(/\/longevity-weekly\/list(\?|$)/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(list) }));
    const page = await g.context.newPage(); const out = {}; let served = null;
    page.on('response', async (r) => { if (/\/longevity-weekly\/list(\?|$)/.test(r.url())) { try { served = await r.json(); } catch { /* not JSON */ } } });
    for (const s of SECTIONS.filter((x) => !ids || ids.includes(x.id))) { await arriveAt(page, s.href, base); out[s.id] = { boxes: await stillBoxes(page, s.id), at: await activeSection(page), deck: await tree(page), pad: s.id === 'spectrum_page' ? await page.evaluate(PADDING) : null }; }
    out.webglError = await webglError(page);
    out.list = served;
    return out;
  } finally { await g.close(); }
}
const listTitles = (j) => (j?.data ?? []).slice(0, 6).map((x) => String(x.title ?? '').replace(/\s+/g, ' ').trim());
test('[RWD] a tablet on its side (1024x768, 1180x820, 1366x1024): each section is the original\'s in the same window (Spectrum, which the owner rearranged, its own 1440x900 layout scaled): every box within 2 % of the window\'s width of its place and size, the named wave-1 fixes allowed', {
  tag: ['@guard'],
  annotation: [WAITING, ...finding(`${BRIEF}: a tablet on its side is a laptop window of that width, drawn as his site draws it there; on aa44969 it gets wave 1's tablet arrangements (the menu under the logo, Portfolio in four columns, Insights three cards across, the smaller Spectrum logo wall)`), ...plan('RWD-02', 'RWD-01')],
}, async ({ browser }, info) => {
  only(info, 'tablet-side', 'the laptop deck on a touch tablet');
  test.setTimeout(1_200_000);
  const read = (size, base = SITE, ids = null) => readSide(browser, info, size, base, ids);
  /** Spectrum's padding at a window, on its own fresh page (1440x900 the laptop's profile). */
  const padAt = async (size) => {
    const g = await guardedContext(browser, use(info, size === '1440x900' ? DEVICES.laptop : DEVICES['tablet-side'], size), info.workerIndex, `spectrum padding at ${size}`);
    try { const page = await g.context.newPage(); await arriveAt(page, '/spectrum'); return await page.evaluate(PADDING); } finally { await g.close(); }
  };
  if (PAD_OUT) {
    const windows = {}; for (const size of PAD_WINDOWS) windows[size] = await padAt(size);
    writeFileSync(PAD_OUT, `${JSON.stringify({ about: 'Spectrum\'s padded content box on the original (its logo wall\'s left and right insets as shares of the window), held by specs/browser/w1-two-decks.tablet.spec.mjs; made in reference mode (IDLIFE_PADDING_REFERENCE=<file>) on the original.', measured: { date: new Date().toLocaleDateString('en-CA'), site: SITE }, windows }, null, 1)}\n`);
    return;
  }
  if (BOX_OUT) {
    const windows = {};
    for (const size of SIDE_WINDOWS) { const r = await read(size); windows[size] = Object.fromEntries(SECTIONS.filter((s) => !LIVE.has(s.id)).map((s) => [s.id, r[s.id].boxes])); }
    writeFileSync(BOX_OUT, `${JSON.stringify({ about: 'The original\'s named boxes per section at the windows of a tablet on its side (specs/browser/w1-two-decks.tablet.spec.mjs holds a build to them), made in reference mode (IDLIFE_BOX_REFERENCE=<file>) on the original.', measured: { date: new Date().toLocaleDateString('en-CA'), site: SITE }, windows }, null, 1)}\n`);
    return;
  }
  const rows = []; const seen = [];
  // Spectrum (the lead, 2026-11-18): the owner rearranged it on 2026-11-17 (the initiatives first, the institutions'
  // logos in the middle, the papers last, three papers and "more"), so no window of the original is its bar. Its
  // reference is the build's own laptop layout at 1440x900, scaled by the laptop deck's rule (one factor, its offsets;
  // the vertical spread fitted, as a window of another shape spreads a section's height differently); its text sizes
  // are held to the original's text by text by the font guards.
  const OWN_REFERENCE = new Set(['spectrum_page']);
  let own = null;
  const ownRef = async () => {
    if (own) return own;
    const g = await guardedContext(browser, use(info, DEVICES.laptop, '1440x900'), info.workerIndex, 'own laptop boxes at 1440x900');
    try { const page = await g.context.newPage(); own = {}; for (const id of OWN_REFERENCE) { const s = SECTIONS.find((x) => x.id === id); await arriveAt(page, s.href); own[id] = await stillBoxes(page, id); own.pad = await page.evaluate(PADDING); } } finally { await g.close(); }
    return own;
  };
  for (const size of SIDE_WINDOWS) {
    const [w] = size.split('x').map(Number);
    const sub = await read(size);
    if (sub.webglError) rows.push(`${size}: the site's WebGL loading error on the screen (this run does not count)`);
    // His site at the same window in the same run, for the sections with live content (after the build's read, so the
    // run's net cache answers him the list the build was given).
    let hisLive = null;
    if (!ORIGINAL_IS_LOCAL) rows.push(`${size}: harness: IDLIFE_ORIGINAL_SITE ${ORIGINAL} is not a local build, so ${[...LIVE].join(', ')} cannot be read on his site`);
    else {
      hisLive = await read(size, ORIGINAL, [...LIVE]);
      const a = listTitles(sub.list); const b = listTitles(hisLive.list);
      if (a.length && b.length && a.join('|') !== b.join('|')) rows.push(`${size}: harness: the two sites were given different newsletter lists (build ${a.slice(0, 2).join(', ')}..., his ${b.slice(0, 2).join(', ')}...)`);
      else seen.push(`${size}: both sites given the same newsletter list (${a.length ? `${a[0]} first` : 'not read'})`);
    }
    let worst = 0;
    for (const s of SECTIONS) {
      if (OWN_REFERENCE.has(s.id)) {
        const b = sub[s.id]; const r = (await ownRef())[s.id];
        if (b.deck !== 'desktop') { rows.push(`${size} ${s.name}: the ${b.deck} deck is drawn, not the laptop deck`); continue; }
        if (!r || !b.boxes) { rows.push(`${size} ${s.name}: nothing to read (the build at 1440x900 or here)`); continue; }
        // Relative to the padded content box (the lead, 2026-11-18): the padding's step at 1280 px is the laptop deck's
        // own rule and his site's, held below against the original; inside it, the arrangement is held.
        const pr = (await ownRef()).pad; const ps = b.pad;
        if (!pr?.l || !ps?.l) { rows.push(`${size} ${s.name}: no logo wall to read the content box from (${pr?.n ?? 0} logos at 1440x900, ${ps?.n ?? 0} here)`); continue; }
        const m = inContent(r, b.boxes, pr, ps);
        if (m.too) { rows.push(`${size} ${s.name}: only ${m.pairs} boxes paired with the build's own 1440x900, too few to judge`); continue; }
        const tol = SIDE_TOLERANCE * w;
        // A text off across that sits across exactly as his does in the same window (the same words in the original's
        // reference, any tag; his papers' text is fixed in px too, the lead 2026-11-18) is held to his across: its left
        // edge and its height (its lines), since a link's inline box inside his block is as wide as its longest line; its place
        // down stays held to the build's own layout (the owner rearranged Spectrum, so his place down is no bar).
        const his = Object.entries(BOX_REF.windows?.[size]?.[s.id]?.boxes ?? {});
        const asHis = (x) => { const words = x.key.split('|').slice(1).join('|').replace(/#\d+$/, ''); const hb = his.find(([k]) => k.split('|').slice(1).join('|').replace(/#\d+$/, '') === words); const bb = b.boxes.boxes[x.key]; return hb && bb && Math.max(Math.abs(bb[0] - hb[1][0]), Math.abs(bb[3] - hb[1][3])) <= tol ? hb[1] : null; };
        const over = m.dev.map((x) => { const hb = x.d > tol && x.dx > tol && !x.ds ? asHis(x) : null; return hb ? { ...x, d: x.dy, his: true } : x; }).filter((x) => x.d > tol);
        worst = Math.max(worst, m.dev[0]?.d ?? 0);
        if (over.length) rows.push(`${size} ${s.name}: ${over.length} of ${m.pairs} boxes off the build's own 1440x900 layout in the content box (insets ${ps.l}/${ps.r} here, ${pr.l}/${pr.r} at 1440; pictures ${m.f}, vertical ${m.fy}) by more than ${Math.round(tol)} px: ${over.slice(0, 4).map((x) => `${x.key.slice(0, 36)} ${x.d} px (across ${x.dx}${x.his ? ', as his' : ''}, down ${x.dy}${x.ds ? `, size ${x.ds}` : ''})`).join('; ')}`);
        else seen.push(`${size} ${s.name} ${m.pairs} boxes against the build's own 1440x900 in the content box, largest ${m.dev[0]?.d ?? 0} px`);
        continue;
      }
      const live = LIVE.has(s.id);
      if (live && !hisLive) continue;
      if (live && (hisLive[s.id].deck !== 'desktop' || hisLive[s.id].at !== s.id || !hisLive[s.id].boxes)) { rows.push(`${size} ${s.name}: his site read in this run shows ${hisLive[s.id].at ?? 'no section'} in the ${hisLive[s.id].deck} deck (this run does not count)`); continue; }
      const r = live ? hisLive[s.id].boxes : BOX_REF.windows?.[size]?.[s.id]; const b = sub[s.id];
      if (!r) { rows.push(`${size} ${s.name}: no reference of the original in specs/browser/box-reference.json (take it in reference mode on 4540)`); continue; }
      if (b.deck !== 'desktop') { rows.push(`${size} ${s.name}: the ${b.deck} deck is drawn, not the laptop deck`); continue; }
      if (b.at !== s.id) { rows.push(`${size} ${s.name}: ${b.at ?? 'no section'} on the screen`); continue; }
      if (!b.boxes) { rows.push(`${size} ${s.name}: no #${s.id} element to read`); continue; }
      // A section the original draws with fewer than six named boxes (Vision and Connect: a canvas; DigitalTwin: 7 or 8)
      // has too little to pair; its drawing is judged by the 3D and font guards, not here.
      if (Object.values(r.boxes).filter((x) => x[2] >= 8).length < 6) { seen.push(`${size} ${s.name}: not judged (the original draws ${Object.keys(r.boxes).length} named boxes there)`); continue; }
      // A named label fix: those labels are taken out of the comparison and held to being whole inside the window.
      const inside = NAMED_FIXES[s.id]?.labelsInside ?? [];
      const isLabel = (k) => inside.includes(k.split('|').slice(1).join('|').replace(/#\d+$/, ''));
      for (const [k, [x, , bw]] of Object.entries(b.boxes.boxes)) if (isLabel(k)) { if (x < -1 || x + bw > w + 1) rows.push(`${size} ${s.name}: ${k} reaches past the window (${Math.round(x)} to ${Math.round(x + bw)} of ${w})`); else seen.push(`${size} ${s.name}: ${k} whole inside the window (${NAMED_FIXES[s.id].reason})`); }
      const keep = (o) => ({ ...o, boxes: Object.fromEntries(Object.entries(o.boxes).filter(([k]) => !isLabel(k))) });
      const m = against(inside.length ? keep(r) : r, inside.length ? keep(b.boxes) : b.boxes, { scale: Boolean(NAMED_FIXES[s.id]?.scale) });
      if (m.too) { rows.push(`${size} ${s.name}: only ${m.pairs} boxes paired with the original, too few to judge`); continue; }
      const tol = SIDE_TOLERANCE * w; const over = m.dev.filter((x) => x.d > tol);
      worst = Math.max(worst, m.dev[0]?.d ?? 0);
      if (over.length) rows.push(`${size} ${s.name}: ${over.length} of ${m.pairs} boxes off the original's by more than ${Math.round(tol)} px (offset ${m.dy} px${m.f !== 1 ? `, factor ${m.f}` : ''}): ${over.slice(0, 4).map((x) => `${x.key.slice(0, 36)} ${x.d} px`).join('; ')}`);
      else seen.push(`${size} ${s.name} ${m.pairs} boxes, offset ${m.dy} px${m.f !== 1 ? `, factor ${m.f}` : ''}, largest ${m.dev[0]?.d ?? 0} px`);
    }
    seen.push(`${size}: largest deviation ${worst} px`);
  }
  // Spectrum's padding itself, held to his site's at 1024x768, 1180x820 and 1440x900 (the lead, 2026-11-18): the step
  // that the content box takes out above must be his step.
  for (const size of PAD_WINDOWS) {
    const want = PAD_REF.windows?.[size]; const got = await padAt(size);
    if (!want?.l) { rows.push(`${size} Spectrum padding: no reference of the original in specs/browser/spectrum-padding-reference.json (take it in reference mode on 4540)`); continue; }
    if (!got?.l) { rows.push(`${size} Spectrum padding: no logo wall to read (${got?.n ?? 0} logos)`); continue; }
    const d = Math.max(Math.abs(got.l - want.l), Math.abs(got.r - want.r));
    const say = `insets ${got.l}/${got.r} of the window (${got.px.join('/')} px), his ${want.l}/${want.r} (${want.px.join('/')} px)`;
    if (d > PAD_TOLERANCE) rows.push(`${size} Spectrum padding: ${say}, off by more than ${PAD_TOLERANCE * 100} % of the window`); else seen.push(`${size} Spectrum padding: ${say}`);
  }
  console.log(`side:\n${seen.join('\n')}`);
  expect(rows, measured(rows.join('; ') || seen.join('; '), `every section the laptop deck, each box within ${SIDE_TOLERANCE * 100} % of the window's width of the original's in the same window (Spectrum's in its padded content box against the build's own 1440x900, its padding within ${PAD_TOLERANCE * 100} % of his), allowing only ${NAMED_FIXES.all.dy}`)).toEqual([]);
});

// The control of the live comparison above (the lead, 2026-11-21): it must still see a real shift. His site is read
// first and gives the newsletter list; the build is then read with its net cache off and that list less its first
// card (a route mock, so every card sits one slot left of his). The Insights row must come out red.
test('[RWD] control: with the newsletter list one card shorter on the build (its net cache off), the tablet-on-its-side comparison of Insights at 1024x768 against his site read in the same run is red', {
  tag: ['@guard'],
  annotation: [...finding('the lead, 2026-11-21: the tablet-on-its-side guard reads Insights on his site in the same run, since a stored reference went stale with the newsletter LW72-20261120; a control shows it still sees a real shift'), ...plan('RWD-02')],
}, async ({ browser }, info) => {
  only(info, 'tablet-side', 'one run: the control opens its own windows');
  test.setTimeout(300_000);
  test.skip(!ORIGINAL_IS_LOCAL, 'his site is read only from a local build (IDLIFE_ORIGINAL_SITE)');
  const size = '1024x768'; const [w] = size.split('x').map(Number); const tol = SIDE_TOLERANCE * w;
  const his = await readSide(browser, info, size, ORIGINAL, ['insights_page']);
  const data = his.list?.data;
  expect(Array.isArray(data) && data.length >= 7, measured(`his site was given ${Array.isArray(data) ? data.length : 'no'} newsletter issues`, 'a list of at least 7 issues to shift')).toBe(true);
  const sub = await readSide(browser, info, size, SITE, ['insights_page'], { noCache: true, list: { ...his.list, data: data.slice(1) } });
  const m = against(his.insights_page.boxes, sub.insights_page.boxes);
  const over = m.too ? [] : m.dev.filter((x) => x.d > tol);
  expect(over.length, measured(m.too ? `only ${m.pairs} boxes paired` : `${over.length} of ${m.pairs} boxes off by more than ${Math.round(tol)} px: ${over.slice(0, 4).map((x) => `${x.key.slice(0, 30)} ${x.d} px`).join('; ')}`, 'the shifted row red: at least two boxes off')).toBeGreaterThanOrEqual(2);
});

// The upright tablet against the phone deck at the window it stands for (the lead, 2026-11-18): an upright tablet of
// W x H with the deck's factor f shows the phone deck at (W/f) x (H/f), scaled by f. That window is itself a phone-deck
// window (at most 768 px wide), so the reference is read there, unscaled, from the same build: every box on both sides
// is judged (anchored, fluid or stepped with the window's height alike), nothing is left to a model.
// - f is read from the page: first from the phone at 390x844 (the median of the paired boxes' width ratios), then again
//   from the window it gives; the two must agree within 1 %, and f is at least 1.
// - Boxes are named by tag and words (or file, label); a picture or control without words by its file and its nearest
//   heading, so duplicates are told apart by where they are, never by the order they happen to be drawn in.
// - Read when settled: four reads over 6 s; a box counts only when present in all four and still between the last two
//   (a slogan line that turns, a headline drawn a letter at a time, a poster replaced by its video are not judged).
// - Every box drawn and settled on both sides is held within 3 % of the scaled phone width (place and size). A box
//   settled on one side and absent from every read of the other is named and counted, and makes the row red unless it
//   is on ONE_SIDE below with its reason.
// - Past the window stays a hard bar, except what the phone window clips too.
// The anchor version's measurements (2026-11-18, 4583) are kept in the recorded comparison and
// b4-r8 as the record.
const UPRIGHT_WINDOWS = ['744x1133', '820x1180', '1024x1366'];
const UPRIGHT_TOLERANCE = 0.03;
/** Boxes that may be on one side only, each with its reason (none yet). */
const ONE_SIDE = {};
/** His slogan lines (specs/browser/alternation-reference.json). The first screen's carousel draws them in a new order
 *  on every visit, by his answer 1A (src/components/common/VerticalCarousel.tsx shuffles after mounting, "as on the
 *  original"), and steps one slot about every 5.6 s (5 s still, 0.6 s moving). The tablet and its reference window are
 *  two visits, so the same slogan usually sits in another slot: pairing slogans by their text read whole slots as
 *  layout (2026-11-21: 49.9 to 198.6 px off, each a whole number of slots, red in 1 run of 5 when the last read fell
 *  before a step). So slogan lines are never paired by text; the carousel is held by slot instead (CAROUSEL below). */
const SLOGAN_LINES = (() => { try { const alt = JSON.parse(readFileSync(join(TESTS_DIR, 'specs', 'browser', 'alternation-reference.json'), 'utf8')); return [...new Set(Object.values(alt.routes).flatMap((d) => Object.values(d).flat()))].map((x) => String(x).replace(/\s+/g, ' ').trim()).filter((x) => x.length >= 4); } catch { return []; } })();
const isSlogan = (key) => { const t = key.replace(/^[a-z0-9]+\|/i, '').replace(/\s+/g, ' ').trim(); return t.length >= 4 && SLOGAN_LINES.some((x) => x.startsWith(t) || t.startsWith(x.slice(0, 24))); };
/**
 * The slogan carousel (the lead's ruling of 2026-11-21): its frame (the nearest clipping ancestor of the moving
 * container), the container's box, and each item in the frame keyed by its slot from the top, with the line it holds
 * and that line's width. Items are found from the slogan lines: the container is the nearest ancestor of a line whose
 * element children each hold a line.
 */
const CAROUSEL = (lines) => {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim(); const r1 = (v) => Math.round(v * 10) / 10;
  const box = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(r1); };
  const isLine = (el) => { const own = norm([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ')); return own.length >= 4 && lines.some((x) => x.startsWith(own) || own.startsWith(x.slice(0, 24))); };
  const hits = [...document.body.querySelectorAll('*')].filter(isLine);
  if (hits.length < 3) return null;
  let c = hits[0].parentElement;
  for (; c && c !== document.body; c = c.parentElement) { const kids = [...c.children]; const holding = kids.filter((k) => hits.some((h) => k.contains(h))).length; if (holding >= 3 && holding >= 0.8 * kids.length) break; }
  if (!c || c === document.body) return null;
  let frame = null;
  for (let q = c.parentElement; q && q !== document.body; q = q.parentElement) { const cs = getComputedStyle(q); if (cs.overflowY !== 'visible' || cs.overflowX !== 'visible') { frame = box(q); break; } }
  const [, fy, , fh] = frame ?? [0, 0, 0, innerHeight];
  const items = [...c.children].map((k) => { const line = hits.find((h) => k.contains(h)); return { box: box(k), text: line ? norm(line.textContent) : '', lineW: line ? box(line)[2] : 0 }; })
    .filter((i) => i.box[3] >= 4 && i.box[1] + i.box[3] > fy + 1 && i.box[1] < fy + fh - 1).sort((p, q) => p.box[1] - q.box[1]);
  return { top: box(c)[1], container: box(c), frame, items };
};
/** The carousel every 200 ms for 12.5 s: its steps (when the container moved and by how much) and one settled read
 *  after the first step (1 s after it ended), so the clock, not luck, places the reads on either side of a step. */
async function carouselOver(page) {
  const samples = []; const t0 = Date.now();
  while (Date.now() - t0 < 12_500) { samples.push({ t: Date.now() - t0, c: await page.evaluate(CAROUSEL, SLOGAN_LINES) }); await page.waitForTimeout(200); }
  if (samples.some((s) => !s.c)) return { missing: true };
  const steps = []; let cur = null;
  for (let i = 1; i < samples.length; i += 1) {
    const moving = Math.abs(samples[i].c.top - samples[i - 1].c.top) > 1;
    if (moving && !cur) cur = { from: samples[i - 1].t, before: samples[i - 1].c.top };
    if (!moving && cur) { steps.push({ ...cur, to: samples[i - 1].t, by: Math.round((samples[i].c.top - cur.before) * 10) / 10 }); cur = null; }
  }
  const first = steps[0];
  const settled = first ? samples.find((s) => s.t >= first.to + 1000 && (!steps[1] || s.t < steps[1].from)) : null;
  return { steps, settled: settled?.c ?? null };
}
/** The step's period on the build: 5 s still and 0.6 s moving (FixedUI's duration 5, VerticalCarousel's transition 0.6). */
const STEP_S = 5.6; const STEP_SLACK_S = 0.5;
/**
 * The tablet's carousel (`t`) against the phone reference's (`r`) scaled by `f`: the frame and the container's place
 * across and size (its place down is the step's), each slot's item box, a line's width only where both sides show the
 * same words in that slot, and the step: two steps on each side, about STEP_S apart, each moving by f times the
 * reference's step.
 */
function carouselRows(t, r, f, tol, where, vsize) {
  const rows = []; const seen = [];
  if (!t || !r || t.missing || r.missing) return { rows: [`${where}: the slogan carousel not found on ${!t || t.missing ? 'the tablet' : vsize}`], seen };
  const off = (a, b, idx = [0, 1, 2, 3]) => Math.round(Math.max(...idx.map((i) => Math.abs(a[i] - f * b[i]))) * 10) / 10;
  for (const [name, side] of [['the tablet', t], [vsize, r]]) {
    if (side.steps.length < 2) rows.push(`${where}: the carousel stepped ${side.steps.length} time(s) in 12.5 s on ${name} (wanted two, about ${STEP_S} s apart)`);
    else { const gap = (side.steps[1].from - side.steps[0].from) / 1000; if (Math.abs(gap - STEP_S) > STEP_SLACK_S) rows.push(`${where}: the carousel's steps ${gap.toFixed(2)} s apart on ${name} (about ${STEP_S} s wanted)`); }
  }
  if (t.steps[0] && r.steps[0] && Math.abs(t.steps[0].by - f * r.steps[0].by) > tol) rows.push(`${where}: a step moves the carousel ${t.steps[0].by} px, the reference's ${r.steps[0].by} px scaled is ${Math.round(f * r.steps[0].by)}`);
  const a = t.settled; const b = r.settled;
  if (!a || !b) { rows.push(`${where}: no settled read of the carousel after its first step on ${!a ? 'the tablet' : vsize}`); return { rows, seen }; }
  if (a.frame && b.frame) { const d = off(a.frame, b.frame); if (d > tol) rows.push(`${where}: the carousel's frame ${d} px off the reference's scaled`); }
  { const d = off(a.container, b.container, [0, 2, 3]); if (d > tol) rows.push(`${where}: the carousel's container ${d} px off the reference's scaled (across and size)`); }
  if (a.items.length !== b.items.length) rows.push(`${where}: ${a.items.length} slots in the carousel's frame on the tablet, ${b.items.length} at ${vsize}`);
  let sameWords = 0;
  for (let i = 0; i < Math.min(a.items.length, b.items.length); i += 1) {
    const d = off(a.items[i].box, b.items[i].box); if (d > tol) rows.push(`${where}: carousel slot ${i + 1} from the top ${d} px off the reference's scaled`);
    if (a.items[i].text && a.items[i].text === b.items[i].text) { sameWords += 1; const dw = Math.round(Math.abs(a.items[i].lineW - f * b.items[i].lineW) * 10) / 10; if (dw > tol) rows.push(`${where}: carousel slot ${i + 1}'s line, the same words on both sides, ${dw} px wider or narrower than the reference's scaled`); }
  }
  seen.push(`${where}: carousel ${a.items.length} slots held by place and size, ${sameWords} with the same words (width held), steps ${t.steps.slice(0, 2).map((s) => `${s.by} px at ${(s.from / 1000).toFixed(1)} s`).join(', ')} against ${r.steps.slice(0, 2).map((s) => `${s.by} px at ${(s.from / 1000).toFixed(1)} s`).join(', ')}`);
  return { rows, seen };
}
/** Four reads over 6 s: the settled boxes (in all four, still between the last two) and every key seen at all. */
async function settled(page) {
  const reads = [];
  for (const wait of [0, 1000, 2500, 2500]) { await page.waitForTimeout(wait); reads.push(await page.evaluate(KEYED)); }
  const last = reads[3]; const prev = reads[2];
  const boxes = Object.fromEntries(Object.entries(last.boxes).filter(([k, v]) => reads.every((r) => r.boxes[k]) && v.every((x, i) => Math.abs(x - prev.boxes[k][i]) <= 1)));
  return { vw: last.vw, vh: last.vh, boxes, clip: last.clip, any: new Set(reads.flatMap((r) => Object.keys(r.boxes))) };
}
test('[RWD] an upright tablet (744x1133, 820x1180, 1024x1366): every section is the phone deck at the window the tablet stands for ((W/f) x (H/f)), scaled by the page\'s factor f (at least 1): every box within 3 % of the scaled phone width, none on one side only, nothing past the window that the phone does not clip too', {
  tag: ['@guard'],
  annotation: [WAITING, ...finding(`${BRIEF}: an upright tablet shows what a phone shows, proportionally larger ("MUST do it"); the lead (2026-11-18, on 4583): at 820x1180 the page is the phone layout 1.37 times larger text by text; held against the phone deck at the window the tablet stands for, so nothing is left unjudged`), ...plan('RWD-02', 'RWD-01')],
}, async ({ browser }, info) => {
  only(info, 'tablet-upright', 'the phone deck on an upright tablet');
  test.setTimeout(1_500_000);
  /** Every section at `size` on `device`, each on its own fresh page (a second load of one address restores state). */
  const read = async (size, device) => {
    const g = await guardedContext(browser, use(info, DEVICES[device], size), info.workerIndex, `screen at ${size}`);
    try {
      const out = {};
      for (const s of SECTIONS) { const page = await g.context.newPage(); await arriveAt(page, s.href); out[s.href] = { ...(await settled(page)), deck: await tree(page), webgl: await webglError(page), carousel: s.href === '/' ? await carouselOver(page) : null }; await page.close(); }
      return out;
    } finally { await g.close(); }
  };
  const ratio = (a, b) => med(Object.keys(a.boxes).filter((k) => b.boxes[k] && a.boxes[k][2] >= 8).map((k) => b.boxes[k][2] / a.boxes[k][2]));
  // The same browser throughout (the tablet's: its agent, touch and pixel ratio), only the window changes: the site
  // chooses some things by the browser, not the window (the Twin's still or clip by the agent, measured 2026-11-18).
  const phone390 = await read('390x844', 'tablet-upright');
  const rows = []; const seen = [];
  for (const size of UPRIGHT_WINDOWS) {
    const [w, h] = size.split('x').map(Number);
    const sub = await read(size, 'tablet-upright');
    // The factor from the page: against 390x844 first, then against the window it gives.
    const f0 = med(SECTIONS.map((s) => ratio(phone390[s.href], sub[s.href])).filter(Number.isFinite));
    const vsize = `${Math.round(w / f0)}x${Math.round(h / f0)}`;
    const ref = await read(vsize, 'tablet-upright');
    const f = med(SECTIONS.map((s) => ratio(ref[s.href], sub[s.href])).filter(Number.isFinite));
    if (!(Math.abs(f - f0) <= 0.01 * f0)) rows.push(`${size}: the factor read against 390x844 (${f0.toFixed(3)}) and against ${vsize} (${f.toFixed(3)}) disagree`);
    if (f < 0.99) rows.push(`${size}: scaled by ${f.toFixed(3)}, smaller than the phone`);
    const tol = UPRIGHT_TOLERANCE * f * 390;
    for (const s of SECTIONS) {
      const r = ref[s.href]; const t = sub[s.href];
      if (t.webgl || r.webgl) rows.push(`${size} ${s.name}: the site's WebGL loading error on the screen (this run does not count)`);
      if (t.deck !== 'phone') { rows.push(`${size} ${s.name}: the ${t.deck} deck is drawn, not the phone deck`); continue; }
      if (r.deck !== 'phone') { rows.push(`${size} ${s.name}: the reference window ${vsize} draws the ${r.deck} deck`); continue; }
      // Slogan lines are held by the carousel's slots below, never paired by their text (their order is per visit).
      const keys = Object.keys(r.boxes).filter((k) => t.boxes[k] && !isSlogan(k));
      const off = keys.map((k) => ({ k, d: Math.round(Math.max(...r.boxes[k].map((v, i) => Math.abs(t.boxes[k][i] - f * v))) * 10) / 10 })).filter((x) => x.d > tol).sort((p, q) => q.d - p.d);
      const onlyPhone = Object.keys(r.boxes).filter((k) => !t.any.has(k) && !ONE_SIDE[`${s.href} ${k}`] && !isSlogan(k));
      const onlyTablet = Object.keys(t.boxes).filter((k) => !r.any.has(k) && !ONE_SIDE[`${s.href} ${k}`] && !isSlogan(k));
      const outside = Object.entries(t.boxes).filter(([, [x, y, bw, bh]]) => x < -1 || y < -1 || x + bw > w + 1 || y + bh > h + 1).map(([k]) => k);
      const phoneClips = (k) => r.clip?.[k] || (r.boxes[k] && (r.boxes[k][0] < -1 || r.boxes[k][1] < -1 || r.boxes[k][0] + r.boxes[k][2] > r.vw + 1 || r.boxes[k][1] + r.boxes[k][3] > r.vh + 1));
      const past = outside.filter((k) => !phoneClips(k) && !t.clip?.[k]);
      if (off.length) rows.push(`${size} ${s.name}: ${off.length} of ${keys.length} boxes off the phone deck at ${vsize} scaled by ${f.toFixed(3)} by more than ${Math.round(tol)} px: ${off.slice(0, 4).map((x) => `${x.k.slice(0, 36)} ${x.d} px`).join('; ')}`);
      if (onlyPhone.length) rows.push(`${size} ${s.name}: ${onlyPhone.length} boxes drawn at ${vsize} and not on the tablet: ${onlyPhone.slice(0, 6).join('; ')}`);
      if (onlyTablet.length) rows.push(`${size} ${s.name}: ${onlyTablet.length} boxes drawn on the tablet and not at ${vsize}: ${onlyTablet.slice(0, 6).join('; ')}`);
      if (past.length) rows.push(`${size} ${s.name}: ${past.length} boxes reach past the window, not clipped on the phone: ${past.slice(0, 4).join('; ')}`);
      seen.push(`${size} ${s.name}: against ${vsize}, factor ${f.toFixed(3)}, ${keys.length} boxes judged, ${off.length} off, ${onlyPhone.length + onlyTablet.length} on one side${outside.length - past.length ? `, ${outside.length - past.length} past the window but clipped by design` : ''}`);
      if (r.carousel || t.carousel) { const c = carouselRows(t.carousel, r.carousel, f, tol, `${size} ${s.name}`, vsize); rows.push(...c.rows); seen.push(...c.seen); }
    }
  }
  console.log(`upright against the phone deck:\n${seen.join('\n')}`);
  expect(rows, measured(rows.length ? rows.join('; ') : seen.join('; '), `every section the phone deck; every box within ${UPRIGHT_TOLERANCE * 100} % of the scaled phone width of the phone deck at (W/f) x (H/f) scaled by f (f at least 1); no box on one side only unless named with its reason; nothing past the window that the phone does not clip too`)).toEqual([]);
});

/** What is on the screen: the address, the deck, the desktop deck's section, and how much text is drawn outside the header. */
const SCREEN = () => {
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  let chars = 0; const range = document.createRange();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const n = w.currentNode; const el = n.parentElement; const t = (n.textContent || '').replace(/\s+/g, ' ').trim();
    if (!t || !el || el.closest('#nav, #mobile-nav, header, script, style')) continue;
    range.selectNodeContents(n); const r = range.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    let o = 1; let away = hidden(el);
    for (let p = el; p && !away && p !== document.documentElement; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden') { away = true; break; } o *= +c.opacity; }
    if (!away && o > 0.9) chars += t.length;
  }
  return { path: location.pathname, deck: document.querySelector('#nav') ? 'desktop' : document.querySelector('#mobile-nav') ? 'phone' : 'none', chars };
};

/** Every frame for 2.5 s from now: the window's sizing (the owner's rule), the version mounted, and the first text drawn
 *  outside the header (opacity above 0.01) with the version it belongs to. A text in #pc-fixed-ui is the laptop
 *  version's and one in #mobile-fixed-ui the phone's; any other (the shared #wrapper, a portal) belongs to the version
 *  mounted, which the site names on html[data-deck] in the commit that mounts it (merge/w1-b4 1bd99a5), and failing that
 *  the nav that is there (#nav or #mobile-nav). The nav alone is not the version: both navs can be in the page for some
 *  frames of a change. A frame drawing a version's text in the other version's sizing is a mixed frame (641e4f8: for
 *  about 200 ms the content is at opacity 0 while the version changes, never drawn in the other's sizing). */
const WATCH_TURN = () => {
  const F = (window.__turn = []); const t0 = performance.now();
  const rule = () => (innerWidth <= 768 || innerHeight < 480 || (innerHeight > innerWidth && innerWidth <= 1024) ? 'phone' : 'desktop');
  const mounted = () => document.documentElement.dataset.deck || (document.querySelector('#nav') ? 'desktop' : document.querySelector('#mobile-nav') ? 'phone' : 'none');
  const describe = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 3).join('.')}` : ''} "${el.textContent.trim().slice(0, 30)}"`;
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const drawn = () => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let seen = 0;
    for (let n = w.nextNode(); n && seen < 60; n = w.nextNode()) {
      const el = n.parentElement; if (!el || !n.textContent.trim() || el.closest('#nav, #mobile-nav, header, script, style')) continue;
      const r = el.getBoundingClientRect(); if (r.width < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth || hidden(el)) continue;
      seen += 1; let o = 1; let hid = false;
      for (let q = el; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') { hid = true; break; } o *= +c.opacity; }
      if (hid || o <= 0.01) continue;
      const box = el.closest('#pc-fixed-ui') ? 'desktop' : el.closest('#mobile-fixed-ui') ? 'phone' : mounted();
      const home = el.closest('#wrapper') ? '#wrapper' : el.closest('#pc-fixed-ui') ? '#pc-fixed-ui' : el.closest('#mobile-fixed-ui') ? '#mobile-fixed-ui' : el.closest('[data-floating-ui-portal]') ? 'a portal' : (() => { let top = el; while (top.parentElement && top.parentElement !== document.body) top = top.parentElement; const idd = el.closest('[id]'); return `outside the decks (body's child ${describe(top).replace(/ ".*$/, '')}${idd ? `, nearest id #${idd.id}` : ''})`; })();
      return { version: box, what: `${describe(el)} in ${home}, opacity ${o.toFixed(2)}` };
    }
    return null;
  };
  const tick = () => {
    const d = drawn();
    F.push({ t: Math.round(performance.now() - t0), tree: d ? d.version : mounted(), rule: rule(), drawn: Boolean(d), what: d?.what ?? null, deckAttr: document.documentElement.dataset.deck ?? null, navs: `${document.querySelector('#nav') ? '#nav' : ''}${document.querySelector('#mobile-nav') ? ' #mobile-nav' : ''}`.trim() || 'none' });
    if (performance.now() - t0 < 2500) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
/** From a turn's frames: the mixed frames (a version's text drawn in the other version's sizing) and the gap (the longest
 *  run of frames with no content drawn). */
const turnFrames = (F) => {
  const mixed = F.filter((f) => f.drawn && f.tree !== 'none' && f.tree !== f.rule);
  let gap = 0; let from = null;
  for (const f of F) { if (!f.drawn) { if (from === null) from = f.t; gap = Math.max(gap, f.t - from); } else from = null; }
  return { frames: F.length, mixed, gap };
};

const TURNS = [['820x1180', '1180x820'], ['1024x1366', '1366x1024']];
test('[NAV] turning the tablet (820x1180 to 1180x820 and back, 1024x1366 to 1366x1024 and back) on every section keeps the section and its address, draws it, and the deck follows the rule, with no frame of a version in the other\'s sizing', {
  tag: ['@guard'],
  annotation: [WAITING, ...finding(`${BRIEF}: the brief's "done" 4, turning the tablet keeps the section on screen, drawn, with its address; on aa44969 both orientations get the laptop deck, so the deck never changes`), ...plan('RWD-02', 'NAV-02')],
}, async ({ browser }, info) => {
  only(info, 'tablet-upright', 'one run: the guard turns its own tablet');
  test.setTimeout(900_000);
  const rows = []; let turns = 0; const gaps = [];
  for (const [up, side] of TURNS) {
    const g = await guardedContext(browser, use(info, DEVICES['tablet-upright'], up), info.workerIndex, `turning ${up}`);
    try {
      const page = await g.context.newPage();
      for (const s of SECTIONS) {
        await arriveAt(page, s.href);
        const rest = await page.evaluate(SCREEN);
        for (const size of [side, up]) {
          const [w, h] = size.split('x').map(Number);
          await page.evaluate(WATCH_TURN);
          await page.setViewportSize({ width: w, height: h });
          await page.waitForTimeout(3500);
          const tf = turnFrames(await page.evaluate(() => window.__turn ?? []));
          const now = await page.evaluate(SCREEN);
          const at = now.deck === 'desktop' ? await activeSection(page) : null;
          const want = ruleDeck(w, h); turns += 1;
          const bad = [];
          if (now.path !== s.href) bad.push(`the address ${now.path}`);
          if (now.deck !== want) bad.push(`the ${now.deck} deck (the rule: ${want})`);
          if (now.deck === 'desktop' && at !== s.id) bad.push(`${at ?? 'no section'} on the screen`);
          if (now.chars < Math.min(20, rest.chars)) bad.push(`${now.chars} characters drawn (${rest.chars} at rest)`);
          // The hand-over: never a frame of a version in the other's sizing; the gap (content at opacity 0) is reported.
          if (tf.mixed.length) { const m = tf.mixed[0]; bad.push(`${tf.mixed.length} of ${tf.frames} frames drew the ${m.tree} version in the ${m.rule} sizing (from ${m.t} ms; then drawn: ${m.what}; html[data-deck] ${m.deckAttr ?? 'unset'}, navs ${m.navs})`); }
          gaps.push(tf.gap);
          if (bad.length) rows.push(`${s.name}, turned to ${size}: ${bad.join(', ')}`);
        }
      }
      if (await webglError(page)) rows.push(`${up}: the site's WebGL loading error on the screen (this run does not count)`);
    } finally { await g.close(); }
  }
  console.log(`turns: the hand-over gaps (content at opacity 0), longest ${Math.max(0, ...gaps)} ms, median ${[...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? 0} ms`);
  expect(rows, measured(rows.join('; ') || `${turns} turns, every one on its section, drawn, with its address, in the deck of the rule, no frame mixed (longest gap ${Math.max(0, ...gaps)} ms)`, 'after each turn the section and its address kept, drawn, the deck the rule gives the new window')).toEqual([]);
});
