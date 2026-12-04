// With reduced motion a header jump leaves no stain (round n, 2026-11-18). Re-check C of the lead's no047 (item 4,
// finding 3; its 12-stains and 24-probe-stain-source scripts) on the UAT build merge/w1-b3 62f9fde: with
// prefers-reduced-motion, of the 42 header jumps between the seven sections the six landings on CONNECT, and only they,
// have a top band unlike a fresh load of /connect (16,348 to 23,592 pixels differing by more than 24 of 255; two fresh
// loads differ by 0), and the visit first screen, CONNECT, MISSION leaves the first screen with three stains (a pink
// smear at the top right, a cyan mark at the top left, a blue blot over the mark above the tagline), 3 of 3 runs; the
// build before the same. The cause, by the checker's probe: the pointer's ink in the fluid layer of the page's large
// WebGL canvas (in div#vision-canvas), painted in the frames of the section change where the pointer is and along its
// way; with normal motion it fades in about 3 s, with reduced motion that canvas's picture no longer changes once the
// section has changed, so the ink stays. The fix is the motion worker's (roadmap/w1-jump). Both guards waited for that
// fix until the candidate merge/w1-b3 aa44969 held it, and pass there (the lead's waiting run of 2026-11-18), so they
// are in the gate.
// Here, the laptop with reduced motion and real clicks in the header: (1) CONNECT from each of the six other sections,
// Connect's top band at rest against a fresh load of /connect; (2) first screen, CONNECT, MISSION, the first screen's
// top band at rest against a fresh load of /. The band is the measure on the first screen too: the stains at its top
// left and right lie in it, while the whole window cannot be compared (two fresh loads of / differ by about 123,000
// pixels: the glass mark draws itself differently on each load). Before each picture the pointer is parked away from
// the header (300, 600), as it is for the fresh loads, and 4 s are given, so a hovered header link or ink that fades is
// not counted. The bar: no more pixels unlike the fresh load than a second fresh load is unlike the first, plus 400 on
// Connect (the checker's margin; its fresh loads differ by 0 there, in six pairs of four loads on the UAT build too)
// and plus 3,000 on the first screen, whose band holds the top of the glass mark (four fresh loads differ by 5 to 127
// pixels there, one pair by 895). On the UAT build the jumps leave 18,009 to 29,164 pixels and the visit 28,575 to
// 30,714.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, navItems, waitScrollIdle } from '../../lib/experience.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { SECTIONS } from '../../lib/site.mjs';

test.use({ reducedMotion: 'reduce' });

const CHECK_C = 're-check C of 2026-11-17 (the lead\'s no047, item 4, its 12-stains and 24-probe-stain-source scripts)';
/** The top band: the header and the page's background on every section at rest (the checker's band at 1440x900). */
const BAND = 130;
/** More pixels than the noise of two fresh loads that may differ: on Connect (the checker's margin), on the first screen (the glass mark's top). */
const MARGIN = { connect: 400, first: 3000 };
/** A parked pointer, away from the header and from every control. */
const PARK = [300, 600];
const CONNECT = SECTIONS.find((s) => s.id === 'connect_page');
const MISSION = SECTIONS.find((s) => s.href === '/');

/** A picture of the window's top `rows` CSS pixels (all of it when rows is null), as base64 PNG. */
async function picture(page, rows = null) {
  const { width, height } = page.viewportSize();
  return (await page.screenshot({ type: 'png', scale: 'css', animations: 'allow', caret: 'hide', clip: { x: 0, y: 0, width, height: rows ?? height } })).toString('base64');
}
/** Pixels whose largest channel differs by more than 24 of 255 between two pictures of one region (its top `rows` only when given), and their box. */
const unlike = (page, a, b, rows = null) => page.evaluate(async ([pa, pb, top]) => {
  const load = async (b64) => { const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode(); const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0); return ctx.getImageData(0, 0, img.width, img.height); };
  const A = await load(pa); const B = await load(pb);
  const w = Math.min(A.width, B.width); const h = Math.min(A.height, B.height, top ?? Infinity);
  let n = 0; let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const i = (y * A.width + x) * 4; const j = (y * B.width + x) * 4;
    if (Math.max(Math.abs(A.data[i] - B.data[j]), Math.abs(A.data[i + 1] - B.data[j + 1]), Math.abs(A.data[i + 2] - B.data[j + 2])) > 24) { n += 1; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return { n, box: n ? [x0, y0, x1, y1] : null };
}, [a, b, rows]);

/** A section opened by its address and at rest, the pointer parked; returns its picture. */
async function fresh(page, s, rows) {
  await page.mouse.move(...PARK);
  await arriveAt(page, s.href); await waitScrollIdle(page); await page.waitForTimeout(3000);
  return picture(page, rows);
}
/** A real click on a section's name in the header, then rest, the pointer parked, 4 s; returns the section in view. */
async function jump(page, to) {
  await navItems(page).filter({ hasText: to.label }).first().click({ timeout: 10_000 });
  await expect.poll(() => activeSection(page), { timeout: 10_000 }).toBe(to.id).catch(() => {});
  await waitScrollIdle(page); await page.waitForTimeout(2500);
  await page.mouse.move(...PARK);
  await page.waitForTimeout(4000);
  return activeSection(page);
}
const webglError = (page) => page.evaluate(() => document.body.innerText.includes('WebGL loading error'));

test('[MOT] laptop, reduced motion: after a header jump to CONNECT from each other section, Connect\'s top band is as a fresh load of /connect', {
  tag: '@guard',
  annotation: [...finding(`${CHECK_C}: the six reduced-motion jumps to CONNECT left 16,348 to 23,592 pixels of the top band unlike a fresh load (two fresh loads: 0), the pointer's ink in the large WebGL canvas (the UAT build merge/w1-b3 62f9fde and the build before)`), ...plan('MOT-02')],
}, async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'the desktop deck');
  test.setTimeout(420_000);
  const ref = await fresh(page, CONNECT, BAND);
  const noise = await unlike(page, await fresh(page, CONNECT, BAND), ref);
  const rows = []; const seen = [];
  for (const from of SECTIONS.filter((s) => s !== CONNECT)) {
    await arriveAt(page, from.href); await waitScrollIdle(page); await page.waitForTimeout(1500);
    const at = await jump(page, CONNECT);
    const u = await unlike(page, await picture(page, BAND), ref);
    if (at !== CONNECT.id) rows.push(`from ${from.name}: ${at ?? 'no section'} on the screen, not Connect`);
    else if (u.n > noise.n + MARGIN.connect) rows.push(`from ${from.name}: ${u.n} pixels of the top band unlike a fresh load (box ${u.box.join(',')})`);
    else seen.push(`from ${from.name} ${u.n}`);
  }
  if (await webglError(page)) rows.push('the site\'s WebGL loading error on the screen (this run does not count)');
  expect(rows, measured(rows.length ? `${rows.join('; ')} (a second fresh load: ${noise.n})` : `pixels of the top band unlike a fresh load: ${seen.join(', ')} (a second fresh load: ${noise.n})`, `at most ${MARGIN.connect} pixels of the top ${BAND} px more unlike a fresh load of /connect than a second fresh load is`)).toEqual([]);
});

test('[MOT] laptop, reduced motion: after first screen, CONNECT, MISSION the first screen has no stain: as a fresh load of /', {
  tag: '@guard',
  annotation: [...finding(`${CHECK_C}: the visit first screen, CONNECT, MISSION left three stains on the first screen (a pink smear at the top right, a cyan mark at the top left, a blue blot over the mark above the tagline), 3 of 3 runs (the UAT build merge/w1-b3 62f9fde and the build before)`), ...plan('MOT-02')],
}, async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'the desktop deck');
  test.setTimeout(300_000);
  const ref = await fresh(page, MISSION, BAND);
  const noise = await unlike(page, await fresh(page, MISSION, BAND), ref);
  const rows = [];
  const atConnect = await jump(page, CONNECT);
  if (atConnect !== CONNECT.id) rows.push(`CONNECT left ${atConnect ?? 'no section'} on the screen`);
  const at = await jump(page, MISSION);
  const u = await unlike(page, await picture(page, BAND), ref);
  if (at !== MISSION.id) rows.push(`MISSION left ${at ?? 'no section'} on the screen`);
  else if (u.n > noise.n + MARGIN.first) rows.push(`${u.n} pixels of the first screen's top band unlike a fresh load of / (box ${u.box.join(',')})`);
  if (await webglError(page)) rows.push('the site\'s WebGL loading error on the screen (this run does not count)');
  expect(rows, measured(rows.length ? `${rows.join('; ')} (a second fresh load: ${noise.n})` : `${u.n} pixels of the top band unlike a fresh load (a second fresh load: ${noise.n})`, `at most ${MARGIN.first} pixels of the top ${BAND} px more unlike a fresh load of / than a second fresh load is`)).toEqual([]);
});
