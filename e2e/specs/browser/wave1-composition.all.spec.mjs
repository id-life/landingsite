// Composition guards (round i), for two regressions that reached the owner-facing build with every test green:
// - /spectrum/influence-network collapsed since wave 0 (ac00d5b put <main id="main-content"> into a chain of
//   height:100% boxes without a height): its graph was 12 px high on the wave-0 build and 32 px on the UAT, against
//   744 px on the original at 1440x900. Nothing looked at whether the graph is on the screen.
// - the hero's bottom-left slogan was cut off ("HARNESSING COLLECTIVE RECOGNITION OF THE...") once capitals came back:
//   a line clamp at 14 px inside a width drawn for 10 px.
// Laptop, tablet and phone; each test picks its profiles.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { openExperience } from '../../lib/experience.mjs';
import { ROUTES, SITE } from '../../lib/site.mjs';

// ---------------- the Influence Network graph is on the screen ----------------
// On the original (4540) at 1440x900 the graph's box is 1380x744 (79 % of the window) and nodes lie inside the window.
test('[NAV] /spectrum/influence-network: the graph covers most of the window and shows its nodes', { tag: '@guard', annotation: [...finding('round i: the graph was 12 px high on the wave-0 build and 32 px on the UAT (744 px on the original); fixed on staging d4eac5a'), ...plan('NAV-04', 'RWD-08')] }, async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`${SITE}/spectrum/influence-network`, { waitUntil: 'load' });
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.rel-node, .rel-node-peel, [class*="rel-node"]').length), { timeout: 30_000 }).toBeGreaterThan(0).catch(() => {});
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => {
    const g = document.querySelector('.relation-graph'); const b = g?.getBoundingClientRect();
    const vw = innerWidth; const vh = innerHeight;
    const area = b ? Math.max(0, Math.min(b.right, vw) - Math.max(b.left, 0)) * Math.max(0, Math.min(b.bottom, vh) - Math.max(b.top, 0)) : 0;
    const nodes = [...document.querySelectorAll('.rel-node, .rel-node-peel, [class*="rel-node"]')].filter((n) => n.children.length || n.textContent.trim());
    const inView = nodes.filter((n) => { const q = n.getBoundingClientRect(); return q.width > 2 && q.height > 2 && q.right > 0 && q.bottom > 0 && q.left < vw && q.top < vh; });
    return { box: b ? [Math.round(b.width), Math.round(b.height)] : null, share: +(area / (vw * vh)).toFixed(2), nodes: nodes.length, inView: inView.length };
  });
  expect({ big: r.share >= 0.6, shows: r.inView >= 10 }, measured(`graph box ${JSON.stringify(r.box)} covering ${Math.round(r.share * 100)} % of the window; ${r.inView} of ${r.nodes} nodes inside it`, 'the graph covers at least 60 % of the window and at least 10 nodes lie inside it')).toEqual({ big: true, shows: true });
});

// ---------------- every content page's primary content fills its window ----------------
// A page whose main content collapses to a sliver passes every test that only reads the DOM. On every content route
// the <main> box must cover at least 80 % of the window. (The experience's <main> is a 0 px wrapper by design: its
// sections are judged by the tier-1 walk and the section tests.)
test('[RWD] on every content route the main box covers at least 80 % of the window', { tag: '@guard', annotation: [...finding('round i: /spectrum/influence-network laid out 32 px high on the UAT (<main> without a height in a height:100% chain)'), ...plan('RWD-08')] }, async ({ browser }, info) => {
  test.setTimeout(400_000);
  const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, 'primary content box');
  const rows = [];
  try {
    const page = await g.context.newPage();
    await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
    for (const r of ROUTES.filter((x) => x.kind === 'content')) {
      await page.goto(`${SITE}${r.path}`, { waitUntil: 'load' }).catch(() => {});
      await page.waitForTimeout(2500);
      rows.push({ path: r.path, ...(await page.evaluate(() => {
        const vw = innerWidth; const vh = innerHeight;
        const main = document.querySelector('main');
        const b = main?.getBoundingClientRect();
        const area = b ? Math.max(0, Math.min(b.right, vw) - Math.max(b.left, 0)) * Math.max(0, Math.min(b.bottom, vh) - Math.max(b.top, 0)) : 0;
        return { box: b ? [Math.round(b.width), Math.round(b.height)] : null, share: +(area / (vw * vh)).toFixed(2) };
      })) });
    }
    await page.close();
  } finally { await g.close(); }
  const bad = rows.filter((r) => r.share < 0.8);
  expect(bad.map((r) => r.path), measured(rows.map((r) => `${r.path} ${r.box ? `${Math.round(r.share * 100)}%` : 'no <main>'}`).join(', '), 'at least 80 % of the window on every content route')).toEqual([]);
});

// ---------------- the hero slogans are never cut ----------------
// All six slogans are in the DOM at once (the carousel shows one at a time). Each must fit its box: no line clamp or
// overflow hides any of it, at the laptop, at 1180x820, at 820x1180 and on the phone. Vertically, half a line of slack:
// the original overflows its 2-line box by 2 px of descenders at 1440 without hiding a word; a clamped third line is a
// whole line. Visually hidden copies (the SEO text, 1 px wide) are not the carousel.
const SLOGANS = /purpose-driven longevity fund|igniting longevity revolution|catalysing longevity revolution|setting forth unlimited human healthy lifespan|bringing global awareness of longevity|harnessing collective recognition of the significance of longevity/i;
test('[CON] no hero slogan is clamped or clipped', { tag: '@guard', annotation: [...finding('round i: "HARNESSING COLLECTIVE RECOGNITION OF THE..." cut by line-clamp-2 once capitals came back; fixed on staging (widths in em)'), ...plan('RWD-01', 'CON-12')] }, async ({ browser }, info) => {
  test.setTimeout(240_000);
  const sizes = info.project.name === 'laptop' ? [[1440, 900], [1180, 820]] : info.project.name === 'tablet-upright' ? [[820, 1180]] : info.project.name === 'tablet-side' ? [[1180, 820]] : [[390, 844]];
  const rows = [];
  for (const [width, height] of sizes) {
    const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, `slogans ${width}`, { viewport: { width, height } });
    try {
      const page = await g.context.newPage();
      await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
      await openExperience(page, '/');
      await page.waitForTimeout(2000);
      rows.push({ width, height, ...(await page.evaluate((src) => {
        const re = new RegExp(src, 'i');
        // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
        const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
        const els = [...document.querySelectorAll('p, span, div')].filter((e) => e.children.length === 0 && re.test(e.textContent) && e.clientWidth > 2 && e.clientHeight > 2 && !hidden(e));
        const cut = els.filter((e) => { const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.3; return e.scrollHeight > e.clientHeight + Math.max(4, lh / 2) || e.scrollWidth > e.clientWidth + 1; }).map((e) => `${e.textContent.trim().slice(0, 40)} (${e.scrollWidth}x${e.scrollHeight} in ${e.clientWidth}x${e.clientHeight})`);
        return { found: new Set(els.map((e) => e.textContent.trim().toLowerCase())).size, cut };
      }, SLOGANS.source)) });
      await page.close();
    } finally { await g.close(); }
  }
  const bad = rows.filter((r) => r.found < 6 || r.cut.length);
  expect(bad.map((r) => `${r.width}x${r.height}`), measured(rows.map((r) => `${r.width}x${r.height}: ${r.found} slogans, cut: ${r.cut.join('; ') || 'none'}`).join(' | '), 'all six in the DOM, none cut, at every size')).toEqual([]);
});
