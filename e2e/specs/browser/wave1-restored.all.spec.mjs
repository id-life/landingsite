// What the owner had put back the way the original shows it stays that way (round i; the lead, 2026-11-16, on the UAT
// that day): no link to /about anywhere, the phone menu lists the seven sections only, the Influence Network legend stays
// on screen while its form is open, the article page shows "News > Article", and the news list's h1 is not painted.
// Each is green on the original (4540) as well, which is the point: the original is the reference.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { openExperience } from '../../lib/experience.mjs';
import { VISIBLE_BLOCKS } from '../../lib/visible-text.mjs';
import { SITE } from '../../lib/site.mjs';

const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);
const OWNER = 'the owner, 2026-11-16: "do not add new text that I never present before"; "I need all my original menu items to be on top"';
/**
 * The menu control: a named button, or the original's unnamed ones, as the text inventory opens them (in the experience
 * #mobile-nav div.ml-5, on a content page the div holding the 40 px menu icon).
 */
async function menuControl(page) {
  const b = page.getByRole('button', { name: /^(open )?(menu|navigation|菜单)/i }).filter({ visible: true }).first();
  if (await b.count()) return b;
  for (const sel of ['#mobile-nav div.ml-5', 'div.mobile\\:block:has(> svg.h-10)']) {
    const d = page.locator(sel).filter({ visible: true }).first();
    if (await d.count()) return d;
  }
  return null;
}
const dismissPopup = (page) => page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });

/** In the page: visible links to /about (a sighted visitor can see and click them). */
const ABOUT_LINKS = () => {
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  return [...document.querySelectorAll('a[href]')].filter((a) => {
    let u; try { u = new URL(a.href, location.href); } catch { return false; }
    if (u.pathname.replace(/\/$/, '') !== '/about') return false;
    const r = a.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || hidden(a)) return false;
    for (let q = a; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false; }
    return true;
  }).map((a) => (a.textContent || a.getAttribute('aria-label') || '').trim().slice(0, 40));
};

test('[CON] no page shows a link to /about (the original has no such page)', { tag: '@guard', annotation: [...finding(`round i: ${OWNER}; the UAT of 2026-11-16 links to /about nowhere`), ...plan('CON-01', 'NAV-04')] }, async ({ page }) => {
  test.setTimeout(240_000);
  await dismissPopup(page);
  const rows = [];
  for (const route of ['/', '/connect', '/news', '/news/immortal-dragons-news-and-updates', '/podcast', '/podcast/56', '/spectrum/disease-management']) {
    if (['/', '/connect'].includes(route)) await openExperience(page, route); else await page.goto(`${SITE}${route}`, { waitUntil: 'load' });
    await page.waitForTimeout(2500);
    const links = await page.evaluate(ABOUT_LINKS);
    // The menu: open it where there is a menu button (phone and tablet), and look again.
    const btn = await menuControl(page);
    if (btn) { await btn.click({ timeout: 5000 }).catch(() => {}); await page.waitForTimeout(1500); links.push(...(await page.evaluate(ABOUT_LINKS))); await page.keyboard.press('Escape').catch(() => {}); }
    if (links.length) rows.push(`${route}: ${[...new Set(links)].join(', ')}`);
  }
  expect(rows, measured(rows.join('; ') || 'no visible link to /about', 'no visible link to /about on any page, menus included')).toEqual([]);
});

test('[NAV] phone: the open menu lists the seven sections of the original and no other page', { tag: '@guard', annotation: [...finding(`round i: ${OWNER}; the UAT of 2026-11-16 lists the seven sections only`), ...plan('NAV-04')] }, async ({ page }, info) => {
  only(info, ['phone']);
  await dismissPopup(page);
  await openExperience(page, '/insights');
  await page.waitForTimeout(1200);
  const control = await menuControl(page);
  expect(control, 'a menu control on the phone header').toBeTruthy();
  await control.click({ timeout: 10_000 });
  // The items fade in one after another: read the visible text until it has not changed for 600 ms (at most 8 s). By
  // text, not by link: the original's menu items are not links.
  // Only the menu: the smallest box holding a visible MISSION and a visible CONNECT item (the page behind the overlay has
  // its own headings, such as Insights' PODCAST).
  const MENU_TEXTS = () => {
    const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
    const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || hidden(e)) return false; for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.1) return false; } return true; };
    const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(' ').replace(/\s+/g, ' ').trim();
    const leaves = [...document.querySelectorAll('body *')].filter((e) => own(e) && vis(e));
    const first = leaves.find((e) => /^MISSION/i.test(e.textContent.trim()));
    const last = leaves.find((e) => /^CONNECT\b/i.test(e.textContent.trim()) && first && e !== first);
    if (!first || !last) return [];
    let box = first; while (box && !box.contains(last)) box = box.parentElement;
    return box ? [...box.querySelectorAll('*')].filter((e) => own(e) && vis(e)).map((e) => e.textContent.replace(/\s+/g, ' ').trim()) : [];
  };
  const read = () => page.evaluate(MENU_TEXTS);
  let m = []; let same = 0; const t0 = Date.now();
  while (Date.now() - t0 < 8000 && same < 3) { const next = await read(); same = next.length && JSON.stringify(next) === JSON.stringify(m) ? same + 1 : 0; m = next; await page.waitForTimeout(200); }
  const SEVEN = [/^MISSION/i, /^PORTFOLIO/i, /^INSIGHTS/i, /^SPECTRUM/i, /^PRESENCE/i, /^DIGITAL TWIN/i, /^CONNECT/i];
  const missing = SEVEN.filter((re) => !m.some((t) => re.test(t))).map((re) => re.source.slice(1));
  // Other pages a menu could offer: what the overruled nine-item menu added (News, Podcast) and /about.
  const extra = m.filter((t) => /^(NEWS|PODCAST|ABOUT)\b/i.test(t));
  expect({ missing, extra }, measured(`menu items on screen: ${m.filter((t) => SEVEN.some((re) => re.test(t)) || /^(NEWS|PODCAST|ABOUT)\b/i.test(t)).join(', ') || 'none'}`, 'the seven sections, and no News, Podcast or About')).toEqual({ missing: [], extra: [] });
});

test('[NAV] /spectrum/influence-network: the legend stays on screen while the form is open (from 1440 px)', { tag: '@guard', annotation: [...finding('round i: the UAT of 2026-11-16 keeps the legend visible while the form is open, as the original'), ...plan('RWD-01', 'NAV-04')] }, async ({ page }, info) => {
  only(info, ['laptop']);
  await dismissPopup(page);
  await page.goto(`${SITE}/spectrum/influence-network`, { waitUntil: 'load' });
  // The form opens by itself after about 3 s on the original; since the owner's 6b (a40cd15, lib/owner-decisions.mjs
  // influence-form-on-click) the build waits for its own control, so after 5 s without a form the control is pressed.
  const formOpen = () => page.evaluate(() => [...document.querySelectorAll('input, textarea')].some((i) => { const r = i.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight; }));
  const byItself = await expect.poll(formOpen, { timeout: 5000 }).toBe(true).then(() => true, () => false);
  if (!byItself) await page.getByText(/^\s*be part of it\s*\+?\s*$/i).filter({ visible: true }).first().click({ timeout: 5000 }).catch(() => {});
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('input, textarea')].some((i) => { const r = i.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight; })), { timeout: 15_000, message: 'the form should open' }).toBe(true);
  await page.waitForTimeout(800);
  const texts = (await page.evaluate(VISIBLE_BLOCKS, 'viewport')).visible.map((b) => b.text);
  const legend = ['First impression is good', 'First impression is mixed', 'Person who inspired them'];
  const missing = legend.filter((l) => !texts.some((t) => t.toLowerCase().includes(l.toLowerCase())));
  expect(missing, measured(`legend lines on screen with the form open: ${legend.filter((l) => !missing.includes(l)).length} of 3${missing.length ? `; missing ${missing.join(', ')}` : ''}`, 'all three legend lines on screen while the form is open')).toEqual([]);
});

/**
 * In the page: the lines a visitor reads as `src` (a regular expression on the whole line). A line is the smallest
 * element whose visible text, joined across its inline and flex children with white space normalised, is that text,
 * shown (not display:none, not hidden, opacity above 0.05, a box on the page) and laid out on one row (every piece's
 * line box within half a line of the first). The original writes "News" in a link and "> Article" in one span; the
 * build an <ol> of three items (the 2026-11-17 breadcrumb, 1ec74fb): both read "News > Article".
 */
const LINES_READ = (src) => {
  const re = new RegExp(src, 'i');
  const text = (e) => (e.innerText ?? '').replace(/\s+/g, ' ').trim();
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const shown = (e) => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || hidden(e)) return false; for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false; } return true; };
  const oneRow = (e) => {
    const rects = []; const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { if (!w.currentNode.nodeValue.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(w.currentNode); rects.push(...[...rg.getClientRects()].filter((x) => x.width > 0.5 && x.height > 0.5)); }
    if (!rects.length) return false;
    const mid = (x) => x.top + x.height / 2; const h = Math.max(...rects.map((x) => x.height));
    return rects.every((x) => Math.abs(mid(x) - mid(rects[0])) <= h / 2);
  };
  return [...document.querySelectorAll('body *')]
    .filter((e) => re.test(text(e)) && ![...e.children].some((c) => re.test(text(c))) && shown(e) && oneRow(e))
    .map((e) => `${e.tagName.toLowerCase()}: ${text(e)}`);
};

test('[CON] the news article page shows "News > Article", as the original does', { tag: '@guard', annotation: [...finding('round i: the original shows "News > Article" on its article pages; the UAT of 2026-11-16 shows it again'), ...plan('SEO-02', 'CON-11')] }, async ({ page }) => {
  await dismissPopup(page);
  await page.goto(`${SITE}/news/immortal-dragons-news-and-updates`, { waitUntil: 'load' });
  await page.waitForTimeout(2000);
  // The visible line, whatever elements make it up (the lead, 2026-11-17: one text run is not what a visitor reads).
  const lines = await page.evaluate(LINES_READ, '^news\\s*>\\s*article$');
  expect(lines.length > 0, measured(lines.length ? `shown: ${lines[0]}` : 'not shown on one line', '"News > Article" visible on one line of the article page')).toBe(true);
});

test('[CON] /news: the page\'s h1 is not painted on screen, as on the original', { tag: '@guard', annotation: [...finding('round i: the original keeps the news list\'s h1 off the screen; the UAT of 2026-11-16 does again'), ...plan('SEO-02', 'CON-11')] }, async ({ page }) => {
  await dismissPopup(page);
  await page.goto(`${SITE}/news`, { waitUntil: 'load' });
  await page.waitForTimeout(2000);
  const h1 = await page.evaluate(() => { const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing'); return [...document.querySelectorAll('h1')].map((h) => {
    const r = h.getBoundingClientRect(); let shown = r.width > 2 && r.height > 2 && !hidden(h);
    for (let q = h; q && shown; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) shown = false; }
    return { text: h.textContent.trim().slice(0, 40), shown };
  }); });
  const painted = h1.filter((x) => x.shown);
  expect(painted.map((x) => x.text), measured(`${h1.length} h1: ${h1.map((x) => `"${x.text}" ${x.shown ? 'painted' : 'not painted'}`).join(', ') || 'none'}`, 'no h1 painted on screen (it may exist for crawlers)')).toEqual([]);
});

// Portfolio's one-line descriptions (round i; the lead, 2026-11-16): on a laptop and a tablet the original shows a
// company's line only while the pointer is on that company (usePortfolioItemAnimation starts every .fund-desc at
// opacity 0); the UAT showed all sixteen at rest. Visibility at rest is measured (opacity along the ancestors,
// visibility, display, clip, a box in the window), not presence in the DOM: the lines are in the DOM on both builds.
const DESCRIPTIONS = () => {
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  return [...document.querySelectorAll('.fund-desc')].map((el) => {
    const r = el.getBoundingClientRect(); let o = 1; let shown = r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && !hidden(el);
    for (let q = el; q && shown; q = q.parentElement) { const c = getComputedStyle(q); o *= +c.opacity; if (c.display === 'none' || c.visibility === 'hidden') shown = false; }
    return { text: el.textContent.trim().slice(0, 40), shown: shown && o > 0.05 };
  });
};

test('[CON] /portfolio: a company\'s one-line description shows only while that company is hovered, as on the original (laptop, tablet)', { tag: '@guard', annotation: [...finding('round i: the UAT showed all sixteen one-line descriptions at rest; the original shows each only on hover'), ...plan('CON-01', 'RWD-01')] }, async ({ page }, info) => {
  only(info, ['laptop', 'tablet-side']);
  test.setTimeout(120_000);
  await dismissPopup(page);
  await openExperience(page, '/portfolio');
  await page.mouse.move(2, Math.round(page.viewportSize().height / 2));
  // The original jumps to a deep-linked section a few seconds after its loader: wait until the descriptions are in the
  // window (shown or not), then let the section settle.
  await expect.poll(async () => (await page.evaluate(DESCRIPTIONS)).length, { timeout: 20_000, message: 'Portfolio descriptions in the DOM' }).toBeGreaterThan(0);
  await page.waitForTimeout(3000);
  const rest = await page.evaluate(DESCRIPTIONS);
  // One hover, as a positive control: the hovered company's line must appear, or the test proves nothing.
  const title = page.locator('.fund-title').filter({ visible: true }).first();
  let hovered = null;
  if (await title.count()) { await title.hover({ force: true }).catch(() => {}); await page.waitForTimeout(1200); hovered = (await page.evaluate(DESCRIPTIONS)).filter((d) => d.shown).length; }
  const atRest = rest.filter((d) => d.shown);
  expect({ atRest: atRest.length, hoverShowsOne: (hovered ?? 0) >= 1 }, measured(`${atRest.length} of ${rest.length} descriptions shown at rest${atRest.length ? ` (${atRest.slice(0, 3).map((d) => `"${d.text}"`).join(', ')}, ...)` : ''}; after hovering one company: ${hovered ?? 'no company to hover'} shown`, 'none at rest, and at least one while a company is hovered')).toEqual({ atRest: 0, hoverShowsOne: true });
});

// The experience starts at the original's rendering resolution (round i; the UAT of 2026-11-16, MOT-06: "every device
// starts at the original's rendering quality"). The original renders the experience at Math.min(devicePixelRatio,
// isMobile ? 1.5 : 2) (ThreeWrapper on main); the build may step down only later, after it fails to hold its frame
// rate. Read in the first seconds: the backing pixels of the largest canvas per CSS pixel, on a 2x laptop and a 3x phone
// (at 1x both are 1, which proves nothing).
test('[VIS] the experience canvas starts at no lower pixel ratio than the original (2x laptop, 3x phone)', { tag: '@guard', annotation: [...finding('round i: the UAT of 2026-11-16 starts every device at the original\'s rendering quality'), ...plan('MOT-06')] }, async ({ browser }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(120_000);
  const phone = info.project.name === 'phone';
  const g = await guardedContext(browser, { ...info.project.use, deviceScaleFactor: phone ? 3 : 2, __projectName: info.project.name }, info.workerIndex, 'pixel ratio');
  let ratio = null;
  try {
    const page = await g.context.newPage();
    await dismissPopup(page);
    await openExperience(page, '/');
    await page.waitForTimeout(2000);
    ratio = await page.evaluate(() => {
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
      return c && c.clientWidth ? +(c.width / c.clientWidth).toFixed(2) : null;
    });
  } finally { await g.close(); }
  const original = phone ? 1.5 : 2;
  expect(ratio ?? 0, measured(`the largest canvas draws ${ratio ?? 'nothing'} backing pixels per CSS pixel at device pixel ratio ${phone ? 3 : 2}`, `at least ${original}, the original's`)).toBeGreaterThanOrEqual(original - 0.01);
});

// Connect's headline blocks sit where the original puts them, from 1200 px (round i; the UAT of 2026-11-16). The
// original's boxes (CSS px: left, top, width, height of each svg.connect-title*, deep link, at rest), measured on 4540
// (6a90671) on 2026-11-16; staging 3c54b14 matched them to the pixel. A build may set the words as SVG or as text in
// boxes of these classes; a block more than 6 px off, or missing, fails.
const CONNECT_BOXES = {
  '1200x800': [['connect-title1', [50, 101, 337, 41]], ['connect-title1cn', [50, 75, 210, 68]], ['connect-title6', [45, 157, 493, 34]], ['connect-title6', [45, 206, 270, 34]], ['connect-title3', [50, 285, 314, 41]], ['connect-title8', [50, 346, 231, 34]], ['connect-title7', [801, 90, 349, 42]], ['connect-title2', [948, 151, 202, 42]], ['connect-title2cn', [1014, 151, 136, 66]]],
  '1440x900': [['connect-title1', [60, 122, 405, 49]], ['connect-title1cn', [60, 89, 252, 82]], ['connect-title6', [54, 189, 592, 40]], ['connect-title6', [54, 247, 324, 41]], ['connect-title3', [60, 342, 376, 50]], ['connect-title8', [60, 415, 277, 40]], ['connect-title7', [962, 108, 418, 50]], ['connect-title2', [1137, 182, 243, 50]], ['connect-title2cn', [1217, 182, 163, 79]]],
  '1920x1080': [['connect-title1', [80, 162, 540, 66]], ['connect-title1cn', [80, 119, 336, 109]], ['connect-title6', [72, 252, 789, 54]], ['connect-title6', [72, 330, 432, 54]], ['connect-title3', [80, 456, 502, 66]], ['connect-title8', [80, 554, 370, 54]], ['connect-title7', [1282, 144, 558, 66]], ['connect-title2', [1516, 242, 324, 67]], ['connect-title2cn', [1622, 242, 218, 105]]],
};

test('[VIS] Connect: the headline blocks sit where the original puts them (1200, 1440 and 1920 px wide)', { tag: '@guard', annotation: [...finding('round i: the UAT of 2026-11-16 puts Connect\'s headline blocks on the original\'s positions from 1200 px'), ...plan('RWD-01', 'VIS-04')] }, async ({ browser }, info) => {
  only(info, ['laptop']);
  test.setTimeout(240_000);
  const off = [];
  for (const [size, boxes] of Object.entries(CONNECT_BOXES)) {
    const [width, height] = size.split('x').map(Number);
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name }, info.workerIndex, `connect ${size}`);
    try {
      const page = await g.context.newPage();
      await dismissPopup(page);
      await openExperience(page, '/connect');
      await expect.poll(() => page.evaluate(() => { const s = document.getElementById('connect_page'); if (!s) return false; const r = s.getBoundingClientRect(); return r.top <= innerHeight / 2 && r.bottom > innerHeight / 2; }), { timeout: 30_000 }).toBe(true);
      await page.waitForTimeout(4000);
      const got = await page.evaluate(() => [...document.querySelectorAll('[class*="connect-title"]')].filter((e) => !e.closest('[class*="connect-title"]:not(:scope)') || e.matches('svg')).map((e) => { const r = e.getBoundingClientRect(); const cls = [...e.classList].filter((c) => /^connect-title\d+(cn)?$/.test(c)); return { cls: cls.includes('connect-title8') ? 'connect-title8' : cls[0], box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] }; }));
      for (const [cls, want] of boxes) {
        const near = got.filter((x) => x.cls === cls).sort((a, b) => Math.abs(a.box[1] - want[1]) - Math.abs(b.box[1] - want[1]))[0];
        if (!near) { off.push(`${size} ${cls}: missing`); continue; }
        const d = Math.max(...near.box.map((v, i) => Math.abs(v - want[i])));
        if (d > 6) off.push(`${size} ${cls}: ${JSON.stringify(near.box)} against ${JSON.stringify(want)}`);
      }
    } finally { await g.close(); }
  }
  expect(off, measured(off.length ? off.join('; ') : 'every block within 6 px of the original', 'every headline block within 6 px of the original at 1200, 1440 and 1920 px')).toEqual([]);
});
