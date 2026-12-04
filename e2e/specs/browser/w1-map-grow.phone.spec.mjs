// A phone map card takes its taps while it grows in, too (the lead, 2026-11-19, from the independent re-check of the UAT
// candidate 86763d7: while a card grows in, from 0 to about 250 ms after it opens, a tap where another point lies under
// the card's grown area opened that point; on 62f9fde the window was about 140 ms). The checker's scripts are borrowed:
// recheck-c2's 80-cover-taps.mjs (the grow-in taps, the true delay measured in the page) and 83-grow-probe.mjs.
// Here, at 390x844, 375x667 and 430x932:
// - a card opened by a tap (the tour stopped first): every point that lies under the grown card at rest (its circle's
//   centre inside a drawn part of the card, and the card on top there) is tapped 0, 100 and 200 ms after the tap that
//   opened the card;
// - a card the tour opened: on a fresh arrival, 0, 100 and 200 ms after the tour opens a card that covers a point, that
//   point is tapped (two such cards per size);
// each time the card stays open and no other card opens. The true delay (the touch's time after the card's opening,
// both read in the page) is printed; a touch that came before the card had opened is not judged.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { DEVICES } from '../../lib/site.mjs';

const WINDOWS = [[390, 844], [375, 667], [430, 932]];
const UPRIGHT = [[744, 1133], [768, 1024], [820, 1180], [1024, 1366]];
const DELAYS = [0, 100, 200];
const WAITING = { type: 'waited', description: 'the Presence worker\'s fix of the grow-in window (taps on a card growing in), for the big batch; known on the UAT build 86763d7' };
const DOTS = '.world-map-dot, .world-map-dot-book, .world-map-dot-sponsor';

/** In-page recorder (the checker's REC): when each card becomes active, and every touch, by performance.now(). */
const REC = () => {
  const T = (window.__rec = { opens: [], touches: [] });
  const nm = (e) => (String(e.className).match(/world-map-dot-(?:book-|sponsor-)?\d+/) || ['?'])[0].replace('world-map-dot-', '');
  const start = () => new MutationObserver((ms) => { for (const m of ms) { const e = m.target; if (m.attributeName === 'data-active' && e.getAttribute('data-active') === 'true' && /world-map-dot/.test(String(e.className))) T.opens.push([nm(e), performance.now()]); } }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-active'] });
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
  window.addEventListener('touchstart', (e) => { T.touches.push(performance.now()); }, { capture: true, passive: true });
};
const ACTIVE = (dots) => [...document.querySelectorAll(dots)].filter((e) => e.getAttribute('data-active') === 'true').map((e) => (String(e.className).match(/world-map-dot-(?:book-|sponsor-)?\d+/) || ['?'])[0].replace('world-map-dot-', ''));
const CENTRE = (id) => { const e = document.querySelector(`.world-map-dot-${id}`); if (!e) return null; const c = e.querySelector('.pulse-dot circle') || e.querySelector('svg circle') || e; const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const PAN_TO = (id) => { const e = document.querySelector(`.world-map-dot-${id}`); const c = document.querySelector('.world-map-container'); if (!e || !c) return; const r = e.getBoundingClientRect(); c.scrollLeft = Math.max(0, c.scrollLeft + r.left - document.documentElement.clientWidth * 0.5); };
const GROUND = () => { const c = document.querySelector('.world-map-container'); if (!c) return null; const r = c.getBoundingClientRect(); for (const [fx, fy] of [[0.5, 0.04], [0.2, 0.04], [0.8, 0.04], [0.5, 0.97], [0.08, 0.5], [0.92, 0.92]]) { const x = Math.min(Math.max(r.left + r.width * fx, 6), innerWidth - 6); const y = Math.min(Math.max(r.top + r.height * fy, 6), innerHeight - 6); const h = document.elementFromPoint(x, y); if (h && !h.closest('[class*="world-map-dot"], button, a') && !(h.tagName === 'SPAN' && h.getAttribute('aria-hidden') !== null)) return { x, y }; } return null; };
/** The points under the open card of `id` at rest: a circle's centre inside a drawn part of the card, the card on top. */
const COVERED = ([id, dots]) => {
  const sel = `.${`world-map-dot-${id}`.replace(/(world-map-dot(?:-book|-sponsor)?)-(\d+)$/, '$1-content-$2')}`;
  const card = document.querySelector(`[data-card-layer] ${sel}`) || document.querySelector(sel); if (!card) return [];
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const op = (e) => { if (hidden(e)) return 0; let o = 1; for (let p = e; p && p !== document.documentElement; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden') return 0; o *= parseFloat(c.opacity); } return o; };
  const alpha = (col) => { const m = col.match(/rgba?\(([^)]+)\)/); if (!m) return col === 'transparent' ? 0 : 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
  const parts = [];
  for (const e of [card, ...card.querySelectorAll('*')]) {
    const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || op(e) < 0.05) continue;
    const cs = getComputedStyle(e);
    const drawnPart = ['IMG', 'VIDEO', 'svg', 'CANVAS'].includes(e.tagName) || alpha(cs.backgroundColor) > 0.05 || cs.backgroundImage !== 'none' || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (drawnPart) parts.push([r.left, r.top, r.right, r.bottom]);
  }
  const out = [];
  for (const d of document.querySelectorAll(dots)) {
    const pid = (String(d.className).match(/world-map-dot-((?:book-|sponsor-)?\d+)/) || [])[1]; if (!pid || pid === id) continue;
    const c = d.querySelector('.pulse-dot circle') || d.querySelector('svg circle'); if (!c) continue;
    const r = c.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2;
    if (x < 4 || y < 4 || x > innerWidth - 4 || y > innerHeight - 4) continue;
    if (!parts.some((q) => x >= q[0] && x <= q[2] && y >= q[1] && y <= q[3])) continue;
    const top = document.elementFromPoint(x, y); if (!top || !card.contains(top)) continue;
    out.push(pid);
  }
  return out;
};

/** The guard's body at `windows` in `profile` (null: the project's own phone profile). */
async function run(browser, info, WINDOWS, profile) {
  const rows = []; const tally = {};
  for (const [w, h] of WINDOWS) {
    const size = `${w}x${h}`; const t = (tally[size] = { judged: 0, bad: 0, early: 0 });
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width: w, height: h }, ...(profile ? { deviceScaleFactor: profile.dpr, isMobile: profile.mobile, hasTouch: profile.touch, userAgent: profile.ua } : {}), __projectName: info.project.name }, info.workerIndex, `map grow ${size}`);
    try {
      await g.context.addInitScript(REC);
      const ev = (page, fn, arg) => page.evaluate(fn, arg);
      const ground = async (page) => { for (let i = 0; i < 4; i += 1) { if (!(await ev(page, ACTIVE, DOTS)).length) return; const gr = await ev(page, GROUND); if (gr) { await page.touchscreen.tap(gr.x, gr.y); await page.waitForTimeout(500); } } };
      const judge = async (page, id, q, d, how) => {
        await page.waitForTimeout(900);
        const T = await ev(page, () => window.__rec); const opens = T.opens.filter((o) => o[0] === id); const o = opens.at(-1)?.[1]; const tch = T.touches.at(-1);
        const actual = o != null && tch != null ? Math.round(tch - o) : null;
        const after = await ev(page, ACTIVE, DOTS);
        if (actual === null || actual < 0) { t.early += 1; return; }
        t.judged += 1;
        if (!(after.length === 1 && after[0] === id)) { t.bad += 1; rows.push(`${size} card ${id} (${how}), ${q} under it tapped ${d} ms after it opened (true ${actual} ms): open after ${after.join('+') || 'none'}`); }
      };
      // 1. Cards opened by a tap, the tour stopped.
      const page = await g.context.newPage();
      await arriveAt(page, '/presence'); await page.waitForTimeout(1500);
      await ground(page); await page.waitForTimeout(4000);
      const ids = [...new Set((await ev(page, (dots) => [...document.querySelectorAll(dots)].map((e) => (String(e.className).match(/world-map-dot-((?:book-|sponsor-)?\d+)/) || [])[1]).filter(Boolean), DOTS)))];
      const openByTap = async (id) => {
        await ground(page);
        let c = await ev(page, CENTRE, id); if (!c) return null;
        if (c.x < 14 || c.x > w - 14) { await ev(page, PAN_TO, id); await page.waitForTimeout(500); c = await ev(page, CENTRE, id); }
        await page.touchscreen.tap(c.x, c.y); return c;
      };
      const coveredBy = {};
      for (const id of ids) {
        if (!(await openByTap(id))) continue;
        await page.waitForTimeout(1900);
        if (!(await ev(page, ACTIVE, DOTS)).includes(id)) continue;
        const cov = await ev(page, COVERED, [id, DOTS]); if (cov.length) coveredBy[id] = cov;
        for (const q of cov) for (const d of DELAYS) {
          await ground(page); await page.waitForTimeout(1300);
          const oc = await ev(page, CENTRE, id); const qc = await ev(page, CENTRE, q); if (!oc || !qc) continue;
          await page.touchscreen.tap(oc.x, oc.y); if (d) await page.waitForTimeout(d);
          await page.touchscreen.tap(qc.x, qc.y);
          await judge(page, id, q, d, 'a tap');
        }
      }
      await page.close();
      // 2. Cards the tour opened: a fresh arrival per tap; two cards that cover a point, each at the three delays.
      const used = new Set(); let current = null;
      for (let job = 0; job < 6; job += 1) {
        const d = DELAYS[job % 3];
        if (job % 3 === 0) current = null; // a new card for each round of the three delays
        const p = await g.context.newPage();
        await arriveAt(p, '/presence');
        let id = null;
        const wanted = (x) => coveredBy[x] && (current ? x === current : !used.has(x));
        for (const t0 = Date.now(); Date.now() - t0 < 45_000 && !id;) { const a = await ev(p, ACTIVE, DOTS); id = a.find(wanted) ?? null; if (!id) await p.waitForTimeout(25); }
        if (!id) { await p.close(); continue; }
        used.add(id); current = id;
        if (d) await p.waitForTimeout(d);
        const q = coveredBy[id][0]; const qc = await ev(p, CENTRE, q);
        if (qc && qc.x > 4 && qc.x < w - 4) { await p.touchscreen.tap(qc.x, qc.y); await judge(p, id, q, d, 'the tour'); }
        await p.close();
      }
    } finally { await g.close(); }
  }
  const counts = Object.entries(tally).map(([s, x]) => `${s}: ${x.bad} of ${x.judged} grow-in taps wrong (${x.early} came before the card opened, not judged)`).join(', ');
  console.log(`map grow: ${counts}`);
  if (!Object.values(tally).some((x) => x.judged)) rows.push('no grow-in tap judged at any window');
  expect(rows, measured(rows.length ? `${counts}; ${rows.slice(0, 10).join('; ')}${rows.length > 10 ? `; ${rows.length} in all` : ''}` : `${counts}: every card kept its taps while growing in`, 'a tap 0, 100 or 200 ms after a card opens, on a point under the grown card, leaves the card open and opens no other card')).toEqual([]);
}

test('[NAV] phone (390x844, 375x667, 430x932): a Presence card growing in keeps its taps: a tap 0, 100 or 200 ms after it opens (by a tap or by the tour), on a point that lies under the grown card, leaves it open and opens no other card', {
  tag: ['@guard'], annotation: [WAITING, ...finding('the independent re-check of 86763d7, 2026-11-19 (recheck-c2, 80-cover-taps and 83-grow-probe): while a card grows in (0 to about 250 ms), a tap where another point lies under its grown area opens that point; about 140 ms on 62f9fde'), ...plan('RWD-06', 'NAV-06')],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone', 'the phone deck');
  test.setTimeout(2_400_000);
  await run(browser, info, WINDOWS, null);
});

// The phone version scaled on an upright tablet (the lead, 2026-11-19: the phone map on upright tablets was unguarded;
// the layout worker's script saw a tap on London fail to open its card at 820x1180 on a95e876, unverified): the same
// guard at 744x1133, 768x1024, 820x1180 and 1024x1366 in the iPad profile (5 touch points), waiting until a build shows
// it green, or red for a reason.
test('[NAV] upright tablet (744x1133, 768x1024, 820x1180, 1024x1366; the phone version scaled, iPad): a Presence card growing in keeps its taps: a tap 0, 100 or 200 ms after it opens, on a point under the grown card, leaves it open and opens no other card', {
  tag: ['@guard'], annotation: [{ type: 'waited', description: 'the phone map on upright tablets, never judged before; until the next build of merge/w1-b4 shows it green or red for a reason' }, ...finding('the lead, 2026-11-19: w1-map-cards, w1-map-grow and w1-presence-tour ran at phone sizes only'), ...plan('RWD-02', 'RWD-06')],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone', 'the phone deck');
  test.setTimeout(2_400_000);
  await run(browser, info, UPRIGHT, DEVICES['tablet-upright']);
});

