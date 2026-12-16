// The layout worker's last list (roadmap/w1-tree 24fc809, port 4565; the lead, 2026-11-18), each guard measured against
// his site (4540): the phone Portfolio's one-liners inside their tiles, Connect's paragraph line height, the contact
// block's keyboard re-entry. Its readers are the worker's (its run of 2026-11-18, scripts/pf-oneliners, lh-probe,
// band-reentry). The tablet's Portfolio taps are in w1-tree-final.tablet.spec.mjs.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { ORIGINAL, ORIGINAL_IS_LOCAL, SITE } from '../../lib/site.mjs';

const WAITING = { type: 'waited', description: 'roadmap/w1-tree 24fc809 (the layout worker\'s last list), not on the preview yet' };
const LIST = 'the layout worker\'s list of 2026-11-18, measured against his site (its run of 2026-11-18, logs/)';
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);
const ctx = (browser, info, width, height, extra = {}) => guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name, ...extra }, info.workerIndex, `${width}x${height}`);

/** Every one-liner drawn (opacity above 0.5 with its ancestors; the other pages' one-liners stay in the box at opacity 0)
 *  with its lines (line boxes grouped by their top), how far its words reach past its tile, whether the window's edge
 *  cuts it, and which other text it overlaps: a neighbour's one-liner or any company name or other words in the grid,
 *  its own tile's name included (line boxes overlapping by more than 0.5 px each way). */
const ONELINERS = () => {
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const shown = (p) => { if (hidden(p)) return 0; let o = 1; for (let q = p; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return 0; o *= +c.opacity; } return o; };
  const descs = [...document.querySelectorAll('.fund-desc')].filter((p) => { const r = p.getBoundingClientRect(); return r.width > 0 && r.top < innerHeight && r.bottom > 0 && shown(p) > 0.5; });
  const rectsOf = (node) => { const rg = document.createRange(); rg.selectNodeContents(node); return [...rg.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5); };
  // Every other piece of text in the grid that is drawn: the names, the other one-liners.
  const grid = descs[0]?.closest('[class*="grid"]') ?? document.body;
  const others = []; const w = document.createTreeWalker(grid, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (!n.textContent.trim() || !n.parentElement || shown(n.parentElement) <= 0.5) continue; const own = n.parentElement.closest('.fund-desc'); others.push({ desc: own, text: n.textContent.trim().slice(0, 24), rects: rectsOf(n) }); }
  return descs.map((p) => {
    const tile = p.closest('a, [class*="grid"] > div') ?? p.parentElement; const tr = tile.getBoundingClientRect();
    const lines = rectsOf(p); const left = Math.min(...lines.map((r) => r.left)); const right = Math.max(...lines.map((r) => r.right));
    const tops = []; for (const r of lines) if (!tops.some((t) => Math.abs(t - r.top) < 2)) tops.push(r.top);
    const hit = others.filter((o) => o.desc !== p).filter((o) => o.rects.some((q) => lines.some((r) => Math.min(r.right, q.right) - Math.max(r.left, q.left) > 0.5 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 0.5))).map((o) => o.text);
    return { text: p.textContent.trim().replace(/\s+/g, ' '), short: p.textContent.trim().slice(0, 30), lines: tops.length, over: Math.round(Math.max(tr.left - left, right - tr.right, 0) * 10) / 10, cutByWindow: left < -0.5 || right > innerWidth + 0.5, right: Math.round(right * 10) / 10, hit: [...new Set(hit)] };
  });
};

/** All pages of the phone Portfolio on `page` (at most three), by its next-page control: every one-liner by its words. */
async function readPortfolio(page) {
  const all = new Map();
  for (let pg = 1; pg <= 3; pg += 1) {
    const ol = await page.evaluate(ONELINERS);
    for (const o of ol) if (!all.has(o.text)) all.set(o.text, { ...o, page: pg });
    // The next page by its control: the preview labels it "Next page, k of N"; his site draws the same row of controls
    // unlabelled, the next-page arrow fourth from the left. A page is told by its one-liners' words.
    const first = ol.map((o) => o.text).join('|');
    const next = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button[aria-label]')].find((x) => /^Next page/.test(x.getAttribute('aria-label')) && x.getBoundingClientRect().width > 0);
      const e = b ?? [...document.querySelectorAll('svg')].filter((x) => { const r = x.getBoundingClientRect(); return r.width > 8 && r.top > innerHeight * 0.85; }).sort((p, q) => p.getBoundingClientRect().left - q.getBoundingClientRect().left)[3];
      if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2];
    });
    if (!next) break;
    await page.touchscreen.tap(...next);
    let now = first; for (let i = 0; i < 8 && now === first; i += 1) { await page.waitForTimeout(500); now = (await page.evaluate(ONELINERS)).map((o) => o.text).join('|'); }
    await page.waitForTimeout(800);
    if (now === first || !/\/portfolio$/.test(await page.evaluate(() => location.pathname))) break;
  }
  return all;
}

// The lead's ruling of 2026-11-20 (515754b reverted in 0cf989e): the phone Portfolio's one-liners are his, drawn as his
// site draws them; on 4540 "Gene Therapy and Delivery Platform" runs past its tile and ends at 352.8, 364.1 and 375.3 px
// at 360, 375 and 390. So his site is read in the same run (lib/site.mjs ORIGINAL), and each one-liner, matched by its
// words, must have his number of lines, not be cut by the window's edge, and overlap no other text (a neighbour's
// one-liner, a company name); past its own tile only where his is.
test('[RWD] phone Portfolio at 360, 375 and 390 px: every one-liner as his: his number of lines, none cut by the window, none over a neighbour\'s text or a company name, past its tile only where his is', {
  tag: ['@guard'], annotation: [WAITING, ...finding(LIST, 'pf-oneliners-4540'), ...finding('the lead, 2026-11-20: his one-liners on one line at 360, 375 and 390, none cut by the screen edge, none touching a neighbour or a company name'), ...plan('RWD-02')],
}, async ({ browser }, info) => {
  only(info, ['phone']);
  test.setTimeout(420_000);
  const rows = []; const seen = [];
  if (!ORIGINAL_IS_LOCAL) rows.push(`harness: IDLIFE_ORIGINAL_SITE ${ORIGINAL} is not a local build`);
  for (const [w, h] of [[360, 640], [375, 667], [390, 844]]) {
    let his = new Map();
    if (ORIGINAL_IS_LOCAL) {
      const o = await ctx(browser, info, w, h);
      try {
        const hp = await o.context.newPage();
        await hp.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', String(Date.now())); } catch {} });
        await hp.goto(`${ORIGINAL}/portfolio`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        for (let i = 0; i < 40 && !(await hp.evaluate(ONELINERS)).length; i += 1) await hp.waitForTimeout(500);
        await hp.waitForTimeout(1200);
        his = await readPortfolio(hp);
      } finally { await o.close(); }
    }
    const g = await ctx(browser, info, w, h);
    try {
      const page = await g.context.newPage(); await arriveAt(page, '/portfolio'); await page.waitForTimeout(1200);
      const ours = await readPortfolio(page);
      const bad = [];
      for (const o of ours.values()) {
        const m = his.get(o.text);
        const where = `${w}px page ${o.page} "${o.short}"`;
        if (o.cutByWindow) bad.push(`${where}: cut by the window's edge (its words end at ${o.right} px)`);
        if (o.hit.length) bad.push(`${where}: over ${o.hit.join(', ')}`);
        if (!m) { if (his.size) bad.push(`${where}: not on his site at this width`); continue; }
        if (o.lines !== m.lines) bad.push(`${where}: ${o.lines} line(s), his ${m.lines}`);
        if (o.over > 0.5 && m.over <= 0.5) bad.push(`${where}: ${o.over} px past its tile, his within it`);
      }
      if (bad.length) rows.push(...bad);
      seen.push(`${w}px: ${ours.size} one-liners (his ${his.size}); past their tile: ${[...ours.values()].filter((o) => o.over > 0.5).map((o) => `"${o.short}" ${o.over} px (his ${his.get(o.text)?.over ?? '?'} px)`).join(', ') || 'none'}`);
    } finally { await g.close(); }
  }
  test.info().annotations.push({ type: 'measured-detail', description: seen.join('; ') });
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'every one-liner with his number of lines, none cut by the window, none over other text, past its tile only where his is (his site read in the same run)')).toEqual([]);
});

/** His Connect paragraph at the two windows (lh-probe, 4540): its font size and line height. */
const LH = { '1024x768': { font: 10.6662, lh: 12.7995 }, '1280x800': { font: 13.3328, lh: 15.9994 } };
test('[VIS] Connect\'s paragraph has his line height at 1024x768 and 1280x800', {
  tag: ['@guard'], annotation: [WAITING, ...finding(LIST, 'lh-probe on 4540: 12.80 px at 1024x768, 16.00 px at 1280x800; aa44969 14.67 and 18.33'), ...plan('VIS-02')],
}, async ({ browser }, info) => {
  only(info, ['laptop']);
  test.setTimeout(180_000);
  const rows = []; const seen = [];
  for (const [size, want] of Object.entries(LH)) {
    const [w, h] = size.split('x').map(Number);
    const g = await ctx(browser, info, w, h);
    try {
      const page = await g.context.newPage(); await arriveAt(page, '/connect');
      // The paragraph: "Deep Roots in Both East & West ..." (the worker's lh-probe reads the same element).
      const p = await page.evaluate(() => {
        const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
        const e = [...document.querySelectorAll('p')].find((x) => /^Deep Roots in Both East/.test(x.textContent.trim()) && x.getBoundingClientRect().width > 0 && !hidden(x));
        if (!e) return null; const c = getComputedStyle(e); return { font: parseFloat(c.fontSize), lh: parseFloat(c.lineHeight), text: e.textContent.trim().slice(0, 30) };
      });
      if (!p) rows.push(`${size}: no "Deep Roots in Both East" paragraph on Connect`);
      // The bar is the line height (the worker's list); the font size is printed, and held by the font guards.
      else if (Math.abs(p.lh - want.lh) > 0.1) rows.push(`${size} "${p.text}": line height ${p.lh} px (his: ${want.lh}); font ${p.font} px`);
      else seen.push(`${size}: line height ${p.lh} px (his ${want.lh}); font ${p.font} px`);
    } finally { await g.close(); }
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'his line height within 0.1 px at both windows')).toEqual([]);
});

test('[NAV] Connect\'s contact block at 1440x900: Tab, Enter, Tab lands in it; Shift+Tab then Tab lands in it again; no control of it is left at tabindex -1; from Submit, Tab then Shift+Tab returns to Submit', {
  tag: ['@guard'], annotation: [WAITING, ...finding(LIST, 'band-reentry: before the fix, leaving it by Shift+Tab set tabindex -1 on 12 of 12 of its controls and Tab could not come back'), ...plan('NAV-08')],
}, async ({ page }, info) => {
  only(info, ['laptop']);
  test.setTimeout(150_000);
  await page.goto(`${SITE}/connect`, { waitUntil: 'domcontentloaded' }); await arriveAt(page, '/connect'); await page.waitForTimeout(2000);
  // The block: the nearest element holding both its first link (YOUTUBE) and its Submit (both builds).
  const STATE = () => {
    const yt = [...document.querySelectorAll('a')].find((a) => /^\s*youtube\s*$/i.test(a.textContent || ''));
    const sub = [...document.querySelectorAll('input, button')].find((e) => /^submit$/i.test((e.value || e.textContent || '').trim()));
    // The block: the preview marks it (data-section-of="connect_page", the worker's band-reentry); on his site the
    // nearest element holding both its first link (YOUTUBE) and its Submit.
    let block = document.querySelector('[data-section-of="connect_page"]');
    if (!block) { block = yt; while (block && sub && !block.contains(sub)) block = block.parentElement; }
    const a = document.activeElement;
    const ctrls = block ? [...block.querySelectorAll('a[href], button, input:not([type=hidden])')] : [];
    return { inBlock: Boolean(block && a && block.contains(a)), minus: ctrls.filter((e) => e.getAttribute('tabindex') === '-1').length, total: ctrls.length, label: a ? (a.getAttribute('aria-label') || a.value || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24) : '' };
  };
  const rows = []; const steps = [];
  const key = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(250); const s = await page.evaluate(STATE); steps.push(`${k}: ${s.label || 'the page'}${s.inBlock ? ' (in it)' : ''}`); return s; };
  await key('Tab'); await key('Enter'); let s = await key('Tab');
  if (!s.inBlock) rows.push(`Tab, Enter, Tab: on "${s.label}", not in the block`);
  // A control the block keeps out of the Tab order by its own design is not the fault: only one that gets tabindex -1
  // when the focus leaves is (the worker's band-reentry: 1 of 12 before any press on the preview, 12 of 12 after
  // leaving on the build before the fix).
  const base = s.minus;
  await key('Shift+Tab'); const out = await page.evaluate(STATE); s = await key('Tab');
  if (out.minus > base) rows.push(`after leaving it by Shift+Tab, ${out.minus} of its ${out.total} controls at tabindex -1 (${base} before)`);
  if (!s.inBlock) rows.push(`Shift+Tab then Tab: on "${s.label}", not back in the block`);
  // Walk to Submit, one Tab past it, then back.
  for (let i = 0; i < 16; i += 1) { s = await page.evaluate(STATE); if (/^submit$/i.test(s.label)) break; await key('Tab'); }
  if (!/^submit$/i.test(s.label)) rows.push('Submit not reached by Tab from inside the block');
  else { await key('Tab'); const after = await page.evaluate(STATE); s = await key('Shift+Tab'); if (after.minus > base) rows.push(`after leaving it forward, ${after.minus} controls at tabindex -1 (${base} before)`); if (!/^submit$/i.test(s.label)) rows.push(`from Submit, Tab then Shift+Tab: on "${s.label}"`); }
  expect(rows, measured(rows.join('; ') || steps.join('; '), 'the block entered and re-entered by Tab, none of its controls left at tabindex -1, Submit returned to')).toEqual([]);
});

// The hero wordmark's keyboard stop (roadmap/w1-perf ca809fd, port 4582; the lead, 2026-11-18).
const NAMES = { en: 'Immortal Dragons, A Purpose-Driven Longevity Fund', cn: '不朽真龙, 长寿使命驱动基金' };
test('[NAV] the hero wordmark is one more Tab stop on / (none on /spectrum): Enter and Space swap it with the 800 ms rule, its name follows the language, the ring only on keyboard focus', {
  tag: ['@guard'], annotation: [WAITING, { type: 'waited', description: 'roadmap/w1-perf ca809fd (the hero wordmark\'s keyboard stop)' }, ...finding('the lead, 2026-11-18: one more stop on / and none on /spectrum; Enter and Space swap with the 800 ms rule; the ring only on keyboard focus; its name "Immortal Dragons, A Purpose-Driven Longevity Fund" in English and "不朽真龙, 长寿使命驱动基金" in Chinese'), ...plan('NAV-11')],
}, async ({ page }, info) => {
  only(info, ['laptop']);
  test.setTimeout(150_000);
  const rows = []; const seen = [];
  const FOCUSED = () => { const a = document.activeElement; if (!a || a === document.body) return null; const c = getComputedStyle(a); return { name: a.getAttribute('aria-label') || '', tag: a.tagName, ring: c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0 || /\d/.test(c.boxShadow) }; };
  const stops = async (path, n) => { await arriveAt(page, path); const out = []; for (let i = 0; i < n; i += 1) { await page.keyboard.press('Tab'); out.push((await page.evaluate(FOCUSED))?.name ?? ''); } return out; };
  const home = await stops('/', 30);
  const at = home.findIndex((x) => x === NAMES.en || x === NAMES.cn);
  if (at < 0) rows.push('no stop named as the wordmark in the first 30 Tab stops on /'); else seen.push(`the wordmark is stop ${at + 1} on /`);
  const spectrum = await stops('/spectrum', 30);
  if (spectrum.some((x) => x === NAMES.en || x === NAMES.cn)) rows.push('a wordmark stop on /spectrum');
  if (at >= 0) {
    await arriveAt(page, '/'); for (let i = 0; i <= at; i += 1) await page.keyboard.press('Tab');
    let f = await page.evaluate(FOCUSED);
    if (!f?.ring) rows.push('no focus ring on the wordmark under keyboard focus');
    const before = f?.name;
    await page.keyboard.press('Enter'); await page.waitForTimeout(1200); f = await page.evaluate(FOCUSED);
    if (f?.name === before) rows.push(`Enter: the name stayed "${before}"`); else seen.push(`Enter: "${before}" to "${f?.name}"`);
    await page.keyboard.press('Space'); await page.waitForTimeout(300); await page.keyboard.press('Space'); await page.waitForTimeout(1200);
    const g2 = await page.evaluate(FOCUSED);
    if (g2?.name !== before) rows.push(`Space twice 300 ms apart: the second was not ignored (the name "${g2?.name}")`); else seen.push('Space swapped once, the second within 800 ms ignored');
    // A click is not keyboard focus: no ring.
    await page.mouse.click(330, 395); await page.waitForTimeout(400);
    const m = await page.evaluate(FOCUSED);
    if (m && (m.name === NAMES.en || m.name === NAMES.cn) && m.ring) rows.push('a click leaves the focus ring on the wordmark');
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'one stop on /, none on /spectrum, Enter and Space swap with the 800 ms rule, the name follows the language, the ring on keyboard focus only')).toEqual([]);
});

/** In the page: the content page's header text colour (its SUBSCRIBE control's text) and the page's text blocks below
 *  the header, top to bottom (the first few, with where each starts). */
const CONTENT_HEADER = () => {
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || hidden(e)) return false; for (let q = e; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false; } return true; };
  // SUBSCRIBE: the deepest element whose drawn words are SUBSCRIBE (its letters may each be a span, for a hover).
  const subscribeEl = (maxTop) => { const words = (e) => (e.innerText || '').replace(/\s+/g, '').toLowerCase(); const all = [...document.querySelectorAll('body *')].filter((e) => words(e) === 'subscribe' && e.getBoundingClientRect().top < maxTop && vis(e)); return all.find((e) => ![...e.children].some((k) => words(k) === 'subscribe')) ?? null; };
  const sub = subscribeEl(160);
  if (!sub) return { error: 'no SUBSCRIBE in the header' };
  const below = sub.getBoundingClientRect().bottom + 4;
  const blocks = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n && blocks.length < 6; n = w.nextNode()) {
    const t = n.textContent.replace(/\s+/g, ' ').trim(); const el = n.parentElement;
    if (t.length < 3 || !el || !vis(el)) continue;
    const rg = document.createRange(); rg.selectNodeContents(n); const r = [...rg.getClientRects()].find((x) => x.width > 1);
    if (r && r.top > below) blocks.push({ text: t.slice(0, 40), top: Math.round((r.top + scrollY) * 10) / 10 });
  }
  const h1el = [...document.querySelectorAll('h1')].find((e) => vis(e) && e.getBoundingClientRect().top > below);
  const h1 = h1el ? { text: h1el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40), top: Math.round((h1el.getBoundingClientRect().top + scrollY) * 10) / 10 } : null;
  return { color: getComputedStyle(sub).color, blocks, h1 };
};

// The content pages' header as his (the lead, 2026-11-20, merge/w1-b4 0a60246 and 5a54228): its text in the page's
// colour as his site draws it (#222, not black), and its row as tall as his (40 px on the phone), so the page under it
// starts where his starts (it sat 6 to 8 px lower). His site is read in the same run (lib/site.mjs ORIGINAL); the page's
// first text block below the header is matched by its words and must start within 1 px of his.
test('[VIS] content pages (/news, /podcast, an article, an episode): the header\'s text in his colour and the page under it where his starts (within 1 px)', {
  tag: ['@guard'], annotation: [{ type: 'waited', description: 'merge/w1-b4 0a60246 and 5a54228 (in the source from b007da4), until a build holds them' }, ...finding('the lead, 2026-11-20: the content pages\' header text in the page colour #222 as his, its phone row 40 px; the pages sat 6 to 8 px lower'), ...plan('VIS-02', 'NAV-04')],
}, async ({ browser }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(300_000);
  const rows = []; const seen = [];
  if (!ORIGINAL_IS_LOCAL) rows.push(`harness: IDLIFE_ORIGINAL_SITE ${ORIGINAL} is not a local build`);
  const { width, height } = info.project.use.viewport;
  // /podcast/56 (taken out by name by the lead on 2026-11-20 while the cause was open; found the same day): the only box
  // above his h1 that differs between the suite's context and a plain browser is the episode logo,
  // https://cdn.id.life/audio/idfm_logo.webp. His <img class="mx-auto w-24 ..."> has no box of its own, so its height is
  // the picture's: 96 px for the real 2144x2144 picture, 54 px for the suite's 800x450 placeholder, 42 px exactly, which
  // is 241.9 - 199.9. The build's carries aspect-square and object-cover, so it is 96 px either way. Since 2026-11-20
  // every placeholder keeps its picture's intrinsic size (lib/image-size.mjs), so no picture is read for real here.
  for (const route of ['/news', '/podcast', '/news/immortal-dragons-news-and-updates', '/podcast/56']) {
    const read = async (base) => {
      const g = await ctx(browser, info, width, height);
      try {
        const p = await g.context.newPage();
        await p.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', String(Date.now())); } catch {} });
        await p.goto(`${base}${route}`, { waitUntil: 'load', timeout: 60_000 }); await p.waitForTimeout(3000);
        // Read once the page has stopped moving: two reads a second apart with the same first blocks (his /podcast/56
        // drew its title at 199.9 px and then at 242 px, as the build does, once his page had laid itself out).
        let last = await p.evaluate(CONTENT_HEADER);
        for (let i = 0; i < 10; i += 1) { await p.waitForTimeout(1000); const now = await p.evaluate(CONTENT_HEADER); if (JSON.stringify(now) === JSON.stringify(last)) return now; last = now; }
        return last;
      } finally { await g.close(); }
    };
    const his = ORIGINAL_IS_LOCAL ? await read(ORIGINAL) : null;
    const ours = await read(SITE);
    if (ours.error || !his || his.error) { rows.push(`${route}: ${ours.error ?? his?.error ?? 'his site not read'}`); continue; }
    if (ours.color !== his.color) rows.push(`${route}: the header's text ${ours.color}, his ${his.color}`);
    // Where both pages have a drawn h1 under the header, the page under it is its h1; otherwise his first text block,
    // matched by its words.
    const first = his.h1 && ours.h1 ? his.h1 : his.blocks[0];
    const mine = his.h1 && ours.h1 ? ours.h1 : first ? ours.blocks.find((b) => b.text === first.text) : null;
    if (!first) rows.push(`${route}: no text under his header`);
    else if (!mine) rows.push(`${route}: his first text under the header "${first.text}" is not under the build's (its first: "${ours.blocks[0]?.text ?? 'none'}")`);
    else if (Math.abs(mine.top - first.top) > 1) rows.push(`${route}: "${first.text}" starts at ${mine.top} px, his at ${first.top} px`);
    seen.push(`${route}: colour ${ours.color} (his ${his.color}); "${first?.text ?? '?'}" at ${mine?.top ?? '?'} px (his ${first?.top ?? '?'})`);
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'his header colour, and his first text under the header within 1 px of where his starts, on every content page')).toEqual([]);
});

/** In the page: the phone header's three marks in the top 120 px: the logo (the leftmost svg or picture over 20 px wide),
 *  SUBSCRIBE (its text's line boxes) and the menu icon (the rightmost svg 12 to 48 px wide), each by its box. The logo is
 *  the leftmost mark named a logo (an id or a picture's address with "logo", or the wordmark's viewBox), 16 to 220 px
 *  wide: a picture across the screen is not it. */
const PHONE_HEADER = () => {
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.top > 120 || r.bottom < 0 || hidden(e)) return false; for (let q = e; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false; } return true; };
  const box = (r) => r && { left: Math.round(r.left * 10) / 10, top: Math.round(r.top * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
  const subscribeEl = (maxTop) => { const words = (e) => (e.innerText || '').replace(/\s+/g, '').toLowerCase(); const all = [...document.querySelectorAll('body *')].filter((e) => words(e) === 'subscribe' && e.getBoundingClientRect().top < maxTop && vis(e)); return all.find((e) => ![...e.children].some((k) => words(k) === 'subscribe')) ?? null; };
  const sub = subscribeEl(120);
  let subBox = null; if (sub) { const rg = document.createRange(); rg.selectNodeContents(sub); const rs = [...rg.getClientRects()].filter((r) => r.width > 1); if (rs.length) subBox = { left: Math.min(...rs.map((r) => r.left)), top: Math.min(...rs.map((r) => r.top)), width: Math.max(...rs.map((r) => r.right)) - Math.min(...rs.map((r) => r.left)), height: Math.max(...rs.map((r) => r.bottom)) - Math.min(...rs.map((r) => r.top)) }; }
  // On the phone header SUBSCRIBE is a drawing, not text, on both sites (an svg of viewBox 0 0 136 42; 29d2e6b and
  // 4540, 2026-11-20): taken by its box when no text reads SUBSCRIBE.
  if (!subBox) { const svg = [...document.querySelectorAll('svg[viewBox="0 0 136 42"]')].find(vis); if (svg) subBox = svg.getBoundingClientRect(); }
  const marks = [...document.querySelectorAll('svg, img')].filter(vis).map((e) => ({ e, r: e.getBoundingClientRect() }));
  // The logo alternates between the English wordmark and the Chinese mark (his 1A), in one place: whichever is drawn is
  // the leftmost mark of the header's row (16 to 220 px wide, in the top 120 px; his hero picture across the screen at
  // 0,48 is not it). The open probe of 2026-11-20: both sites draw it at 20,30.
  const logo = marks.filter(({ r }) => r.width >= 16 && r.width <= 220 && r.left < innerWidth / 2 && r.top < 80).sort((a, b) => a.r.left - b.r.left)[0];
  const menu = marks.filter(({ r }) => r.width >= 12 && r.width <= 48 && r.right > innerWidth * 2 / 3).sort((a, b) => b.r.right - a.r.right)[0];
  return { logo: box(logo?.r), subscribe: box(subBox), menu: box(menu?.r) };
};

// The experience's phone header row as his (the lead, 2026-11-20: the layout worker is putting the content pages' 40 px
// row, 0a60246, on the experience's phone header too): on the content pages the 44 px menu box made the row 44 px, so
// the logo, SUBSCRIBE and the menu icon sat 2 px lower and 2 to 4 px further left than on his site. Each of the three
// is held within 1 px of his, read in the same run (lib/site.mjs ORIGINAL), on / and on Insights at 390x844 and 375x667.
test('[VIS] phone: the experience\'s header row as his: the logo, SUBSCRIBE and the menu icon each within 1 px of his place', {
  tag: ['@guard'], annotation: [{ type: 'waited', description: 'the layout worker\'s 40 px row on the experience\'s phone header (after 0a60246), not merged yet' }, ...finding('the lead, 2026-11-20: the content pages\' phone row 40 px (0a60246); the same row is coming on the experience\'s phone header'), ...plan('VIS-02', 'NAV-04')],
}, async ({ browser }, info) => {
  only(info, ['phone']);
  test.setTimeout(300_000);
  const rows = []; const seen = [];
  if (!ORIGINAL_IS_LOCAL) rows.push(`harness: IDLIFE_ORIGINAL_SITE ${ORIGINAL} is not a local build`);
  for (const [w, h] of [[390, 844], [375, 667]]) {
    for (const route of ['/', '/insights']) {
      const read = async (base) => {
        const g = await ctx(browser, info, w, h);
        try {
          const p = await g.context.newPage();
          await p.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', String(Date.now())); } catch {} });
          if (base === SITE) await arriveAt(p, route); else { await p.goto(`${base}${route}`, { waitUntil: 'domcontentloaded', timeout: 60_000 }); await p.waitForTimeout(9000); }
          await p.waitForTimeout(1500);
          return await p.evaluate(PHONE_HEADER);
        } finally { await g.close(); }
      };
      const his = ORIGINAL_IS_LOCAL ? await read(ORIGINAL) : null;
      const ours = await read(SITE);
      const where = `${w}x${h} ${route}`;
      for (const k of ['logo', 'subscribe', 'menu']) {
        if (!ours[k] || !his?.[k]) { rows.push(`${where}: the ${k} not found (${ours[k] ? 'his' : 'the build\'s'})`); continue; }
        const dx = Math.round((ours[k].left - his[k].left) * 10) / 10; const dy = Math.round((ours[k].top - his[k].top) * 10) / 10;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) rows.push(`${where}: the ${k} at ${ours[k].left},${ours[k].top} (his ${his[k].left},${his[k].top}: ${dx > 0 ? '+' : ''}${dx} px across, ${dy > 0 ? '+' : ''}${dy} px down)`);
      }
      seen.push(`${where}: ${['logo', 'subscribe', 'menu'].map((k) => `${k} ${ours[k]?.left},${ours[k]?.top} (his ${his?.[k]?.left},${his?.[k]?.top})`).join(', ')}`);
    }
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'the logo, SUBSCRIBE and the menu icon each within 1 px of his, his site read in the same run')).toEqual([]);
});
