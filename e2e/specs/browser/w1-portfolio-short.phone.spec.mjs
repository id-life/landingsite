// Portfolio on short windows, as fixed on 2026-11-16/17 (staging 3cf61db: roadmap/w1-tree 2ccc0a8 and 54a86b7, "one
// row per page"), as a guard. On the build the owner had then (e87912a), in a short touch window (a phone held sideways,
// a small tablet split) the phone deck's Portfolio pages printed tiles over each other and ran names, logos and
// one-line descriptions out of their column and out of the window; the original overprints too (a defect, fixed
// properly by the owner's rule). The layout worker's check (the layout worker's pf-pages.mjs) walks
// every inner page at 844x390, 720x450, 932x430 and 667x375; this guard does the same: on every page, each tile's
// name, logo and description lies inside the window and inside the tile's own column, no part of one tile lies over a
// part of another, and no description is cut sideways inside its box (a description held to its lines by design is
// not a fault; the layout worker's check reads the width only).
// A second guard reads the height (the lead, 2026-11-17): no line of a description is cut through, top or bottom, by
// its box. Whole lines held back by the line clamp are not a fault: at 667x375, page 3, Longevity.Technology's
// description runs to four lines in a box of three and ends in the clamp's ellipsis (staging 3cf61db, merge/w1-next
// d537cfc; the original clamps to two lines there), by design. Nothing served cuts a line, so the guard is shown to go
// red by IDLIFE_PORTFOLIO_CUT_DESC=1, which holds every description box to a line and a half for the run (never set in
// a normal run; the message says when it is).
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';

const WINDOWS = ['844x390', '720x450', '932x430', '667x375'];
/** The check that the height guard can go red: every description box held to a line and a half of its 16 px lines. */
const CUT_DESC = process.env.IDLIFE_PORTFOLIO_CUT_DESC === '1';

/** The Portfolio page on screen: what of each tile lies outside the window or its column, overlaps, or is cut. */
const PAGE_FAULTS = () => {
  const W = innerWidth; const H = innerHeight; const bad = [];
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const pages = [...document.querySelectorAll('.page2-fund > div.absolute')].filter((d) => +getComputedStyle(d).opacity > 0.5 && d.getBoundingClientRect().top >= 0 && d.getBoundingClientRect().top < H);
  const pg = pages.find((d) => d.querySelector('.fund-title'));
  if (!pg) return { tiles: 0, names: [], bad: ['no Portfolio page with tiles on screen'] };
  const tiles = [...pg.children];
  const names = [];
  const boxes = tiles.map((t) => {
    const col = t.getBoundingClientRect();
    const name = (t.querySelector('.fund-title')?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 18);
    names.push(name);
    const parts = [...t.querySelectorAll('.fund-title span, .fund-desc, img, svg')].filter((e) => e.getBoundingClientRect().width > 0 && +getComputedStyle(e).opacity > 0.05 && !hidden(e));
    for (const e of parts) {
      const r = e.getBoundingClientRect(); const what = `${name || 'a tile'}'s ${e.matches('.fund-desc') ? 'description' : e.matches('img, svg') ? 'logo' : 'name'}`;
      if (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1) bad.push(`${what} outside the window (${Math.round(r.left)} to ${Math.round(r.right)} x ${Math.round(r.top)} to ${Math.round(r.bottom)})`);
      if (r.left < col.left - 2 || r.right > col.right + 2) bad.push(`${what} outside its column (${Math.round(r.left)} to ${Math.round(r.right)}, the column ${Math.round(col.left)} to ${Math.round(col.right)})`);
      if (e.matches('.fund-desc') && e.scrollWidth > e.clientWidth + 1) bad.push(`${what} cut sideways inside its box`);
    }
    return { name, rects: parts.map((e) => e.getBoundingClientRect()) };
  });
  for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) {
    const hit = boxes[i].rects.some((a) => boxes[j].rects.some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2));
    if (hit) bad.push(`${boxes[i].name || `tile ${i + 1}`} over ${boxes[j].name || `tile ${j + 1}`}`);
  }
  return { tiles: tiles.length, names, bad: [...new Set(bad)] };
};
/**
 * The descriptions of the Portfolio page on screen whose lines their own box cuts through: a line (a client rect of its
 * text) partly inside the box, more than 2 px of its height outside it at the top or the bottom. A line wholly outside
 * (held back by a line clamp) or wholly inside is not cut.
 */
const DESC_CUT = () => {
  const H = innerHeight; const bad = [];
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const pages = [...document.querySelectorAll('.page2-fund > div.absolute')].filter((d) => +getComputedStyle(d).opacity > 0.5 && d.getBoundingClientRect().top >= 0 && d.getBoundingClientRect().top < H);
  const pg = pages.find((d) => d.querySelector('.fund-title'));
  if (!pg) return { descs: 0, bad: ['no Portfolio page with tiles on screen'] };
  const descs = [...pg.querySelectorAll('.fund-desc')].filter((e) => e.getBoundingClientRect().width > 0 && +getComputedStyle(e).opacity > 0.05 && !hidden(e));
  for (const e of descs) {
    const name = (e.closest('.page2-fund > div.absolute > *')?.querySelector('.fund-title')?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 18) || 'a tile';
    const box = e.getBoundingClientRect();
    const range = document.createRange(); range.selectNodeContents(e);
    for (const l of [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1)) {
      const inside = Math.min(l.bottom, box.bottom) - Math.max(l.top, box.top);
      if (inside > 0.5 && inside < l.height - 2) {
        const where = [l.top < box.top - 2 ? `${Math.round(box.top - l.top)} px at the top` : '', l.bottom > box.bottom + 2 ? `${Math.round(l.bottom - box.bottom)} px at the bottom` : ''].filter(Boolean).join(' and ');
        bad.push(`${name}'s description: a line of ${Math.round(l.height)} px cut ${where} by its box of ${Math.round(box.height)} px`);
      }
    }
  }
  return { descs: descs.length, bad: [...new Set(bad)] };
};
/** The phone deck's next-page arrow while it stays in Portfolio, or null. */
const NEXT_PAGE = () => {
  const b = [...document.querySelectorAll('button[aria-label]')].find((e) => /^next page/i.test(e.getAttribute('aria-label')) && e.getBoundingClientRect().width > 0);
  if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/** Every Portfolio page at the four short windows, read by `read` (a page function returning { bad, ...counts }). */
async function walk(browser, info, read, count, { cut = false } = {}) {
  const rows = []; const seen = [];
  for (const size of WINDOWS) {
    const [width, height] = size.split('x').map(Number);
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name }, info.workerIndex, `portfolio ${size}`);
    try {
      const page = await g.context.newPage();
      await arriveAt(page, '/portfolio');
      // After hydration: a style added to the head before it does not survive React's own head.
      if (cut) await page.addStyleTag({ content: '.fund-desc { min-height: 0 !important; max-height: 24px !important; }' });
      await page.waitForTimeout(1500);
      for (let p = 1; p <= 4; p += 1) {
        const r = await page.evaluate(read);
        seen.push(`${size} page ${p}: ${count(r)}`);
        for (const b of r.bad) rows.push(`${size} page ${p}: ${b}`);
        const next = await page.evaluate(NEXT_PAGE);
        if (!next) break;
        await page.touchscreen.tap(next.x, next.y);
        await page.waitForTimeout(1500);
        if ((await page.evaluate(() => location.pathname)) !== '/portfolio') break;
      }
    } finally { await g.close(); }
  }
  return { rows, seen };
}

test('[RWD] Portfolio in short touch windows (844x390, 720x450, 932x430, 667x375): on every page each tile\'s name, logo and description lies inside the window and its column, nothing over anything', {
  tag: '@guard', annotation: [...finding('w1-tree 2ccc0a8 and 54a86b7 (Portfolio on short windows, one row per page): on e87912a the tiles of a page printed over each other and ran out of their columns and the window in a short touch window; the original overprints too'), ...plan('RWD-02', 'RWD-01')],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone', 'the phone deck with a touch screen, at four short windows');
  test.setTimeout(420_000);
  const { rows, seen } = await walk(browser, info, PAGE_FAULTS, (r) => `${r.tiles} tiles`);
  expect(rows, measured(rows.length ? `${rows.length} faults, the first: ${rows.slice(0, 6).join('; ')}` : `no fault (${seen.join(', ')})`, 'every tile inside the window and its column, none over another, no description cut')).toEqual([]);
});

test('[RWD] Portfolio in short touch windows (844x390, 720x450, 932x430, 667x375): no line of a description is cut through, top or bottom, by its box', {
  tag: '@guard',
  annotation: [...finding('the lead, 2026-11-17: the height of the Portfolio descriptions in short windows; at 667x375 the four-line description of Longevity.Technology is held to three lines by its clamp, by design (round j measured that as taller than its box)'), ...plan('RWD-02', 'RWD-01')],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone', 'the phone deck with a touch screen, at four short windows');
  test.setTimeout(420_000);
  if (CUT_DESC) console.log('[idlife] Portfolio: every description box held to 24 px for this run (IDLIFE_PORTFOLIO_CUT_DESC)');
  const { rows, seen } = await walk(browser, info, DESC_CUT, (r) => `${r.descs} descriptions`, { cut: CUT_DESC });
  const switched = CUT_DESC ? ' [IDLIFE_PORTFOLIO_CUT_DESC: every description box held to 24 px for this run]' : '';
  expect(rows, measured(`${rows.length ? `${rows.length} cut, the first: ${rows.slice(0, 6).join('; ')}` : `no line cut (${seen.join(', ')})`}${switched}`, 'every line of every description wholly inside its box, or wholly held back')).toEqual([]);
});
