// On a touch tablet each Insights row arrow owns what is drawn of it (round m, 2026-11-17). An independent checker
// (check A of the lead's no045 pre-UAT check, new_on_staging_right_on_before A; its b06t-row-arrows script and the hit
// map beside it): the arrows are drawn at the original's 18 px and, on touch screens only, each has a 44 px touch area
// (tap-area under pointer: coarse). At 1180x820 the PODCAST row's right arrow and the 长生周报 row's left arrow sit 4 px
// apart, the areas overlap and the 长生周报 one lies on top: a tap on 180 of the PODCAST arrow's 324 px, its centre among
// them, goes to the other row (5 of 6 arrows work in each of 5 fresh sessions; the build before and the original 6 of
// 6). By the hit map the centre is also covered at 1024x768, 1080x810 and 1194x834, and at 1280x800 and 1366x1024 the
// right 35 % and 29 % of the arrow go to the other row; upright tablets are fine. The lead's rule: what is drawn as an
// arrow belongs to that arrow, all of it. Here, at the six landscape sizes with touch: for each of the
// six arrows, the browser's own hit test at the centre of its drawn glyph and at the four midpoints of its edges (1 px
// inside) must land on that arrow and on nothing else. The fix is the Insights and Spectrum worker's (roadmap/w1-sec-a
// 2ae2647); the guard waited for it until the UAT build merge/w1-b3 62f9fde held it, and passes there (the lead's run
// of 2026-11-17).
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';

// The six tablet windows on their side, where the laptop deck and its row arrows are drawn. The three upright sizes
// (744x1133, 820x1180, 1024x1366) left this guard with the owner's rule of 2026-11-18: upright, a tablet gets the phone
// deck, which has no row arrows.
const SIZES = ['1024x768', '1080x810', '1180x820', '1194x834', '1280x800', '1366x1024'];
const ROWS = ['NEWS & TALKS', 'PODCAST', '长生周报'];

/** For every row's two arrows: what the hit test finds at the centre and the edge midpoints of the drawn glyph. */
const HITS = () => {
  const swipers = [...document.querySelectorAll('#insights_page .swiper')];
  const owner = (el) => { const b = el?.closest('button'); if (!b) return el ? `${el.tagName.toLowerCase()}` : 'nothing'; for (let i = 0; i < swipers.length; i += 1) { const bs = [...swipers[i].parentElement.children].filter((c) => c !== swipers[i] && c.tagName === 'BUTTON'); const k = bs.indexOf(b); if (k >= 0) return `${i}:${k === 0 ? 'left' : 'right'}`; } return `button "${b.getAttribute('aria-label') || ''}"`; };
  const out = [];
  swipers.forEach((s, i) => {
    const bs = [...s.parentElement.children].filter((c) => c !== s && c.tagName === 'BUTTON');
    for (const [k, b] of [[0, bs[0]], [1, bs[bs.length - 1]]]) {
      if (!b) continue;
      const g = b.querySelector('svg') || b; const r = g.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) { out.push({ row: i, side: k === 0 ? 'left' : 'right', drawn: false }); continue; }
      const cx = r.left + r.width / 2; const cy = r.top + r.height / 2;
      const points = { centre: [cx, cy], left: [r.left + 1, cy], right: [r.right - 1, cy], top: [cx, r.top + 1], bottom: [cx, r.bottom - 1] };
      const hits = Object.fromEntries(Object.entries(points).map(([name, [x, y]]) => [name, owner(document.elementFromPoint(x, y))]));
      out.push({ row: i, side: k === 0 ? 'left' : 'right', drawn: true, glyph: [Math.round(r.width), Math.round(r.height)], hits });
    }
  });
  return { arrows: out, coarse: matchMedia('(pointer: coarse)').matches };
};

test('[RWD] touch tablets on their side (six sizes): each Insights row arrow owns its drawn glyph: the hit test at its centre and edge midpoints lands on it', {
  tag: '@guard',
  annotation: [
    ...finding('check A of 2026-11-17 (the lead\'s no045 pre-UAT check, new_on_staging_right_on_before A, its b06t-row-arrows script): at 1180x820 a tap at the centre of the PODCAST row\'s right arrow went to the 长生周报 row\'s left arrow (staging 3cf61db, every session; the build before and the original 6 of 6); the centre also covered at 1024x768, 1080x810, 1194x834, the arrow\'s right part at 1280x800 and 1366x1024'),
    ...plan('RWD-02', 'NAV-06'),
  ],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'tablet-side', 'the laptop deck on a touch tablet: the tablet on its side (the guard sets its own windows)');
  test.setTimeout(420_000);
  const rows = []; const seen = [];
  for (const size of SIZES) {
    const [width, height] = size.split('x').map(Number);
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name }, info.workerIndex, `insights arrows ${size}`);
    try {
      const page = await g.context.newPage();
      await arriveAt(page, '/insights');
      await page.waitForTimeout(1500);
      const r = await page.evaluate(HITS);
      const drawn = r.arrows.filter((a) => a.drawn);
      seen.push(`${size} ${drawn.length} arrows${r.coarse ? '' : ' (pointer not coarse)'}`);
      if (!r.coarse) rows.push(`${size}: the page does not see a coarse pointer, so the touch areas are not under test`);
      if (drawn.length < 6) rows.push(`${size}: ${drawn.length} of 6 arrows drawn`);
      for (const a of drawn) {
        const me = `${a.row}:${a.side}`;
        const lost = Object.entries(a.hits).filter(([, who]) => who !== me);
        if (lost.length) rows.push(`${size}: the ${a.side} arrow of ${ROWS[a.row] ?? `row ${a.row}`} (${a.glyph.join(' x ')} px drawn): ${lost.map(([pt, who]) => `its ${pt} goes to ${who.includes(':') ? `the ${who.split(':')[1]} arrow of ${ROWS[+who.split(':')[0]] ?? who}` : who}`).join(', ')}`);
      }
      if (await page.evaluate(() => document.body.innerText.includes('WebGL loading error'))) rows.push(`${size}: the site's WebGL loading error on the screen (this run does not count)`);
    } finally { await g.close(); }
  }
  expect(rows, measured(rows.join('; ') || `every arrow owns its centre and edges (${seen.join(', ')})`, 'at every size, the centre and the four edge midpoints of each arrow\'s drawn glyph hit that arrow')).toEqual([]);
});

// ---- An arrow's touch area never covers a card (round n, 2026-11-18) ----
// Re-check A of the lead's no047 (item 6 (1), on the UAT build merge/w1-b3 62f9fde): on touch screens 1280 px wide and
// more the arrows of the PODCAST and 长生周报 rows stand on the edge of their row, and an arrow's touch area takes the
// first 31 px of the neighbouring card over a height of 45 px (staging 3cf61db 18 px, the owner's build 30 px). By hand:
// a touch screen 1366 px wide, /insights, the PODCAST row's right arrow pressed once, then the row's first card tapped
// 20 px inside its left edge at the height of the arrow: the row goes back a page and the card does not open (the same
// on the owner's build; staging opened /podcast/55). The lead's rule: an arrow's touch area reaches only into space that
// is nobody's. Here, at 1280x800 and 1366x1024 with touch: the press, then the tap, and the address must become the
// card's own (/podcast/<id>). The fix is the Insights and Spectrum worker's (roadmap/w1-sec-a). It waited for that fix
// until the candidate merge/w1-b3 aa44969 held it, and passes there (the lead's waiting run of 2026-11-18), so it is in
// the gate.
/** The PODCAST row (the row whose cards link to /podcast/): its two arrows' drawn centres and its first card in view. */
const PODCAST_ROW = () => {
  const s = [...document.querySelectorAll('#insights_page .swiper')].find((x) => x.querySelector('a[href^="/podcast/"]'));
  if (!s) return null;
  const sr = s.getBoundingClientRect();
  const bs = [...s.parentElement.children].filter((c) => c !== s && c.tagName === 'BUTTON');
  const centre = (b) => { if (!b) return null; const g = (b.querySelector('svg') || b).getBoundingClientRect(); return g.width < 1 || g.height < 1 ? null : { x: g.left + g.width / 2, y: g.top + g.height / 2 }; };
  const cards = [...s.querySelectorAll('a[href^="/podcast/"]')].map((a) => { const r = a.getBoundingClientRect(); return { href: a.getAttribute('href'), left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })
    .filter((c) => c.right - c.left > 10 && c.left >= sr.left - 1 && c.left < sr.right - 1).sort((a, b) => a.left - b.left);
  return { left: centre(bs[0]), right: centre(bs[bs.length - 1]), first: cards[0] ?? null, coarse: matchMedia('(pointer: coarse)').matches };
};
/** What the browser's hit test finds at a point: an arrow, a card's link, or something else. */
const HIT_AT = ([x, y]) => { const e = document.elementFromPoint(x, y); const b = e?.closest('button'); const a = e?.closest('a'); return b ? `the button "${b.getAttribute('aria-label') || b.textContent.trim().slice(0, 20)}"` : a ? `the link ${a.getAttribute('href')}` : e ? e.tagName.toLowerCase() : 'nothing'; };

test('[RWD] wide touch screens (1280x800, 1366x1024): after one press on PODCAST\'s right arrow, a tap 20 px inside the row\'s first card at the arrow\'s height opens that card in one new tab (5d), not the arrow', {
  tag: '@guard',
  annotation: [
    ...finding('re-check A of 2026-11-17 (the lead\'s no047, item 6 (1)): at 1280x800 and 1366x1024 an Insights arrow\'s touch area takes the first 31 px of the neighbouring card; a tap on the first PODCAST card 20 to 26 px inside its edge, level with the arrow, paged the row back instead of opening the card on the UAT build merge/w1-b3 62f9fde and the owner\'s build, and opened /podcast/55 on staging 3cf61db'),
    ...plan('RWD-06', 'RWD-04'),
  ],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'tablet-side', 'the laptop deck on a touch tablet: the tablet on its side (the guard sets its own windows)');
  test.setTimeout(300_000);
  const rows = []; const seen = [];
  for (const size of ['1280x800', '1366x1024']) {
    const [width, height] = size.split('x').map(Number);
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name }, info.workerIndex, `insights card beside the arrow ${size}`);
    try {
      const page = await g.context.newPage();
      await arriveAt(page, '/insights');
      await page.waitForTimeout(1500);
      const r0 = await page.evaluate(PODCAST_ROW);
      if (!r0?.right) { rows.push(`${size}: no right arrow drawn on the PODCAST row`); continue; }
      if (!r0.coarse) { rows.push(`${size}: the page does not see a coarse pointer, so the touch areas are not under test`); continue; }
      await page.touchscreen.tap(r0.right.x, r0.right.y);
      await page.waitForTimeout(1500);
      const r1 = await page.evaluate(PODCAST_ROW);
      if (!r1?.first) { rows.push(`${size}: no PODCAST card in view after the press on the right arrow`); continue; }
      const y = (r1.left ?? r1.right).y;
      const x = r1.first.left + 20;
      const under = await page.evaluate(HIT_AT, [x, y]);
      // The card opens in a new tab and this page stays (the owner's 5d; the Spectrum and Insights worker's podtap.mjs,
      // 2026-11-20: <a href="/podcast/55" target="_blank">). Every tab the tap opens is counted, with its address.
      const tabs = []; const onTab = (p) => tabs.push(p); g.context.on('page', onTab);
      await page.touchscreen.tap(x, y);
      await expect.poll(() => tabs.length, { timeout: 4000 }).toBeGreaterThan(0).catch(() => {});
      await page.waitForTimeout(1000);
      g.context.off('page', onTab);
      const opened = [];
      for (const p of tabs) { await expect.poll(() => p.url(), { timeout: 10_000 }).not.toBe('about:blank').catch(() => {}); try { opened.push(new URL(p.url()).pathname); } catch { opened.push(p.url()); } await p.close().catch(() => {}); }
      const path = await page.evaluate(() => location.pathname);
      if (opened.length === 1 && opened[0] === r1.first.href && path === '/insights') { seen.push(`${size}: ${r1.first.href} opened in one new tab, this page stayed on /insights`); continue; }
      const r2 = path === '/insights' ? await page.evaluate(PODCAST_ROW) : null;
      rows.push(`${size}: the tap at ${Math.round(x)},${Math.round(y)} (on top there: ${under}) did not open ${r1.first.href} in one new tab: ${opened.length} new tab(s)${opened.length ? ` (${opened.join(', ')})` : ''}, this page's address ${path}${r2?.first ? `, the row's first card now ${r2.first.href}${r2.first.href !== r1.first.href ? ' (the row paged)' : ''}` : ''}`);
      if (await page.evaluate(() => document.body.innerText.includes('WebGL loading error'))) rows.push(`${size}: the site's WebGL loading error on the screen (this run does not count)`);
    } finally { await g.close(); }
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'the tap 20 px inside the first card, level with the arrow, opens that card in exactly one new tab and this page stays on /insights')).toEqual([]);
});
