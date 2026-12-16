// The server-rendered page as a visitor without JavaScript (and a crawler's renderer before
// hydration) sees it: JS disabled, CSS applied. One page load per route, no scripts run.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { CONTENT, EXPERIENCE, ROUTES, SITE } from '../../lib/site.mjs';

test.use({ javaScriptEnabled: false });
// Content pages observed to render their text on the server (2026-11-14); the rest is a target.
const GUARDED_NOJS = ['podcast', 'podcast-lt', 'podcast-ep', 'news', 'news-updates', 'news-milestones'];

// Outermost hidden blocks with more than 200 characters of text. This reader classifies WHY a block is hidden (sr-only
// included, as the finding it reports), so it keeps its own reasons; the two readers below decide only whether text is
// drawn, and that is the one shared rule (lib/hidden.mjs window.__idlifeHidden, installed for no-JS pages too).
const HIDDEN_BLOCKS = () => {
  const hiddenSelf = (el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (el.getAttribute('aria-hidden') === 'true') return 'aria-hidden';
    if (/(^|\s)sr-only(\s|$)/.test(el.className && el.className.baseVal === undefined ? el.className : '')) return 'sr-only';
    if (cs.clipPath && cs.clipPath !== 'none' && /inset\((4|5)\d%|circle\(0|polygon\(0px 0px, 0px 0px/.test(cs.clipPath)) return 'clip-path';
    if (cs.clip && cs.clip !== 'auto' && /rect\(0px,? 0px,? 0px,? 0px\)|rect\(1px,? 1px,? 1px,? 1px\)/.test(cs.clip)) return 'clip';
    if (+cs.opacity === 0) return 'opacity 0';
    if ((r.width <= 1 || r.height <= 1) && cs.overflow !== 'visible') return '1px box';
    if (cs.visibility === 'hidden') return 'visibility hidden';
    return null;
  };
  const out = [];
  const walk = (el) => {
    for (const child of el.children) {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(child.tagName)) continue;
      const why = hiddenSelf(child);
      const len = (child.textContent || '').replace(/\s+/g, ' ').trim().length;
      if (why && len > 200) { out.push({ why, len, tag: child.tagName, sample: child.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) }); continue; }
      if (getComputedStyle(child).display === 'none') continue;
      walk(child);
    }
  };
  walk(document.body);
  return out;
};

const VISIBLE_TEXT = () => {
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  let n = 0;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const node = w.currentNode; const t = node.textContent.trim();
    if (!t) continue;
    const el = node.parentElement; if (!el) continue;
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    if (r.width <= 1 || r.height <= 1 || cs.visibility === 'hidden') continue;
    if (hidden(el)) continue;
    let p = el; let away = false;
    while (p && p !== document.documentElement) { const c = getComputedStyle(p); if (+c.opacity === 0 || p.getAttribute('aria-hidden') === 'true') { away = true; break; } p = p.parentElement; }
    if (!away) n += t.length;
  }
  return n;
};

const VISIBLE_H1 = () => {
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  return [...document.querySelectorAll('h1')].filter((h) => {
    const r = h.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1 || hidden(h)) return false;
    let p = h; while (p && p !== document.documentElement) { const c = getComputedStyle(p); if (+c.opacity === 0 || c.visibility === 'hidden') return false; p = p.parentElement; }
    return true;
  }).length;
};

test.describe('server-rendered page without JavaScript', () => {
  test('[SEO] no server-rendered text block over 200 characters is hidden', { tag: '@target', annotation: finding('analysis seo-geo-code#1: all server-rendered text on the 7 experience routes is CSS-hidden', 'RUN/probes/CON/hidden-vs-visible.md') }, async ({ page }) => {
    const found = [];
    for (const r of ROUTES) {
      await page.goto(`${SITE}${r.path}`, { waitUntil: 'load' });
      for (const b of await page.evaluate(HIDDEN_BLOCKS)) found.push({ path: r.path, ...b });
    }
    const chars = found.reduce((a, b) => a + b.len, 0);
    const routes = [...new Set(found.map((f) => f.path))];
    expect(found.length, measured(`${found.length} hidden blocks, ${chars} chars, on ${routes.length} routes (e.g. ${found[0]?.path} ${found[0]?.why} ${found[0]?.len} chars)`, '0 hidden blocks')).toBe(0);
  });

  test('[SEO] each route shows exactly one visible h1 without JavaScript', { tag: '@target', annotation: finding('RUN/ssr/summary.json: the experience h1 is in a hidden layer', 'analysis routing-nav-state#1') }, async ({ page }) => {
    const bad = [];
    for (const r of ROUTES) {
      await page.goto(`${SITE}${r.path}`, { waitUntil: 'load' });
      const n = await page.evaluate(VISIBLE_H1);
      if (n !== 1) bad.push(`${r.path}=${n}`);
    }
    expect(bad.length, measured(`${bad.length} routes without exactly one visible h1 (${bad.slice(0, 4).join(', ')})`, '0')).toBe(0);
  });

  test('[PERF] experience routes show real text before JavaScript runs', { tag: '@target', annotation: finding('analysis perf-bundle#1 / routing-nav-state#1: HTML has no visible content') }, async ({ page }) => {
    const res = [];
    for (const r of EXPERIENCE) {
      await page.goto(`${SITE}${r.path}`, { waitUntil: 'load' });
      res.push({ path: r.path, n: await page.evaluate(VISIBLE_TEXT) });
    }
    const worst = res.reduce((a, b) => (b.n < a.n ? b : a));
    expect(worst.n, measured(`least visible text: ${worst.path} ${worst.n} chars`, '>= 200 visible chars on every experience route')).toBeGreaterThanOrEqual(200);
  });

  test('[SEO] podcast and article pages show their text without JavaScript', { tag: '@guard', annotation: finding('RUN/lighthouse/summary.json: podcast/news-article LCP ~1 s (server-rendered)') }, async ({ page }) => {
    for (const r of CONTENT.filter((x) => GUARDED_NOJS.includes(x.key))) {
      await page.goto(`${SITE}${r.path}`, { waitUntil: 'load' });
      expect(await page.evaluate(VISIBLE_TEXT), r.path).toBeGreaterThan(300);
    }
  });

  test('[SEO] the news hub and spectrum tools show their text without JavaScript', { tag: '@target', annotation: finding('observed 2026-11-14: /spectrum/disease-management renders 0 visible characters without JS', 'analysis routing-nav-state#10') }, async ({ page }) => {
    const res = [];
    for (const r of CONTENT.filter((x) => !GUARDED_NOJS.includes(x.key))) {
      await page.goto(`${SITE}${r.path}`, { waitUntil: 'load' });
      res.push({ path: r.path, n: await page.evaluate(VISIBLE_TEXT) });
    }
    const bad = res.filter((x) => x.n <= 300);
    expect(bad.length, measured(bad.map((x) => `${x.path} ${x.n} chars`).join(', ') || 'all > 300', 'every page > 300 visible chars')).toBe(0);
  });
});
