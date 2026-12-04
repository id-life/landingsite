// An open card takes its own taps (the lead, 2026-11-18, from the independent checker on merge/w1-b3 77fa38e: its
// recheck of that day, report item 1e, the map scripts with the suffix -stack). With a card open on the phone's map, a
// tap on the card where it covers another point opened that point and closed the card at every such place on 77fa38e
// (13 of 13 at 390x844 with the tour stopped; 39 of 39 counting the windows and runs), and at none on the UAT build
// 4579; at nine of the thirteen places the card shows a link there. The cause: the points' new tap layer
// (span[aria-hidden].pointer-events-auto.absolute) lies above the cards (the Presence worker is fixing it).
// Here, at 390x844, 375x667 and 430x932, for the cards the tour opens by itself and for every card opened by a tap on
// its point (with the tour stopped first, as the checker did): every other point whose drawn circle lies under the open
// card, found by geometry and paint order at run time (never from a fixed list, so a new card or point is covered too):
// its circle's centre is in the window and inside the card's box, and the card paints above the circle there (the
// points' own empty tap layers left out of that reading, since they paint nothing). The bar is who takes the tap, not
// what the card then does (the lead, 2026-11-18). At each such place:
// - the element stack at the centre has the card's element on top, above every tap target; where the card shows a
//   link there, the top element is that link's (the link is what the tap reaches);
// - a tap there opens no OTHER card;
// - and what the card does there (stays open or closes, asks for a new tab, leaves the page) equals what a tap does on
//   the same card element at a place of it that covers nothing (so a picture that closes its card on a tap, as on the
//   UAT build, is not a fault). A link's new tab is never loaded (its document is aborted); a same-tab link is followed
//   back.
// A card the tour opened is open about 3 s, so for it the stack is read at every covered place and one tap is made, at
// the first, for the other-card rule only.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { DEVICES, SITE_HOST } from '../../lib/site.mjs';

const WINDOWS = [[390, 844], [375, 667], [430, 932]];
const UPRIGHT = [[744, 1133], [768, 1024], [820, 1180], [1024, 1366]];
const WAITING = { type: 'waited', description: 'the Presence worker\'s fix of the points\' tap layer over the cards (roadmap/w1-sec-b), not on the integration builds 77fa38e and 0033089' };
const DOTS = '.world-map-dot, .world-map-dot-book, .world-map-dot-sponsor';

/** The map as it is: each point's id and drawn centre, which cards are open, each open card's content box. */
const MAP = () => {
  const idOf = (e) => (String(e.className).match(/world-map-dot-((?:sponsor-|book-)?\d+)(\s|$)/) || [])[1];
  const dots = [...document.querySelectorAll('[class*="world-map-dot-"]')].filter((e) => idOf(e));
  const pts = dots.map((d) => { const c = d.querySelector('svg circle'); if (!c) return null; const r = c.getBoundingClientRect(); return { id: idOf(d), x: r.left + r.width / 2, y: r.top + r.height / 2, open: d.getAttribute('data-active') === 'true' }; }).filter(Boolean);
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const op = (e) => { if (hidden(e)) return 0; let o = 1; for (let q = e; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return 0; o *= +c.opacity; } return o; };
  const cards = {};
  for (const p of pts.filter((x) => x.open)) {
    const m = /^(book-|sponsor-)?(\d+)$/.exec(p.id); const cls = `world-map-dot-${m[1] ?? ''}content-${m[2]}`;
    // The card's box: the union of its content element and everything drawn inside it (a plain point's content element
    // is a 0 by 0 anchor whose children are the card, measured on 4579).
    const els = [...document.querySelectorAll(`[class*="${cls}"]`)].filter((e) => new RegExp(`${cls}(\\s|$)`).test(String(e.className)) && op(e) > 0.5);
    const rs = els.flatMap((e) => [e, ...e.querySelectorAll('*')]).filter((e) => !hidden(e)).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
    const u = rs.length ? [Math.min(...rs.map((r) => r.left)), Math.min(...rs.map((r) => r.top)), Math.max(...rs.map((r) => r.right)), Math.max(...rs.map((r) => r.bottom))] : null;
    if (u && u[2] - u[0] > 20 && u[3] - u[1] > 20) cards[p.id] = { box: u, cls };
  }
  return { pts: [...new Map(pts.map((p) => [p.id, p])).values()], open: [...new Set(pts.filter((x) => x.open).map((x) => x.id))], cards, w: innerWidth, h: innerHeight };
};

/** With card `id` open: the covered places. For each, at the circle's centre: whether the card paints above the circle
 *  (the points' empty tap layers left out), the top element, whether it is the card's, and the card's link there. */
const COVERED = ([id, cls, box, dots]) => {
  const inCard = (e) => { for (let q = e; q && q !== document.body; q = q.parentElement) if (new RegExp(`${cls}(\\s|$)`).test(String(q.className))) return q; return null; };
  const idOf = (e) => (String(e.className).match(/world-map-dot-((?:sponsor-|book-)?\d+)(\s|$)/) || [])[1];
  const name = (e) => (e ? `${e.tagName.toLowerCase()}${e.getAttribute('aria-hidden') !== null ? '[aria-hidden]' : ''}.${String(e.getAttribute('class') || '').split(/\s+/).slice(0, 3).join('.')}` : 'nothing');
  const out = [];
  for (const d of document.querySelectorAll(dots)) {
    const pid = idOf(d); if (!pid || pid === id) continue;
    const c = d.querySelector('svg circle'); if (!c) continue;
    const r = c.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2;
    if (x < 4 || y < 4 || x > innerWidth - 4 || y > innerHeight - 4) continue;
    if (!(x > box[0] + 2 && x < box[2] - 2 && y > box[1] + 2 && y < box[3] - 2)) continue;
    const stack = document.elementsFromPoint(x, y);
    // Paint order without the points' tap layers: an element inside a point that is not part of its drawing.
    const drawn = stack.filter((e) => !(e.closest('[class*="world-map-dot-"]') && !inCard(e) && !e.closest('svg') && e.tagName !== 'IMG' && !(e.textContent || '').trim()));
    // The first painted thing that is the card or any point's drawing (the wrappers holding the card left out): when a
    // point's drawing is above the card there, the point is not under the card (as on the UAT build).
    const first = drawn.find((e) => inCard(e) || (e.closest('[class*="world-map-dot-"]') && !e.querySelector(`[class*="${cls}"]`)));
    if (!first || !inCard(first)) continue; // a point is drawn above the card here (or nothing of the card is there)
    const top = stack[0];
    const link = stack.find((e) => e.tagName === 'A' && inCard(e)) || null;
    // The same card element at a place that covers nothing: the card's topmost element here, and the point of it nearest
    // to the covered one (a 9 by 9 grid inside it, 3 px in) where it is on top and nothing of any point is in the stack.
    const own = stack.find((e) => inCard(e)) || null; let ref = null;
    if (own) {
      const q = own.getBoundingClientRect(); let best = Infinity;
      for (let i = 0; i < 9; i += 1) for (let j = 0; j < 9; j += 1) {
        const rx = q.left + 3 + (q.width - 6) * (j / 8); const ry = q.top + 3 + (q.height - 6) * (i / 8);
        if (rx < 4 || ry < 4 || rx > innerWidth - 4 || ry > innerHeight - 4) continue;
        const st = document.elementsFromPoint(rx, ry);
        if (!st[0] || !(st[0] === own || own.contains(st[0]))) continue;
        if (st.some((e) => !inCard(e) && !e.contains(own) && e.closest('[class*="world-map-dot-"]'))) continue;
        const dd = Math.hypot(rx - x, ry - y); if (dd < best) { best = dd; ref = { x: rx, y: ry }; }
      }
    }
    out.push({ id: pid, x, y, top: name(top), cardOnTop: Boolean(inCard(top)), link: link ? (link.getAttribute('href') || '').slice(0, 60) : null, topInLink: Boolean(link && top && link.contains(top)), own: name(own), ref });
  }
  return out;
};

/** A place on the map with nothing of a point, card, button or link (the checker's ground). */
const GROUND = () => {
  const c = document.querySelector('.world-map-container'); if (!c) return null; const r = c.getBoundingClientRect();
  for (const [fx, fy] of [[0.5, 0.04], [0.2, 0.04], [0.8, 0.04], [0.5, 0.97], [0.08, 0.5], [0.92, 0.92]]) {
    const x = Math.min(Math.max(r.left + r.width * fx, 6), innerWidth - 6); const y = Math.min(Math.max(r.top + r.height * fy, 6), innerHeight - 6);
    const h = document.elementFromPoint(x, y);
    if (h && !h.closest('[class*="world-map-dot"], button, a') && !(h.tagName === 'SPAN' && h.getAttribute('aria-hidden') !== null)) return { x, y };
  }
  return null;
};
const tap = (page, x, y) => page.touchscreen.tap(x, y);

/** A tap at place `p` with card `id` open: rows for a closed card, another card, or a page left without a link. */
/** What a tap at (x, y) does with card `id` open: whether the card stays open, which other cards open, whether a new
 *  tab is asked for, and whether this tab leaves the page (it is brought back). */
async function tapAt(page, ctx, id, x, y) {
  const opened = []; const onPage = (pg) => opened.push(pg); ctx.on('page', onPage);
  const url0 = page.url();
  await tap(page, x, y); await page.waitForTimeout(700);
  ctx.off('page', onPage);
  for (const pg of opened) await pg.close().catch(() => {});
  const left = page.url() !== url0 ? page.url() : null;
  if (left) { await page.goBack().catch(() => {}); await page.waitForTimeout(1500); return { kept: false, others: [], newTab: opened.length > 0, left }; }
  const after = await page.evaluate(MAP);
  return { kept: after.open.includes(id), others: after.open.filter((q) => q !== id), newTab: opened.length > 0, left: null };
}
const said = (o) => `${o.left ? `left for ${o.left.slice(0, 50)}` : o.kept ? 'the card stays open' : 'the card closes'}${o.newTab ? ', a new tab asked for' : ''}`;

/** The stack rows for one covered place. */
const stackRows = (p, where, rows) => {
  if (!p.cardOnTop) rows.push(`${where}: on top at the point: ${p.top}, not the card`);
  else if (p.link && !p.topInLink) rows.push(`${where}: on top at the point: ${p.top}, the card's but not its link`);
};

/** The guard's body at `windows` in `profile` (null: the project's own phone profile). */
async function run(browser, info, WINDOWS, profile) {
  const rows = []; const tally = {};
  for (const [w, h] of WINDOWS) {
    const size = `${w}x${h}`; const t = (tally[size] = { places: 0, bad: 0, cards: 0, same: 0, unmatched: 0 });
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width: w, height: h }, ...(profile ? { deviceScaleFactor: profile.dpr, isMobile: profile.mobile, hasTouch: profile.touch, userAgent: profile.ua } : {}), __projectName: info.project.name }, info.workerIndex, `map cards ${size}`);
    try {
      await g.context.route('**/*', (route, req) => (req.resourceType() === 'document' && new URL(req.url()).host !== SITE_HOST ? route.abort('blockedbyclient') : route.fallback()));
      const page = await g.context.newPage();
      /** Judge every covered place of the open card `id`; with `tapAll` false only the first is tapped. */
      const judge = async (id, how, tapAll, reopen) => {
        let m = await page.evaluate(MAP); if (!m.cards[id]) return;
        t.cards += 1;
        const ids = (await page.evaluate(COVERED, [id, m.cards[id].cls, m.cards[id].box, DOTS])).map((p) => p.id);
        let tapped = false;
        for (const pid of ids) {
          m = await page.evaluate(MAP);
          if (!m.open.includes(id) || !m.cards[id]) { if (!reopen || !(await reopen())) break; m = await page.evaluate(MAP); if (!m.cards[id]) break; }
          const p = (await page.evaluate(COVERED, [id, m.cards[id].cls, m.cards[id].box, DOTS])).find((x) => x.id === pid); if (!p) continue;
          const where = `${size} card ${id} (${how}), ${pid} under it${p.link ? ` (the card's link ${p.link})` : ''}`;
          const n0 = rows.length; t.places += 1;
          stackRows(p, where, rows);
          if (tapAll || !tapped) {
            tapped = true;
            const o = await tapAt(page, g.context, id, p.x, p.y);
            if (o.others.length) rows.push(`${where}: a tap there opened ${o.others.join('+')} (${said(o)})`);
            // What the card does there equals what the same element does where it covers nothing (a reopened card).
            else if (tapAll && p.ref) {
              let r = await page.evaluate(MAP);
              if (!r.open.includes(id) || r.open.length > 1) { if (!(await reopen())) { t.unmatched += 1; continue; } }
              r = await page.evaluate(MAP);
              const q = (await page.evaluate(COVERED, [id, r.cards[id].cls, r.cards[id].box, DOTS])).find((x) => x.id === pid);
              const ref = q?.ref ?? p.ref;
              const o2 = await tapAt(page, g.context, id, ref.x, ref.y);
              if (o2.others.length) rows.push(`${where}: the reference tap on ${p.own} where it covers nothing opened ${o2.others.join('+')} (a harness reading: no point should be there)`);
              else if (o.kept !== o2.kept || o.newTab !== o2.newTab || Boolean(o.left) !== Boolean(o2.left)) rows.push(`${where}: a tap there: ${said(o)}; on ${p.own} where it covers nothing: ${said(o2)}`);
              else t.same += 1;
            } else if (tapAll) t.unmatched += 1;
          }
          if (rows.length > n0) t.bad += 1;
        }
      };
      // Cards the tour opens by itself, for 40 s: each judged the moment it opens.
      await arriveAt(page, '/presence');
      const seenTour = new Set();
      for (const t0 = Date.now(); Date.now() - t0 < 40_000 && seenTour.size < 5;) {
        const m = await page.evaluate(MAP);
        const id = m.open.find((x) => !seenTour.has(x) && m.cards[x]);
        if (id) { seenTour.add(id); await judge(id, 'the tour', false, null); continue; }
        await page.waitForTimeout(150);
      }
      // Every card opened by a tap on its point: a fresh arrival, the tour stopped by a tap on its card's point and on
      // the ground (as the checker did), the point brought into the window, a tap on it.
      const stopTour = async () => {
        // The tour has to be running to be stopped: wait for its first card (up to 15 s). On 7aebd99 at 375x667 and
        // 430x932 the first card came about 4 s after the guard's 1.5 s wait (sponsor-0 at +6 s, the stop probe of
        // 2026-11-19), so a stop that tapped nothing let the tour start after it.
        for (const t = Date.now(); Date.now() - t < 15_000 && !(await page.evaluate(MAP)).open.length;) await page.waitForTimeout(200);
        const cur = (await page.evaluate(MAP)); const c0 = cur.pts.find((p) => cur.open.includes(p.id));
        if (c0 && c0.x > 4 && c0.x < w - 4) { await tap(page, c0.x, c0.y); await page.waitForTimeout(600); }
        for (let i = 0; i < 4 && (await page.evaluate(MAP)).open.length; i += 1) { const gr = await page.evaluate(GROUND); if (gr) { await tap(page, gr.x, gr.y); await page.waitForTimeout(500); } }
        await page.waitForTimeout(3500);
        return !(await page.evaluate(MAP)).open.length;
      };
      const openByTap = async (id) => {
        for (let i = 0; i < 4 && (await page.evaluate(MAP)).open.length; i += 1) { const gr = await page.evaluate(GROUND); if (gr) { await tap(page, gr.x, gr.y); await page.waitForTimeout(500); } }
        let p = null;
        for (let i = 0; i < 10; i += 1) {
          const m = await page.evaluate(MAP); p = m.pts.find((x) => x.id === id);
          if (p && p.x > 12 && p.x < w - 12) break;
          if (p) await page.evaluate((x) => { const sc = document.querySelector('.world-map-container'); if (sc) sc.scrollLeft += x - innerWidth / 2; }, p.x);
          await page.waitForTimeout(400);
        }
        if (!p) return false;
        await tap(page, p.x, p.y); await page.waitForTimeout(1500);
        const m = await page.evaluate(MAP);
        return m.open.length === 1 && m.open[0] === id && Boolean(m.cards[id]); // opening by a tap is held by the map guard
      };
      await arriveAt(page, '/presence'); await page.waitForTimeout(1500);
      if (!(await stopTour())) rows.push(`${size}: the tour did not stop after a tap on its card and on the ground (the cards opened by a tap were judged with it running)`);
      const ids = (await page.evaluate(MAP)).pts.map((p) => p.id);
      for (const id of ids) if (await openByTap(id)) await judge(id, 'a tap', true, () => openByTap(id));
    } finally { await g.close(); }
  }
  const counts = Object.entries(tally).map(([s, x]) => `${s}: ${x.bad} of ${x.places} covered places wrong (${x.cards} cards; ${x.same} tapped and matched where the element covers nothing, ${x.unmatched} with no such place)`).join(', ');
  console.log(`map cards: ${counts}`);
  if (!Object.values(tally).some((x) => x.places)) rows.push('no point lay under any open card at any window (nothing judged)');
  expect(rows, measured(rows.length ? `${counts}; ${rows.slice(0, 10).join('; ')}${rows.length > 10 ? `; ${rows.length} rows in all` : ''}` : `${counts}: every covered place taken by its card`, 'at every covered place the card\'s element on top (its link where it shows one), no other card opened, and the card doing there what the same element does where it covers nothing')).toEqual([]);
}

test('[NAV] phone (390x844, 375x667, 430x932): with a card open on the Presence map, a tap where it covers another point is taken by the card: its element is on top there (its link where it shows one), no other card opens, and the card does what it does where it covers nothing', {
  tag: ['@guard'], annotation: [WAITING, ...finding('the independent checker, 2026-11-18 (recheck of merge/w1-b3 77fa38e, report item 1e): at every place where a card covers another point, the point under it opened and the card closed (13 of 13 at 390x844, tour stopped; 39 of 39 in all); none on the UAT build 4579; nine of the thirteen places on a link of the card'), ...plan('RWD-06', 'NAV-06')],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone', 'the phone deck');
  test.setTimeout(1_800_000);
  await run(browser, info, WINDOWS, null);
});

// The phone version scaled on an upright tablet (the lead, 2026-11-19: the phone map on upright tablets was unguarded;
// the layout worker's script saw a tap on London fail to open its card at 820x1180 on a95e876, unverified): the same
// guard at 744x1133, 768x1024, 820x1180 and 1024x1366 in the iPad profile (5 touch points), waiting until a build shows
// it green, or red for a reason.
test('[NAV] upright tablet (744x1133, 768x1024, 820x1180, 1024x1366; the phone version scaled, iPad): with a card open on the Presence map, a tap where it covers another point is taken by the card (its element on top, no other card opens, and the card does what it does where it covers nothing)', {
  tag: ['@guard'], annotation: [{ type: 'waited', description: 'the phone map on upright tablets, never judged before; until the next build of merge/w1-b4 shows it green or red for a reason' }, ...finding('the lead, 2026-11-19: w1-map-cards, w1-map-grow and w1-presence-tour ran at phone sizes only'), ...plan('RWD-02', 'RWD-06')],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone', 'the phone deck');
  test.setTimeout(1_800_000);
  await run(browser, info, UPRIGHT, DEVICES['tablet-upright']);
});

