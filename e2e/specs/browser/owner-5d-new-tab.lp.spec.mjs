// The owner's answer 5d (2026-11-18): "5d open new tab" (the lead's reading: episode links and the three Spectrum links
// open a new tab, as on his site). Measured on his site (4540, 6a90671) the same day (the suite writer's probes of 2026-11-18
// q-probe, laptop and phone): every episode link of /podcast is <a target="_blank"> (no rel), and Spectrum's three tool
// links, Influence Network, Disease Management and Access Digital Twin, are <a target="_blank" rel="noopener
// noreferrer"> to https://www.id.life/... . The books and Bio/Acc Manifesto open a new tab the same way; the papers and
// the Springer Nature book open one by window.open without noopener (window.opener set in the new tab), and the
// Insights cards by window.open with noopener.
// Two guards:
// 1. parity: the episode links and the three tools open a new tab and the visitor's tab stays where it was;
// 2. held bars (the lead, 2026-11-18): every new tab the site opens has no window.opener (noopener), and the three tools
//    open the build's own pages, never the production address (plan NAV-13 A3). His site fails both (the papers'
//    window.open, the absolute www.id.life links), by design.
// Pages opened on other hosts are never loaded: a document request away from the site is aborted here, and the
// production guard aborts www.id.life itself, so only the opening is judged.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { SITE, SITE_HOST } from '../../lib/site.mjs';

const ANSWER = 'the owner, 2026-11-18, answer 5d: "5d open new tab" (waves/owner-qa.md, top section)';
const WAITING = { type: 'waited', description: 'the put-back of 5d (episode links and the three Spectrum tools open a new tab), not on the preview yet' };
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);
const TOOLS = ['Influence Network', 'Disease Management', 'Access Digital Twin'];

/** No document of another host is loaded: the new tab is judged by its opening, not its content. */
async function stayHome(context) {
  await context.route('**/*', (route, req) => (req.resourceType() === 'document' && new URL(req.url()).host !== SITE_HOST ? route.abort('blockedbyclient') : route.fallback()));
}
/**
 * Where to press `name` (or the first episode link) and what is there. A name is pressed on its WORDS: the first client
 * rectangle of a Range over the text node that carries it (the lead, 2026-11-18, from the Insights and Spectrum lane's
 * measurement on 4583: since the "more" work a link is its words for a mouse and the whole row on touch, so the centre
 * of the 420 px row lands on its blank part, where a mouse opens nothing by design). With `blank`, the press is at the
 * row's blank end instead (8 px in from its right edge), where a mouse must open nothing. Returned with it: the element
 * found, the element on top at the press point, and the link the press lands in.
 */
const FIND = ({ name, episode, blank }) => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.top >= 56 && r.bottom <= innerHeight - 40 && r.left >= 0 && r.right <= innerWidth; };
  const el = episode
    ? [...document.querySelectorAll('a[href]')].find((a) => /^\/podcast\/\d+$/.test(a.getAttribute('href')) && vis(a))
    : [...document.querySelectorAll('a, li, button, div, span, p')].find((e) => (e.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() === name.toLowerCase() && vis(e));
  if (!el) return null;
  const a = el.closest('a') || el.querySelector('a');
  const box = el.getBoundingClientRect();
  let x = box.left + box.width / 2; let y = box.top + box.height / 2; let words = null;
  if (!episode) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let tn = null;
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.trim()) { tn = n; break; }
    if (tn) { const rg = document.createRange(); rg.selectNodeContents(tn); const q = rg.getClientRects()[0]; if (q && q.width > 2) { words = q; x = q.left + q.width / 2; y = q.top + q.height / 2; } }
    if (blank) { if (!words || box.right - words.right < 24) return null; x = box.right - 8; y = words.top + words.height / 2; }
  }
  const top = document.elementFromPoint(x, y);
  const nm = (e) => (e ? `${e.tagName.toLowerCase()}${e.getAttribute('class') ? `.${String(e.getAttribute('class')).split(/\s+/).slice(0, 2).join('.')}` : ''}` : 'nothing');
  const hit = top?.closest('a');
  return { x, y, href: a?.getAttribute('href') ?? null, target: a?.getAttribute('target') ?? null, rel: a?.getAttribute('rel') ?? null, el: `${nm(el)} ${Math.round(box.width)} px wide${words ? `, its words ${Math.round(words.width)} px` : ''}`, top: nm(top), hitHref: hit?.getAttribute('href') ?? null, hitTarget: hit?.getAttribute('target') ?? null, at: blank ? 'the blank end of the row' : words ? 'its words' : 'its centre' };
};
/** Press `what` on `route`; what opened: the new tab (its first address and whether it has an opener) and where this tab is. */
async function press(page, info, route, what) {
  await arriveAt(page, route); await page.waitForTimeout(1200);
  let at = await page.evaluate(FIND, what);
  // The phone deck pages Spectrum: turn its pages ("Next page, k of N") until the link is on screen.
  for (let i = 0; !at && i < 8; i += 1) {
    const next = await page.evaluate(() => { const b = [...document.querySelectorAll('button[aria-label]')].find((x) => /^Next page/.test(x.getAttribute('aria-label')) && x.getBoundingClientRect().width > 0); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    if (!next) break;
    if (info.project.name === 'phone') await page.touchscreen.tap(next.x, next.y); else await page.mouse.click(next.x, next.y);
    await page.waitForTimeout(1200);
    at = await page.evaluate(FIND, what);
  }
  // His phone deck lays Spectrum out as a scrolling page with no labelled pager: bring the link into view instead.
  if (!at) {
    const moved = await page.evaluate(({ name, episode }) => { if (episode) return false; const el = [...document.querySelectorAll('a, li, button, div, span, p')].filter((e) => (e.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() === name.toLowerCase() && e.getBoundingClientRect().width > 4).pop(); if (!el) return false; el.scrollIntoView({ block: 'center' }); return true; }, what);
    if (moved) { await page.waitForTimeout(1200); at = await page.evaluate(FIND, what); }
  }
  if (!at) return { found: false };
  const opened = []; const ctx = page.context(); const on = (p) => opened.push(p); ctx.on('page', on);
  if (info.project.name === 'phone') await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(2000);
  ctx.off('page', on);
  const tabs = [];
  for (const p of opened) { tabs.push({ opener: await p.evaluate(() => window.opener !== null).catch(() => 'unread') }); await p.close().catch(() => {}); }
  return { found: true, ...at, tabs, path: await page.evaluate(() => location.pathname).catch(() => '?') };
}

test('[NAV] the episode links of /podcast and Spectrum\'s three tools open a new tab, and the visitor\'s tab stays, as on his site (owner 5d)', {
  tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, 'measured on his site: every episode link target="_blank"; Influence Network, Disease Management and Access Digital Twin target="_blank"'), ...plan('NAV-13')],
}, async ({ page, context }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(240_000);
  await stayHome(context);
  const rows = []; const seen = [];
  const blank = await (async () => { await page.goto(`${SITE}/podcast`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1500); return page.evaluate(() => [...document.querySelectorAll('a[href]')].filter((a) => /^\/podcast\/\d+$/.test(a.getAttribute('href'))).map((a) => a.getAttribute('target'))); })();
  if (!blank.length) rows.push('/podcast: no episode link');
  else if (blank.some((t) => t !== '_blank')) rows.push(`/podcast: ${blank.filter((t) => t !== '_blank').length} of ${blank.length} episode links open in the same tab`);
  else seen.push(`/podcast: ${blank.length} episode links target="_blank"`);
  // With a mouse, the blank end of a tool's row is not the link (the lead, 2026-11-18: a link is its words for a mouse,
  // the whole row on touch): a click there opens nothing and the tab stays.
  if (info.project.name === 'laptop') {
    const r = await press(page, info, '/spectrum', { name: TOOLS[0], blank: true });
    if (!r.found) rows.push(`/spectrum: ${TOOLS[0]}'s row has no blank end to click`);
    else {
      const what3 = `clicked ${r.el} at ${r.at} (on top there ${r.top}; the link under the click ${r.hitHref ?? 'none'}), ${r.tabs.length} page event(s), this tab then on ${r.path}`;
      if (r.tabs.length || r.path !== '/spectrum') rows.push(`/spectrum: the blank end of ${TOOLS[0]}'s row opened something with a mouse: ${what3}`);
      else seen.push(`the blank end of ${TOOLS[0]}'s row: nothing, as a mouse should (${what3})`);
    }
  }
  for (const [route, what, name] of [['/podcast', { episode: true }, 'the first episode link'], ...TOOLS.map((t) => ['/spectrum', { name: t }, t])]) {
    const r = await press(page, info, route, what);
    if (!r.found) { rows.push(`${route}: ${name} not on screen`); continue; }
    const path = route === '/podcast' ? '/podcast' : '/spectrum';
    // The pressed element and its outcome, named (the lead, 2026-11-18: the lane reads new-tab links where this found none).
    const what2 = `pressed ${r.el} at ${r.at} (on top there ${r.top}; its link ${r.href ?? 'none'} target ${r.target ?? 'none'}; the link under the press ${r.hitHref ?? 'none'} target ${r.hitTarget ?? 'none'}), ${r.tabs.length} page event(s), this tab then on ${r.path}`;
    if (r.tabs.length !== 1) rows.push(`${route}: ${name} opened ${r.tabs.length} new tab(s): ${what2}`);
    else if (r.path !== path) rows.push(`${route}: after ${name} this tab is on ${r.path}`);
    else seen.push(`${name}: a new tab, this tab kept: ${what2}`);
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'every episode link target="_blank"; each of them and the three tools opens one new tab and this tab stays')).toEqual([]);
});

test('[ENG] every new tab the site opens has no opener (noopener), and Spectrum\'s three tools open the build\'s own pages, never the production address', {
  tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, 'the lead, 2026-11-18: every new-tab link carries noopener (a held security bar); plan NAV-13 A3 stands (no https://www.id.life in the Spectrum data)', 'measured on his site: the papers and the Springer Nature book open by window.open with window.opener set; the tools link to https://www.id.life'), ...plan('NAV-13')],
}, async ({ page, context }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(300_000);
  await stayHome(context);
  const rows = []; const seen = [];
  const cases = [['/podcast', { episode: true }, 'the first episode link'], ...TOOLS.map((t) => ['/spectrum', { name: t }, t]), ['/spectrum', { name: 'Bio/Acc Manifesto' }, 'Bio/Acc Manifesto'], ['/spectrum', { name: 'Springer Nature, Frontiers of Longevity' }, 'the Springer Nature book']];
  for (const [route, what, name] of cases) {
    const r = await press(page, info, route, what);
    if (!r.found) { seen.push(`${name}: not on screen (not judged)`); continue; }
    if (!r.tabs.length) { seen.push(`${name}: no new tab (not judged here)`); continue; }
    if (r.tabs.some((t) => t.opener !== false)) rows.push(`${name}: the new tab has window.opener (${r.href ?? 'window.open'})`);
    if (TOOLS.includes(name) && r.href && /^https?:\/\//i.test(r.href) && new URL(r.href).host !== SITE_HOST) rows.push(`${name}: links to ${r.href}, not the build's own page`);
    if (!rows.some((x) => x.startsWith(name))) seen.push(`${name}: no opener${r.href ? `, ${r.href}` : ''}`);
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'no window.opener in any new tab; the tools on the build\'s own host')).toEqual([]);
});
