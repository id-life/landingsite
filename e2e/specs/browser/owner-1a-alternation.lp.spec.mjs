// The owner's answers 1A and 5b (2026-11-18): "1A" (restore the Chinese and English alternation exactly as on his site:
// the header logo every 8 s and on a click, the twelve slogans, Connect's red words, the phone's criteria and values)
// and "5b swap logo" (a click on the header logo swaps the two logos). Measured on his site (4540, 6a90671) on
// 2026-11-18: the header logo is one of two drawings (an SVG of viewBox 0 0 277 58 and one of 0 0 190 29), swapped
// every 8 s and by a click, which leaves the address as it is.
// Two guards:
// 1. the logo: over 20 s it changes drawing at 8 s and 16 s (within 1.5 s), and a click on it swaps it at once and
//    stays on the page;
// 2. the words: on Mission and Connect, the texts that come and go (read every second: every visible text run of the
//    window) are his site's. His slogans rotate, so which of them a 24 s window catches depends on when it starts
//    (measured: two 24 s takes caught 11 and 6): his site's set is the union of a 60 s take in reference mode
//    (IDLIFE_ALT_REFERENCE=<file>, into specs/browser/alternation-reference.json). In 24 s a build must alternate only
//    texts of that set, and at least as many of them as a 24 s window of his catches at the least (4 on Mission, 3
//    on the phone's Connect).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { SITE, TESTS_DIR } from '../../lib/site.mjs';

const ANSWER = 'the owner, 2026-11-18: "1A" and "5b swap logo" (waves/owner-qa.md, top section)';
const WAITING = { type: 'waited', description: 'roadmap/w1-tree ed72765 and 9c06e54 (1A with 5b: the logo, the slogans, Connect\'s headlines, as on his site), not on the preview yet' };
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);
const REF_FILE = join(TESTS_DIR, 'specs', 'browser', 'alternation-reference.json');
const REF = existsSync(REF_FILE) ? JSON.parse(readFileSync(REF_FILE, 'utf8')) : { routes: {} };
const REF_OUT = process.env.IDLIFE_ALT_REFERENCE;
// Mission (the slogans, the phone's criteria and values) and Connect (its red words); other sections move by tours and
// carousels, whose timing is not a language.
const ROUTES = ['/', '/connect'];
/** The fewest of his alternating texts a 24 s window of his site caught (measured 2026-11-18, two takes per deck). */
const MIN_SEEN = { '/': 4, '/connect': 3 };

/**
 * Every visible text run in the window (a text node's own text, its element drawn and opaque), the music player's bar
 * left out (its track names change as tracks end, which is not a language) and single Latin letters too (Connect's
 * words are drawn a letter at a time on the phone; the letters' timing is not the words).
 */
const RUNS = () => {
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const out = new Set();
  const player = [...document.querySelectorAll('path[d^="M6.5 3.5h7v1h-7z"]')].map((p) => p.closest('.rounded-full')).filter(Boolean);
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.textContent.replace(/\s+/g, ' ').trim(); if (!t || /^[A-Za-z]$/.test(t)) continue;
    const el = n.parentElement; if (player.some((p) => p.contains(el))) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    let o = 1; let ok = !hidden(el); for (let q = el; ok && q && q.nodeType === 1; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') { ok = false; break; } o *= +c.opacity; }
    if (ok && o > 0.5) out.add(t.slice(0, 80));
  }
  return [...out];
};
/** The runs that come and go over `seconds` (seen at some reads, not at all). */
async function alternating(page, seconds) {
  const reads = [];
  for (let i = 0; i < seconds; i += 1) { reads.push(new Set(await page.evaluate(RUNS))); await page.waitForTimeout(1000); }
  const all = new Set(reads.flatMap((s) => [...s]));
  return [...all].filter((t) => reads.some((s) => !s.has(t)) && reads.some((s) => s.has(t))).sort();
}

/**
 * The header logo's two marks, by their own drawings (both builds; the layout worker's reader): the English wordmark
 * (viewBox 0 0 277 58) and the Chinese lockup (0 0 190 29), each the first in view near the top of the window, as its
 * drawn opacity (ancestors' included) and its box.
 */
const MARKS = () => {
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const op = (e) => { if (hidden(e)) return 0; let o = 1; for (let q = e; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return 0; o *= +c.opacity; } return Math.round(o * 100) / 100; };
  // A page may hold several copies of a mark (his tool pages hold two headers): the most drawn copy counts.
  const mark = (vb) => { const all = [...document.querySelectorAll(`svg[viewBox="${vb}"]`)].filter((s) => { const r = s.getBoundingClientRect(); return r.width > 0 && r.top < 120; }); if (!all.length) return null; const e = all.sort((a, b) => op(b) - op(a))[0]; const r = e.getBoundingClientRect(); return { o: op(e), box: [r.left, r.top, r.width, r.height] }; };
  const en = mark('0 0 277 58'); const cn = mark('0 0 190 29');
  const shown = (en?.o ?? 0) > 0.5 ? 'en' : (cn?.o ?? 0) > 0.5 ? 'cn' : null;
  const at = shown ? (shown === 'en' ? en : cn).box : (en ?? cn)?.box;
  const section = ['vision_page', 'portfolio_page', 'insights_page', 'spectrum_page', 'engagement_page', 'twin_page', 'connect_page'].find((id) => { const e = document.getElementById(id); if (!e) return false; const r = e.getBoundingClientRect(); return r.top <= innerHeight / 2 && r.bottom >= innerHeight / 2; }) ?? null;
  return { en: en?.o ?? null, cn: cn?.o ?? null, shown, at, path: location.pathname, section };
};
/** Samples every 100 ms for `ms`: the swaps (the moment the shown mark changes) and each cross-fade's length. */
async function watchLogo(page, ms) {
  const reads = []; const t0 = Date.now();
  while (Date.now() - t0 < ms) { reads.push({ t: Date.now() - t0, ...(await page.evaluate(MARKS)) }); await page.waitForTimeout(100); }
  const swaps = [];
  for (let i = 1; i < reads.length; i += 1) if (reads[i].shown && reads[i - 1].shown && reads[i].shown !== reads[i - 1].shown) swaps.push(reads[i].t);
  // A cross-fade: from the last read with the leaving mark fully drawn (>= 0.99) to the first with it gone (<= 0.01).
  const fades = [];
  for (const s of swaps) {
    const i = reads.findIndex((r) => r.t === s); const leaving = reads[i - 1].shown;
    let a = i - 1; while (a > 0 && (reads[a][leaving] ?? 0) < 0.99) a -= 1;
    let b = i; while (b < reads.length - 1 && (reads[b][leaving] ?? 0) > 0.01) b += 1;
    fades.push(reads[b].t - reads[a].t);
  }
  return { reads, swaps, fades, first: reads.find((r) => r.shown)?.shown ?? null, shownSet: [...new Set(reads.map((r) => r.shown))] };
}
const press = async (page, info, at) => { const x = at[0] + at[2] / 2; const y = at[1] + at[3] / 2; if (info.project.name === 'phone') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
const LOGO_TABLE = 'the layout worker\'s table of his site, 2026-11-18 (logs/alt/orig-1440-home, orig-390-home): the Chinese lockup first, a swap every 8.0 s (within 0.3 s) with a 0.5 s cross-fade; a press swaps within 0.6 s, restarts the 8 s and stays on the section';

test('[CON] the header logo: the Chinese lockup first, a swap every 8.0 s with a 0.5 s cross-fade; a press swaps it within 0.6 s, restarts the 8 s and stays on the same section (home page)', {
  tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, LOGO_TABLE), ...plan('CON-12')],
}, async ({ page }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(120_000);
  const rows = [];
  await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded' });
  const w = await watchLogo(page, 22_000);
  if (w.first !== 'cn') rows.push(`the first mark drawn: ${w.first === 'en' ? 'the English wordmark' : 'none'} (his: the Chinese lockup)`);
  const gaps = w.swaps.slice(1).map((t, i) => t - w.swaps[i]);
  if (w.swaps.length < 2) rows.push(`${w.swaps.length} swap(s) in 22 s`);
  else if (gaps.some((g) => Math.abs(g - 8000) > 300)) rows.push(`swaps ${gaps.join(', ')} ms apart (his: 8000 within 300)`);
  if (w.fades.some((f) => f < 250 || f > 900)) rows.push(`cross-fades of ${w.fades.join(', ')} ms (his: about 500)`);
  // A press: swaps within 0.6 s, the next swap 8 s after the press, the same section and address.
  const before = await page.evaluate(MARKS);
  await press(page, info, before.at); const tp = Date.now();
  const after = await watchLogo(page, 9_500);
  const swapAt = after.swaps[0] ?? null; const next = after.swaps[1] ?? null;
  if (swapAt === null || swapAt > 600) rows.push(`a press: swapped ${swapAt === null ? 'not at all' : `${swapAt} ms later`} (his: within 600 ms)`);
  else if (next === null || Math.abs(next - swapAt - 8000) > 300 + 500) rows.push(`after the press the next swap ${next === null ? 'did not come within 9.5 s' : `came ${next - swapAt} ms after it`} (his: the 8 s restarted)`);
  const end = after.reads.at(-1);
  if (end.path !== before.path || end.section !== before.section) rows.push(`a press moved the visitor from ${before.path} ${before.section} to ${end.path} ${end.section}`);
  expect(rows, measured(rows.join('; ') || `first ${w.first}; swaps ${gaps.join(', ')} ms apart; cross-fades ${w.fades.join(', ')} ms; a press swapped in ${swapAt} ms, the next ${next - swapAt} ms after; stayed on ${end.path} ${end.section}`, 'his logo, step for step')).toEqual([]);
  void tp;
});

test('[CON] the header logo by page and deck: /news and an article swap every 8 s as the home page; /podcast and an episode keep the still English wordmark; the Spectrum tool pages the still Chinese lockup on the laptop and swap on the phone, as on his site', {
  tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, 'the layout worker\'s table of his site, 2026-11-18: the same on /news; /podcast keeps the still English wordmark and the Spectrum tool pages the still Chinese lockup'), ...plan('CON-12')],
}, async ({ page }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(240_000);
  const rows = []; const seen = [];
  // His phone swaps the logo on the tool pages too (measured on 4540, 2026-11-18: two swaps in 20 s on each); the still
  // Chinese lockup there is the laptop's.
  const tool = info.project.name === 'phone' ? 'swaps' : 'cn';
  for (const [path, want] of [['/news', 'swaps'], ['/news/immortal-dragons-news-and-updates', 'swaps'], ['/podcast', 'en'], ['/podcast/56', 'en'], ['/spectrum/influence-network', tool], ['/spectrum/disease-management', tool]]) {
    await page.goto(`${SITE}${path}`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1500);
    const w = await watchLogo(page, 20_000);
    const gaps = w.swaps.slice(1).map((t, i) => t - w.swaps[i]);
    if (want === 'swaps') {
      if (w.swaps.length < 2 || gaps.some((g) => Math.abs(g - 8000) > 300)) rows.push(`${path}: ${w.swaps.length} swap(s), ${gaps.join(', ')} ms apart (his: every 8 s)`); else seen.push(`${path}: swaps ${gaps.join(', ')} ms apart`);
    } else if (w.swaps.length || w.shownSet.join() !== want) rows.push(`${path}: ${w.swaps.length} swap(s), drawn ${w.shownSet.join(', ')} (his: the still ${want === 'en' ? 'English wordmark' : 'Chinese lockup'})`);
    else seen.push(`${path}: the still ${want}`);
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), '/news and an article swapping every 8 s; /podcast and an episode the still English wordmark; the tool pages as his (laptop still Chinese, phone swapping)')).toEqual([]);
});

// A held bar, not parity: his site overlaps SUBSCRIBE at 320 px (the Chinese lockup, measured on 4540, 2026-11-18).
test('[RWD] the header logo box never overlaps SUBSCRIBE or the first menu item, either mark, from 320 to 1920 px wide', {
  tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, 'the layout worker\'s table, 2026-11-18: the logo box never overlaps SUBSCRIBE or the first menu item from 320 to 1920 px; his site overlaps SUBSCRIBE at 320 px (a held bar)'), ...plan('CON-12')],
}, async ({ browser }, info) => {
  only(info, ['laptop']);
  test.setTimeout(300_000);
  const rows = []; const seen = [];
  const BOXES = () => {
    const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < 140 && getComputedStyle(e).visibility !== 'hidden' && !hidden(e); };
    const sub = [...document.querySelectorAll('button, a, div, span')].find((e) => /^\s*subscribe\s*$/i.test(e.textContent || '') && e.children.length <= 1 && vis(e));
    const first = [...document.querySelectorAll('#nav a, #mobile-nav a, #mobile-nav button')].find((e) => vis(e) && !e.querySelector('svg[viewBox="0 0 277 58"], svg[viewBox="0 0 190 29"]'));
    const r = (e) => (e ? (({ left, top, right, bottom }) => [left, top, right, bottom])(e.getBoundingClientRect()) : null);
    return { sub: r(sub), first: r(first), firstName: first ? (first.getAttribute('aria-label') || first.textContent || '').trim().slice(0, 20) : null };
  };
  const hit = (a, b) => a && b && a[0] < b[2] - 0.5 && b[0] < a[2] - 0.5 && a[1] < b[3] - 0.5 && b[1] < a[3] - 0.5;
  for (const [w, h, mobile] of [[320, 640, true], [360, 780, true], [390, 844, true], [430, 932, true], [768, 1024, true], [1024, 768, false], [1280, 800, false], [1440, 900, false], [1920, 1080, false]]) {
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile, __projectName: info.project.name }, info.workerIndex, `logo ${w}`);
    try {
      const page = await g.context.newPage();
      await arriveAt(page, '/');
      for (const step of ['as drawn', 'after a press']) {
        const m = await page.evaluate(MARKS); const b = await page.evaluate(BOXES);
        if (!m.at) { rows.push(`${w}px ${step}: no logo`); break; }
        const logo = [m.at[0], m.at[1], m.at[0] + m.at[2], m.at[1] + m.at[3]];
        if (hit(logo, b.sub)) rows.push(`${w}px ${step} (${m.shown}): the logo overlaps SUBSCRIBE`);
        if (hit(logo, b.first)) rows.push(`${w}px ${step} (${m.shown}): the logo overlaps "${b.firstName}"`);
        if (step === 'as drawn') { if (mobile) await page.touchscreen.tap(logo[0] + 4, logo[1] + 4); else await page.mouse.click(logo[0] + 4, logo[1] + 4); await page.waitForTimeout(900); }
      }
      seen.push(`${w}px`);
    } finally { await g.close(); }
  }
  expect(rows, measured(rows.join('; ') || `clear at ${seen.join(', ')}, both marks`, 'neither mark over SUBSCRIBE or the first menu item at any width')).toEqual([]);
});

const SLOGANS = (REF.routes?.laptop?.['/'] ?? []);
test('[CON] the slogans: his twelve lines in both languages, about 5.5 s a line, in a new order on every load', {
  tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, 'the layout worker\'s table of his site, 2026-11-18: twelve lines, both languages, reshuffled every load, about 5.5 s a line'), ...plan('CON-12')],
}, async ({ page }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(150_000);
  const rows = [];
  const LINE = (S) => { const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing'); const op = (e) => { if (hidden(e)) return 0; let o = 1; for (let q = e; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return 0; o *= +c.opacity; } return o; }; const hits = [...document.querySelectorAll('p, div, span')].filter((e) => e.children.length === 0 && S.includes(e.textContent.trim()) && e.getBoundingClientRect().width > 0 && op(e) > 0.5).map((e) => e.textContent.trim()); return hits[0] ?? null; };
  const order = async () => {
    await arriveAt(page, '/');
    const seq = []; const at = []; const t0 = Date.now();
    while (Date.now() - t0 < 30_000) { const l = await page.evaluate(LINE, SLOGANS); if (l && l !== seq.at(-1)) { seq.push(l); at.push(Date.now() - t0); } await page.waitForTimeout(200); }
    return { seq, gaps: at.slice(1).map((t, i) => t - at[i]) };
  };
  if (SLOGANS.length !== 12) rows.push(`the reference holds ${SLOGANS.length} slogans, not his twelve`);
  const a = await order(); const b = await order();
  const med = (xs) => { const s = [...xs].sort((p, q) => p - q); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
  const gap = med([...a.gaps, ...b.gaps]);
  if (a.seq.length < 4 || b.seq.length < 4) rows.push(`lines seen in 30 s: ${a.seq.length} and ${b.seq.length}`);
  if (!(gap >= 4500 && gap <= 6500)) rows.push(`a line every ${gap} ms (his: about 5500)`);
  const both = [...a.seq, ...b.seq];
  if (!both.some((t) => /[一-鿿]/.test(t)) || !both.some((t) => /[A-Za-z]/.test(t))) rows.push('the lines are in one language only');
  if (a.seq.slice(0, 4).join('|') === b.seq.slice(0, 4).join('|')) rows.push(`two loads began in the same order (${a.seq.slice(0, 4).join(' / ')})`);
  expect(rows, measured(rows.join('; ') || `a line every ${gap} ms; load 1 began ${a.seq.slice(0, 3).join(' / ')}; load 2 ${b.seq.slice(0, 3).join(' / ')}`, 'his twelve lines, both languages, about 5.5 s each, a new order per load')).toEqual([]);
});

test('[CON] Connect: within 3 s of arriving, the headlines\' Chinese paths are drawn (opacity 1) and their English letters are not (opacity 0)', {
  tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, 'the layout worker\'s table of his site, 2026-11-18 (logs/alt/orig-1440-connect, orig-390-connect): within 3 s of arriving the Chinese paths are at opacity 1 and the English at 0'), ...plan('CON-12')],
}, async ({ page }, info) => {
  // Laptop: his phone's Connect headline is drawn otherwise (no such paths there; roadmap/w1-tree b4fbb07 sets it in units).
  only(info, ['laptop']);
  test.setTimeout(90_000);
  const HEAD = () => {
    const op = (e) => { let o = 1; for (let q = e; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return 0; o *= +c.opacity; } return o; };
    const mean = (sel) => { const l = [...document.querySelectorAll(sel)]; return l.length ? Math.round(l.reduce((a, e) => a + op(e), 0) / l.length * 100) / 100 : null; };
    return [1, 2, 3].map((i) => ({ en: mean(`.connect-title${i} *`), cn: mean(`.connect-title${i}cn path`) }));
  };
  // "Arriving" is the Connect section on the screen with the intro gone; from there, 3 s.
  await page.goto(`${SITE}/connect`, { waitUntil: 'domcontentloaded' });
  const ARRIVED = () => { const e = document.getElementById('connect_page'); if (!e) return false; const r = e.getBoundingClientRect(); const loader = [...document.querySelectorAll('div')].some((d) => +getComputedStyle(d).zIndex >= 500 && d.getBoundingClientRect().width >= innerWidth * 0.9 && +getComputedStyle(d).opacity > 0.5); return !loader && r.top <= innerHeight / 2 && r.bottom >= innerHeight / 2; };
  await page.waitForFunction(ARRIVED, null, { timeout: 30_000, polling: 100 });
  const t0 = Date.now();
  let h = null; let ok = false;
  while (Date.now() - t0 < 6000 && !ok) { h = await page.evaluate(HEAD); ok = h.some((x) => x.cn !== null) && h.filter((x) => x.cn !== null).every((x) => x.cn >= 0.99 && (x.en === null || x.en <= 0.01)); if (!ok) await page.waitForTimeout(150); }
  const ms = Date.now() - t0;
  const text = h.map((x, i) => `title ${i + 1}: English ${x.en}, Chinese ${x.cn}`).join('; ');
  expect(ok && ms <= 3000, measured(`${ok ? `${ms} ms after arriving` : 'not within 6 s of arriving'}: ${text}`, 'within 3 s of arriving, every headline\'s Chinese paths at 1 and its English letters at 0')).toBe(true);
});

test('[CON] the words that alternate between Chinese and English over 24 s on Mission and Connect are his site\'s, and as many', {
  tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, 'his site\'s alternating texts, read every second for 60 s, in specs/browser/alternation-reference.json'), ...plan('CON-12')],
}, async ({ page }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(400_000);
  const got = {};
  for (const r of ROUTES) { await arriveAt(page, r); got[r] = await alternating(page, REF_OUT ? 60 : 24); }
  if (REF_OUT) {
    const prior = existsSync(REF_OUT) ? JSON.parse(readFileSync(REF_OUT, 'utf8')) : { routes: {} };
    prior.about = 'His site\'s texts that come and go over 60 s per route and device (specs/browser/owner-1a-alternation.lp.spec.mjs holds a build to them), made in reference mode (IDLIFE_ALT_REFERENCE=<file>) on the original.';
    prior.measured = { date: new Date().toLocaleDateString('en-CA'), site: SITE };
    prior.routes[info.project.name] = got;
    writeFileSync(REF_OUT, `${JSON.stringify(prior, null, 1)}\n`);
    return;
  }
  const ref = REF.routes?.[info.project.name];
  const rows = []; const seen = [];
  if (!ref) rows.push('no reference of his site for this device in specs/browser/alternation-reference.json');
  else for (const r of ROUTES) {
    const want = new Set(ref[r] ?? []); const have = new Set(got[r]);
    const extra = [...have].filter((t) => !want.has(t)); const his = [...have].filter((t) => want.has(t));
    const least = Math.min(MIN_SEEN[r], want.size);
    if (extra.length) rows.push(`${r}: ${extra.length} text(s) alternate that his never do (${extra.slice(0, 3).map((t) => `"${t.slice(0, 30)}"`).join(', ')})`);
    if (his.length < least) rows.push(`${r}: ${his.length} of his ${want.size} alternating texts came and went in 24 s (his site: at least ${least})`);
    if (!extra.length && his.length >= least) seen.push(`${r}: ${his.length} of his ${want.size}`);
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'on each route only his alternating texts, and at least as many in 24 s as his site shows')).toEqual([]);
});
