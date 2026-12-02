// The phone's way to the news list, as guards (the owner's decision of 2026-11-17, recorded in
// lib/owner-decisions.mjs: phone-news-list). His words: "Only the news list cannot be reached on the phone, on your
// site and on ours. -> how to fix this properly. this should be fixed".
// On the original's phone the Insights screen centres three rows (news, podcast, weekly) in a column that is too short
// for them, so the top of the column, the NEWS & TALKS heading with its VIEW ALL, sits above the column's top edge under
// the header, where it cannot be scrolled to, and its VIEW ALL is no link. Each guard here is therefore red on the
// original (the reference server) by design.
// - [NAV] at 390x844, 375x667 and 430x932 the heading and a VIEW ALL link to /news are on screen, below the header's
//   bottom edge, inside the window, and a tap at the link's centre hits the link;
// - [NAV] tapping it opens the news list in the same window, and Back returns to the Insights screen;
// - [RWD] at all three the rows have his card counts (5g), nothing of the column is cut above, and every heading and card
//   can be scrolled wholly into view, never under the header or a bottom control.
// The header, the heading, the link and the column are measured from the page; no height is written here.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { waitExperienceReady } from '../../lib/experience.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { cite, decision } from '../../lib/owner-decisions.mjs';
import { ORIGINAL, ORIGINAL_IS_LOCAL } from '../../lib/site.mjs';

const NEWS = decision('phone-news-list');
const C = NEWS.contract;
const WHY = finding(cite(NEWS));

/**
 * In the page: the news row's heading and its VIEW ALL on the phone's Insights screen, and the column they sit in.
 * - header: the bottom edge of the fixed bar at the top (#mobile-nav on both builds);
 * - heading: the heading that reads `c.heading` (a copy kept 1 px wide for screen readers is not it): where its text is
 *   painted (the line boxes of the text, not the element's box, whose half-leading is empty), whether it is shown, and
 *   whether a point at the middle of its text is the heading (not covered, not clipped away);
 * - link: the control that reads `c.link` in the heading's row (the nearest one by height on the screen, at most one
 *   line away): its tag, where it leads when it is a link, its box, and what a tap at its centre hits;
 * - column: the scrolling box that holds the rows (the nearest ancestor of the heading that scrolls up and down), with
 *   its content's height against its own; rows: which of the row headings `c.rows` are painted inside its box.
 */
const NEWS_ROW = (c) => {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const same = (a, b) => norm(a).toLowerCase() === norm(b).toLowerCase();
  const vw = innerWidth; const vh = innerHeight;
  const r1 = (n) => Math.round(n * 10) / 10;
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const opacity = (el) => { if (hidden(el)) return 0; let o = 1; for (let q = el; q; q = q.parentElement) { const s = getComputedStyle(q); if (s.display === 'none' || s.visibility === 'hidden') return 0; o *= +s.opacity; } return o; };
  const hitAt = (el, x, y) => { if (x < 0 || y < 0 || x >= vw || y >= vh) return 'a point outside the window'; const h = document.elementFromPoint(x, y); if (!h) return 'nothing'; if (h === el || el.contains(h)) return 'itself'; return `${h.tagName.toLowerCase()}${h.id ? `#${h.id}` : ''}${h.closest('#mobile-nav, #nav, [role="banner"]') ? ' in the header' : ''}`; };
  const bar = document.querySelector('#mobile-nav') ?? document.querySelector('[role="banner"], header');
  const head = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].find((h) => same(h.textContent, c.heading) && h.getBoundingClientRect().width > 10 && !hidden(h)) ?? null;
  let heading = null; let link = null; let column = null;
  if (head) {
    const rg = document.createRange(); rg.selectNodeContents(head);
    const ls = [...rg.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
    const b = ls.length ? { top: Math.min(...ls.map((r) => r.top)), bottom: Math.max(...ls.map((r) => r.bottom)), left: Math.min(...ls.map((r) => r.left)), right: Math.max(...ls.map((r) => r.right)) } : head.getBoundingClientRect();
    heading = { top: r1(b.top), bottom: r1(b.bottom), left: r1(b.left), right: r1(b.right), shown: opacity(head) > 0.05, hit: hitAt(head, (b.left + b.right) / 2, (b.top + b.bottom) / 2) };
    const mid = (b.top + b.bottom) / 2;
    const el = [...document.querySelectorAll('body *')].filter((e) => same(e.textContent, c.link) && ![...e.children].some((k) => same(k.textContent, c.link)) && e.getBoundingClientRect().width > 4 && !hidden(e))
      .map((e) => { const q = e.getBoundingClientRect(); return { e, d: Math.abs((q.top + q.bottom) / 2 - mid) }; }).sort((x, y) => x.d - y.d)[0];
    if (el && el.d <= Math.max(24, b.bottom - b.top)) {
      const a = el.e.closest('a[href]'); const target = a ?? el.e; const q = target.getBoundingClientRect();
      let path = null; if (a) { try { const u = new URL(a.getAttribute('href'), location.href); path = u.origin === location.origin ? u.pathname : u.href; } catch { path = a.getAttribute('href'); } }
      link = { tag: target.tagName.toLowerCase(), path, newWindow: a?.target === '_blank', top: r1(q.top), bottom: r1(q.bottom), left: r1(q.left), right: r1(q.right), shown: opacity(target) > 0.05, hit: hitAt(target, (q.left + q.right) / 2, (q.top + q.bottom) / 2), x: r1((q.left + q.right) / 2), y: r1((q.top + q.bottom) / 2) };
    }
    for (let q = head.parentElement; q && q !== document.body; q = q.parentElement) { if (/(auto|scroll)/.test(getComputedStyle(q).overflowY)) { const k = q.getBoundingClientRect(); column = { top: r1(k.top), bottom: r1(k.bottom), clientHeight: q.clientHeight, scrollHeight: q.scrollHeight, scrollTop: Math.round(q.scrollTop), rows: (c.rows ?? []).filter((name) => [...q.querySelectorAll('h1,h2,h3,h4')].some((h) => { const t = h.getBoundingClientRect(); return same(h.textContent, name) && t.width > 10 && opacity(h) > 0.05 && t.top >= k.top - 1 && t.bottom <= k.bottom + 1; })) }; break; } }
  }
  return { win: `${vw}x${vh}`, path: location.pathname, header: bar ? r1(bar.getBoundingClientRect().bottom) : null, heading, link, column };
};
const read = (page) => page.evaluate(NEWS_ROW, { heading: C.heading, link: C.link.text, rows: C.rows });

/** The Insights screen at rest: read until two readings half a second apart agree (the rows arrive with their cards). */
async function atRest(page) {
  let prev = await read(page);
  for (let i = 0; i < 20; i += 1) {
    await page.waitForTimeout(500);
    const cur = await read(page);
    if (JSON.stringify(cur) === JSON.stringify(prev)) return cur;
    prev = cur;
  }
  return prev;
}

/** One phone of the given size on the Insights screen, with the reading at rest handed to `fn`. */
async function onPhone(browser, info, size, name, fn) {
  const [width, height] = size.split('x').map(Number);
  const g = await guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name }, info.workerIndex, `${name} ${size}`);
  try {
    const page = await g.context.newPage();
    await arriveAt(page, C.route);
    return await fn(page, await atRest(page), g.context);
  } finally { await g.close(); }
}

/** What is wrong with the heading and the link of one reading; empty when a visitor can see and tap them. */
function faults(s) {
  const out = [];
  if (s.header === null) out.push('no header bar found');
  const inside = (b) => b.top >= 0 && b.left >= 0 && b.bottom <= Number(s.win.split('x')[1]) && b.right <= Number(s.win.split('x')[0]);
  if (!s.heading) out.push(`no heading reads "${C.heading}"`);
  else {
    if (!s.heading.shown) out.push('the heading is not painted');
    if (s.header !== null && s.heading.top < s.header - 0.5) out.push(`the heading's text starts at ${s.heading.top} px, above the header's bottom edge (${s.header} px)`);
    if (!inside(s.heading)) out.push('the heading is not wholly inside the window');
    if (s.heading.hit !== 'itself') out.push(`the middle of the heading is ${s.heading.hit}`);
  }
  if (!s.link) out.push(`no "${C.link.text}" beside the heading`);
  else {
    if (s.link.path !== C.link.href) out.push(`"${C.link.text}" is ${s.link.path === null ? `a <${s.link.tag}>, not a link` : `a link to ${s.link.path}`}`);
    if (s.link.newWindow) out.push(`"${C.link.text}" opens a new window`);
    if (!s.link.shown) out.push(`"${C.link.text}" is not painted`);
    if (s.header !== null && s.link.top < s.header - 0.5) out.push(`"${C.link.text}" starts at ${s.link.top} px, above the header's bottom edge (${s.header} px)`);
    if (!inside(s.link)) out.push(`"${C.link.text}" is not wholly inside the window`);
    if (s.link.hit !== 'itself') out.push(`a tap at its centre hits ${s.link.hit}`);
  }
  return out;
}
const where = (s) => `the header ends at ${s.header ?? '?'} px, "${C.heading}" is painted from ${s.heading ? `${s.heading.top} to ${s.heading.bottom}` : '?'} px, "${C.link.text}" (${s.link ? (s.link.path ? `a link to ${s.link.path}` : `a <${s.link.tag}>`) : 'not found'}) from ${s.link ? `${s.link.top} to ${s.link.bottom}` : '?'} px`;

test(`[NAV] phone Insights: NEWS & TALKS and its VIEW ALL link to /news are on screen below the header, and a tap reaches the link (${C.windows.join(', ')})`, { tag: '@guard', annotation: WHY }, async ({ browser }, info) => {
  test.setTimeout(240_000);
  const rows = [];
  for (const size of C.windows) rows.push(await onPhone(browser, info, size, 'phone news row', async (page, s) => ({ size, faults: faults(s), text: `${size}: ${where(s)}` })));
  const bad = rows.filter((r) => r.faults.length);
  expect(bad.map((r) => r.size), measured(bad.length ? bad.map((r) => `${r.text}: ${r.faults.join('; ')}`).join(' | ') : rows.map((r) => r.text).join(' | '), `at every size the heading and a "${C.link.text}" link to ${C.link.href} are painted below the header's bottom edge, inside the window, and a tap at the link's centre hits the link`)).toEqual([]);
});

test(`[NAV] phone Insights: a tap on the news row's VIEW ALL opens the news list, and Back returns to Insights (${C.windows.join(', ')})`, { tag: '@guard', annotation: WHY }, async ({ browser }, info) => {
  test.setTimeout(360_000);
  const rows = [];
  for (const size of C.windows) {
    rows.push(await onPhone(browser, info, size, 'phone news list', async (page, s, context) => {
      if (!s.link) return { size, ok: false, text: `${size}: no "${C.link.text}" beside "${C.heading}" to tap` };
      if (s.link.hit !== 'itself') return { size, ok: false, text: `${size}: a tap at the centre of "${C.link.text}" (${s.link.x}, ${s.link.y}) hits ${s.link.hit}` };
      const popup = context.waitForEvent('page', { timeout: 3000 }).catch(() => null);
      await page.touchscreen.tap(s.link.x, s.link.y);
      const opened = await popup;
      if (opened) { const to = opened.url(); await opened.close().catch(() => {}); return { size, ok: false, text: `${size}: the tap opened a new window (${to})` }; }
      const there = await expect.poll(() => page.evaluate(() => location.pathname), { timeout: 20_000 }).toBe(C.link.href).then(() => true, () => false);
      if (!there) return { size, ok: false, text: `${size}: after the tap the address is ${await page.evaluate(() => location.pathname)}, not ${C.link.href}` };
      await page.waitForLoadState('load').catch(() => {});
      await page.waitForTimeout(1000);
      await page.goBack({ waitUntil: 'commit' }).catch(() => {});
      // Back to the deck: its loader may run again; then the Insights screen must be the one on screen.
      await waitExperienceReady(page).catch(() => {});
      let back = await read(page);
      await expect.poll(async () => { back = await read(page); return back.path === C.route && Boolean(back.heading?.shown) && back.heading.hit === 'itself'; }, { timeout: 30_000 }).toBe(true).catch(() => {});
      const ok = back.path === C.route && Boolean(back.heading?.shown) && back.heading.hit === 'itself';
      return { size, ok, text: `${size}: the tap opened ${C.link.href}; Back gave ${back.path}${ok ? ' with the Insights rows on screen' : `, "${C.heading}" ${back.heading ? `at ${back.heading.top} px, its middle is ${back.heading.hit}` : 'not found'}`}` };
    }));
  }
  const bad = rows.filter((r) => !r.ok);
  expect(bad.map((r) => r.size), measured((bad.length ? bad : rows).map((r) => r.text).join(' | '), `at every size a tap on "${C.link.text}" opens ${C.link.href} in the same window and Back returns to ${C.route} with its rows on screen`)).toEqual([]);
});

/**
 * In the page: the column of the phone's Insights screen (the nearest ancestor of the NEWS & TALKS heading that scrolls up
 * and down) and, per row, its heading and its cards (the most boxes over 60x40 px side by side under one parent, within
 * the column's width: the same count on both builds, whatever their markup). With `walk`, the column is scrolled to
 * bring each heading and card wholly into the part of the column that no header or bottom control covers, and read at
 * both ends: whatever of the content shows there must not lie under the header or a bottom control.
 */
const COLUMN = ({ rows: names, walk }) => {
  const r1 = (n) => Math.round(n * 10) / 10;
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const leaf = (t) => [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,div,span,p')].find((e) => e.children.length === 0 && e.textContent.trim() === t && e.getBoundingClientRect().width > 10 && !hidden(e));
  const heads = names.map(leaf);
  if (!heads[0]) return { error: `no ${names[0]} heading` };
  let col = heads[0].parentElement; while (col && col !== document.body && !/(auto|scroll)/.test(getComputedStyle(col).overflowY)) col = col.parentElement;
  if (!col || col === document.body) return { error: `no scrolling column around ${names[0]}` };
  const c = col.getBoundingClientRect();
  const rowEls = [...col.children].filter((r) => r.getBoundingClientRect().height > 0);
  const cardsOf = (row) => { let best = []; for (const d of [row, ...row.querySelectorAll('*')]) { const k = [...d.children].filter((x) => { const q = x.getBoundingClientRect(); return q.width > 60 && q.height > 40 && q.left >= c.left - 1 && q.right <= c.right + 1; }); if (k.length > best.length) best = k; } return best; };
  const rows = names.map((n, i) => { const row = rowEls.find((r) => heads[i] && r.contains(heads[i])); return { name: n, head: heads[i] ?? null, row, cards: row ? cardsOf(row) : [] }; });
  const out = { clientHeight: col.clientHeight, scrollHeight: col.scrollHeight, scrollTop: Math.round(col.scrollTop), counts: rows.map((r) => `${r.name} ${r.cards.length}`), firstTop: rowEls[0] ? r1(rowEls[0].getBoundingClientRect().top - c.top + col.scrollTop) : null };
  out.above = Math.max(0, -(out.firstTop ?? 0)); out.below = Math.max(0, col.scrollHeight - col.clientHeight - out.above);
  if (!walk) return out;
  // The header and the bottom controls: fixed boxes drawn over the column (opacity above 0.05), the header at the top.
  const op = (e) => { if (hidden(e)) return 0; let o = 1; for (let q = e; q && q !== document.documentElement; q = q.parentElement) { const st = getComputedStyle(q); if (st.display === 'none' || st.visibility === 'hidden') return 0; o *= +st.opacity; } return o; };
  const covers = [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).position === 'fixed' && !e.contains(col) && !col.contains(e) && op(e) > 0.05).map((e) => ({ e, q: e.getBoundingClientRect() }))
    .filter(({ q }) => q.width > 0 && q.height > 0 && q.height < innerHeight / 2 && q.right > c.left && q.left < c.right && q.bottom > c.top && q.top < c.bottom)
    .map(({ e, q }) => ({ name: `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${(e.getAttribute('aria-label') || '').slice(0, 20) ? ` "${e.getAttribute('aria-label').slice(0, 20)}"` : ''}`, top: q.top, bottom: q.bottom, left: q.left, right: q.right }));
  const topOf = covers.filter((k) => k.top <= c.top + 1).reduce((m, k) => Math.max(m, k.bottom), c.top);
  const botOf = covers.filter((k) => k.top > c.top + 1).reduce((m, k) => Math.min(m, k.top), c.bottom);
  const clear = { top: Math.max(c.top, topOf), bottom: Math.min(c.bottom, botOf) };
  out.clear = [r1(clear.top), r1(clear.bottom)]; out.covers = covers.map((k) => `${k.name} ${r1(k.top)}-${r1(k.bottom)}`);
  const targets = rows.flatMap((r) => [...(r.head ? [{ name: `${r.name} heading`, el: r.head }] : []), ...r.cards.map((el, i) => ({ name: `${r.name} card ${i + 1}`, el }))]);
  const unreachable = [];
  for (const t of targets) {
    let q = t.el.getBoundingClientRect();
    if (q.bottom > clear.bottom) col.scrollTop += q.bottom - clear.bottom;
    q = t.el.getBoundingClientRect();
    if (q.top < clear.top) col.scrollTop -= clear.top - q.top;
    q = t.el.getBoundingClientRect();
    if (q.top < clear.top - 1 || q.bottom > clear.bottom + 1) unreachable.push(`${t.name} (${r1(q.bottom - q.top)} px tall; at best ${r1(q.top)} to ${r1(q.bottom)}, clear ${r1(clear.top)} to ${r1(clear.bottom)})`);
  }
  out.unreachable = unreachable;
  // Both ends: the drawn part of every heading and card (inside the column's box) under no cover.
  const under = [];
  for (const [end, top] of [['top', 0], ['bottom', col.scrollHeight]]) {
    col.scrollTop = top;
    for (const t of targets) { const q = t.el.getBoundingClientRect(); const vt = Math.max(q.top, c.top); const vb = Math.min(q.bottom, c.bottom); if (vb - vt <= 1) continue;
      for (const k of covers) { const ox = Math.min(q.right, k.right) - Math.max(q.left, k.left); const oy = Math.min(vb, k.bottom) - Math.max(vt, k.top); if (ox > 1 && oy > 1) under.push(`at the ${end}: ${t.name} under ${k.name} by ${r1(oy)} px`); } }
  }
  col.scrollTop = 0;
  out.under = under;
  return out;
};

test(`[RWD] phone Insights (${C.windows.join(', ')}): his card counts; nothing of the column cut above; every heading and card scrolls wholly into view; nothing under the header or a bottom control at either end`, { tag: '@guard', annotation: [...WHY, ...finding('the Spectrum and Insights worker, 2026-11-20 (the recorded comparison): since bde94ff the phone draws 6, 4 and 8 news cards as his site does (the owner\'s 5g), so the column scrolls; his centres it and cuts 42, 64 and 65 px above, where the NEWS & TALKS heading cannot be reached')] }, async ({ browser }, info) => {
  test.setTimeout(300_000);
  const rows = []; const seen = [];
  if (!ORIGINAL_IS_LOCAL) rows.push(`harness: IDLIFE_ORIGINAL_SITE ${ORIGINAL} is not a local build`);
  for (const size of C.windows) {
    const [width, height] = size.split('x').map(Number);
    // His site first, then the build, at the same size in the same run (the feed moves).
    let his = null;
    if (ORIGINAL_IS_LOCAL) {
      const h = await guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name }, info.workerIndex, `his insights column ${size}`);
      try {
        const hp = await h.context.newPage();
        await hp.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', String(Date.now())); } catch {} });
        await hp.goto(`${ORIGINAL}${C.route}`, { waitUntil: 'domcontentloaded', timeout: 60_000 }); await hp.waitForTimeout(9000);
        his = await hp.evaluate(COLUMN, { rows: C.rows, walk: false });
      } finally { await h.close(); }
    }
    const ours = await onPhone(browser, info, size, 'phone insights column', async (page) => { await page.waitForTimeout(1500); return page.evaluate(COLUMN, { rows: C.rows, walk: true }); });
    seen.push(`${size}: the column ${ours.clientHeight ?? '?'} px holds ${ours.scrollHeight ?? '?'} (cut ${ours.above ?? '?'} above, ${ours.below ?? '?'} below), cards ${ours.counts?.join(', ') ?? '?'}; his ${his ? `${his.clientHeight} holds ${his.scrollHeight} (cut ${his.above} above, ${his.below} below), cards ${his.counts?.join(', ') ?? his.error}` : 'not read'}; clear ${ours.clear?.join(' to ') ?? '?'} under ${ours.covers?.join(', ') || 'no cover'}`);
    if (ours.error) { rows.push(`${size}: ${ours.error}`); continue; }
    if (his?.error) rows.push(`${size}: his site: ${his.error}`);
    else if (his && his.counts.join() !== ours.counts.join()) rows.push(`${size}: cards ${ours.counts.join(', ')}; his ${his.counts.join(', ')}`);
    if (ours.scrollTop !== 0 || ours.above > 1) rows.push(`${size}: ${ours.above} px of the column cut above (at rest scrolled ${ours.scrollTop} px)`);
    if (ours.unreachable.length) rows.push(`${size}: not wholly into view by scrolling: ${ours.unreachable.join('; ')}`);
    if (ours.under.length) rows.push(`${size}: ${ours.under.join('; ')}`);
  }
  test.info().annotations.push({ type: 'measured-detail', description: seen.join(' | ') });
  expect(rows, measured(rows.join(' | ') || seen.join(' | '), 'his card counts in every row (his site read in the same run); nothing of the column above its top edge; every heading and card can be scrolled wholly into the part no header or bottom control covers; at either end nothing drawn under them')).toEqual([]);
});
