// No text on a first screen is cut where the original shows it whole (round i, the lead's generic form of the hero
// slogan regression: "HARNESSING COLLECTIVE RECOGNITION OF THE..." reached the owner with every test green).
// On every route, at rest, in the window: text cut by a line clamp, an ellipsis, or a box that hides overflow (the text
// is taller or wider than its box by more than half a line), and text that itself ends in "..." or "…". The original
// cuts some text too (its 820x1180 slogan, card excerpts), so each cut string is checked against what the original cut
// on that route and device: specs/browser/clamp-reference.json, made by running this file on the original with
// IDLIFE_CLAMP_REFERENCE=<dir> (one file per test) and then scripts/clamp-reference.mjs <dir>. A build fails on a string
// it cuts that the original did not.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, openExperience, tree, waitExperienceReady } from '../../lib/experience.mjs';
import { loose, norm } from '../../lib/text-match.mjs';
import { ORIGINAL, ORIGINAL_IS_LOCAL, referenceDevice, SECTIONS, SITE, TESTS_DIR } from '../../lib/site.mjs';
import { CUT_TEXT } from '../../lib/drawn-readers.mjs';

const REF_FILE = join(TESTS_DIR, 'specs', 'browser', 'clamp-reference.json');
const REF_OUT = process.env.IDLIFE_CLAMP_REFERENCE;
const REF = existsSync(REF_FILE) ? JSON.parse(readFileSync(REF_FILE, 'utf8')) : { cut: {} };
const TEXT_REF = JSON.parse(readFileSync(join(TESTS_DIR, 'specs', 'browser', 'text-reference.json'), 'utf8'));
const API = 'https://id-platform.id.life';

/** Current values of the given CMS fields ([{ endpoint, field }]), fetched in the page (GET, through the safety route). */
async function cmsValues(page, fields) {
  const byEndpoint = new Map(); for (const f of fields) { if (!byEndpoint.has(f.endpoint)) byEndpoint.set(f.endpoint, []); byEndpoint.get(f.endpoint).push(f.field); }
  const values = new Set();
  for (const [endpoint, paths] of byEndpoint) {
    const body = await page.evaluate(async (u) => { try { const r = await window.fetch(u, { credentials: "omit" }); return r.ok ? await r.json() : null; } catch { return null; } }, `${API}${endpoint}`);
    const walk = (v, path) => { if (Array.isArray(v)) { for (const x of v) walk(x, `${path}[]`); return; } if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k); return; } if (typeof v === 'string' && paths.includes(path)) values.add(loose(v)); };
    if (body) walk(body, '');
  }
  return values;
}
const EXP = SECTIONS.map((s) => s.href);
const ROUTES = [...EXP, '/news', '/news/immortal-dragons-news-and-updates', '/podcast', '/podcast?c=lt', '/podcast/56', '/spectrum/disease-management', '/spectrum/influence-network'];


async function arrive(page, route, base = SITE) {
  await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
  if (EXP.includes(route)) {
    if (base === SITE) await openExperience(page, route);
    else { await page.goto(`${base}${route}`, { waitUntil: 'domcontentloaded' }); await waitExperienceReady(page); }
    const id = SECTIONS.find((x) => x.href === route).id;
    const phone = (await tree(page)) === 'phone';
    await expect.poll(async () => (phone ? page.evaluate(() => location.pathname) : activeSection(page)), { timeout: 20_000, message: `${route} should be the section on the screen` }).toBe(phone ? route : id);
    await page.waitForTimeout(3000);
  } else {
    await page.goto(`${base}${route}`, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
  }
}

for (const route of ROUTES) {
  test(`[CON] ${route}: no first-screen text is cut that the original shows whole`, {
    tag: '@guard',
    annotation: [...finding('round i: the hero slogan was cut ("HARNESSING COLLECTIVE RECOGNITION OF THE...") with every test green'), ...plan('RWD-01', 'RWD-08')],
  }, async ({ page }, info) => {
    test.setTimeout(120_000);
    await arrive(page, route);
    // Twice, 4 s apart: a carousel shows one item at a time.
    const seen = new Map();
    for (let i = 0; i < 2; i += 1) { if (i) await page.waitForTimeout(4000); for (const x of await page.evaluate(CUT_TEXT)) if (!seen.has(norm(x.text))) seen.set(norm(x.text), x); }
    const cut = [...seen.values()];
    // A tablet on its side is read against his site at the same window in the same run (the layout worker, 2026-11-20,
    // the recorded comparison: his /spectrum/disease-management cuts 26 to
    // 30 rows at 1024x768 to 1366x1024, the build the same rows; against the laptop reference taken at 1440x900, where
    // those rows are not on screen, the same cut read as new).
    let hisHere = null;
    if (info.project.name === 'tablet-side' && !REF_OUT) {
      if (!ORIGINAL_IS_LOCAL) throw new Error(`harness: IDLIFE_ORIGINAL_SITE ${ORIGINAL} is not a local build`);
      const h = await guardedContext(page.context().browser(), { ...info.project.use, __projectName: info.project.name }, info.workerIndex, `his clamp ${route}`);
      try {
        const hp = await h.context.newPage(); await arrive(hp, route, ORIGINAL);
        const his = new Map();
        for (let i = 0; i < 2; i += 1) { if (i) await hp.waitForTimeout(4000); for (const x of await hp.evaluate(CUT_TEXT)) if (!his.has(norm(x.text))) his.set(norm(x.text), x); }
        hisHere = [...his.values()];
      } finally { await h.close(); }
    }
    // The original's reference of the deck this project gets: an upright tablet the phone's, a tablet on its side the laptop's.
    const device = referenceDevice(info);
    if (REF_OUT) {
      mkdirSync(REF_OUT, { recursive: true });
      writeFileSync(join(REF_OUT, `${device}__${encodeURIComponent(route)}__${info.repeatEachIndex}.json`), JSON.stringify({ site: SITE, device, route, cut }));
      return;
    }
    // The slogan carousel is fixed UI, the same on every section: what the original cut on any section counts here.
    const ref = hisHere ?? (EXP.includes(route) ? EXP.flatMap((r) => REF.cut[device]?.[r] ?? []) : (REF.cut[device]?.[route] ?? []));
    const before = ref.map((x) => loose(x.text ?? x));
    const hows = new Set(ref.map((x) => String(x.how ?? '').replace(/, \d+ px.*$/, '')));
    // The same text cut on the original (its start is enough: a cut string's visible part differs with the cut).
    const known = (t) => { const l = loose(t); return before.some((b) => b === l || (l.length >= 12 && (b.startsWith(l.slice(0, 24)) || l.startsWith(b.slice(0, 24))))); };
    // CMS cards: a title or excerpt the original's design cuts the same way on this page (same clamp) is the same design
    // with today's content, when its text is a current value of a CMS field the original shows here.
    const cms = await cmsValues(page, TEXT_REF.cms[route] ?? []);
    const sameDesign = (x) => hows.has(x.how.replace(/, \d+ px.*$/, '')) && [...cms].some((v) => v.length >= 12 && (v.startsWith(loose(x.text).slice(0, 24)) || loose(x.text).startsWith(v.slice(0, 24))));
    const fresh = cut.filter((x) => !known(x.text) && !sameDesign(x)).map((x) => `"${x.text.slice(0, 80)}" (${x.how})`);
    expect(fresh, measured(`${fresh.length} cut: ${fresh.slice(0, 8).join('; ') || 'none'}`, `no text cut that the original (${hisHere ? `${ORIGINAL}, at this window in this run: ${hisHere.length} cut there` : REF.site ?? 'reference'}) shows whole on ${route}`)).toEqual([]);
  });
}
