// Wave-1 targets for the single responsive tree, type floor, touch targets, site header, design tokens, CJK
// typefaces and the section controller (RWD-01/02/06/08, NAV-04, VIS-02/07, MOT-01/02). Laptop, phone and tablet;
// each test picks its devices. Every test encodes an acceptance line of the item in its plan() annotation and
// judges what a visitor gets (sizes, hit tests, timing in the page), not one implementation.
import AxeBuilder from '@axe-core/playwright';
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, expectSectionInView, measureScroll, navItems, openExperience, waitScrollIdle, wheelFlick } from '../../lib/experience.mjs';
import { GL_READ, GL_SPY } from '../../lib/spies.mjs';
import { IPAD_UA, NOT_FOUND_PATH, SECTIONS, SITE } from '../../lib/site.mjs';
import { TOUCH_AREAS, describeSmall } from '../../lib/touch-area.mjs';

const only = (info, names, why) => test.skip(!names.includes(info.project.name), why ?? `${names.join(' and ')} only`);
const ORDER = SECTIONS.map((s) => s.id);
const sectionIndex = async (page) => ORDER.indexOf(await activeSection(page));
const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
/** Visible text runs with their font size (px) in the viewport (or the whole page with all). */
const TEXT_RUNS = (all) => {
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const out = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const t = w.currentNode.textContent.replace(/\s+/g, ' ').trim(); const el = w.currentNode.parentElement;
    if (!t || t.length < 2 || !el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || (!all && (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth))) continue;
    let q = el; let hide = hidden(el);
    while (q && !hide) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.3 || q.getAttribute?.('aria-hidden') === 'true') { hide = true; break; } q = q.parentElement; }
    if (!hide) out.push({ px: parseFloat(getComputedStyle(el).fontSize), chars: t.length, text: t.slice(0, 30), left: r.left, right: r.right });
  }
  return out;
};
/** A decaying wheel stream through CDP with explicit 16 ms timestamps (a trackpad momentum gesture). */
async function momentum(page, { ms = 2600, from = 100, to = 3 } = {}) {
  const n = Math.round(ms / 16) + 1;
  const cdp = await page.context().newCDPSession(page);
  const vp = page.viewportSize();
  const t0 = Date.now() / 1000;
  try {
    for (let k = 0; k < n; k += 1) await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: Math.round(vp.width / 2), y: Math.round(vp.height / 2), deltaX: 0, deltaY: Math.max(1, Math.round(from * (to / from) ** (k / (n - 1)))), timestamp: t0 + k * 0.016 });
  } finally { await cdp.detach().catch(() => {}); }
}

test.describe('wave 1 structure and motion', () => {
  // ---------------- RWD-01: type floor ----------------
  // Narrowed 2026-11-16 (round i), overruled by the owner's rule on font sizes at 1440x900 ("on some pages like
  // spectrum, it's way too big": the original's sizes there); the tablet floor stays. It was '[RWD] the Spectrum tool
  // pages show no visible text under 12 px (1440x900 laptop, 820x1180 tablet)'.
  test('[RWD] the Spectrum tool pages show no visible text under 12 px (820x1180 tablet)', { tag: '@target', annotation: [...finding('RWD-01: both Spectrum tool pages use the 0.8333vw root: 100% of disease-management characters under 12 px on an 820 px iPad, 85% at 1440'), ...plan('RWD-01')] }, async ({ page }, info) => {
    only(info, ['tablet-upright']);
    const rows = [];
    for (const p of ['/spectrum/disease-management', '/spectrum/influence-network']) {
      await page.goto(`${SITE}${p}`, { waitUntil: 'load' });
      await page.waitForTimeout(2500);
      const runs = await page.evaluate(TEXT_RUNS, true);
      const small = runs.filter((r) => r.px < 12);
      rows.push(`${p}: ${small.reduce((a, r) => a + r.chars, 0)}/${runs.reduce((a, r) => a + r.chars, 0)} chars under 12 px (min ${Math.min(...runs.map((r) => r.px)).toFixed(1)} px)`);
    }
    const bad = rows.filter((r) => !/: 0\//.test(r));
    expect(bad, measured(rows.join('; '), 'no visible text under 12 px')).toEqual([]);
  });

  // Narrowed 2026-11-16 (round i), overruled by the owner's rule on font sizes from 1200 px wide (the original's nav
  // labels, about 10 to 12 px on laptops); the tablet floor stays. It was '[RWD] nav labels are 14 px or larger at every
  // desktop width from 769 to 3440'.
  // Not counted for RWD-01 since 2026-11-20: overruled by the owner, 2026-11-18, question 23 (waves/owner-qa.md): "don't need fucking tablet specific version. NO MORE VERSIONS. it's more elegant just mobile and desktop" (RWD-01 A1, tablets). Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[RWD] nav labels are 14 px or larger at the tablet widths of the desktop deck (769 to 1180)', { tag: '@target', annotation: [...finding('RWD-01: nav labels are 6.0 px on an 820 px iPad and 10-12 px on laptops under the vw root')] }, async ({ page }, info) => {
    only(info, ['laptop']);
    await openExperience(page, '/');
    const rows = [];
    for (const w of [769, 820, 1024, 1180]) {
      await page.setViewportSize({ width: w, height: w >= 2560 ? 1440 : w > 1180 ? 900 : Math.round(w * 1.3) });
      await page.waitForTimeout(600);
      const px = await page.evaluate(() => { const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing'); const els = [...document.querySelectorAll('#nav a, header nav a, nav[aria-label] a')].filter((a) => a.getBoundingClientRect().width > 0 && !hidden(a) && a.textContent.trim()); return els.length ? Math.min(...els.map((a) => { const t = [...a.querySelectorAll('*'), a].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())); return Math.min(...t.map((e) => parseFloat(getComputedStyle(e).fontSize))); })) : 0; });
      rows.push({ w, px: Math.round(px * 10) / 10 });
    }
    const bad = rows.filter((r) => r.px < 14);
    expect(bad.map((r) => r.w), measured(rows.map((r) => `${r.w}:${r.px}px`).join(' '), 'nav label >= 14 px at every width')).toEqual([]);
  });

  // ---------------- RWD-02: one tree ----------------
  test('[RWD] phone: rotating /portfolio to landscape and back keeps the URL, the section, a hit-testable menu, no loader and the same canvases', { tag: '@target', annotation: [...finding('RWD-02: a phone in landscape gets the desktop app at a 7 px root; rotating remounts the other tree'), ...plan('RWD-02')] }, async ({ page }, info) => {
    only(info, ['phone']);
    await openExperience(page, '/portfolio');
    await page.waitForTimeout(2000);
    const snap = () => page.evaluate(() => {
      const menu = [...document.querySelectorAll('button, [role="button"], a')].find((b) => /menu|navigation|菜单/i.test(`${b.getAttribute('aria-label') ?? ''} ${b.textContent}`) && b.getBoundingClientRect().width > 0) ?? document.querySelector('#nav, header nav');
      let hit = false;
      if (menu) { const r = menu.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); hit = Boolean(h && (h === menu || menu.contains(h))); }
      return { path: location.pathname, loader: Boolean(document.querySelector('[class*="z-[500]"]')), canvases: document.querySelectorAll('canvas').length, menuHit: hit };
    });
    const s0 = await snap();
    const steps = [];
    for (const vp of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(3000);
      steps.push({ vp: `${vp.width}x${vp.height}`, ...(await snap()) });
    }
    const bad = steps.filter((s) => s.path !== '/portfolio' || s.loader || s.canvases !== s0.canvases || !s.menuHit);
    expect(bad, measured(`start ${JSON.stringify(s0)}; ${steps.map((s) => JSON.stringify(s)).join('; ')}`, 'URL /portfolio, no loader, same canvas count, menu or nav hit-testable after each step')).toEqual([]);
  });

  // ---------------- RWD-06: touch target hit areas ----------------
  test('[RWD] touch: every control on the first screen is hit within 21 px of its centre at 820x1180, 1180x820, 1024x1366 and 844x390', { tag: '@target', annotation: [...finding('RWD-06: at 820x1180 the nav links are 38-53 x 9 px and Subscribe 56x17: 14 of 15 first-screen targets under 24 px'), ...plan('RWD-06')] }, async ({ page }, info) => {
    only(info, ['tablet-upright']);
    await openExperience(page, '/');
    const rows = [];
    for (const vp of [{ width: 820, height: 1180 }, { width: 1180, height: 820 }, { width: 1024, height: 1366 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(2500);
      // The real touch areas (lib/touch-area.mjs: the box joined with the coarse pointer's ::before), not the drawn
      // boxes: 2026-11-20, the lead, after the drawn 48x20 and 20x20 of the player's controls were read as misses.
      const areas = await page.evaluate(TOUCH_AREAS);
      rows.push({ vp: `${vp.width}x${vp.height}`, total: areas.length, small: describeSmall(areas) });
    }
    const bad = rows.filter((r) => r.small.length);
    expect(bad.map((r) => r.vp), measured(rows.map((r) => `${r.vp}: ${r.small.length}/${r.total} under 44 px (${r.small.join('; ')})`).join(' | '), 'every first-screen control\'s touch area at least 44x44 (each one under it listed with the room around it)')).toEqual([]);
  });

  test('[RWD] phone: the arrows, the menu and Subscribe are hit within 21 px of their centre, and the Spectrum tool pages have no undersized links', { tag: '@target', annotation: [...finding('RWD-06: 40 px arrows on the phone tree; 26 undersized links (25 of them 23 px tall) on the Spectrum tool pages'), ...plan('RWD-06')] }, async ({ page }, info) => {
    only(info, ['phone']);
    await openExperience(page, '/portfolio');
    await page.waitForTimeout(2000);
    // The real touch areas (lib/touch-area.mjs), as in the row above.
    const expAreas = await page.evaluate(TOUCH_AREAS);
    const exp = describeSmall(expAreas);
    const tools = []; let toolSmall = 0;
    for (const p of ['/spectrum/disease-management', '/spectrum/influence-network']) {
      await page.goto(`${SITE}${p}`, { waitUntil: 'load' });
      await page.waitForTimeout(2000);
      const areas = await page.evaluate(TOUCH_AREAS);
      const small = describeSmall(areas); toolSmall += small.length;
      tools.push(`${p}: ${small.length}/${areas.length} under 44 px (${small.slice(0, 4).join('; ')})`);
    }
    const ok = exp.length === 0 && toolSmall === 0;
    expect(ok, measured(`experience: ${exp.length}/${expAreas.length} under 44 px (${exp.join('; ')}); ${tools.join('; ')}`, 'every touch area at least 44x44 on the experience and the Spectrum tool pages (each one under it listed with the room around it)')).toBe(true);
  });

  // ---------------- RWD-01: the type floor at tier-1 sizes ----------------
  // RWD-01's acceptance is "text.minPx >= 12" at these widths (the type floor); RWD-08's own layout spec is
  // specs/browser/tier1-layout.tier1.spec.mjs. Judged per text run (a text node's line boxes), so a label that the
  // site splits into two runs (BilingualText: English, then Chinese) counts twice, at its two sizes.
  // Narrowed 2026-11-16 (round i): the 12 px floor is overruled by the owner's rule on font sizes from 1200 px wide; it
  // stays at the tablet sizes, and no text may be cut at any of the four. It was '[RWD] tier-1 sizes: no visible text
  // under 12 px and no text cut by the viewport (744x1133, 1180x820, 1366x641, 1920x1080)'.
  // Narrowed again 2026-11-20 (the wave-1 gate table): the 12 px floor at the tablet sizes is overruled by the owner's
  // Q23, 2026-11-18 ("don't need fucking tablet specific version. NO MORE VERSIONS. it's more elegant just mobile and
  // desktop"; RWD-01 A1, tablets; the floor left is his own, specs/browser/wave1-font.all.spec.mjs). What stays is the
  // cut text, which his site shows the same ("Make Death Optional - Boyang" at 1366x641 and 1920x1080 on 4540 and on
  // 417b90d), so its item is RWD-03 (wave 2: short and very wide windows push content under the fixed UI), not RWD-01.
  // It was '[RWD] tier-1 sizes: no text cut by the viewport (744x1133, 1180x820, 1366x641, 1920x1080), none under 12 px
  // at the tablet sizes'.
  test('[RWD] tier-1 sizes: no text cut by the viewport (744x1133, 1180x820, 1366x641, 1920x1080)', { tag: '@target', annotation: [...finding('RWD-08: the sweep guards only check overflow and errors; they passed while text sizes and the wordmark were broken'), ...plan('RWD-03')] }, async ({ browser }, info) => {
    only(info, ['laptop'], 'drives its own device profiles from the laptop project');
    test.setTimeout(300_000);
    const SIZES = [
      { name: 'ipad-mini', viewport: { width: 744, height: 1133 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPAD_UA },
      { name: 'ipad-air-landscape', viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPAD_UA },
      { name: 'laptop-1366x641', viewport: { width: 1366, height: 641 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
      { name: 'desktop-1920', viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
    ];
    const rows = [];
    for (const { name, ...opts } of SIZES) {
      const g = await guardedContext(browser, info.project.use, info.workerIndex, `tier1 ${name}`, opts);
      try {
        const page = await g.context.newPage();
        await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
        await openExperience(page, '/');
        await page.waitForTimeout(2500);
        const runs = await page.evaluate(TEXT_RUNS, false);
        // Text its own container clips inside the window is not cut by the viewport: the player's title scrolls in a
        // clipped box (AudioTitle's marquee, a clone running past its end, on his site too), and read as a cut it came
        // and went with the marquee's phase (1920x1080 cut on one read of his site, not on the next).
        const clipped = new Set(await page.evaluate(() => { const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const t = w.currentNode.textContent.trim(); if (!t) continue; for (let q = w.currentNode.parentElement; q && q !== document.body; q = q.parentElement) { const c = getComputedStyle(q); if (/hidden|clip/.test(c.overflowX)) { const r = q.getBoundingClientRect(); if (r.left >= -1 && r.right <= innerWidth + 1) { out.push(t.slice(0, 40)); } break; } } } return out; }));
        const cut = runs.filter((r) => (r.left < -1 || r.right > opts.viewport.width + 1) && ![...clipped].some((t) => t.startsWith(String(r.text).slice(0, 20))));
        rows.push({ name, cut: cut.length, sample: cut.slice(0, 2).map((r) => `${r.px}px "${r.text}"`).join('; ') });
        await page.close();
      } finally { await g.close(); }
    }
    const bad = rows.filter((r) => r.cut);
    expect(bad.map((r) => r.name), measured(rows.map((r) => `${r.name}: ${r.cut} cut (${r.sample})`).join(' | '), 'no text cut, at every tier-1 size')).toEqual([]);
  });

  // ---------------- NAV-04: one header everywhere ----------------
  // Not counted for NAV-04 since 2026-11-20: overruled by the owner, 2026-11-16: "I need all my original menu items to be on top" (NAV-04 A1, overruled whole). Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[NAV] every page family has exactly one header holding one labelled navigation', { tag: '@target', annotation: [...finding('NAV-04: four header families (experience, News, Podcast, Spectrum tools); only the experience has section navigation')] }, async ({ page }, info) => {
    only(info, ['laptop']);
    const rows = [];
    for (const p of ['/', '/news', '/news/immortal-dragons-news-and-updates', '/podcast', '/podcast/56', '/spectrum/disease-management', NOT_FOUND_PATH]) {
      if (p === '/') await openExperience(page, '/'); else await page.goto(`${SITE}${p}`, { waitUntil: 'load' });
      await page.waitForTimeout(1200);
      rows.push({ p, ...(await page.evaluate(() => { const hs = [...document.querySelectorAll('header')].filter((h) => h.getBoundingClientRect().height > 0); return { headers: hs.length, navs: hs.length === 1 ? hs[0].querySelectorAll('nav[aria-label], nav[aria-labelledby]').length : -1 }; })) });
    }
    const bad = rows.filter((r) => r.headers !== 1 || r.navs !== 1);
    expect(bad.map((r) => r.p), measured(rows.map((r) => `${r.p}: ${r.headers} header, ${r.navs} labelled nav`).join('; '), 'one <header> with one <nav aria-label> on every route')).toEqual([]);
  });

  // NAV-04 A4. Narrowed 2026-11-16: "lists News and Podcast" was overruled by the owner ("I need all my original menu
  // items"; the original phone menu had no News). What stays: the open menu marks the route the visitor is on. The menu
  // is opened by its accessible name on a content route and on a section route.
  test('[NAV] phone: the open menu marks the current route', { tag: '@target', annotation: [...finding('NAV-04: the phone menu marked the current item with a class only'), ...plan('NAV-04')] }, async ({ page }, info) => {
    only(info, ['phone']);
    const rows = [];
    for (const [path, want] of [['/podcast', /^podcast/i], ['/insights', /^insights/i]]) {
      if (path === '/podcast') await page.goto(`${SITE}${path}`, { waitUntil: 'load' }); else await openExperience(page, path);
      await page.waitForTimeout(1200);
      const btn = page.getByRole('button', { name: /^(open )?(menu|navigation|菜单)/i }).filter({ visible: true }).first();
      await btn.click({ timeout: 10_000 }).catch(() => {});
      // Only what the opened menu holds (a dialog with the section links): the page itself also links to /news and
      // /podcast (Insights' VIEW ALL, the footer), and the podcast show tabs carry their own aria-current.
      const MENU = () => {
        const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
        const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || hidden(e)) return false; for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.1) return false; } return true; };
        const menu = [...document.querySelectorAll('[role="dialog"]')].find((d) => vis(d) && [...d.querySelectorAll('a[href]')].some((a) => vis(a) && new URL(a.href).pathname === '/portfolio'));
        if (!menu) return null;
        const links = [...menu.querySelectorAll('a[href]')].filter(vis);
        return { paths: links.map((a) => new URL(a.href).pathname), current: [...menu.querySelectorAll('[aria-current="page"]')].filter(vis).map((e) => e.textContent.trim().slice(0, 20)) };
      };
      // The items fade in one after another: read until the visible list has not changed for 600 ms (at most 8 s).
      let m = null; let same = 0; const t0 = Date.now();
      while (Date.now() - t0 < 8000 && same < 3) {
        const next = await page.evaluate(MENU);
        same = next && m && JSON.stringify(next) === JSON.stringify(m) ? same + 1 : 0;
        m = next;
        await page.waitForTimeout(200);
      }
      // The menu holds his seven items only (3A; News and Podcast in it overruled, NAV-04 A4, the owner 2026-11-16: "I
      // need all my original menu items to be on top"), so on a route it does not list (/podcast) there is nothing to
      // mark: no item may be marked there. On a route it lists, exactly one item names it.
      const listed = Boolean(m?.paths.includes(path));
      rows.push({ path, open: Boolean(m), listed, current: m?.current ?? [], currentOk: listed ? m.current.length === 1 && want.test(m.current[0]) : (m?.current.length ?? 1) === 0 });
    }
    const ok = rows.every((r) => r.open && r.currentOk);
    expect(ok, measured(rows.map((r) => `${r.path}: menu open ${r.open}, ${r.listed ? 'listed' : 'not in the menu'}, aria-current on ${JSON.stringify(r.current)}`).join('; '), 'the menu opens; on a route it lists exactly one aria-current item names it, on a route it does not list none is marked')).toBe(true);
  });

  test('[NAV] exactly one navigation item carries aria-current="page", on every 50 ms sample through a transition', { tag: ['@target', '@timing'], annotation: [...finding('NAV-04: the active item is a CSS class with no aria-current'), ...plan('NAV-04')] }, async ({ page }, info) => {
    only(info, ['laptop']);
    await openExperience(page, '/');
    await page.evaluate(() => { window.__cur = []; const t0 = performance.now(); const id = setInterval(() => { window.__cur.push([...document.querySelectorAll('nav [aria-current="page"], header [aria-current="page"], #nav [aria-current="page"]')].length); if (performance.now() - t0 > 3000) clearInterval(id); }, 50); });
    await navItems(page).filter({ hasText: /^insights/i }).first().click().catch(() => {});
    await page.waitForTimeout(3200);
    const samples = await page.evaluate(() => window.__cur);
    const bad = samples.filter((n) => n !== 1).length;
    expect(bad, measured(`${bad}/${samples.length} samples without exactly one aria-current item (counts seen: ${[...new Set(samples)].join(', ')})`, '0')).toBe(0);
  });

  // ---------------- VIS-02: tokens ----------------
  test('[VIS] axe finds no color-contrast violation on /, /insights, /podcast and /news', { tag: '@target', annotation: [...finding('VIS-02: muted text 2.0-3.2:1 (Presence labels, Insights metadata, podcast dates, Connect labels)'), ...plan('VIS-02')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    const rows = [];
    for (const p of ['/', '/insights', '/podcast', '/news']) {
      if (['/', '/insights'].includes(p)) await openExperience(page, p); else await page.goto(`${SITE}${p}`, { waitUntil: 'load' });
      await page.waitForTimeout(2500);
      const r = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      rows.push({ p, nodes: r.violations.reduce((a, v) => a + v.nodes.length, 0) });
    }
    const bad = rows.filter((r) => r.nodes);
    expect(bad.map((r) => r.p), measured(rows.map((r) => `${r.p}: ${r.nodes}`).join(', '), '0 color-contrast nodes on every route')).toEqual([]);
  });

  // Not counted for VIS-02 since 2026-11-20: overruled by the lead's reading, 2026-11-20: his page families draw different headers and the content pages' header follows his (the content header row), so one logo box on every route is not his design; on the Spectrum tool pages the drawn logo box equals his on both sites (the layout worker's reading of both sites, the recorded comparison). when it was told to him is the lead's record, not stated to the suite writer.. Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[VIS] the header logo has the same box on every route at 1440 px', { tag: '@target', annotation: [...finding('VIS-02: the first text column starts at x = 104, 160, 240 ... per route; four header families')] }, async ({ page }, info) => {
    only(info, ['laptop']);
    // The drawn logo only (2026-11-20, the lead: a "drawn" claim reads what is drawn): his tool pages serve a hidden
    // nav (`<nav class="sr-only" aria-label="Main">`) whose home link is not his drawn logo.
    const boxes = [];
    for (const p of ['/', '/news', '/podcast', '/podcast/56', '/spectrum/disease-management']) {
      if (p === '/') await openExperience(page, '/'); else await page.goto(`${SITE}${p}`, { waitUntil: 'load' });
      await page.waitForTimeout(1500);
      const b = await page.evaluate(() => { const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing'); const pics = (e) => { const host = e.closest('a, button') ?? e; const ps = [...host.querySelectorAll('svg, img')]; return ps.length ? ps : [host]; }; const l = [...document.querySelectorAll('svg[id^="logo"]'), ...[...document.querySelectorAll('[aria-label*="Immortal Dragons" i], a[href="/"] img, a[href="/"] svg')].flatMap(pics)].find((e) => { const r = e.getBoundingClientRect(); if (r.width < 16 || r.height < 8 || r.top >= 200 || hidden(e)) return false; for (let q = e; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false; } return true; }); if (!l) return null; const r = l.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}x${Math.round(r.height)}`; });
      boxes.push(`${p}=${b}`);
    }
    const distinct = new Set(boxes.map((b) => b.split('=')[1]));
    expect(distinct.size === 1 && !distinct.has('null'), measured(boxes.join('; '), 'one identical logo box on every route')).toBe(true);
  });

  // ---------------- MOT-01: one section controller ----------------
  test('[MOT] a laptop wheel step into and out of Digital Twin follows the original three-second timing', { tag: ['@target', '@timing'], annotation: [...finding('MOT-01: Q30 restores the original wheel timings around Digital Twin and Connect'), ...plan('MOT-01')] }, async ({ page }, info) => {
    only(info, ['laptop']);
    await openExperience(page, '/presence');
    await waitScrollIdle(page);
    const times = [];
    for (let i = 0; i < 2; i += 1) {
      const r = await measureScroll(page, () => wheelFlick(page), { quietMs: 1200 });
      expect(r.moved, 'the wheel flick should move the page').toBe(true);
      times.push(r.settleMs);
    }

    expect(times.filter((ms) => ms < 2550 || ms > 3500), measured(times.join(', '), '2550 to 3500 ms on both steps')).toEqual([]);
  });

  test('[MOT] one momentum gesture (16 ms wheel stream for 2.6 s) from Mission advances exactly one section', { tag: ['@target', '@timing'], annotation: [...finding('MOT-01: a 2.6 s momentum stream ends on Insights on main and Presence on wave 0'), ...plan('MOT-01')] }, async ({ page }, info) => {
    only(info, ['laptop']);
    await openExperience(page, '/');
    await waitScrollIdle(page, { quietMs: 1500 });
    const i0 = await sectionIndex(page);
    await page.mouse.move(720, 450);
    await measureScroll(page, () => momentum(page), { quietMs: 1500, maxMs: 15_000 });
    const moved = (await sectionIndex(page)) - i0;
    expect(moved, measured(`moved ${moved} sections (ended on ${await activeSection(page)})`, '1 (Mission to Portfolio)')).toBe(1);
  });

  test('[MOT] a nav click 300 ms into a transition reaches its section within 0.9 s and the URL names the section in view', { tag: ['@target', '@timing'], annotation: [...finding('MOT-01: the running tween overrides a nav click; /insights stays in the address bar over Portfolio'), ...plan('MOT-01')] }, async ({ page }, info) => {
    only(info, ['laptop']);
    await openExperience(page, '/');
    await waitScrollIdle(page, { quietMs: 1500 });
    await wheelFlick(page);
    await page.waitForTimeout(300);
    const t0 = Date.now();
    await navItems(page).filter({ hasText: /^connect/i }).first().click({ timeout: 3000 }).catch(() => {});
    let reached = null;
    try { await expect.poll(() => activeSection(page), { timeout: 3000, intervals: [50] }).toBe('connect_page'); reached = Date.now() - t0; } catch { /* measured */ }
    await waitScrollIdle(page, { quietMs: 1200 });
    const s = await page.evaluate(() => location.pathname);
    const sec = await activeSection(page);
    const ok = reached !== null && reached <= 900 && sec === 'connect_page' && s === '/connect';
    expect(ok, measured(`reached Connect ${reached === null ? 'never (3 s)' : `after ${reached} ms`}; at rest: ${sec} with URL ${s}`, 'Connect within 900 ms, URL /connect')).toBe(true);
  });

  test('[MOT] the navigation stays fully opaque and clickable on every frame of a section transition', { tag: ['@target', '@timing'], annotation: [...finding('MOT-01: the nav dims to 50% and gets pointer-events none for about 1 s on every transition'), ...plan('MOT-01')] }, async ({ page }, info) => {
    only(info, ['laptop']);
    await openExperience(page, '/');
    await waitScrollIdle(page, { quietMs: 1500 });
    await page.evaluate(() => { window.__navf = []; const t0 = performance.now(); const tick = () => { const n = document.querySelector('#nav, header nav'); if (n) { const c = getComputedStyle(n); window.__navf.push([+c.opacity, c.pointerEvents]); } if (performance.now() - t0 < 2500) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    await wheelFlick(page);
    await page.waitForTimeout(2700);
    const f = await page.evaluate(() => window.__navf);
    const dim = f.filter(([o]) => o < 0.99).length; const off = f.filter(([, p]) => p === 'none').length;
    expect({ dim, off }, measured(`${f.length} frames: ${dim} with opacity < 1, ${off} with pointer-events none`, '0 and 0')).toEqual({ dim: 0, off: 0 });
  });

  // ---------------- MOT-02: reduced motion as a designed mode ----------------
  test('[MOT] with reduced motion one momentum gesture from Mission advances exactly one section', { tag: ['@target', '@timing'], annotation: [...finding('MOT-02: with reduced motion a 2.6 s momentum stream reaches Connect within 0.5 s on wave 0'), ...plan('MOT-02')] }, async ({ page }, info) => {
    only(info, ['laptop']);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openExperience(page, '/');
    await waitScrollIdle(page, { quietMs: 1500 });
    const i0 = await sectionIndex(page);
    await page.mouse.move(720, 450);
    await measureScroll(page, () => momentum(page), { quietMs: 1500, maxMs: 15_000 });
    const moved = (await sectionIndex(page)) - i0;
    expect(moved, measured(`moved ${moved} sections with reduced motion (ended on ${await activeSection(page)})`, '1')).toBe(1);
  });

  // Inverted 2026-11-16, overruled by the owner ("I do not want a motion switch"): it was '[MOT] a Motion switch is a
  // pressed/unpressed button: within the first 5 Tab stops on the laptop, visible on the phone, kept after a reload'.
  // Reduced motion now follows the operating system only; the reduced-motion tests (emulated media) judge that.
  test('[MOT] there is no Motion switch: reduced motion follows the operating system only', { tag: '@target', annotation: [...finding('the owner, 2026-11-16: "I do not want a motion switch"'), ...plan('MOT-02')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    await openExperience(page, '/');
    const sw = await page.evaluate(() => { const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing'); return [...document.querySelectorAll('button, [role="switch"], [role="button"]')].filter((b) => {
      const r = b.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || hidden(b)) return false;
      for (let q = b; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.1) return false; }
      return /motion|animation|动效|动画/i.test(`${b.getAttribute('aria-label') ?? ''} ${b.textContent ?? ''}`) && (b.hasAttribute('aria-pressed') || b.getAttribute('role') === 'switch' || b.hasAttribute('aria-checked'));
    }).map((b) => (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 30)); });
    expect(sw, measured(`motion controls on /: ${JSON.stringify(sw)}`, 'none')).toEqual([]);
  });

  test('[MOT] with reduced motion an idle section issues no WebGL draw calls after its still frame', { tag: '@target', annotation: [...finding('MOT-02: with reduced motion the fluid pass, particle swarms and idle 3D loops still run'), ...plan('MOT-02')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    await page.addInitScript(GL_SPY);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openExperience(page, '/');
    await page.waitForTimeout(3000);
    const a = await page.evaluate(GL_READ);
    await page.waitForTimeout(5000);
    const b = await page.evaluate(GL_READ);
    const draws = b.contexts.reduce((s, c, i) => s + (c.draws - (a.contexts[i]?.draws ?? 0)), 0);
    expect(draws, measured(`${draws} draw calls in 5 s of idle with reduced motion (${b.contexts.length} contexts)`, '0')).toBe(0);
  });
});
