// The owner's answer 6a (2026-11-18): "6(a) Back, Forward and reload return to the same section and inner page. -> YES".
// A new behaviour on his word: his site (4540) returns every section to its start (measured by the history worker the
// same day, the history worker's run of 2026-11-18 (inner-history_his4540_)*), so this is red there and on aa44969 by design,
// and waits for the w1-jump lane's 6a build. Ported from that worker's inner-history.mjs: per case, open the section's
// address, change its inner page by its own controls (real clicks and taps), then read the inner page from the screen
// after a reload, after leaving by the deck's own navigation and Back, after Forward and Back again, after a
// full-page leave to /connect and Back, and in a fresh tab (roadmap/w1-jump ab810be, port 4574). Each must read as it did right after the change. Inner pages read: the phone
// pager's page (its "Next page, k of N" label), each Insights row's Swiper page, Spectrum's paper groups opened, and
// the sponsors' link page, Presence's open card (sampled for 5 s on the phone, so the tour cannot pass for the
// visitor), and the Digital Twin's avatar, skin and view; a fresh tab must show the section's start. A held bar from the
// history worker's rule: the state lives in history.state only, so nothing of it is written to local or session
// storage. A run showing the WebGL loading error does not count.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { SITE } from '../../lib/site.mjs';

const WAITING = { type: 'waited', description: 'roadmap/w1-jump ab810be (Back, Forward and reload keep the inner page), not on the preview yet' };
const ANSWER = 'the owner, 2026-11-18, answer 6a: "6(a) Back, Forward and reload return to the same section and inner page. -> YES"';
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);

const INNER = () => {
  const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && Number(s.opacity) > 0.1; };
  const labels = [...document.querySelectorAll('button[aria-label]')].filter(vis).map((b) => b.getAttribute('aria-label'));
  let pager = null;
  for (const l of labels) { const n = /^Next page, (\d+) of (\d+)/.exec(l); if (n) pager = `${Number(n[1]) - 1}/${n[2]}`; }
  if (pager === null) for (const l of labels) { const p = /^Previous page, (\d+) of (\d+)/.exec(l); if (p) pager = `${Number(p[1]) + 1}/${p[2]}`; }
  const rows = [...document.querySelectorAll('#insights_page .swiper')].filter(vis).map((el) => (el.swiper ? el.swiper.activeIndex : null)).join(',');
  const papers = [...document.querySelectorAll('#spectrum_page [aria-expanded]')].filter(vis).map((el) => el.getAttribute('aria-expanded')).join('');
  let model = null;
  const marks = [...document.querySelectorAll('#switch-model svg')].filter((s) => vis(s) && /animate-move-right/.test(s.getAttribute('class') || ''));
  if (marks.length) { const img = marks[0].parentElement?.querySelector('img[src*="avatar-model"]'); model = img ? /avatar-model(\d)/.exec(img.getAttribute('src'))?.[1] : null; }
  const skin = [...document.querySelectorAll('#switch-skin svg')].filter(vis).findIndex((s) => /fill-accent/.test(s.getAttribute('class') || ''));
  const view = [...document.querySelectorAll('#switch-anatomy-camera svg')].filter(vis).findIndex((s) => /fill-accent/.test(s.getAttribute('class') || ''));
  const sponsorMore = [...document.querySelectorAll('#spectrum_page *')].filter((el) => el.children.length === 0 && /^\d+\s*\/\s*\d+$/.test((el.textContent || '').trim()) && vis(el)).map((el) => el.textContent.trim()).join(',');
  const card = [...document.querySelectorAll('[data-active="true"]')].map((el) => (/world-map-dot-((?:book-|sponsor-)?\d+)/.exec(String(el.className)) || [])[1] || '?').join(',');
  return { path: location.pathname, pager, rows, papers, sponsorMore, card, twin: document.getElementById('twin_page') ? `m${model}s${skin}v${view}` : null, glError: /WebGL loading error/i.test(document.body.innerText.slice(0, 4000)) };
};
const sig = (x, name) => (name === 'twin' ? `${x.path} ${x.twin}` : name === 'spectrum' ? `${x.path} ${x.pager ?? ''} papers ${x.papers} links ${x.sponsorMore}` : name === 'insights' ? `${x.path} rows ${x.rows}` : name === 'presence' ? `${x.path} card ${x.card}` : `${x.path} page ${x.pager}`);
/** A reading; Presence's card is sampled for 5 s on the phone (three reads), so the tour cannot pass for the visitor. */
async function readCase(page, info, name) {
  const first = await page.evaluate(INNER);
  if (name !== 'presence' || info.project.name !== 'phone') return first;
  const cards = [first.card];
  for (let i = 0; i < 2; i += 1) { await page.waitForTimeout(2500); cards.push((await page.evaluate(INNER)).card); }
  return { ...first, card: [...new Set(cards)].join('|') };
}

const tapOrClick = async (page, info, x, y) => { if (info.project.name === 'phone') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
async function clickSel(page, info, selector, nth = 0) {
  const box = await page.evaluate(([s, n]) => { const els = [...document.querySelectorAll(s)].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(el).visibility !== 'hidden'; }); const el = els[n]; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, [selector, nth]);
  if (!box) return false; await tapOrClick(page, info, box.x, box.y); return true;
}
async function clickLabel(page, info, re) {
  const box = await page.evaluate((src) => { const b = [...document.querySelectorAll('button[aria-label]')].find((x) => new RegExp(src).test(x.getAttribute('aria-label')) && x.getBoundingClientRect().width > 0); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, re.source);
  if (!box) return false; await tapOrClick(page, info, box.x, box.y); return true;
}
const CASES = {
  portfolio: { phoneOnly: true, href: '/portfolio', set: async (page, info) => { await clickLabel(page, info, /^Next page/); await page.waitForTimeout(1200); await clickLabel(page, info, /^Next page/); } },
  spectrum: { href: '/spectrum', set: async (page, info) => {
    if (info.project.name === 'phone') { await clickLabel(page, info, /^Next page/); await page.waitForTimeout(1200); await clickLabel(page, info, /^Next page/); await page.waitForTimeout(1200); }
    await clickSel(page, info, '#spectrum_page [aria-expanded="false"]');
  } },
  insights: { href: '/insights', set: async (page, info) => { await page.waitForTimeout(1500); for (const n of [0, 0, 1]) { await clickSel(page, info, '#insights_page button[aria-label="Next"]', n); await page.waitForTimeout(800); } } },
  presence: { href: '/presence', set: async (page, info) => {
    if (info.project.name === 'phone') {
      // The point of the card the tour has open: a tap there keeps it open and the tour stops.
      await page.waitForFunction(() => Boolean(document.querySelector('.world-map-dot[data-active="true"]')), null, { timeout: 15_000 }).catch(() => {});
      const box = await page.evaluate(() => { const c = document.querySelector('.world-map-dot[data-active="true"] circle'); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      if (box) await page.touchscreen.tap(box.x, box.y);
    } else {
      // The pointer comes to the point (it opens on hover), clicks it (it stays open) and leaves the map.
      await page.hover('.world-map-dot-2', { force: true }).catch(() => {}); await page.waitForTimeout(600);
      await page.click('.world-map-dot-2', { force: true }).catch(() => {}); await page.mouse.move(5, 895);
    }
    await page.waitForTimeout(800);
  } },
  twin: { href: '/digitaltwin', set: async (page, info) => {
    const phone = info.project.name === 'phone';
    await page.waitForTimeout(1500);
    await clickSel(page, info, '#switch-model img[src*="avatar-model2"]'); await page.waitForTimeout(phone ? 1500 : 4000);
    await clickSel(page, info, '#switch-skin svg', 1); await page.waitForTimeout(phone ? 1500 : 6000);
    await clickSel(page, info, '#switch-anatomy-camera svg', 1); await page.waitForTimeout(phone ? 1500 : 5000);
  } },
};
/** Leave by the deck's own navigation: the laptop header's Connect link; the phone pager's next-section arrow. */
async function leaveByDeck(page, info, before = async () => {}) {
  if (info.project.name === 'phone') {
    // Page to the section's end (an arrow to the next section shows only there), read, then leave.
    for (let i = 0; i < 6; i += 1) {
      const has = await page.evaluate(() => [...document.querySelectorAll('button[aria-label]')].some((x) => /^Next: /.test(x.getAttribute('aria-label')) && x.getBoundingClientRect().width > 0));
      if (has) { await before(); return clickLabel(page, info, /^Next: /); }
      if (!(await clickLabel(page, info, /^Next page/))) break;
      await page.waitForTimeout(900);
    }
    await before();
    return clickLabel(page, info, /^Previous: /);
  }
  await before();
  const box = await page.evaluate(() => { const a = [...document.querySelectorAll('#nav a')].find((x) => /connect/i.test(x.textContent || '') && x.getBoundingClientRect().width > 0); if (!a) return null; const r = a.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  if (!box) return false; await page.mouse.click(box.x, box.y); return true;
}

test('[NAV] Back, Forward and reload return to the same inner page; a fresh address shows the section\'s start (owner 6a)', {
  tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, 'measured on his site: every section returns to its start after a reload and after Back'), ...plan('NAV-02')],
}, async ({ page, context }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(1_200_000);
  const phone = info.project.name === 'phone';
  const settle = (ms) => page.waitForTimeout(ms);
  const rows = []; const seen = [];
  // A proof switch (never set in a normal run): IDLIFE_6A_ONLY=twin runs one case, e.g. ten times with --repeat-each.
  const ONLY = process.env.IDLIFE_6A_ONLY;
  for (const [name, c] of Object.entries(CASES)) {
    if (c.phoneOnly && !phone) continue;
    if (ONLY && name !== ONLY) continue;
    await arriveAt(page, c.href); await settle(1500);
    const start = await readCase(page, info, name);
    const storage0 = await page.evaluate(() => JSON.stringify([Object.entries(localStorage).sort(), Object.entries(sessionStorage).sort()]));
    await c.set(page, info); await settle(1500);
    const set = await readCase(page, info, name);
    if (sig(set, name) === sig(start, name)) { rows.push(`${name}: the change did not take (${sig(set, name)})`); continue; }
    const want = sig(set, name);
    const got = {};
    await page.reload({ waitUntil: 'domcontentloaded' }); await settle(phone ? 4000 : 8000);
    got.reload = await readCase(page, info, name);
    // Back in the state of `set` only if the reload kept it; read each step from there all the same.
    // What each return must bring back is the inner page as it was when the visitor left: the phone's way out pages to
    // the section's end first (the history worker's README: "the page last seen"), so it is read right before leaving.
    const wants = { reload: want };
    const left = await leaveByDeck(page, info, async () => { wants['the deck\'s own way out and Back'] = sig(await readCase(page, info, name), name); });
    if (left) {
      wants['Forward and Back again'] = wants['the deck\'s own way out and Back'];
      await settle(1500); await page.goBack().catch(() => {}); await settle(phone ? 3000 : 8000);
      got['the deck\'s own way out and Back'] = await readCase(page, info, name);
      await page.goForward().catch(() => {}); await settle(1500); await page.goBack().catch(() => {}); await settle(phone ? 3000 : 8000);
      got['Forward and Back again'] = await readCase(page, info, name);
    } else rows.push(`${name}: no way out by the deck's own navigation`);
    wants['a full-page leave and Back'] = sig(await readCase(page, info, name), name);
    await page.goto(`${SITE}/connect`, { waitUntil: 'domcontentloaded' }); await settle(1500);
    await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {}); await settle(phone ? 3000 : 8000);
    got['a full-page leave and Back'] = await readCase(page, info, name);
    // The state lives in the history entry only (history.state): nothing of it in local or session storage.
    const storage1 = await page.evaluate(() => JSON.stringify([Object.entries(localStorage).sort(), Object.entries(sessionStorage).sort()]));
    if (storage1 !== storage0) rows.push(`${name}: local or session storage changed (${storage0.slice(0, 80)} -> ${storage1.slice(0, 120)})`);
    // A fresh tab at the address: the section's start.
    const fresh = await context.newPage();
    await arriveAt(fresh, c.href); await fresh.waitForTimeout(phone ? 3000 : 6000);
    const f = await readCase(fresh, info, name); await fresh.close();
    if (sig(f, name) !== sig(start, name) && !(name === 'presence' && phone)) rows.push(`${name}: a fresh tab shows ${sig(f, name)} (the start: ${sig(start, name)})`);
    if (Object.values(got).some((x) => x.glError)) { rows.push(`${name}: the site's WebGL loading error on the screen (this case does not count)`); continue; }
    const off = Object.entries(got).filter(([k, x]) => sig(x, name) !== (wants[k] ?? want)).map(([k, x]) => `${k}: ${sig(x, name)} (left as ${wants[k] ?? want})`);
    if (off.length) rows.push(`${name} (set: ${want}): ${off.join('; ')}`); else seen.push(`${name}: ${want} kept`);
  }
  expect(rows, measured(rows.join(' | ') || seen.join('; '), 'after a reload, the deck\'s own way out and Back, Forward and Back, and a full-page leave and Back: the same inner page as right after the change; a fresh tab at the start; no storage written')).toEqual([]);
});
