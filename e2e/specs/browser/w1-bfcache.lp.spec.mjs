// A section left by a full page load and come back to by Back stands on that section (round n, 2026-11-18). Re-check C
// of the lead's no047 (item 5, finding 5; its 22-probe-bfcache script) on the UAT build merge/w1-b3 62f9fde: a
// visitor's Chrome keeps the back-forward cache on (Playwright switches it off), so a deck page that is left by a full
// page load (an address typed, a bookmark) and come back to with Back is restored from that cache, not loaded again. On
// the laptop the page then came back at the section's address and the deck ran up to the first screen with the
// address / (6 of 6: /portfolio, /insights, /spectrum, /presence, /digitaltwin and /connect, all restored from the
// cache; the same on the build before). On the phone the deck comes back on the section that was left (6 of 6). The
// fix is the motion worker's (roadmap/w1-jump). The laptop guard waited for it until the candidate merge/w1-b3 aa44969
// held it, and passes there (the lead's waiting run of 2026-11-18), so it is in the gate.
// Here, the checker's steps, in a Chrome of the test's own with the cache on (the project's launch options, without
// Playwright's --disable-back-forward-cache), each section in a fresh context: its address opened and at rest, /news
// loaded by its address, 2.5 s, Back. The page must have come out of the cache (a pageshow with persisted true), or the
// guard has read nothing and fails; 4 and 8 s after Back the address and the section on the screen are the section's,
// and the window about as bright as it was at rest before leaving. The phone was right throughout, and its guard holds
// it so.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection } from '../../lib/experience.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { SECTIONS, SITE } from '../../lib/site.mjs';

const CHECK_C = 're-check C of 2026-11-17 (the lead\'s no047, item 5, its 22-probe-bfcache script)';
const LEFT = SECTIONS.filter((s) => s.href !== '/');
/** How far the window's mean brightness (0 to 255) may be from the section at rest before leaving (the checker's 20). */
const LUM_BY = 20;

/** In the page from its start: every pageshow, and whether the document came out of the back-forward cache. */
const SHOWS = () => { if (window.__shows) return; window.__shows = []; window.addEventListener('pageshow', (e) => { window.__shows.push({ persisted: e.persisted, path: location.pathname }); }); };

/** The window's mean brightness from a screenshot, decoded in the page. */
async function meanLum(page) {
  const png = await page.screenshot({ type: 'png', animations: 'allow', scale: 'css' });
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, img.width, img.height).data; let s = 0; let n = 0;
    for (let i = 0; i < d.length; i += 16) { s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n += 1; }
    return Math.round(s / n);
  }, png.toString('base64'));
}
/** Where the deck stands: the address, the section on the screen (the desktop deck's section at the window's middle), the brightness. */
const standing = async (page, info) => ({ path: await page.evaluate(() => location.pathname), section: info.project.name === 'laptop' ? await activeSection(page) : null, lum: await meanLum(page) });

/** The steps for one deck; returns the rows (faults) and what was seen. */
async function leaveAndComeBack(playwright, info) {
  const use = info.project.use;
  const own = await playwright.chromium.launch({ ...(use.channel ? { channel: use.channel } : {}), headless: use.headless ?? true, ...(use.launchOptions ?? {}), ignoreDefaultArgs: ['--disable-back-forward-cache'] });
  const rows = []; const seen = [];
  try {
    for (const s of LEFT) {
      const g = await guardedContext(own, { ...use, __projectName: info.project.name }, info.workerIndex, `back-forward cache ${s.href}`);
      try {
        await g.context.addInitScript(SHOWS);
        const page = await g.context.newPage();
        await arriveAt(page, s.href);
        await page.waitForTimeout(1000);
        const rest = await standing(page, info);
        await page.goto(`${SITE}/news`, { waitUntil: 'load' });
        await page.waitForTimeout(2500);
        await page.goBack({ waitUntil: 'commit' }).catch(() => {});
        await page.waitForTimeout(4000);
        const at4 = await standing(page, info);
        await page.waitForTimeout(4000);
        const at8 = await standing(page, info);
        const shows = await page.evaluate(() => window.__shows ?? []);
        const cached = shows.some((x) => x.persisted);
        const wrong = (r) => r.path !== s.href || (info.project.name === 'laptop' && r.section !== s.id) || Math.abs(r.lum - rest.lum) > LUM_BY;
        const say = (r) => `the address ${r.path}${r.section !== null ? `, ${r.section ?? 'no section'} on the screen` : ''}, brightness ${r.lum} (${rest.lum} at rest)`;
        if (!cached) rows.push(`${s.name}: Back did not restore the page from the back-forward cache (it was loaded again), so the cache was not under test`);
        else if (wrong(at4) || wrong(at8)) rows.push(`${s.name}, restored from the cache: 4 s after Back ${say(at4)}; 8 s after ${say(at8)}`);
        else seen.push(`${s.name} restored from the cache and still there 8 s after Back`);
        if (await page.evaluate(() => document.body.innerText.includes('WebGL loading error'))) rows.push(`${s.name}: the site's WebGL loading error on the screen (this run does not count)`);
      } finally { await g.close(); }
    }
  } finally { await own.close(); }
  return { rows, seen };
}

test('[NAV] laptop, with the back-forward cache on: a section\'s address left by a full page load and come back to by Back stands on that section', {
  tag: '@guard',
  annotation: [
    ...finding(`${CHECK_C}: with the cache on, each section's address left by a full page load of /news and come back to by Back, restored from the cache, ran the laptop deck up to the first screen with the address / (6 of 6 on the UAT build merge/w1-b3 62f9fde and on the build before)`),
    ...plan('NAV-02'),
  ],
}, async ({ playwright }, info) => {
  test.skip(info.project.name !== 'laptop', 'the desktop deck');
  test.setTimeout(420_000);
  const { rows, seen } = await leaveAndComeBack(playwright, info);
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'restored from the cache, the address, the section on the screen and the brightness are the section\'s 4 and 8 s after Back')).toEqual([]);
});

test('[NAV] phone, with the back-forward cache on: a section\'s address left by a full page load and come back to by Back stands on that section', {
  tag: '@guard',
  annotation: [
    ...finding(`${CHECK_C}: on the phone the deck came back on the section that was left, 6 of 6 (the UAT build merge/w1-b3 62f9fde; 3 of 3 on the build before): held so while the laptop is fixed`),
    ...plan('NAV-02'),
  ],
}, async ({ playwright }, info) => {
  test.skip(info.project.name !== 'phone', 'the phone deck');
  test.setTimeout(420_000);
  const { rows, seen } = await leaveAndComeBack(playwright, info);
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'restored from the cache, the address and the brightness are the section\'s 4 and 8 s after Back')).toEqual([]);
});
