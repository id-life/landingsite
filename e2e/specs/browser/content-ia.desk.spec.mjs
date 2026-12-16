// Desktop-tree content checks on laptop and tablet (touch has no hover, so hover-only text is lost).
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, openExperience, waitScrollIdle } from '../../lib/experience.mjs';
import { SITE } from '../../lib/site.mjs';

test.describe('desktop-tree content', () => {
  // Not counted for CON-15 since 2026-11-20: overruled by the lead's reading, 2026-11-20, of the owner, 2026-11-16: "Okay, I do not like the fact that you changed a lot of the text arrangements of the original design. It's not that I disallow you to do any change, but rather your change is not good." (the portfolio one-liners as his: shown on hover, as his site shows them). when it was told to him is the lead's record, not stated to the suite writer; it returns to its acceptance sentence if he asks. Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[CON] every portfolio tile shows its description without hover', { tag: '@target', annotation: [...finding('content-ia#6: taglines are hidden until hover on desktop and tablet (.fund-desc, PortfolioItem.tsx:72)')] }, async ({ page }, info) => {
    await openExperience(page, '/portfolio');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('portfolio_page');
    await waitScrollIdle(page, { quietMs: 1500 });
    if (info.project.name === 'laptop') await page.mouse.move(5, 5); // pointer parked away from every tile
    const r = await page.evaluate(() => {
      // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
      const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
      const op = (el) => { if (hidden(el)) return 0; let o = 1; let q = el; while (q) { o *= +getComputedStyle(q).opacity; q = q.parentElement; } return o; };
      const onScreen = (el) => { const b = el.getBoundingClientRect(); return b.width > 2 && b.height > 2 && b.bottom > 0 && b.top < innerHeight; };
      const titles = [...document.querySelectorAll('#portfolio_page .fund-title, #portfolio_page h4')].filter((t) => onScreen(t) && op(t) >= 0.9);
      const descs = [...document.querySelectorAll('#portfolio_page .fund-desc')].filter((d) => onScreen(d) && op(d) >= 0.9 && d.textContent.trim());
      return { titles: titles.length, descs: descs.length, minFont: Math.min(99, ...descs.map((d) => parseFloat(getComputedStyle(d).fontSize))) };
    });
    expect(r.titles, 'portfolio titles visible').toBeGreaterThan(0);
    // CON-15: all 16 one-liners at rest. Its 12 px floor on the tablet was retired on 2026-11-18, overruled by the
    // owner's decision on question 23 (waves/owner-qa.md): "don't need fucking tablet specific version. NO MORE VERSIONS.
    // it's more elegant just mobile and desktop": a tablet on its side gets his laptop version scaled as on his site, and
    // the floor that remains is his own (wave1-font.all; scripts/plan-overruled-2026-11-18.mjs).
    expect({ all: r.descs >= Math.max(16, r.titles) }, measured(`${r.descs} descriptions readable for ${r.titles} visible tiles without hover; smallest ${r.minFont === 99 ? '-' : r.minFont} px`, '>= 16 and every visible tile')).toEqual({ all: true });
  });

  // CON-15's criteria that stand after the rulings (the lead, 2026-11-20: A1, A2 and A4 are overruled, the one-liners
  // show on hover as on his site; A5 to A7 get rows).
  // A5: a tap on a tile calls no window.open and goes through an anchor whose href is the company's address.
  test('[CON] a tap on a portfolio tile goes through its anchor to the company\'s address and calls no window.open', { tag: '@target', annotation: [...finding('CON-15 A5: portfolio tiles opened companies with window.open from a click handler'), ...plan('CON-15')] }, async ({ page, context }, info) => {
    test.skip(info.project.name !== 'tablet-side', 'a touch tablet on its side: the desktop deck by touch');
    await page.addInitScript(() => { window.__opens = []; window.open = (...a) => { window.__opens.push(String(a[0] ?? '')); return null; }; });
    await openExperience(page, '/portfolio');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('portfolio_page');
    await waitScrollIdle(page, { quietMs: 1500 });
    const tiles = await page.evaluate(() => [...document.querySelectorAll('#portfolio_page a[href] .fund-title')].map((t) => { const a = t.closest('a[href]'); const r = a.getBoundingClientRect(); return { href: a.href, x: r.left + r.width / 2, y: r.top + r.height / 2, on: r.width > 2 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth }; }).filter((t) => t.on && /^https?:\/\//.test(t.href) && !t.href.startsWith(location.origin)).slice(0, 3));
    const rows = [];
    for (const t of tiles) {
      const popup = context.waitForEvent('page', { timeout: 5000 }).catch(() => null);
      await page.touchscreen.tap(t.x, t.y);
      let p = await popup;
      if (!p) { await page.touchscreen.tap(t.x, t.y); p = await context.waitForEvent('page', { timeout: 5000 }).catch(() => null); } // a first tap may only show the one-liner
      const opens = await page.evaluate(() => window.__opens.splice(0));
      const went = p ? p.url() : page.url();
      if (p) await p.close();
      rows.push({ href: t.href, went, opens });
    }
    const bad = rows.filter((r) => r.opens.length || r.went.replace(/\/$/, '') !== r.href.replace(/\/$/, ''));
    expect(tiles.length > 0 && bad.length === 0, measured(tiles.length ? rows.map((r) => `${r.href.slice(0, 40)}: opened ${r.went.slice(0, 40)}, window.open ${r.opens.length}`).join('; ') : 'no linked tile in the window', 'each tapped tile opens its anchor\'s company address, no window.open call')).toBe(true);
  });

  // A6: with a mouse at 1440x900, hover plays the one-liner's reveal, and Tab focus plays it too.
  test('[CON] laptop: a portfolio tile\'s one-liner appears on hover and on Tab focus', { tag: '@target', annotation: [...finding('CON-15 A6: the one-liner was a hover-only reveal with nothing for the keyboard'), ...plan('CON-15')] }, async ({ page }, info) => {
    test.skip(info.project.name !== 'laptop', 'a mouse and a keyboard');
    await openExperience(page, '/portfolio');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('portfolio_page');
    await waitScrollIdle(page, { quietMs: 1500 });
    await page.mouse.move(5, 5);
    const OP = (i) => { const d = [...document.querySelectorAll('#portfolio_page .fund-desc')].filter((x) => x.textContent.trim())[i]; if (!d) return null; let o = 1; for (let q = d; q; q = q.parentElement) o *= +getComputedStyle(q).opacity; return Math.round(o * 100) / 100; };
    const rest = await page.evaluate(OP, 0);
    const box = await page.evaluate(() => { const d = [...document.querySelectorAll('#portfolio_page .fund-desc')].filter((x) => x.textContent.trim())[0]; const t = d?.closest('a, div[class]')?.parentElement ?? d; const r = (d.closest('a[href]') ?? d.parentElement).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(box.x, box.y); await page.waitForTimeout(1200);
    const hover = await page.evaluate(OP, 0);
    await page.mouse.move(5, 5); await page.waitForTimeout(1200);
    // Tab until a tile's anchor holds the focus, then read that tile's one-liner.
    let focused = -1;
    for (let i = 0; i < 80 && focused < 0; i += 1) {
      await page.keyboard.press('Tab');
      focused = await page.evaluate(() => { const a = document.activeElement; if (!a?.closest?.('#portfolio_page')) return -1; const d = a.querySelector?.('.fund-desc'); if (!d) return -1; return [...document.querySelectorAll('#portfolio_page .fund-desc')].filter((x) => x.textContent.trim()).indexOf(d); });
    }
    await page.waitForTimeout(1200);
    const focus = focused >= 0 ? await page.evaluate(OP, focused) : null;
    expect({ hover: hover >= 0.9, focus: focus !== null && focus >= 0.9 }, measured(`one-liner at rest ${rest}, on hover ${hover}, on Tab focus ${focus ?? 'no tile took the focus in 80 Tabs'}`, 'on hover and on Tab focus at least 0.9')).toEqual({ hover: true, focus: true });
  });

  // A7: every :hover rule of the built CSS sits inside @media (hover: hover), so a touch screen never sticks in a hover
  // state (Tailwind's own rules also with (pointer: fine)). Read from the stylesheets the pages load (CSSOM).
  test('[CON] every :hover rule the pages load sits inside @media (hover: hover)', { tag: '@target', annotation: [...finding('CON-15 A7: hover rules applied on touch screens, so a tap left tiles stuck in their hover state'), ...plan('CON-15')] }, async ({ page }, info) => {
    test.skip(info.project.name !== 'laptop', 'one read of the built CSS');
    const bad = new Set(); let total = 0; let unread = 0;
    for (const path of ['/portfolio', '/news/immortal-dragons-milestones-and-portfolio']) {
      if (path === '/portfolio') await openExperience(page, path); else await page.goto(`${SITE}${path}`, { waitUntil: 'load' });
      const r = await page.evaluate(() => {
        const out = { total: 0, bad: [], unread: 0 };
        const walk = (rules, cond) => { for (const rule of rules) { if (rule.cssRules && rule.conditionText !== undefined) walk(rule.cssRules, `${cond} ${rule.conditionText}`); else if (rule.cssRules && !rule.selectorText) walk(rule.cssRules, cond); if (rule.selectorText && /:hover/.test(rule.selectorText)) { out.total += 1; if (!/hover:\s*hover/.test(cond)) out.bad.push(rule.selectorText.slice(0, 60)); } } };
        for (const s of document.styleSheets) { try { walk(s.cssRules, ''); } catch { out.unread += 1; } }
        return out;
      });
      total = Math.max(total, r.total); unread = Math.max(unread, r.unread); r.bad.forEach((b) => bad.add(b));
    }
    expect([...bad], measured(`${bad.size} of ${total} :hover rules outside @media (hover: hover) (${[...bad].slice(0, 5).join(' | ')}); ${unread} stylesheet(s) not readable (another origin)`, 'every :hover rule inside @media (hover: hover)')).toEqual([]);
  });
});
