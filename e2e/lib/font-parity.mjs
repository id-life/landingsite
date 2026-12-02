// The owner's rule on font sizes (2026-11-16 night; the wave brief, "The owner's rule on font sizes"): from 1200 px wide on the
// desktop deck, and on the phone deck, every text has the original's size, within 0.5 px of 4540 at the same window;
// text inputs on touch devices stay at 16 px. Since his rule of 2026-11-18 (two decks, each scaling with the window;
// the lead's brief "two versions only" of 2026-11-18, item 6: "his sizes at 1440 px and on the phone;
// everything else is those two, scaled"), a tablet takes one of the two: upright the phone's, scaled by one factor read
// from the page; on its side the original's in the same window, text by text, as his site draws each (some fixed in
// px, some scaled with the window). Shared by specs/browser/wave1-font.all.spec.mjs and scripts/font-reference.mjs.
//
// A decided fact, not a fault (the lead, 2026-11-20; VIS-07, kept): on his site most Chinese menu labels fall to the
// system font, because his subset font files lack their characters (孪生 is split across two fonts); the build draws
// them all in Source Han Sans. Their sizes are the same, so the size rows here are unaffected, but a label's box may sit
// up to CJK_LABEL_SHIFT_PX from his: a row that places Chinese labels against his site allows that much.
export const CJK_LABEL_SHIFT_PX = 2;
import { expect } from '@playwright/test';
import { activeSection, openExperience, tree, waitExperienceReady } from './experience.mjs';
import { SECTIONS, SITE } from './site.mjs';

/** The windows the rule names, each against the original at the same window. */
export const WINDOWS = { '1920x1080': 'desktop', '1440x900': 'desktop', '1280x800': 'desktop', '390x844': 'phone' };
/** The tablet's two windows (the tablet-upright and tablet-side projects), each against the deck it gets, scaled. */
export const UPRIGHT_WINDOW = '820x1180';
export const SIDE_WINDOW = '1180x820';
/** Windows whose original runs are also summed up as a median factor over another window (recorded only, never a bar). */
export const SCALED_FROM = { [SIDE_WINDOW]: '1440x900' };
/** The median of a list of numbers (the factor of a page read from its paired runs). */
export const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
/** Every page of the original that has a first screen (the 13 of tests/scripts/font-sizes.mjs, and the Long Talk list). */
export const FONT_ROUTES = ['/', '/portfolio', '/insights', '/spectrum', '/presence', '/digitaltwin', '/connect', '/news', '/news/immortal-dragons-news-and-updates', '/podcast', '/podcast?c=lt', '/podcast/56', '/spectrum/influence-network', '/spectrum/disease-management'];
export const TOLERANCE = 0.5;

/** Arrive at a route as a visitor lands on it and wait until its first screen has settled; `base` another origin
 *  (his site, lib/site.mjs ORIGINAL) read the same way. */
export async function arriveAt(page, route, base = SITE) {
  await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
  const section = SECTIONS.find((x) => x.href === route);
  if (section) {
    if (base === SITE) await openExperience(page, route);
    else { await page.goto(`${base}${route}`, { waitUntil: 'domcontentloaded' }); await waitExperienceReady(page); }
    // The deck that is drawn, never the window's width: which deck a window gets is the site's rule.
    const phone = (await tree(page)) === 'phone';
    // The original jumps to a deep-linked section a few seconds after its loader.
    await expect.poll(async () => (phone ? page.evaluate(() => location.pathname) : activeSection(page)), { timeout: 20_000, message: `${route} should be the section on the screen` }).toBe(phone ? route : section.id);
    await page.waitForTimeout(2500);
  } else {
    await page.goto(`${base}${route}`, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
  }
}

// The exact text, spacing aside (case kept: the header's "Subscribe" is not the contact panel's "SUBSCRIBE").
const key = (t) => t.replace(/\s+/g, ' ').trim();
const pair = (o, r) => ({ text: r.text, original: o.size, build: r.size, diff: Math.round((r.size - o.size) * 100) / 100, input: r.input, region: (r.region ?? '?') === (o.region ?? '?') ? (r.region ?? '') : `${o.region ?? '?'} > ${r.region ?? '?'}` });

/**
 * The runs of one text, wherever they sit, paired by place on the screen: the two runs nearest each other (fy down,
 * fx across, as shares of the window) first, then the next nearest, the surplus of the side that has more left out.
 * The original's heading "不朽真龙" (26 px) pairs with the build's heading, not with the build's tab of the same words
 * at the top; on the tablet the article's byline pairs with the 1440 byline, not with the table cell of the same words
 * further down. Runs recorded without a place (an older reference) are paired by size instead (bySize).
 */
function nearest(os, bs, out) {
  if (![...os, ...bs].every((r) => typeof r.fy === 'number')) { bySize(os, bs, out); return; }
  const o = [...os]; const b = [...bs];
  while (o.length && b.length) {
    let best = null;
    for (const [i, x] of o.entries()) for (const [j, y] of b.entries()) {
      const d = Math.abs(x.fy - y.fy) + 0.5 * Math.abs(x.fx - y.fx);
      if (!best || d < best.d) best = { i, j, d };
    }
    out.push(pair(o[best.i], b[best.j])); o.splice(best.i, 1); b.splice(best.j, 1);
  }
}

/** Without places: both sides sorted by size and paired in order, the surplus skipped so the differences are least. */
function bySize(os, bs, out) {
  const o = [...os].sort((a, b) => a.size - b.size); const b = [...bs].sort((x, y) => x.size - y.size);
  const [short, long, flip] = o.length <= b.length ? [o, b, false] : [b, o, true];
  const n = short.length; const m = long.length;
  if (!n) return;
  const cost = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(Infinity));
  for (let j = 0; j <= m; j += 1) cost[0][j] = 0;
  for (let i = 1; i <= n; i += 1) for (let j = i; j <= m; j += 1) cost[i][j] = Math.min(cost[i][j - 1], cost[i - 1][j - 1] + Math.abs(short[i - 1].size - long[j - 1].size));
  for (let i = n, j = m; i > 0; j -= 1) {
    if (j > i && cost[i][j] === cost[i][j - 1]) continue;
    out.push(flip ? pair(long[j - 1], short[i - 1]) : pair(short[i - 1], long[j - 1])); i -= 1;
  }
}

/**
 * Pair a build's runs with the original's: by the exact text (spacing aside, case kept) and, among runs of the same
 * text, the nearest box first (nearest(): fy down, fx across, as shares of the window; by size for a reference without
 * places). Changed 2026-11-18 (the lead, from the layout worker's proofs on roadmap/w1-tree 04528ac): the zones and the
 * case-folded text paired the header's "Subscribe" (10.5 px) with the contact panel's "SUBSCRIBE" label (12 px), because
 * the original draws its header without a <header> element, so the zone of the same words differed between the builds.
 * Before that (round i) runs were paired within a region first and within the tolerance first, which also hid a
 * difference whenever another run of the same words happened to have the size.
 * A reference text drawn by the build in several runs of its words ("mission 使命" as "mission" and "使命") is paired
 * part by part, each at the original's size. Runs without a counterpart are left out (what text is shown is the text
 * guards' business).
 * `renames` ([{ from, to }], lib/owner-decisions.mjs decidedRenames): a string the owner renamed is paired with the
 * string it replaced, so the new words are held to the size the old ones have on the original. A build that still
 * shows the old words (the original itself) pairs them with themselves, as before.
 * Returns [{ text, original, build, diff, input, region }].
 */
export function pairRuns(reference, runs, renames = []) {
  const byText = (list, as = new Map()) => { const m = new Map(); for (const r of list) { const k = as.get(key(r.text)) ?? key(r.text); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
  const B = byText(runs);
  const renamed = new Map(renames.filter((r) => !B.has(key(r.from))).map((r) => [key(r.from), key(r.to)]));
  const O = byText(reference, renamed); const out = [];
  const used = new Set();
  for (const [k, os] of O) {
    const bs = B.get(k); if (!bs) continue;
    used.add(k);
    nearest([...os], [...bs], out);
  }
  // One element on one side, several on the other: the original draws "mission 使命" as one run, a build may draw
  // "mission" and "使命" as two. A reference text without a counterpart is then paired word group by word group, each
  // part with a run of exactly that text the build has and no reference run already took, each at the original's size.
  for (const [k, os] of O) {
    if (B.has(k)) continue;
    const parts = k.split(' ').filter(Boolean);
    if (parts.length < 2 || !parts.every((x) => B.has(x) && !O.has(x) && !used.has(x))) continue;
    for (const x of parts) nearest(os.map((o) => ({ ...o, text: x })), [...B.get(x)], out);
  }
  return out;
}

/** A table the layout workers can read: one line per run, worst first, with where the run sits. */
export function table(rows, title) {
  const head = `${title}\n  original  build   diff  region  text`;
  return [head, ...rows.map((p) => `  ${p.original.toFixed(1).padStart(7)}  ${p.build.toFixed(1).padStart(5)}  ${(p.diff > 0 ? '+' : '') + p.diff.toFixed(1).padStart(5)}  ${(p.region || '-').padEnd(6)}  ${p.text.slice(0, 70)}`)].join('\n');
}
