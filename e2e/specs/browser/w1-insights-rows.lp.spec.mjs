// The Insights rows and the keyboard, as fixed on 2026-11-17 (staging 3cf61db: roadmap/w1-sec-a 8f14395). The fault
// (the independent sweep of Insights, sweep-insights-news, finding 1;
// present on the build the owner had then, e87912a): the cards had become real links, so a Tab or Shift+Tab reached a
// card on another page of a row and the browser scrolled the row's clipped box sideways to it behind the carousel's
// back: on the laptop the NEWS & TALKS box scrolled 6523 px while the carousel still counted page 2 of 9, cards cut to
// 42 % of their width, an empty half, and arrows that could not repair it; in a plain Tab walk the rows were shifted at
// 143 of 167 stops. The fix: only the cards of the page in view are keyboard stops, the arrows change the page, and the
// row's box is pinned at no scroll (the carousel moves its pages by transform, so any scroll of the box is a stray).
// The row is read from the carousel the site uses (its element carries its own state: page, pages, translate); the
// steps are the checker's and the worker's (the Spectrum worker's rowkeys.mjs).
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';

const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);

/** One row of /insights: its page, sideways scroll, cards cut by its box, arrows and where the focus is. */
const ROW = (r) => {
  const sw = document.querySelectorAll('#insights_page .swiper')[r];
  if (!sw?.swiper) return null;
  const s = sw.swiper; const box = sw.getBoundingClientRect();
  const cards = [...sw.querySelectorAll('.swiper-slide')].map((sl) => { const cr = sl.getBoundingClientRect(); const vis = Math.max(0, Math.min(cr.right, box.right) - Math.max(cr.left, box.left)); return Math.round((vis * 100) / Math.max(1, cr.width)); }).filter((v) => v > 0);
  let stray = 0; for (let q = sw; q && q.id !== 'insights_page'; q = q.parentElement) stray = Math.max(stray, Math.round(q.scrollLeft));
  const btns = [...sw.parentElement.querySelectorAll(':scope > button, :scope > div > button')].filter((b) => !sw.contains(b));
  // The row's name: the last row heading before it in the document (NEWS & TALKS, PODCAST, 长生周报).
  const heads = [...document.querySelectorAll('#insights_page h2, #insights_page h3, #insights_page h4, #insights_page p, #insights_page span')].filter((h) => !h.children.length && /^(news\s*&\s*talks|podcast|长生周报|longevity weekly)/i.test(h.textContent.trim()) && (h.compareDocumentPosition(sw) & Node.DOCUMENT_POSITION_FOLLOWING));
  const heading = (heads.at(-1)?.textContent ?? `row ${r + 1}`).replace(/\s+/g, ' ').trim().slice(0, 20);
  return {
    heading, page: s.snapIndex + 1, pages: s.snapGrid.length, stray,
    translateOk: Math.abs(s.translate + s.snapGrid[s.snapIndex]) < 2,
    cut: cards.filter((v) => v < 98).length,
    arrowsOk: (btns[0] ? btns[0].disabled === s.isBeginning : true) && (btns.at(-1) ? btns.at(-1).disabled === s.isEnd : true),
    arrows: btns.map((b) => { const x = b.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2, w: x.width }; }),
  };
};
const intact = (st) => st && st.stray === 0 && st.translateOk && st.cut === 0 && st.arrowsOk;
const fmt = (st) => (st ? `${st.heading}: page ${st.page} of ${st.pages}, box scrolled ${st.stray} px, ${st.cut} cards cut${st.translateOk ? '' : ', the carousel off its page'}${st.arrowsOk ? '' : ', arrows out of step'}` : 'no row');

test('[NAV] Insights rows: after arrows, Tab and Shift+Tab, each row shows whole cards of one page, its box never scrolled sideways, its arrows in step', {
  tag: '@guard', annotation: [...finding('the independent sweep of Insights, 2026-11-17 (sweep-insights-news) finding 1: right arrow, then Shift+Tab: the NEWS & TALKS box scrolled 6523 px, two cards cut to 42 %, arrows unable to repair it (e87912a)'), ...plan('NAV-05', 'NAV-12')],
}, async ({ page }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(300_000);
  const touch = info.project.name === 'phone';
  await arriveAt(page, '/insights');
  await page.waitForTimeout(2000);
  const n = await page.evaluate(() => document.querySelectorAll('#insights_page .swiper').length);
  expect(n, 'the Insights rows (carousels) on the page').toBeGreaterThan(0);
  const broken = [];
  const check = async (step) => {
    for (let r = 0; r < n; r += 1) { const st = await page.evaluate(ROW, r); if (!intact(st)) broken.push(`after ${step}: ${fmt(st)}`); }
  };
  const press = (x, y) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  await check('arriving');
  // The checker's steps, row by row: the right arrow once, Shift+Tab, three more, six Tabs, then both arrows.
  for (let r = 0; r < n; r += 1) {
    const st = await page.evaluate(ROW, r);
    if (!st || st.arrows.length < 2 || !st.arrows[1].w) continue; // a row without drawn arrows has one page
    await press(st.arrows[1].x, st.arrows[1].y); await page.waitForTimeout(800); await check(`${st.heading}: the right arrow`);
    await page.keyboard.press('Shift+Tab'); await page.waitForTimeout(600); await check(`${st.heading}: the right arrow, Shift+Tab`);
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('Shift+Tab');
    await page.waitForTimeout(600); await check(`${st.heading}: four Shift+Tab`);
    for (let i = 0; i < 6; i += 1) await page.keyboard.press('Tab');
    await page.waitForTimeout(600); await check(`${st.heading}: six Tabs`);
    const again = await page.evaluate(ROW, r);
    await press(again.arrows[0].x, again.arrows[0].y); await page.waitForTimeout(800); await check(`${st.heading}: the left arrow`);
    await press(again.arrows[1].x, again.arrows[1].y); await page.waitForTimeout(800); await check(`${st.heading}: the right arrow again`);
  }
  // A plain Tab walk: every stop until the focus leaves the section (at most 120).
  await page.evaluate(() => { const a = document.querySelector('#insights_page a[href], #insights_page button'); a?.focus(); });
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press('Tab');
    if (i % 5 === 4) { await page.waitForTimeout(300); await check(`${i + 1} Tabs from the section's first control`); }
    if (!(await page.evaluate(() => Boolean(document.activeElement?.closest('#insights_page'))))) break;
  }
  const first = [...new Set(broken)];
  expect(first, measured(first.length ? `${first.length} broken readings, the first: ${first.slice(0, 3).join(' | ')}` : `${n} rows intact at every reading`, 'every row: box at 0 px sideways, no card cut, the carousel on its page, arrows in step')).toEqual([]);
});
