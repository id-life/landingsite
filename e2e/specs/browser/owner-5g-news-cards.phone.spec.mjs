// The owner's answer 5g (2026-11-18): "5g. Keep 6" (NEWS & TALKS on the phone shows 6 cards a page, as on his site).
// Measured on his site (4540, 6a90671) the same day: on Insights at 390x844 the NEWS & TALKS row is a Swiper whose page on
// screen holds 6 cards (6 images, each with its title), 11 pages in all. A card is a child of the page's own box (the
// slide, through any single-child wrappers) that holds an image.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';

const WAITING = { type: 'waited', description: 'the put-back of 5g (6 NEWS & TALKS cards a page on the phone), not on the preview yet' };

/** The NEWS & TALKS row: the cards of each page on screen, the page count. */
const ROW = () => {
  const swipers = [...document.querySelectorAll('#insights_page .swiper')];
  const row = swipers.find((s) => { let q = s; for (let i = 0; i < 4 && q; i += 1) { q = q.parentElement; if (q && /NEWS\s*&\s*TALKS/i.test(q.querySelector('h2, h3, p')?.textContent || '')) return true; } return false; });
  if (!row) return null;
  const sr = row.getBoundingClientRect();
  const deep = (e, d = 0) => (e.children.length === 1 && d < 4 ? deep(e.children[0], d + 1) : e);
  const pages = [...row.querySelectorAll('.swiper-slide')];
  const onScreen = pages.filter((sl) => { const r = sl.getBoundingClientRect(); return r.right > sr.left + 4 && r.left < sr.right - 4 && r.width > 0; });
  return { pages: pages.length, cards: onScreen.map((sl) => [...deep(sl).children].filter((c) => c.querySelector('img')).length) };
};

test('[CON] phone: the NEWS & TALKS row shows 6 cards a page, as on his site (owner 5g)', {
  tag: ['@guard'], annotation: [WAITING, ...finding('the owner, 2026-11-18, answer 5g: "5g. Keep 6" (waves/owner-qa.md, top section)', 'measured on his site at 390x844: one page on screen, 6 cards, 11 pages'), ...plan('VIS-08')],
}, async ({ page }) => {
  test.setTimeout(90_000);
  await arriveAt(page, '/insights'); await page.waitForTimeout(2000);
  const row = await page.evaluate(ROW);
  expect(row, 'the NEWS & TALKS row on Insights').not.toBeNull();
  const ok = row.cards.length === 1 && row.cards[0] === 6;
  expect(ok, measured(`${row.cards.length} page(s) on screen holding ${row.cards.join(', ')} card(s); ${row.pages} pages`, 'one page on screen holding 6 cards')).toBe(true);
});
