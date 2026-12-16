// Two faults of the laptop deck that a worker is fixing on roadmap/w1-jump, as guards written before the fix (the lead,
// 2026-11-17): they are red on today's builds and turn green with it.
// (a) A header jump across sections leaves another section's look: from Connect, MISSION lands on a black first screen
//     (20 of 20, never on the original), and INSIGHTS on a black Insights; on every wave-1 build still served
//     (sweep-connect, far-jump/bisect-by-served-builds.log). For every
//     ordered pair of the seven sections: open the first by its address, press the second in the header, wait for the
//     deck to stop, and hold the destination to what a visitor who opened it by its address sees in the same run: the
//     section in view, and its ground, the share of near-black pixels in the window.
// (b) After the browser's Back from /news (or an episode page) to Insights the section builds itself a second time:
//     about one return in three paints the dark first screen and then Portfolio for a frame or more, and presses made
//     in the first second are lost (sweep-insights-news finding 2). Here: four returns, every frame for 3 s after Back
//     watched (which sections are painted, the address), and a press on VIEW ALL 0.3 s after one more Back must reach
//     /news.
// (a) also reads the slogan, as the jump worker's matrix does: after each jump the bottom-left slogan (.scroll-title)
// shown or hidden as when the destination is opened by its address, and on Connect the contact footer up as by its
// address; from Digital Twin, CONNECT is pressed ten more times. It was behind IDLIFE_JUMP_SLOGAN=1 at the jump
// worker's request while Connect's rest sat on the last pixel of its trigger (a read a fraction short brought the
// slogan back over the footer: Twin to CONNECT, 6 of 20 before 482b6a2 on roadmap/w1-jump); that commit is in the UAT
// build merge/w1-b3 62f9fde, where the lead's guard run passed with it, so it is the default since 2026-11-18.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, navItems, waitScrollIdle } from '../../lib/experience.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { runMemo } from '../../lib/runmemo.mjs';
import { SECTIONS } from '../../lib/site.mjs';

const SWEEPS = 'the independent sweeps of 2026-11-17 (check no041 of the lead)';
const only = (info) => test.skip(info.project.name !== 'laptop', 'the desktop deck at 1440x900');
// How much more of the window may be near-black after a jump than when the section is opened by its address.
const DARKER_BY = 0.2;
/** How many more times CONNECT is pressed from Digital Twin, for the slogan over Connect's footer (6 in 20 before). */
const TWIN_TO_CONNECT_MORE = 10;

/** The bottom-left slogan's opacity as drawn (its own and its ancestors', 0 when hidden) and the contact footer's offset. */
const LOOK = () => {
  const drawn = (el) => { let o = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden') return 0; o *= +s.opacity; } return o; };
  const slogans = [...document.querySelectorAll('.scroll-title')];
  const footer = document.querySelector('.page-footer-contact');
  return { slogan: slogans.length ? Math.round(Math.max(...slogans.map(drawn)) * 100) / 100 : null, footer: footer ? Math.round(parseFloat(getComputedStyle(footer).bottom)) : null };
};

/** The share of the window's pixels that are near-black (luminance under 24 of 255), from a screenshot. */
async function darkShare(page) {
  const png = await page.screenshot({ type: 'png', animations: 'allow' });
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, img.width, img.height).data; let dark = 0; let n = 0;
    for (let i = 0; i < d.length; i += 16) { n += 1; if (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2] < 24) dark += 1; }
    return Math.round((dark / n) * 1000) / 1000;
  }, png.toString('base64'));
}
/** A section opened by its address and at rest: its ground (and its look), once per run (shared by the seven tests). */
const groundOf = (page, info, s) => runMemo(`jump-ground|${info.project.name}|${s.href}|r${info.repeatEachIndex}|look`, async () => {
  await arriveAt(page, s.href); await waitScrollIdle(page); await page.waitForTimeout(2500);
  return { dark: await darkShare(page), look: await page.evaluate(LOOK) };
});
/** What differs in the slogan and the footer from the destination opened by its address, or null. */
function lookFault(to, got, ref) {
  const bad = [];
  if (got.slogan !== null && ref.slogan !== null && Math.abs(got.slogan - ref.slogan) > 0.5) bad.push(`the slogan at opacity ${got.slogan} (${ref.slogan} when opened by its address)`);
  if (to.id === 'connect_page' && got.footer !== null && ref.footer !== null && Math.abs(got.footer - ref.footer) > 2) bad.push(`the contact footer at bottom ${got.footer} px (${ref.footer} px by its address)`);
  return bad.length ? bad.join(' and ') : null;
}

for (const from of SECTIONS) {
  test(`[NAV] laptop: from ${from.name}, a header jump to each other section ends on that section's own look (in view, no darker than opened by its address)`, {
    tag: '@guard', annotation: [...finding(`${SWEEPS}, sweep-connect and far-jump: from Connect, MISSION in the header landed on a black first screen (20 of 20) and INSIGHTS on a black Insights, on every wave-1 build served (fix on roadmap/w1-jump)`), ...plan('NAV-02', 'MOT-09')],
  }, async ({ page }, info) => {
    only(info);
    test.setTimeout(from.id === 'twin_page' ? 900_000 : 420_000);
    const rows = []; const seen = [];
    // Each other section once; from Digital Twin CONNECT ten times more (the slogan's fault came 6 in 20).
    const twinMore = from.id === 'twin_page' ? Array(TWIN_TO_CONNECT_MORE).fill(SECTIONS.find((s) => s.id === 'connect_page')) : [];
    for (const to of [...SECTIONS.filter((s) => s !== from), ...twinMore]) {
      const ref = await groundOf(page, info, to);
      await arriveAt(page, from.href); await waitScrollIdle(page); await page.waitForTimeout(1500);
      await navItems(page).filter({ hasText: to.label }).first().click({ timeout: 10_000 });
      await expect.poll(() => activeSection(page), { timeout: 10_000 }).toBe(to.id).catch(() => {});
      await waitScrollIdle(page); await page.waitForTimeout(2500);
      const at = await activeSection(page);
      const dark = await darkShare(page);
      const look = await page.evaluate(LOOK);
      seen.push(`${to.name} ${Math.round(dark * 100)} % dark (by address ${Math.round(ref.dark * 100)} %), slogan ${look.slogan}`);
      if (at !== to.id) rows.push(`to ${to.name}: the section in view is ${at ?? 'none'}`);
      else if (dark - ref.dark > DARKER_BY) rows.push(`to ${to.name}: ${Math.round(dark * 100)} % of the window near-black, ${Math.round(ref.dark * 100)} % when opened by its address`);
      const off = at === to.id ? lookFault(to, look, ref.look) : null;
      if (off) rows.push(`to ${to.name}: ${off}`);
    }
    expect(rows, measured(rows.length ? rows.join('; ') : `every jump ended on its section's look (${seen.join(', ')})`, `the section in view, at most ${DARKER_BY * 100} points darker than opened by its address; the slogan and the contact footer as by its address`)).toEqual([]);
  });
}

/** In the page from its start: every frame, the sections painted in the window and the address, kept while __watch is on. */
const FRAME_WATCH = () => {
  window.__frames = []; window.__watch = false;
  const ids = ['vision_page', 'portfolio_page', 'insights_page', 'spectrum_page', 'engagement_page', 'twin_page', 'connect_page'];
  const painted = (e) => { const r = e.getBoundingClientRect(); if (r.bottom <= 0 || r.top >= innerHeight || r.width < 2) return false; let o = 1; for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return false; o *= +c.opacity; } return o > 0.5 && Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) > innerHeight * 0.25; };
  const step = () => {
    if (window.__watch && window.__frames.length < 2000) window.__frames.push({ t: Math.round(performance.now()), path: location.pathname, on: ids.filter((id) => { const e = document.getElementById(id); return e && painted(e); }) });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};

test('[NAV] laptop: back on Insights by Back from /news, the section is built once (no other section painted, the address kept) and a press 0.3 s after Back is taken', {
  tag: '@guard', annotation: [...finding(`${SWEEPS}, sweep-insights-news finding 2: after Back from /news or an episode page, about one return in three painted the first screen and then Portfolio for a frame or more, the address once read /portfolio, and 10 of 20 presses in the first 1.5 s were lost (fix on roadmap/w1-jump)`), ...plan('NAV-02', 'NAV-03')],
}, async ({ page }, info) => {
  only(info);
  test.setTimeout(300_000);
  await page.addInitScript(FRAME_WATCH);
  const rows = [];
  const viewAll = () => page.evaluate(() => { const a = [...document.querySelectorAll('a[href="/news"]')].find((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight; }); if (!a) return null; const r = a.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await arriveAt(page, '/insights'); await page.waitForTimeout(1500);
  for (let n = 1; n <= 4; n += 1) {
    const v = await viewAll();
    if (!v) { rows.push(`return ${n}: no VIEW ALL link to /news on Insights`); break; }
    await page.mouse.click(v.x, v.y);
    await expect.poll(() => page.evaluate(() => location.pathname), { timeout: 10_000 }).toBe('/news').catch(() => {});
    await page.waitForTimeout(1500);
    await page.evaluate(() => { window.__frames = []; window.__watch = true; });
    await page.goBack();
    await page.waitForTimeout(3000);
    // From the first frame on /insights: the frames before it are /news still waiting for Back to take effect.
    const all = await page.evaluate(() => { window.__watch = false; return window.__frames; });
    const firstHome = all.findIndex((f) => f.path === '/insights');
    const frames = firstHome < 0 ? all : all.slice(firstHome);
    const t0 = frames[0]?.t ?? 0;
    const other = frames.filter((f) => f.on.some((id) => id !== 'insights_page'));
    const away = frames.filter((f) => f.path !== '/insights');
    if (other.length) rows.push(`return ${n}: ${other.length} frames painted ${[...new Set(other.flatMap((f) => f.on.filter((id) => id !== 'insights_page')))].join(', ')}, from ${other[0].t - t0} ms after Back`);
    if (away.length) rows.push(`return ${n}: the address read ${[...new Set(away.map((f) => f.path))].join(', ')} for ${away.length} frames`);
    if (!frames.length) rows.push(`return ${n}: no frame watched after Back (the page reloaded?)`);
    await page.waitForTimeout(1000);
  }
  // A press 0.3 s after Back.
  const v = await viewAll();
  if (v) {
    await page.mouse.click(v.x, v.y);
    await expect.poll(() => page.evaluate(() => location.pathname), { timeout: 10_000 }).toBe('/news').catch(() => {});
    await page.waitForTimeout(1500);
    await page.goBack();
    await page.waitForTimeout(300);
    const again = await viewAll();
    if (!again) rows.push('0.3 s after Back: VIEW ALL not on screen');
    else {
      await page.mouse.click(again.x, again.y);
      const reached = await expect.poll(() => page.evaluate(() => location.pathname), { timeout: 5000 }).toBe('/news').then(() => true, () => false);
      if (!reached) rows.push(`a press on VIEW ALL 0.3 s after Back was not taken (the address ${await page.evaluate(() => location.pathname)})`);
    }
  }
  expect(rows, measured(rows.join('; ') || 'four returns built Insights once (no other section painted, the address kept); a press 0.3 s after Back taken', 'no other section painted and the address /insights in any frame for 3 s after Back; a press at 0.3 s reaches /news')).toEqual([]);
});

