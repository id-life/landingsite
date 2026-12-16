// Wave-0 phone-UX group and NAV-04 (laptop, phone, tablet): the subscribe prompt (NAV-08, DATA-04), the
// phone section controls (NAV-06), the player's keyboard use (NAV-11) and the brand logo (NAV-04).
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { POPUP_OPEN, expectSectionInView, navItems, openExperience, phoneState, tapNext, tapStart, waitScrollIdle } from '../../lib/experience.mjs';
import { visibleTexts, waitStable } from '../../lib/phone.mjs';
import { deckOf, SECTIONS, SITE } from '../../lib/site.mjs';
import { TOUCH_AREAS } from '../../lib/touch-area.mjs';

/** Any unrequested overlay: the old footer popup (POPUP_OPEN) or a visible modal dialog. */
const DIALOG_SHOWN = () => [...document.querySelectorAll('[role="dialog"], dialog[open], [aria-modal="true"]')].some((d) => { const r = d.getBoundingClientRect(); const w = Math.min(r.right, innerWidth) - Math.max(r.left, 0); const h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0); if (w < 60 || h < 60) return false; /* off screen or collapsed (a closed prompt stays in the DOM) */ for (let q = d; q; q = q.parentElement) { const c = getComputedStyle(q); if (+c.opacity < 0.1 || c.visibility === 'hidden' || c.display === 'none') return false; } return true; });
const overlayShown = async (page) => (await page.evaluate(POPUP_OPEN)) || page.evaluate(DIALOG_SHOWN);
const DISMISS_KEY = 'subscribe_popup_dismissed_v2';

test.describe('wave 0: no unrequested subscribe overlay', () => {
  test.use({ popup: true });

  // Retired 2026-11-18 (round q), overruled by the owner, answer 5c: "5c opens by itself)."

  // Not counted for DATA-04 since 2026-11-20: overruled by the lead's reading, 2026-11-20, of the owner, 2026-11-18 (waves/owner-qa.md, his full answers): "5c opens by itself)." (the subscribe popup opens by itself and remembers being closed, as on his site): the same memory includes taps beside the popup, as his site does (his site sets subscribe_popup_dismissed_v2 after five empty taps too). when it was told to him is the lead's record, not stated to the suite writer.. Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[NAV] phone: five taps on empty areas leave the subscribe dismissal key unset', { tag: '@target', annotation: [...finding('DATA-04: a tap anywhere counts as closing the popup and sets the dismissal key')] }, async ({ page }, info) => {
    test.skip(deckOf(info) !== 'phone', 'the phone deck\'s tap path');
    await openExperience(page, '/');
    await page.waitForTimeout(2000);
    const before = await page.evaluate((k) => localStorage.getItem(k), DISMISS_KEY);
    const vp = page.viewportSize();
    for (let i = 0; i < 5; i += 1) { await page.touchscreen.tap(30 + i * 8, Math.round(vp.height * 0.42) + i * 10); await page.waitForTimeout(400); }
    const after = await page.evaluate((k) => localStorage.getItem(k), DISMISS_KEY);
    expect(after, measured(`${DISMISS_KEY} before ${before ?? 'unset'}, after 5 empty taps ${after ?? 'unset'}`, 'unset')).toBeNull();
  });
});

test.describe('wave 0: the subscribe dialog (laptop)', () => {
  test('[NAV] the opened subscribe prompt is an accessible modal dialog: named, focus inside and trapped, Escape, X and outside click close it, focus returns', { tag: '@target', annotation: [...finding('NAV-08: the prompt is a div, focus can leave it, no Escape'), ...plan('NAV-08')] }, async ({ page }, info) => {
    test.skip(info.project.name !== 'laptop', 'laptop keyboard');
    await openExperience(page, '/');
    const opener = page.getByRole('button', { name: /^subscribe$/i }).first();
    const bad = [];
    const dialog = page.locator('[role="dialog"][aria-modal="true"], dialog[open]').first();
    const open = async () => { await opener.click(); await expect(dialog).toBeVisible({ timeout: 5000 }); };
    const focusOnOpener = () => opener.evaluate((el) => document.activeElement === el);
    if (!(await opener.count())) bad.push('no button named Subscribe');
    else {
      try { await open(); } catch { bad.push('Subscribe opens no role=dialog aria-modal=true element'); }
      if (!bad.length) {
        const name = await dialog.evaluate((d) => (d.getAttribute('aria-label') || (d.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ')).trim());
        if (!name) bad.push('the dialog has no accessible name');
        if (!(await dialog.evaluate((d) => d.contains(document.activeElement)))) bad.push('focus is not inside on open');
        // A focus-trap guard (floating-ui / radix sentinel span next to the dialog) is part of the trap: it hands
        // focus straight back, so it counts as inside; anything else outside is an escape.
        for (let i = 0; i < 12; i += 1) { await page.keyboard.press('Tab'); await page.waitForTimeout(60); const out = await dialog.evaluate((d) => (d.contains(document.activeElement) || document.activeElement?.matches('[data-floating-ui-focus-guard], [data-radix-focus-guard], [data-focus-guard]') ? null : `${document.activeElement?.tagName.toLowerCase()} "${(document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '').trim().slice(0, 24)}"`)); if (out) { bad.push(`Tab ${i + 1} left the dialog (focus on ${out})`); break; } }
        await page.keyboard.press('Escape');
        if (await dialog.isVisible().catch(() => false)) bad.push('Escape does not close');
        else if (!(await focusOnOpener())) bad.push('focus does not return to Subscribe after Escape');
        await open().catch(() => {});
        await page.getByRole('button', { name: /^close$/i }).first().click().catch(() => bad.push('no button named Close'));
        await page.waitForTimeout(500);
        if (await dialog.isVisible().catch(() => false)) bad.push('Close (X) does not close');
        await open().catch(() => {});
        await page.mouse.click(8, 450);
        await page.waitForTimeout(500);
        if (await dialog.isVisible().catch(() => false)) bad.push('a click outside does not close');
      }
    }
    expect(bad.length, measured(`${bad.length} failures (${bad.join('; ')})`, '0')).toBe(0);
  });
});

test.describe('wave 0: phone section controls', () => {
  test('[NAV] phone: the next arrow is a button whose name states its destination at every step', { tag: '@target', annotation: [...finding('NAV-06: the arrows are unnamed 40 px divs'), ...plan('NAV-06')] }, async ({ page }, info) => {
    test.skip(deckOf(info) !== 'phone', 'phone tree');
    test.setTimeout(180_000);
    await openExperience(page, '/');
    await tapStart(page);
    const bad = []; let steps = 0;
    for (let i = 0; i < 16; i += 1) {
      await waitStable(page, { quietMs: 800, maxMs: 6000 });
      const s = await phoneState(page);
      if (s.path === '/connect') break;
      const next = await page.evaluate(() => {
        // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
        const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
        const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > innerHeight / 2 && getComputedStyle(e).opacity !== '0' && !hidden(e); };
        // The deck's own next arrow first: a section can carry its own "Next" (Insights' news strip), which is not the
        // control this test judges. Without a deck arrow named for a section, any next-like control is judged.
        const cands = [...document.querySelectorAll('button, [role="button"], div.h-10.w-10.rounded-full')].filter(vis).filter((e) => /next/i.test(e.getAttribute('aria-label') ?? '') || e.matches('div.h-10.w-10.rounded-full'));
        const b = cands.find((e) => /section$/i.test((e.getAttribute('aria-label') ?? '').trim())) ?? cands[0];
        if (!b) return null;
        const r = b.getBoundingClientRect();
        return { tag: b.tagName, name: (b.getAttribute('aria-label') ?? '').trim(), w: Math.round(r.width), h: Math.round(r.height) };
      });
      if (!next) { bad.push(`${s.path}: no next control`); break; }
      // Its size is the real touch area (lib/touch-area.mjs: the box joined with the coarse pointer's ::before), not the
      // drawn 40 px circle (de8349f: the arrows keep their drawn circles and take taps on a fitted 44 px area).
      const entry = (await page.evaluate(TOUCH_AREAS)).find((a) => a.name === `button "${next.name.slice(0, 24)}"`);
      const area = entry?.area ?? { w: next.w, h: next.h };
      const room = entry?.room ? ` (room L${entry.room.left} R${entry.room.right} U${entry.room.up} D${entry.room.down}${entry.roomBound ? ", as large as the room allows" : ""})` : "";
      const named = /^next\b/i.test(next.name) && (/\bof\b/i.test(next.name) || /section/i.test(next.name));
      if (next.tag !== 'BUTTON' || !named || area.w < 44 || area.h < 44) bad.push(`${s.path} step ${i}: ${next.tag} "${next.name}" drawn ${next.w}x${next.h}, area ${area.w}x${area.h}${room}`);
      steps += 1;
      await tapNext(page);
    }
    expect(bad.length, measured(`${bad.length}/${steps} steps with an unnamed or small next control (${bad.slice(0, 3).join('; ')})`, '0')).toBe(0);
  });

  test('[NAV] phone: two next taps 300 ms apart advance two steps', { tag: ['@target', '@timing'], annotation: [...finding('NAV-06: a tap during a transition is dropped'), ...plan('NAV-06')] }, async ({ page }, info) => {
    test.skip(deckOf(info) !== 'phone', 'phone tree');
    await openExperience(page, '/presence');
    await expect.poll(async () => (await phoneState(page)).path, { timeout: 20_000 }).toBe('/presence');
    await waitStable(page, { quietMs: 800 });
    await page.waitForTimeout(1500);
    const before = `${(await phoneState(page)).path}|${await visibleTexts(page)}`;
    await tapNext(page);
    await page.waitForTimeout(300);
    await tapNext(page).catch(() => {});
    await waitStable(page, { quietMs: 1500, maxMs: 12_000 });
    const p = (await phoneState(page)).path;
    expect(p, measured(`two taps 300 ms apart from /presence end on ${p} (start ${before.split('|')[0]})`, '/connect')).toBe('/connect');
  });

  test('[NAV] phone: the menu closes before the URL changes, after the original 600 ms wait', { tag: ['@target', '@timing'], annotation: [...finding('NAV-06, routing-nav-state#23: Q31 restores the original menu exit before navigation'), ...plan('NAV-06')] }, async ({ page }, info) => {
    test.skip(deckOf(info) !== 'phone', 'phone tree');
    await openExperience(page, '/');
    const times = [];
    for (const [label, path] of [['portfolio', '/portfolio'], ['insights', '/insights'], ['connect', '/connect']]) {
      await page.locator('#mobile-nav button[aria-label*="menu" i], #mobile-nav div.ml-5').first().click();
      const item = page.locator('div.uppercase.text-center, nav a, [role="menu"] a, [role="dialog"] a').filter({ hasText: new RegExp(`^\\s*${label}`, 'i') }).filter({ visible: true }).first();
      await expect(item).toBeVisible({ timeout: 5000 });
      await page.evaluate((target) => {
        window.__menuT = { down: null, url: null };
        addEventListener('pointerdown', () => { if (window.__menuT.down === null) window.__menuT.down = performance.now(); }, { capture: true, once: true });
        const tick = () => { if (location.pathname === target) { window.__menuT.url = performance.now(); return; } if (performance.now() - (window.__menuT.down ?? performance.now()) < 5000) requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      }, path);
      await item.tap();
      await expect.poll(() => page.evaluate(() => window.__menuT.url !== null), { timeout: 6000 }).toBe(true).catch(() => {});
      const t = await page.evaluate(() => (window.__menuT.url && window.__menuT.down ? Math.round(window.__menuT.url - window.__menuT.down) : null));
      times.push(t);
      await waitStable(page, { quietMs: 800, maxMs: 6000 });
    }
    const outsideWindow = times.filter((t) => t === null || t < 550 || t > 1000);
    expect(outsideWindow, measured(`pointerdown to URL change: ${times.map((t) => (t === null ? 'no change' : `${t} ms`)).join(', ')}`, '550 to 1000 ms each')).toEqual([]);
  });
});

test.describe('wave 0: the player by keyboard', () => {
  test('[NAV] the play control is a named button within the first 15 Tab stops and Enter and Space toggle it', { tag: '@target', annotation: [...finding('NAV-11: the player is not keyboard operable'), ...plan('NAV-11')] }, async ({ page }, info) => {
    test.skip(info.project.name !== 'laptop', 'keyboard on the laptop');
    await openExperience(page, '/');
    let found = null;
    for (let i = 1; i <= 15; i += 1) {
      await page.keyboard.press('Tab');
      const f = await page.evaluate(() => { const e = document.activeElement; const name = (e?.getAttribute('aria-label') || e?.textContent || '').trim(); return e && /play|pause|music/i.test(name) ? { tag: e.tagName, name, pressed: e.getAttribute('aria-pressed') } : null; });
      if (f) { found = { ...f, stop: i }; break; }
    }
    const state = () => page.evaluate(() => { const e = document.activeElement; return `${(e?.getAttribute('aria-label') || e?.textContent || '').trim()}|${e?.getAttribute('aria-pressed')}`; });
    let toggles = 0;
    if (found) {
      const s0 = await state(); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
      const s1 = await state(); if (s1 !== s0) toggles += 1;
      await page.keyboard.press('Space'); await page.waitForTimeout(600);
      const s2 = await state(); if (s2 !== s1) toggles += 1;
    }
    const ok = Boolean(found) && found.tag === 'BUTTON' && toggles === 2;
    expect(ok, measured(found ? `${found.tag} "${found.name}" at Tab stop ${found.stop}; Enter and Space changed its state ${toggles}/2 times` : 'no play control in the first 15 Tab stops', 'a <button> within 15 stops, toggled by Enter and by Space')).toBe(true);
  });
});

test.describe('wave 0: the brand logo', () => {
  test('[NAV] the brand logo links to / on every route', { tag: '@target', annotation: [...finding('NAV-04, content-ia#5: the top-left logo is a language toggle, not a link home'), ...plan('NAV-04')] }, async ({ page, context }, info) => {
    test.skip(info.project.name.startsWith('tablet'), 'laptop and phone');
    test.setTimeout(240_000);
    const bad = [];
    // The seven sections left this test on 2026-11-18 (round q): the owner, answer 5b, "5b swap logo" (there a click on
    // the logo swaps his two logos, as on his site: specs/browser/owner-1a-alternation.lp.spec.mjs). The content pages
    // keep the link home, as on his site.
    for (const path of ['/news', '/podcast', '/podcast/56', '/news/immortal-dragons-news-and-updates', '/spectrum/disease-management']) {
      await page.goto(`${SITE}${path}`, { waitUntil: 'load' });
      await page.waitForTimeout(4000);
      const logo = await page.evaluate(() => {
        const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
        const eff = (e) => { if (hidden(e)) return 0; let o = 1; for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.visibility === 'hidden' || c.display === 'none') return 0; o *= +c.opacity; } return o; };
        const cands = [...document.querySelectorAll('a[href], svg, img')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 40 && r.height > 8 && r.top >= 0 && r.top < 100 && r.left < innerWidth / 3 && eff(e) > 0.5; });
        const e = cands[0]; if (!e) return null;
        const r = e.getBoundingClientRect(); const a = e.closest('a[href]');
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), href: a ? a.getAttribute('href') : null };
      });
      if (!logo) { bad.push(`${path}: no logo top-left`); continue; }
      const tabs0 = context.pages().length;
      if (info.project.name === 'phone') await page.touchscreen.tap(logo.x, logo.y); else await page.mouse.click(logo.x, logo.y);
      await page.waitForTimeout(2500);
      const where = new URL(page.url()).pathname;
      if (context.pages().length > tabs0) { bad.push(`${path}: opened a new tab`); for (const p of context.pages().slice(tabs0)) await p.close(); }
      else if (where !== '/') bad.push(`${path}: stayed at ${where} (href ${logo.href ?? 'none'})`);
    }
    expect(bad.length, measured(`${bad.length}/7 routes (${bad.slice(0, 3).join('; ')})`, '0: the logo goes to / in the same tab on every route')).toBe(0);
  });
});
