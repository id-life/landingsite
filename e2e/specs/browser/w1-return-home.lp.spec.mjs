// Back to the experience from a content page (the lead, 2026-11-19, from the regression checker of a95e876, C-1 to C-3).
// - C-1 / C-2: from /news, a news article, /podcast, /podcast/54 and /spectrum/influence-network, a press on the logo
//   (the home link "Immortal Dragons home") 1, 3 and 6 s after the page opened: within 5 s the loader is gone and the
//   first screen is drawn: the hero wordmark, the 3D canvas and the tagline. Phone and laptop. On a95e876: the loader
//   stays 15 s (its fail-open) and then the first screen is empty, 13 of 13 on the phone and 7 of 7 on the laptop.
// - C-3: on the phone, menu, INSIGHTS, VIEW ALL, a reload of /news, Back: within 5 s /insights is drawn with its cards.
//   On a95e876: the loader 15 s, then an empty section, 10 of 10.
// Each case in a fresh context; the loader is the full-screen overlay (z-[500]); drawn means visible with opacity above 0.5.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { leaveBy, menuTo, playerPage, sleep } from '../../lib/player.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE, TESTS_DIR } from '../../lib/site.mjs';

// His slogan lines (the alternation reference, both decks): a slogan drawn is one of these, visible.
const ALT = JSON.parse(readFileSync(join(TESTS_DIR, 'specs', 'browser', 'alternation-reference.json'), 'utf8'));
const SLOGANS = [...new Set(Object.values(ALT.routes).flatMap((d) => d['/'] ?? []))];

const WAITING = { type: 'waited', description: 'the fix of the return to the experience from a content page (the loader held 15 s, then an empty first screen), not on a95e876' };
const PAGES = ['/news', '/news/immortal-dragons-news-and-updates', '/podcast', '/podcast/54', '/spectrum/influence-network'];
const DELAYS = [1000, 3000, 6000];
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);

/** What the screen shows: the loader, and the first screen's wordmark, canvas and tagline; or a section's drawn texts. */
const SCREEN = (slogans) => {
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const op = (e) => { if (hidden(e)) return 0; let o = 1; for (let q = e; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return 0; o *= parseFloat(c.opacity); } return o; };
  const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && op(e) > 0.5; };
  const loader = [...document.querySelectorAll('[class*="z-[500]"]')].some((e) => { const r = e.getBoundingClientRect(); return r.width > innerWidth * 0.5 && r.height > innerHeight * 0.5 && op(e) > 0.05; });
  // The hero wordmark is the large English wordmark (viewBox 0 0 277 58, wider than a fifth of the window; the header's
  // small lockup is 0 0 190 29), the tagline its drawn line (viewBox 0 0 650 27) or its words, the dragon a canvas.
  const wordmark = [...document.querySelectorAll('svg[viewBox="0 0 277 58"]')].some((e) => vis(e) && e.getBoundingClientRect().width > innerWidth / 5);
  const canvas = [...document.querySelectorAll('canvas')].some(vis);
  const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
  const tagline = [...document.querySelectorAll('svg[viewBox="0 0 650 27"]')].some(vis) || [...document.querySelectorAll('h1, h2, p, span, div')].some((e) => { const t = own(e); return t && (slogans.includes(t) || /purpose-driven longevity fund/i.test(t)) && vis(e); });
  const ins = document.getElementById('insights_page');
  let insTexts = 0;
  if (ins) { const w = document.createTreeWalker(ins, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.trim() && vis(n.parentElement)) insTexts += 1; }
  return { path: location.pathname, loader, wordmark, canvas, tagline, insTexts };
};
/** The hero wordmark's band from a screenshot: its red share (the hero-swap guard's reading; the laptop deck draws its
 *  wordmark where the DOM shows none at full opacity). */
async function bandRed(page) {
  const w = page.viewportSize().width; const clip = w >= 1000 ? { x: 0, y: 300, width: w, height: 220 } : { x: 0, y: 300, width: w, height: 140 };
  const png = await page.screenshot({ type: 'png', clip, animations: 'allow' }).catch(() => null); if (!png) return 0;
  return page.evaluate(async (b64) => { const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode(); const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0); const d = ctx.getImageData(0, 0, img.width, img.height).data; let red = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 90 && d[i + 2] < 90) red += 1; return red / (d.length / 4); }, png.toString('base64')).catch(() => 0);
}
/** The screen with the wordmark read from the DOM or, failing that, from the band's red share (above 0.01 / 0.002). */
async function screen(page) {
  const s = await page.evaluate(SCREEN, SLOGANS).catch(() => null); if (!s) return null;
  if (!s.wordmark) { const red = await bandRed(page); s.wordmark = red > (page.viewportSize().width >= 1000 ? 0.01 : 0.002); s.red = Math.round(red * 10000) / 10000; }
  return s;
}
const say = (s) => `${s.path}: loader ${s.loader ? 'on' : 'gone'}, wordmark ${s.wordmark ? 'drawn' : 'not drawn'}, canvas ${s.canvas ? 'drawn' : 'not drawn'}, tagline ${s.tagline ? 'drawn' : 'not drawn'}`;

test('[NAV] from a content page, a press on the logo 1, 3 or 6 s after it opened brings the drawn first screen within 5 s (loader gone; wordmark, canvas and tagline drawn): /news, an article, /podcast, /podcast/54, the Influence Network', {
  tag: ['@guard'], annotation: [WAITING, ...finding('the regression checker of a95e876, 2026-11-19 (C-1, C-2): a 15 s loader then an empty first screen, phone 13 of 13, laptop 7 of 7; before: drawn in 1 to 2 s'), ...plan('NAV-02', 'PERF-01')],
}, async ({ browser }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(900_000);
  const rows = []; let ok = 0;
  // The reader is proven first: a direct load of / draws the wordmark, the canvas and the tagline within 20 s.
  {
    const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, 'return home control');
    try {
      await g.context.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
      const page = await g.context.newPage(); await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      let s = null; for (const t0 = Date.now(); Date.now() - t0 < 20_000;) { s = await screen(page); if (s && !s.loader && s.wordmark && s.canvas && s.tagline) break; await page.waitForTimeout(300); }
      if (!(s && !s.loader && s.wordmark && s.canvas && s.tagline)) rows.push(`harness: a direct load of / does not show the reader's first screen in 20 s (${s ? say(s) : 'nothing read'})`);
    } finally { await g.close(); }
  }
  for (const route of PAGES) for (const d of DELAYS) {
    const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, `return home ${route} ${d}`);
    try {
      await g.context.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
      const page = await g.context.newPage();
      await page.goto(`${SITE}${route}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForTimeout(d);
      const logo = await page.evaluate(() => { const a = [...document.querySelectorAll('a[href="/"]')].find((e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.top < 160 && r.bottom > 0; }); if (!a) return null; const r = a.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      if (!logo) { rows.push(`${route} at ${d / 1000} s: no logo link to press`); continue; }
      if (info.project.name === 'phone') await page.touchscreen.tap(logo.x, logo.y); else await page.mouse.click(logo.x, logo.y);
      let s = null; let done = false;
      for (const t0 = Date.now(); Date.now() - t0 < 5000;) { s = await screen(page); if (s && s.path === '/' && !s.loader && s.wordmark && s.canvas && s.tagline) { done = true; break; } await page.waitForTimeout(200); }
      if (done) ok += 1; else rows.push(`${route}, the logo at ${d / 1000} s, 5 s later ${s ? say(s) : 'nothing read'}`);
    } finally { await g.close(); }
  }
  expect(rows, measured(rows.length ? `${rows.length} of ${PAGES.length * DELAYS.length}: ${rows.slice(0, 6).join('; ')}${rows.length > 6 ? '; ...' : ''}` : `${ok} of ${ok}: the first screen drawn within 5 s`, 'the loader gone and the wordmark, canvas and tagline drawn within 5 s of the press')).toEqual([]);
});

test('[NAV] phone: menu, INSIGHTS, VIEW ALL, a reload of /news, Back: /insights is drawn with its cards within 5 s', {
  tag: ['@guard'], annotation: [WAITING, ...finding('the regression checker of a95e876, 2026-11-19 (C-3): a 15 s loader, then the section empty, 10 of 10; before: 390 texts drawn at 3 s'), ...plan('NAV-02')],
}, async ({ browser }, info) => {
  only(info, ['phone']);
  test.setTimeout(300_000);
  const rows = []; const seen = [];
  for (let run = 0; run < 2; run += 1) {
    const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, `insights back ${run}`);
    try {
      await g.context.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
      const page = await g.context.newPage(); const c = playerPage(page, 'phone');
      await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      for (const t0 = Date.now(); Date.now() - t0 < 30_000;) { const s = await screen(page); if (s && !s.loader && s.wordmark) break; await sleep(300); }
      await sleep(1500);
      await menuTo(c, 'insights'); await sleep(3000);
      await leaveBy(c, '^/news$');
      for (const t0 = Date.now(); Date.now() - t0 < 10_000 && (await page.evaluate(() => location.pathname)) !== '/news';) await sleep(250);
      await sleep(1500);
      await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(3000);
      await page.goBack({ waitUntil: 'commit', timeout: 10_000 }).catch(() => {});
      let s = null; let done = false;
      for (const t0 = Date.now(); Date.now() - t0 < 5000;) { s = await page.evaluate(SCREEN, SLOGANS).catch(() => null); if (s && s.path === '/insights' && !s.loader && s.insTexts >= 5) { done = true; break; } await sleep(200); }
      const line = `run ${run + 1}: 5 s after Back ${s ? `${s.path}, loader ${s.loader ? 'on' : 'gone'}, ${s.insTexts} texts drawn in Insights` : 'nothing read'}`;
      if (done) seen.push(line); else rows.push(line);
    } catch (e) { rows.push(`run ${run + 1}: ${String(e.message).split('\n')[0]}`); } finally { await g.close(); }
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), '/insights drawn with its cards (at least 5 texts) within 5 s of Back')).toEqual([]);
});
