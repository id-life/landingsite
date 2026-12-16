// Each section's 3D subject is on the screen at rest (round i, lead 2026-11-16). The Connect jellyfish was not drawn
// from wave 0 until c29e14e and every test stayed green, because no test looked at what the canvases paint. A WebGL
// page cannot read its own pixels back, so a subject is measured on screenshots of a named region, by the method its
// entry in specs/browser/subject-reference.json names (lib/subject.mjs):
// - "canvas", the 3D worker's measure and regions (its canvas-subject.mjs of 2026-11-15): every element
//   but the canvases made transparent, the share of the region that differs from its most common colour; the original's
//   value is the 3D worker's two runs on 4540 (scripts/subject-reference-canvas.mjs), except the hero's: the hero shows
//   one of six glass looks at random on each load, and two runs cannot cover six looks, so its runs are the guard's own
//   read on the original, twelve per arrival and device (IDLIFE_SUBJECT_REFERENCE_CANVAS=1 below, 2026-11-17);
// - "elements", where the original's canvases paint under 1 % of the region (the Presence map is an SVG, the phone
//   Digital Twin a picture of the model, the phone Spectrum a few dozen dots): the share of the region that changes when
//   the elements drawing the subject are hidden, less what else changed in the region while that was read
//   (scripts/subject-reference.mjs). Only a read taken AT REST is judged (lib/subject.mjs atRest: no more than 0.5 % of
//   the region changed during it, other than the subject). The phone's Presence tours its event cards, moving for
//   about 0.8 s of every 2.5 s, and a read that falls into a move says nothing about the map: until 2026-11-17 such
//   reads made this guard red inside full runs with the map fully drawn (5.8 % and 6.5 % against a bar of 7.4 %; the
//   lead and the Presence worker). Reads follow each other back to back, so every rest of the tour gets several.
// A build passes when, within 30 s of arriving, it reaches 75 % of the original's lowest run (the lead's bar). Laptop
// and phone; each section by deep link and through the deck (wheel steps on the laptop, the arrow on the phone).
// IDLIFE_SUBJECT_MISSING=<key>[,<key>] (hero, portfolio, spectrum, presence, twin, connect) makes that subject invisible
// for the run, to see its guards go red; never set in a normal run, and the message says when it is. By default every
// element that draws the subject goes (its selector); IDLIFE_SUBJECT_MISSING_SELECTOR=<css> names the elements instead
// (the Presence map alone, its canvas left drawing: 'svg[class*="world-map"], img[src*="world-map"]').
// IDLIFE_SUBJECT_REFERENCE=<dir> is reference mode (no assertion; scripts/subject-reference.mjs); with
// IDLIFE_SUBJECT_REFERENCE_CANVAS=1 as well, a subject whose entry is "canvas" is read the way its guard reads it and
// the reads go to <dir> for scripts/subject-reference-canvas.mjs --runs <dir>.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, openExperience, phoneState, tapStart, tree, waitExperienceReady, waitScrollIdle, wheelFlick } from '../../lib/experience.mjs';
import { waitStable } from '../../lib/phone.mjs';
import { canvasSubject, hideAllButCanvases, paintedBox, PAINT_CENSUS, PIXEL_DELTA, REST_BAR, subjectAtRest } from '../../lib/subject.mjs';
import { SITE, TESTS_DIR } from '../../lib/site.mjs';

/** A build must paint at least this fraction of the original's lowest measured share of the subject's region. */
const FRACTION = 0.75;
/** The phone hero group's area against his, decided by the owner's 4A (6e21e1c): (0.284 / 0.336) squared. */
const HERO_PHONE_AREA = (0.284 / 0.336) ** 2;
const REFERENCE_FILE = join(TESTS_DIR, 'specs', 'browser', 'subject-reference.json');
const REFERENCE_DIR = process.env.IDLIFE_SUBJECT_REFERENCE;
/** In reference mode, read a canvas subject as its guard reads it (instead of the elements read and the census). */
const CANVAS_REFERENCE = Boolean(REFERENCE_DIR) && process.env.IDLIFE_SUBJECT_REFERENCE_CANVAS === '1';
const REF = existsSync(REFERENCE_FILE) ? JSON.parse(readFileSync(REFERENCE_FILE, 'utf8')) : { subjects: {} };
/** Subjects made invisible for this run (a check that their guards can go red). */
const MISSING = (process.env.IDLIFE_SUBJECT_MISSING ?? '').split(',').map((k) => k.trim()).filter(Boolean);
/** The elements made invisible then, when not every element that draws the subject. */
const MISSING_SELECTOR = process.env.IDLIFE_SUBJECT_MISSING_SELECTOR?.trim() || null;

const ORDER = ['/', '/portfolio', '/insights', '/spectrum', '/presence', '/digitaltwin', '/connect'];
// What paints each subject on the original (its census, scripts/subject-reference.mjs): canvases everywhere, except the
// Presence map (an SVG, .world-map-img) and the phone Digital Twin figure (a picture of the model on iPhone Safari,
// /imgs/twin/model/..., or a video elsewhere). The canvas entry stays in every selector, so a build that moves a subject
// into a canvas is still measured.
const SUBJECTS = [
  { key: 'hero', route: '/', id: 'vision_page', name: 'hero glass and dragon', hide: 'canvas' },
  { key: 'portfolio', route: '/portfolio', id: 'portfolio_page', name: 'Portfolio particles', hide: 'canvas' },
  { key: 'spectrum', route: '/spectrum', id: 'spectrum_page', name: 'Spectrum particles', hide: 'canvas' },
  { key: 'presence', route: '/presence', id: 'engagement_page', name: 'Presence map', hide: 'canvas, svg[class*="world-map"], img[src*="world-map"]' },
  { key: 'twin', route: '/digitaltwin', id: 'twin_page', name: 'Digital Twin figure', hide: 'canvas, img[src*="/twin/model/"], img[src*="%2Ftwin%2Fmodel%2F"], video' },
  { key: 'connect', route: '/connect', id: 'connect_page', name: 'Connect jellyfish', hide: 'canvas' },
];

/** The deck that is drawn (the site decides which a window gets), never the window's width. */
const isPhone = async (page) => (await tree(page)) === 'phone';
const pathOf = (page) => page.evaluate(() => location.pathname);

/** One step through the deck: a wheel flick on the laptop, the arrow circle on the phone. */
async function step(page, down) {
  if (!(await isPhone(page))) { await wheelFlick(page, down ? 300 : -300); await waitScrollIdle(page, { quietMs: 1200 }); return; }
  const s = await phoneState(page);
  if (down && s.start) { await page.touchscreen.tap(s.start.x, s.start.y); await waitStable(page, { quietMs: 800, maxMs: 6000 }); return; }
  const a = s.arrows.find((x) => (down ? !x.up : x.up));
  if (!a) throw new Error(`no ${down ? 'next' : 'previous'} arrow on ${s.path}`);
  await page.touchscreen.tap(a.x, a.y);
  await waitStable(page, { quietMs: 800, maxMs: 6000 });
}

/**
 * The canvas measure as the guard takes it: 5 s for the section to settle (the 3D worker waited 15 s after loading;
 * made transparent in the middle of a deck transition, the phone's Portfolio particles never started drawing), every
 * element but the canvases made transparent, then a read every 2 s for 25 s, stopping once a read reaches `enough`.
 * Returns every read; the best one is what a build is judged by, and what the reference takes from the original.
 */
async function canvasReads(page, region, enough = Infinity) {
  await page.waitForTimeout(5000);
  await hideAllButCanvases(page);
  await page.waitForTimeout(400);
  const reads = [];
  for (const t0 = Date.now(); Date.now() - t0 < 25_000;) {
    reads.push(await canvasSubject(page, region));
    if (Math.max(...reads) >= enough) break;
    await page.waitForTimeout(2000);
  }
  return reads;
}

/** Is the subject's section the one on the screen? Desktop: the section holding the viewport centre; phone: the URL. */
const arrived = async (page, s) => ((await isPhone(page)) ? (await pathOf(page)) === s.route : (await activeSection(page)) === s.id);

/** Arrive at the section: by deep link, or through the deck from the neighbouring section above (below for the hero). */
async function arrive(page, s, how) {
  if (how === 'deep link') { await openExperience(page, s.route); return; }
  const from = s.route === '/' ? '/portfolio' : ORDER[ORDER.indexOf(s.route) - 1];
  await openExperience(page, from);
  if ((await isPhone(page)) && from === '/') await tapStart(page).catch(() => {});
  for (let i = 0; i < 12 && !(await arrived(page, s)); i += 1) await step(page, s.route !== '/');
  expect(await arrived(page, s), `through the deck from ${from} the ${s.route} section should be on the screen`).toBe(true);
  await waitExperienceReady(page);
}

for (const s of SUBJECTS) {
  for (const how of ['deep link', 'deck']) {
    test(`[VIS] ${s.route} by ${how}: the ${s.name} is on the screen at rest`, {
      tag: '@guard',
      annotation: [...finding('round i: the Connect jellyfish has not been drawn since wave 0 (check no038 of the lead)'), ...plan('PERF-02', 'MOT-09', 'PERF-14', 'MOT-07')],
    }, async ({ page: fixturePage, browser }, info) => {
      test.setTimeout(200_000);
      const device = info.project.name === 'phone' ? 'phone' : 'laptop';
      const ref = REF.subjects?.[s.key]?.[device];
      // The canvas measure is read at the pixel ratio the 3D worker measured the original at (1440x900 at 2x; the phone
      // project is 3x already): thin dots and edges cover a different share of a region at 1x.
      let g = null; let page = fixturePage;
      if ((!REFERENCE_DIR || CANVAS_REFERENCE) && ref?.method === 'canvas' && device === 'laptop') {
        g = await guardedContext(browser, { ...info.project.use, deviceScaleFactor: 2, __projectName: info.project.name }, info.workerIndex, 'subject at 2x');
        page = await g.context.newPage();
      }
      try {
        await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
        await arrive(page, s, how);

        if (CANVAS_REFERENCE && ref?.method === 'canvas') {
          // Canvas reference mode: the guard's own read on the original, every read kept; the run's value is its best.
          const reads = await canvasReads(page, ref.region);
          mkdirSync(REFERENCE_DIR, { recursive: true });
          writeFileSync(join(REFERENCE_DIR, `canvas__${device}__${s.key}__${how.replace(' ', '-')}__${info.repeatEachIndex}__${Date.now()}.json`), JSON.stringify({ site: SITE, device, key: s.key, route: s.route, how, path: await pathOf(page), method: 'canvas', region: ref.region, reads, best: Math.max(...reads) }));
          return;
        }
        if (REFERENCE_DIR) {
          // Reference mode: on the original, the whole window read as a build's region is read below (back to back for
          // 30 s after arriving, the best read taken at rest), where the subject paints in that read, and what else
          // paints the screen. No assertion. The original tours too: until 2026-11-17 this was one read 12 s after
          // arriving, whichever card of the tour was up then and whether or not the strip was moving.
          const m = await subjectAtRest(page, [0, 0, 1, 1], { hide: s.hide });
          const census = await page.evaluate(PAINT_CENSUS);
          mkdirSync(REFERENCE_DIR, { recursive: true });
          writeFileSync(join(REFERENCE_DIR, `${device}__${s.key}__${how.replace(' ', '-')}__${info.repeatEachIndex}__${Date.now()}.json`), JSON.stringify({ site: SITE, device, key: s.key, route: s.route, how, hide: s.hide, path: await pathOf(page), delta: PIXEL_DELTA, ...m, painted: paintedBox(m), census }));
          return;
        }

        expect(ref, `no reference for ${s.key} on ${device} in specs/browser/subject-reference.json`).toBeTruthy();
        // The check that the guard can go red: the subject made invisible (opacity 0, its box kept).
        const gone = MISSING.includes(s.key) ? (MISSING_SELECTOR ?? ref.hide ?? s.hide) : null;
        const missing = gone ? ` [IDLIFE_SUBJECT_MISSING: made invisible for this run: ${gone}]` : '';
        if (gone) { await page.addStyleTag({ content: `${gone} { opacity: 0 !important; }` }); console.log(`[idlife] ${s.key}: made invisible for this run (IDLIFE_SUBJECT_MISSING): ${gone}`); }
        // The phone's hero group is drawn smaller than his by the owner's answer 4A (the whole wordmark inside the screen;
        // merge/w1-b4 6e21e1c): scale 0.284 against his 0.336, so its area is that ratio squared (0.714). Measured
        // 2026-11-20 on 29d2e6b against 4540 in one run, look by look: 24.8 % against his 34.6 % (0.72), 12.9 to 15.1 %
        // against his 17.4 to 18.6 %. The phone's bar is his lowest run times that area, the laptop's (his scale) stays.
        const decided = s.key === 'hero' && device === 'phone' ? HERO_PHONE_AREA : null;
        const need = decided ? decided * ref.original.min : FRACTION * ref.original.min;
        const bar = decided
          ? `at least ${(need * 100).toFixed(1)} %: the original's lowest run (${(ref.original.min * 100).toFixed(1)} %, ${ref.original.runs.length} runs) times ${decided.toFixed(3)}, the area of the phone's hero group drawn at 0.284 against his 0.336 by the owner's 4A (6e21e1c), in region ${JSON.stringify(ref.region)}`
          : `at least ${(need * 100).toFixed(1)} %: 75 % of the original's lowest run (${(ref.original.min * 100).toFixed(1)} %, ${ref.original.runs.length} runs) in region ${JSON.stringify(ref.region)}`;
        // At rest: measured every 2 s for up to 30 s after arriving (a subject may fade in); the best measure counts.
        if (ref.method === 'canvas') {
          const best = Math.max(...await canvasReads(page, ref.region, need));
          expect(best, measured(`${s.name}: the canvases paint ${(best * 100).toFixed(1)} % of the region (everything else transparent)${missing}`, bar)).toBeGreaterThanOrEqual(need);
          return;
        }
        // Reads back to back for up to 30 s (lib/subject.mjs subjectAtRest): the best read taken at rest counts, and a
        // read during which the region moved is not judged. Should the region never come to rest, the quietest read
        // is judged, and the message says so.
        const m = await subjectAtRest(page, ref.region, { hide: ref.hide ?? s.hide, enough: need });
        const how2 = m.rest
          ? `the best of ${m.still} reads at rest among ${m.reads} in ${m.seconds.toFixed(0)} s`
          : `NOT AT REST in any of ${m.reads} reads in ${m.seconds.toFixed(0)} s (at least ${(m.noise * 100).toFixed(1)} % of the region changed during every read, at rest is up to ${(REST_BAR * 100).toFixed(1)} %): the quietest read is judged`;
        expect(m.net, measured(`${s.name}: ${(m.net * 100).toFixed(1)} % of its region painted (${(m.share * 100).toFixed(1)} % less ${(m.noise * 100).toFixed(1)} % that changed without it) by ${m.hidden ? `${m.hidden} element(s) matching ${ref.hide ?? s.hide}` : `nothing: no element matching ${ref.hide ?? s.hide} covers 3 % of the window`}; ${how2}${missing}`, `at rest and net of what else changed, ${bar}`)).toBeGreaterThanOrEqual(need);
      } finally { if (g) await g.close(); }
    });
  }
}
