// What the two-versions checker of a95e876 found that no guard held (the lead, 2026-11-19; the checker's report
// the recorded comparison, findings F1 to F4, and the layout
// worker's tap-areas.mjs for the general rule behind F1). Each opens its own windows, so each runs once, from one project.
// - F1: a tablet on its side, by touch: each of Connect's eight band links (the checker's nine counted the Twin's DEMO,
//   which also lies on the screen there) takes its own tap (on top at its centre is
//   the link itself, and a tap activates it: a new tab, answered locally, or this tab going to its address).
// - F2: an upright tablet, Spectrum's phone pages 1 to 5: turned to its side and back, the page is drawn again (its
//   headings and, on page 5, the papers).
// - F3: the phone deck's Digital Twin at 768x1024, 1024x1366 and 375x667: the model column does not overlap "DEMO".
// - F4: an upright tablet: the phone menu's close button is the size of the menu button it replaces, ring and box.
// - The rule behind F1: at the phone's window, an upright tablet's and a tablet's on its side, no tap-area touch area (the ::before a coarse
//   pointer gets) overlaps another control's box by more than 1 px.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { DEVICES, SECTIONS } from '../../lib/site.mjs';

const REPORT = 'the two-versions checker of a95e876, 2026-11-19 (the recorded comparison)';
const waiting = (what) => ({ type: 'waited', description: `${what}, not on a95e876` });
const use = (info, d, size) => { const [width, height] = size.split('x').map(Number); return { ...info.project.use, viewport: { width, height }, deviceScaleFactor: d.dpr, isMobile: d.mobile, hasTouch: d.touch, userAgent: d.ua ?? undefined, __projectName: info.project.name }; };
const opened = async (browser, info, d, size, name, fn) => { const g = await guardedContext(browser, use(info, d, size), info.workerIndex, name); try { return await fn(g.context); } finally { await g.close(); } };
// Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs), then opacity along the ancestors.
const op = 'const hidden = window.__idlifeHidden; if (!hidden) throw new Error("harness: window.__idlifeHidden is missing"); const op = (e) => { if (hidden(e)) return 0; let o = 1; for (let q = e; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === "none" || c.visibility === "hidden") return 0; o *= parseFloat(c.opacity); } return o; };';

/** Connect's band links in view (the checker's list, mail left out): href, centre, and what is on top there. */
const BAND = () => [...document.querySelectorAll('a[href]')].filter((a) => /youtube|linkedin|spotify|drive\.google|xiaoyuzhou|b23|xhslink|weixin/.test(a.href) && !a.closest('#ytb-demo')).map((a) => {
  const r = a.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2; const top = document.elementFromPoint(x, y);
  return { href: a.getAttribute('href'), label: (a.textContent || a.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 20), x, y, w: r.width, inView: r.width > 4 && r.top >= 0 && r.bottom <= innerHeight, onTop: Boolean(top && (top === a || a.contains(top))), top: top ? `${top.tagName.toLowerCase()}.${String(top.getAttribute('class') || '').split(/\s+/).slice(0, 2).join('.')}${top.closest('a') ? ` in ${top.closest('a').getAttribute('href')?.slice(0, 30)}` : ''}` : 'nothing' };
}).filter((l) => l.inView);

test('[NAV] a tablet on its side (1024x768, 1180x820, 1194x834, 1366x1024), by touch: each of Connect\'s band links takes its own tap: on top at its centre is the link, and the tap opens it', {
  tag: ['@guard'], annotation: [waiting('the fix of the mail link\'s touch area over the band (ContactBand)'), ...finding(`${REPORT}, F1: 0 of 9 band links open by a tap at the four windows; on top at LINKEDIN, SPOTIFY and BILIBILI is the mail link`), ...plan('NAV-13', 'RWD-06')],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'tablet-side', 'one run, its own windows');
  test.setTimeout(600_000);
  const rows = []; const seen = [];
  for (const size of ['1024x768', '1180x820', '1194x834', '1366x1024']) {
    await opened(browser, info, DEVICES['tablet-side'], size, `connect band ${size}`, async (ctx) => {
      const page = await ctx.newPage();
      await arriveAt(page, '/connect'); await page.waitForTimeout(1500);
      const links = await page.evaluate(BAND);
      if (links.length < 8) rows.push(`${size}: ${links.length} band links in view, 8 wanted (YOUTUBE, LINKEDIN, SPOTIFY, MEDIAKIT, 小宇宙, BILIBILI, 小红书, 公众号)`);
      let good = 0;
      for (const l of links) {
        const pages = []; const on = (p) => pages.push(p); ctx.on('page', on);
        const url0 = page.url();
        await page.touchscreen.tap(l.x, l.y); await page.waitForTimeout(1500);
        ctx.off('page', on);
        const went = page.url() !== url0;
        for (const p of pages) await p.close().catch(() => {});
        if (went) { await arriveAt(page, '/connect'); await page.waitForTimeout(1500); }
        if (!l.onTop || (!pages.length && !went)) rows.push(`${size} ${l.label || l.href}: on top at its centre ${l.top}; the tap opened ${pages.length ? `${pages.length} tab(s)` : went ? 'this tab' : 'nothing'}`);
        else good += 1;
      }
      seen.push(`${size}: ${good} of ${links.length} band links take their tap`);
    });
  }
  expect(rows, measured(rows.length ? rows.slice(0, 10).join('; ') + (rows.length > 10 ? `; ${rows.length} in all` : '') : seen.join('; '), 'the eight band links in view at every window (the Twin\'s DEMO, which also lies there, left out), each on top at its centre and opened by one tap')).toEqual([]);
});

/** Spectrum on the phone deck: the page counter, the visible headings and texts of the section. */
const SPECTRUM = new Function(`${op} const root = document.getElementById('spectrum_page'); const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight && op(e) > 0.5; };
  const texts = []; if (root) { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.textContent.replace(/\\s+/g, ' ').trim(); if (t && vis(n.parentElement)) texts.push(t.slice(0, 50)); } }
  const counter = (texts.find((t) => /^\\d+ \\/ \\d+$/.test(t)) || ([...document.querySelectorAll('*')].map((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim()).find((t) => /^\\d+ \\/ \\d+$/.test(t))) || null);
  const heads = root ? [...root.querySelectorAll('h2, h3')].filter(vis).map((h) => h.textContent.replace(/\\s+/g, ' ').trim().slice(0, 40)) : [];
  return { counter, heads, texts: [...new Set(texts)] };`);
const NEXT = () => { const b = [...document.querySelectorAll('button[aria-label]')].find((x) => /^Next page/.test(x.getAttribute('aria-label')) && x.getBoundingClientRect().width > 0); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

test('[RWD] an upright tablet (820x1180, 1024x1366): Spectrum\'s phone pages 1 to 5, turned to the side and back, are drawn again (the same page, its headings, the papers on page 5)', {
  tag: ['@guard'], annotation: [waiting('the fix of Spectrum\'s last phone page after a turn'), ...finding(`${REPORT}, F2: page 5/5 shows no heading and no paper after a turn to the side and back, 8 of 8 (1, 3, 6, 12 s)`), ...plan('RWD-02', 'NAV-02')],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'tablet-upright', 'one run, its own windows');
  test.setTimeout(900_000);
  const rows = []; const seen = [];
  for (const [up, side] of [['820x1180', '1180x820'], ['1024x1366', '1366x1024']]) {
    for (let k = 1; k <= 5; k += 1) {
      await opened(browser, info, DEVICES['tablet-upright'], up, `spectrum turn ${up} p${k}`, async (ctx) => {
        const page = await ctx.newPage();
        await arriveAt(page, '/spectrum'); await page.waitForTimeout(1500);
        for (let i = 1; i < k; i += 1) { const n = await page.evaluate(NEXT); if (!n) break; await page.touchscreen.tap(n.x, n.y); await page.waitForTimeout(1500); }
        const before = await page.evaluate(SPECTRUM);
        const [sw, sh] = side.split('x').map(Number); const [uw, uh] = up.split('x').map(Number);
        await page.setViewportSize({ width: sw, height: sh }); await page.waitForTimeout(2500);
        await page.setViewportSize({ width: uw, height: uh }); await page.waitForTimeout(3000);
        const after = await page.evaluate(SPECTRUM);
        const lostHeads = before.heads.filter((h) => !after.heads.includes(h));
        const where = `${up} page ${k} (${before.counter ?? 'no counter'})`;
        if (!before.texts.length) rows.push(`${where}: nothing drawn before the turn (harness)`);
        else if (after.counter !== before.counter || lostHeads.length || after.texts.length < 0.8 * before.texts.length) rows.push(`${where}: after the turn ${after.counter ?? 'no counter'}, ${after.texts.length} texts drawn of ${before.texts.length} before${lostHeads.length ? `, headings gone: ${lostHeads.join(', ')}` : ''}`);
        else seen.push(`${where}: ${after.texts.length} texts after the turn`);
      });
    }
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'after a turn to the side and back, the same page with its headings and at least 80 % of its texts drawn')).toEqual([]);
});

/** The Twin's model column (#switch-model) and the DEMO link (#ytb-demo): their boxes and the overlap. */
const TWIN_DEMO = () => {
  const m = document.querySelector('#switch-model'); const d = document.querySelector('#ytb-demo a') || document.querySelector('#ytb-demo');
  if (!m || !d) return { missing: !m ? '#switch-model' : '#ytb-demo' };
  const a = m.getBoundingClientRect(); const b = d.getBoundingClientRect();
  const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left); const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return { model: [a.left, a.top, a.width, a.height].map(Math.round), demo: [b.left, b.top, b.width, b.height].map(Math.round), overlap: ox > 1 && oy > 1 ? [Math.round(ox), Math.round(oy)] : null };
};

test('[RWD] the phone deck\'s Digital Twin at 768x1024, 1024x1366 (upright tablets) and 375x667 (phone): the model column does not overlap "DEMO"', {
  tag: ['@guard'], annotation: [waiting('the fix of the model column\'s height cap on 3:4 windows (twin-deck)'), ...finding(`${REPORT}, F3: the model thumbnail and its marks over "DEMO" at 768x1024 and 1024x1366, 3 of 3 each; at 375x667 on the build before too`), ...plan('RWD-02')],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'tablet-upright', 'one run, its own windows');
  test.setTimeout(300_000);
  const rows = []; const seen = [];
  for (const [size, d] of [['768x1024', DEVICES['tablet-upright']], ['1024x1366', DEVICES['tablet-upright']], ['375x667', DEVICES.phone]]) {
    await opened(browser, info, d, size, `twin demo ${size}`, async (ctx) => {
      const page = await ctx.newPage();
      await arriveAt(page, '/digitaltwin');
      for (let quiet = 0, t0 = Date.now(); quiet < 3 && Date.now() - t0 < 60_000;) { const busy = await page.evaluate(() => document.querySelectorAll('.loading-text').length > 0); quiet = busy ? 0 : quiet + 1; await page.waitForTimeout(500); }
      await page.waitForTimeout(2000);
      const r = await page.evaluate(TWIN_DEMO);
      if (r.missing) rows.push(`${size}: no ${r.missing} on the page`);
      else if (r.overlap) rows.push(`${size}: the model column ${r.model.join(',')} overlaps DEMO ${r.demo.join(',')} by ${r.overlap.join('x')} px`);
      else seen.push(`${size}: apart (model ${r.model.join(',')}, DEMO ${r.demo.join(',')})`);
    });
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'the model column and DEMO apart (no overlap above 1 px)')).toEqual([]);
});

/** The phone menu button, and (after it is pressed) the close button at its place: boxes and their largest svg. */
const MENU_BOX = () => { const b = document.querySelector('button[aria-label="Menu"]'); if (!b) return null; const r = b.getBoundingClientRect(); const s = [...b.querySelectorAll('svg')].map((x) => x.getBoundingClientRect()).sort((p, q) => q.width - p.width)[0]; return { box: [r.left, r.top, r.width, r.height], ring: s ? [s.left, s.top, s.width, s.height] : null }; };
const CLOSE_BOX = (at) => {
  const cands = [...document.querySelectorAll('button')].filter((b) => /close/i.test(b.getAttribute('aria-label') || '') && b.getBoundingClientRect().width > 0);
  const near = cands.map((b) => { const r = b.getBoundingClientRect(); return { b, r, d: Math.hypot(r.left + r.width / 2 - at[0], r.top + r.height / 2 - at[1]) }; }).sort((p, q) => p.d - q.d)[0];
  if (!near || near.d > 40) return null;
  const s = [...near.b.querySelectorAll('svg')].map((x) => x.getBoundingClientRect()).sort((p, q) => q.width - p.width)[0];
  return { box: [near.r.left, near.r.top, near.r.width, near.r.height], ring: s ? [s.left, s.top, s.width, s.height] : null };
};

test('[RWD] an upright tablet (744x1133, 768x1024, 820x1180, 1024x1366): the phone menu\'s close button is the size of the menu button it replaces, its box and its ring (as at 390x844)', {
  tag: ['@guard'], annotation: [waiting('the close button in the deck\'s unit (SiteMenu MenuCloseSVG)'), ...finding(`${REPORT}, F4: at 1024x1366 the menu button 75 px with a 75 px ring, the close ring about 40 px in a 68 px box; 744: 55 against 50`), ...plan('RWD-02')],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'tablet-upright', 'one run, its own windows');
  test.setTimeout(300_000);
  const rows = []; const seen = [];
  for (const [size, d] of [['390x844', DEVICES.phone], ['744x1133', DEVICES['tablet-upright']], ['768x1024', DEVICES['tablet-upright']], ['820x1180', DEVICES['tablet-upright']], ['1024x1366', DEVICES['tablet-upright']]]) {
    await opened(browser, info, d, size, `menu close ${size}`, async (ctx) => {
      const page = await ctx.newPage();
      await arriveAt(page, '/'); await page.waitForTimeout(1000);
      const m = await page.evaluate(MENU_BOX);
      if (!m) { rows.push(`${size}: no menu button`); return; }
      await page.touchscreen.tap(m.box[0] + m.box[2] / 2, m.box[1] + m.box[3] / 2); await page.waitForTimeout(1200);
      const c = await page.evaluate(CLOSE_BOX, [m.box[0] + m.box[2] / 2, m.box[1] + m.box[3] / 2]);
      const r1 = (a) => (a ? a.map((v) => Math.round(v)).join(',') : 'none');
      if (!c) { rows.push(`${size}: no close button at the menu button's place`); return; }
      const off = (a, b) => (a && b ? Math.max(Math.abs(a[2] - b[2]), Math.abs(a[3] - b[3]), Math.abs(a[0] + a[2] / 2 - b[0] - b[2] / 2), Math.abs(a[1] + a[3] / 2 - b[1] - b[3] / 2)) : Infinity);
      const say = `${size}: menu box ${r1(m.box)} ring ${r1(m.ring)}; close box ${r1(c.box)} ring ${r1(c.ring)}`;
      if (off(m.box, c.box) > 2 || off(m.ring, c.ring) > 2) rows.push(say); else seen.push(say);
    });
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'the close button\'s box and ring each within 2 px of the menu button\'s, size and centre')).toEqual([]);
});

/** Every tap-area element in the window: its touch area (the ::before a coarse pointer gets) and the controls it
 *  overlaps by more than 1 px each way (the layout worker's tap-areas.mjs, the overlap made strict). */
const TAP_AREAS = () => {
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const ctrls = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), [role=button]')].filter((c) => { const r = c.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth)) return false; const t = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))); return Boolean(t && (t === c || c.contains(t))); });
  const name = (e) => (e.getAttribute('aria-label') || e.textContent || e.getAttribute('href') || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 28);
  return [...document.querySelectorAll('.tap-area')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && getComputedStyle(e).visibility !== 'hidden' && !hidden(e); }).map((e) => {
    const cs = getComputedStyle(e); const positioned = cs.position !== 'static'; const r = e.getBoundingClientRect();
    // The ::before's own box (the Spectrum worker, 2026-11-19, its tap-areas-real.mjs): its computed left and top (or
    // right and bottom) inside the element's padding box plus its transform's translation. A fitted area is not centred
    // on its element (the row arrows, the podcast and social logos, Spectrum's "more", the sponsor logos), so a centred
    // box drew areas over cards where the real ones are not. Every length is in the element's own CSS px, scaled by how
    // large the element is drawn (the phone version is drawn scaled on an upright tablet).
    const pb = getComputedStyle(e, '::before'); const k = e.offsetWidth ? r.width / e.offsetWidth : 1;
    const aw = (parseFloat(pb.width) || 0) * k; const ah = (parseFloat(pb.height) || 0) * k;
    let area;
    if (positioned) {
      const m = pb.transform && pb.transform !== 'none' ? new DOMMatrixReadOnly(pb.transform) : new DOMMatrixReadOnly();
      const x = pb.left !== 'auto' ? parseFloat(pb.left) || 0 : pb.right !== 'auto' ? e.clientWidth - (parseFloat(pb.right) || 0) - aw / k : 0;
      const y = pb.top !== 'auto' ? parseFloat(pb.top) || 0 : pb.bottom !== 'auto' ? e.clientHeight - (parseFloat(pb.bottom) || 0) - ah / k : 0;
      area = { left: r.left + (e.clientLeft + x + m.e) * k, top: r.top + (e.clientTop + y + m.f) * k, w: aw, h: ah };
    } else { let cb = e.parentElement; while (cb && getComputedStyle(cb).position === 'static') cb = cb.parentElement; const b = (cb || document.documentElement).getBoundingClientRect(); area = { left: b.left + b.width / 2 - aw / 2, top: b.top + b.height / 2 - ah / 2, w: aw, h: ah }; }
    const own = e.matches('a[href], button, input, [role=button]') ? e : e.closest('a[href], button, input, [role=button]');
    const overlaps = !aw ? [] : ctrls.filter((c) => c !== own && !e.contains(c) && !c.contains(e)).filter((c) => { const b = c.getBoundingClientRect(); const ox = Math.min(b.right, area.left + area.w) - Math.max(b.left, area.left); const oy = Math.min(b.bottom, area.top + area.h) - Math.max(b.top, area.top); return ox > 1 && oy > 1; }).map(name);
    return { el: name(own || e), positioned, area: aw ? `${Math.round(aw)}x${Math.round(ah)} at ${Math.round(area.left - r.left)},${Math.round(area.top - r.top)}` : 'none', overlaps };
  });
};

test('[RWD] at the phone\'s window (390x844), an upright tablet\'s (744x1133, 768x1024, 820x1180, 1024x1366) and a tablet\'s on its side (1024x768, 1180x820, 1366x1024): no tap-area touch area overlaps another control by more than 1 px, on every section and /news and /podcast', {
  tag: ['@guard'], annotation: [waiting('the touch areas made positioned and kept off their neighbours (the layout worker, in progress: Insights\' small arrows and podcast icons, Spectrum\'s "more", the player\'s buttons against the email field)'), ...finding(`${REPORT}, F1's cause: the mail link's touch area, not positioned, sized against a far larger ancestor, covered Connect's band; the layout worker's tap-areas.mjs`), ...plan('RWD-06')],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'tablet-side', 'one run, its own windows');
  test.setTimeout(2_400_000);
  const routes = [...SECTIONS.map((s) => s.href), '/news', '/podcast'];
  const rows = []; let areas = 0;
  for (const [size, d] of [['390x844', DEVICES.phone], ['744x1133', DEVICES['tablet-upright']], ['768x1024', DEVICES['tablet-upright']], ['820x1180', DEVICES['tablet-upright']], ['1024x1366', DEVICES['tablet-upright']], ['1024x768', DEVICES['tablet-side']], ['1180x820', DEVICES['tablet-side']], ['1366x1024', DEVICES['tablet-side']]]) {
    for (const route of routes) {
      await opened(browser, info, d, size, `tap areas ${size} ${route}`, async (ctx) => {
        const page = await ctx.newPage();
        await arriveAt(page, route); await page.waitForTimeout(1500);
        const list = await page.evaluate(TAP_AREAS); areas += list.length;
        for (const a of list) if (a.overlaps.length) rows.push(`${size} ${route} "${a.el}" (${a.positioned ? 'positioned' : 'NOT positioned'}, touch area ${a.area}) over ${a.overlaps.slice(0, 3).join(' | ')}`);
      });
    }
  }
  // Every overlap, kept whole and grouped by page and control (the windows it shows in), so a red row can be sorted by
  // owner without a second run: the measured line keeps only the first ten.
  const groups = {};
  for (const r of rows) { const m = r.match(/^(\S+) (\S+) "([^"]*)" (.*)$/); if (!m) continue; const ctl = /^https?:/.test(m[3]) ? `a link to ${new URL(m[3]).host}` : m[3]; const k = `${m[2]} "${ctl}"`; (groups[k] ??= new Set()).add(m[1]); }
  test.info().annotations.push({ type: 'measured-detail', description: Object.entries(groups).map(([k, s]) => `${k} at ${[...s].join(', ')}`).join('; ') || 'none' });
  expect(rows, measured(rows.length ? `${rows.length} overlaps: ${rows.slice(0, 10).join('; ')}${rows.length > 10 ? '; ...' : ''}` : `${areas} touch areas, none over another control`, 'no tap-area touch area over another control by more than 1 px each way')).toEqual([]);
});
