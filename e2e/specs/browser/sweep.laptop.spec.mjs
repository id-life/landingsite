// Responsive sweep: the first screen of /, /podcast, /news and /podcast/56 at the 18 widths of
// lib/devices.mjs SWEEP, each width with its own device settings (touch, UA, DPR). One measurement
// per (route, width) per worker, shared by the guards and targets below.
import { test as base, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { runMemo } from '../../lib/runmemo.mjs';
import { openExperience, waitNetworkQuiet } from '../../lib/experience.mjs';
import { SITE, SWEEP } from '../../lib/site.mjs';

const ROUTES = ['/', '/podcast', '/news', '/podcast/56'];
// Combinations that overflow today: excluded from the guard, encoded as targets below.
const KNOWN_OVERFLOW = new Set(['/podcast@w320']);


const MEASURE = () => {
  const de = document.documentElement;
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const visible = (e) => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth || hidden(e)) return false; let q = e; while (q) { const c = getComputedStyle(q); if (+c.opacity < 0.05 || c.visibility === 'hidden' || q.getAttribute?.('aria-hidden') === 'true') return false; q = q.parentElement; } return true; };
  const textEls = [...document.querySelectorAll('body *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1));
  const vis = textEls.filter(visible);
  const sizes = vis.map((e) => parseFloat(getComputedStyle(e).fontSize));
  const tiny = vis.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 12);
  // Reading column on /podcast: the horizontal extent of the episode links (the list's column).
  const epLinks = [...document.querySelectorAll('a[href^="/podcast/"]')].filter((a) => /^\/podcast\/\d+/.test(a.getAttribute('href')));
  const eps = epLinks.map((a) => a.getBoundingClientRect()).filter((r) => r.width > 0);
  const column = eps.length ? Math.max(...eps.map((r) => r.right)) - Math.min(...eps.map((r) => r.left)) : 0;
  // Its text: the visible text inside those links, as a character-weighted median of font sizes, so the episode
  // excerpts (most of the characters) decide it. The median of every visible text element on the screen, used before,
  // was decided by the site header's nav labels once the header grew to ten items.
  const runs = epLinks.flatMap((a) => [a, ...a.querySelectorAll('*')]).filter(visible)
    .map((e) => ({ px: parseFloat(getComputedStyle(e).fontSize), n: [...e.childNodes].filter((n) => n.nodeType === 3).reduce((s, n) => s + n.textContent.trim().length, 0) }))
    .filter((r) => r.n > 1).sort((x, y) => x.px - y.px);
  const half = runs.reduce((s, r) => s + r.n, 0) / 2;
  let acc = 0;
  const readingFont = runs.find((r) => (acc += r.n) >= half)?.px ?? 0;
  return {
    overflow: Math.max(de.scrollWidth, document.body.scrollWidth) - innerWidth,
    rootPx: parseFloat(getComputedStyle(de).fontSize),
    visibleText: vis.reduce((a, e) => a + e.textContent.trim().length, 0),
    canvases: document.querySelectorAll('canvas').length,
    tiny: tiny.length,
    tinySample: tiny.slice(0, 2).map((e) => `${parseFloat(getComputedStyle(e).fontSize)}px "${e.textContent.trim().slice(0, 20)}"`),
    medianFont: sizes.sort((a, b) => a - b)[Math.floor(sizes.length / 2)] ?? 0,
    column: Math.round(column),
    readingFont: Math.round(readingFont * 10) / 10,
    tree: document.querySelector('#nav') ? 'desktop' : document.querySelector('#mobile-nav') ? 'phone' : 'page',
  };
};

const test = base.extend({
  // Memoised per run and repeat (lib/runmemo.mjs): guards and the aggregate targets share measurements.
  sweep: async ({ browser }, use, workerInfo) => {
    await use((route, prof) => {
      const key = `${route}@${prof.name}`;
      return runMemo(`sweep|${key}|r${workerInfo.repeatEachIndex}`, async () => {
        {
          const g = await guardedContext(browser, { ...workerInfo.project.use, __projectName: workerInfo.project.name }, workerInfo.workerIndex, `sweep ${key}`, {
            viewport: { width: prof.width, height: prof.height }, deviceScaleFactor: prof.dpr, isMobile: prof.mobile, hasTouch: prof.touch, ...(prof.ua ? { userAgent: prof.ua } : {}),
          });
          const page = await g.context.newPage();
          await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
          const errors = [];
          page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
          let ready = true;
          try {
            if (route === '/') await openExperience(page, '/');
            else { await page.goto(`${SITE}${route}`, { waitUntil: 'load' }); await waitNetworkQuiet(g.rec, { quietMs: 1500, maxMs: 12_000 }); }
          } catch { ready = false; }
          const m = await page.evaluate(MEASURE).catch((e) => ({ error: String(e) }));
          await page.close();
          await g.close();
          return { ...m, errors, ready };
        }
      });
    });
  },
});

test.describe('responsive sweep', () => {
  for (const route of ROUTES) {
    for (const prof of SWEEP) {
      test(`[RWD] ${route} at ${prof.width}x${prof.height}: no horizontal overflow, no error, content visible`, { tag: '@guard', annotation: finding('RUN/sweep/index.json horizontalOverflow=false at every width') }, async ({ sweep }) => {
        const m = await sweep(route, prof);
        expect(m.ready, 'page loaded').toBe(true);
        if (!KNOWN_OVERFLOW.has(`${route}@${prof.name}`)) expect(m.overflow, 'horizontal overflow px').toBeLessThanOrEqual(1);
        expect(m.errors).toEqual([]);
        // '/' counts as loaded only when the loader is gone and the nav is visible (m.ready above);
        // content pages must show real text.
        if (route === '/') expect(m.tree, 'an experience tree rendered').not.toBe('page');
        // Floor 100: the /news first screen is mostly header (144-263 characters measured on 2026-11-14).
        else expect(m.visibleText, 'visible text characters on the first screen').toBeGreaterThan(100);
      });
    }
  }

  test('[RWD] /podcast at 320 px has no horizontal overflow', { tag: '@target', annotation: finding('observed 2026-11-14: /podcast overflows by 22 px at 320x568 (not in RUN/sweep, which measured the first screen only)') }, async ({ sweep }) => {
    const m = await sweep('/podcast', SWEEP.find((p) => p.name === 'w320'));
    expect(m.overflow, measured(`${m.overflow} px wider than the viewport`, '<= 1 px')).toBeLessThanOrEqual(1);
  });

  // Retired 2026-11-16 (round i), overruled by the owner, 2026-11-16: "don't fix if not broken, just for font size topic": from 1200 px wide every text keeps the original's size, and the
  // original's root grows with the window (0.8333vw) without a ceiling. '[RWD] root font-size is at most 20 px at 2560 and
  // 3440 wide' asked for a ceiling the original does not have. Font sizes: specs/browser/wave1-font.all.spec.mjs.

  // Retired 2026-11-16 (round i), overruled by the owner, 2026-11-16: "don't fix if not broken, just for font size topic": '[RWD] root font-size is at least 16 px at 1280, 1366 and 1440
  // wide' enlarged every text above the original's 10.7, 11.4 and 12 px root. The large tier keeps the original's sizes.

  // RWD-01 A8: green at 11 px on 4f13912 (round h), so the bar is tightened to 12 px as the acceptance asks.
  // Narrowed 2026-11-16 (round i), overruled by the owner's rule on font sizes for the phone deck and from 1200 px wide
  // (the original's sizes there, 8 px included); the floor stays for the tablet tiers (769 to 1199 px, and the 844 px
  // landscape phone, which gets the desktop deck). It was '[VIS] no viewport has visible text under 12 px on /'.
  test('[VIS] tablet tiers: no viewport has visible text under 12 px on / (769 to 1180 px, and the 844 px landscape phone)', { tag: '@target', annotation: finding('RUN/sweep/index.json tinyTextElements: hundreds between 769 and 1440') }, async ({ sweep }) => {
    test.setTimeout(600_000);
    const res = [];
    for (const prof of SWEEP.filter((p) => (p.width >= 769 && p.width < 1200) || p.name === 'w844l')) res.push({ w: prof.name.slice(1), ...(await sweep('/', prof)) });
    const total = res.reduce((a, r) => a + r.tiny, 0);
    const worst = res.reduce((a, b) => (b.tiny > a.tiny ? b : a));
    expect(total, measured(`${total} tiny text elements over ${res.filter((r) => r.tiny).length} widths; worst ${worst.w}: ${worst.tiny} (${worst.tinySample.join(', ')})`, '0')).toBe(0);
  });

  // Retired 2026-11-20: '[VIS] on /podcast at 1920 and wider the reading column and its text scale up' (a target).
  // Decided by the lead's ruling the same day: RWD-09 is reverted to his site (merge/w1-b4 d9035ff), whose /podcast
  // column is 800 px at every width, so a column that stays 800 px at 1920 and wider is his, not a fault. Recorded in
  // the plan (VIS-05, RWD-09) by scripts/plan-overruled-2026-11-20.mjs.
});
