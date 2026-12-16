// The layout worker's last list (roadmap/w1-tree 24fc809; the lead, 2026-11-18): Portfolio on a tablet on its side,
// held to his site (4540): no one-liner shows at rest, in either motion mode; a tap on a tile shows that tile's one-liner
// and opens the company's site in a new tab. The new tab is never loaded (its document is aborted).
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { SITE_HOST } from '../../lib/site.mjs';

const WAITING = { type: 'waited', description: 'roadmap/w1-tree 24fc809 (Portfolio\'s one-liners on a touch tablet on its side, as on his site)' };
// Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
const SHOWN = () => { const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing'); return [...document.querySelectorAll('.fund-desc')].filter((p) => { const r = p.getBoundingClientRect(); if (!(r.width > 0 && r.top < innerHeight && r.bottom > 0) || hidden(p)) return false; let o = 1; for (let q = p; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return false; o *= +c.opacity; } return o > 0.5; }).map((p) => (p.parentElement.querySelector('h3')?.textContent || '').trim().slice(0, 24)); };

test('[NAV] a tablet on its side (1180x820, touch): Portfolio shows no one-liner at rest in either motion mode; a tap on a tile shows its one-liner and opens the company in a new tab, as on his site', {
  tag: ['@guard'], annotation: [WAITING, ...finding('the layout worker\'s list of 2026-11-18, measured against his site (touch-rest)'), ...plan('RWD-02')],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'tablet-side', 'a touch tablet on its side');
  test.setTimeout(240_000);
  const rows = []; const seen = [];
  for (const motion of ['no-preference', 'reduce']) {
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width: 1180, height: 820 }, reducedMotion: motion, __projectName: info.project.name }, info.workerIndex, `portfolio ${motion}`);
    try {
      await g.context.route('**/*', (route, req) => (req.resourceType() === 'document' && new URL(req.url()).host !== SITE_HOST ? route.abort('blockedbyclient') : route.fallback()));
      const page = await g.context.newPage(); await arriveAt(page, '/portfolio'); await page.waitForTimeout(1500);
      const rest = await page.evaluate(SHOWN);
      if (rest.length) rows.push(`${motion}: at rest ${rest.length} one-liners shown (${rest.slice(0, 3).join(', ')})`); else seen.push(`${motion}: none at rest`);
      const tile = await page.evaluate(() => { const p = [...document.querySelectorAll('.fund-desc')].find((x) => { const t = (x.closest('a, [class*="grid"] > div') ?? x.parentElement).getBoundingClientRect(); return t.width > 0 && t.top > 80 && t.bottom < innerHeight - 80; }); if (!p) return null; const t = (p.closest('a, [class*="grid"] > div') ?? p.parentElement).getBoundingClientRect(); return { x: t.left + t.width / 2, y: t.top + t.height * 0.35, name: (p.parentElement.querySelector('h3')?.textContent || '').trim().slice(0, 24) }; });
      if (!tile) { rows.push(`${motion}: no tile on screen`); continue; }
      const opened = []; const on = (p) => opened.push(p); g.context.on('page', on);
      await page.touchscreen.tap(tile.x, tile.y); await page.waitForTimeout(1500);
      g.context.off('page', on);
      const shown = await page.evaluate(SHOWN);
      if (!shown.includes(tile.name)) rows.push(`${motion}: a tap on ${tile.name}: its one-liner not shown (${shown.join(', ') || 'none'})`);
      if (opened.length !== 1) rows.push(`${motion}: a tap on ${tile.name} opened ${opened.length} new tab(s)`); else seen.push(`${motion}: ${tile.name} shown, a new tab`);
      for (const p of opened) await p.close().catch(() => {});
    } finally { await g.close(); }
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'no one-liner at rest; a tap shows its one-liner and opens one new tab')).toEqual([]);
});
