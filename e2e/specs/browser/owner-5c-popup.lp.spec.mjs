// The owner's answer 5c (2026-11-18): "5c opens by itself)." (the subscribe popup opens by itself, as on his site). The
// bars are the layout worker's table of his site (4540, 6a90671), measured for its put-back (roadmap/w1-tree 2e7be75
// and 8a291bb, port 4565; its run of 2026-11-18, logs/alt/orig-popup-*):
// - it opens when the intro ends (about 4.5 s after the address on the first screen, 2.4 s on a Connect deep link), at
//   once on /news, the articles and /podcast/54, and never on the Spectrum tool pages;
// - it opens on every visit until subscribe_popup_dismissed_v2 holds a value: with the key absent it opens again
//   after a reload; with the key present it stays closed (his site stores "true", the preview a time: any value);
// - his close control and a press outside it store the key.
// A held bar his site does not meet (the lead, 2026-11-18): "Escape always closes it and returns focus; it can never
// be entered without a way out" (on his site it stays open on Escape). And on the preview, opening by itself leaves the
// focus where it was. Every row starts from a known storage state: the fixture's popup option leaves the key absent,
// and each row reads it before it begins.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { openExperience, POPUP_OPEN, waitExperienceReady } from '../../lib/experience.mjs';
import { POPUP_KEY, SITE } from '../../lib/site.mjs';

const ANSWER = 'the owner, 2026-11-18, answer 5c: "5c opens by itself)." (waves/owner-qa.md, top section)';
const TABLE = 'the layout worker\'s table of his site, 2026-11-18 (logs/alt/orig-popup-1440, -390, -content)';
const WAITING = { type: 'waited', description: 'roadmap/w1-tree 2e7be75 and 8a291bb (5c: the popup opens by itself, as on his site), not on the preview yet' };
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);
async function openedWithin(page, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await page.evaluate(POPUP_OPEN).catch(() => false)) return Date.now() - t0; await page.waitForTimeout(250); }
  return null;
}
const key = (page) => page.evaluate((k) => localStorage.getItem(k), POPUP_KEY);
/** After a reload: the home page ready, with no second navigation (which would be a second visit). */
const waitHome = (page) => waitExperienceReady(page);
/**
 * A known storage state at the start of the next page: an init script empties the key before the site's own code runs
 * whenever a marker asks for it. Needed because emptying it on the page before leaving is not enough: on his laptop a
 * reload with the popup open finds the key already stored ("true", 84 ms in, measured 2026-11-18).
 */
const CLEAR_AT_START = ([k]) => { try { if (sessionStorage.getItem('idlife-clear-popup-key')) { localStorage.removeItem(k); sessionStorage.removeItem('idlife-clear-popup-key'); } } catch {} };
const clearOnNextLoad = (page) => page.evaluate(() => sessionStorage.setItem('idlife-clear-popup-key', '1'));
const focusName = (page) => page.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? 'the page' : `${a.tagName.toLowerCase()} "${(a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 30)}"`; });

test.describe('the subscribe popup on a first visit (no dismissal key)', () => {
  test.use({ popup: true });

  test('[NAV] the subscribe popup opens by itself on a first visit: when the intro ends on the home page and on a Connect deep link, at once on /news, an article and an episode, never on the Spectrum tool pages; the focus stays where it was (owner 5c)', {
    tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, `${TABLE}: about 4.5 s on the first screen, 2.4 s on a Connect deep link, at once on the content pages, never on the tool pages`), ...plan('NAV-08')],
  }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(300_000);
    const rows = []; const seen = [];
    await page.addInitScript(CLEAR_AT_START, [POPUP_KEY]);
    const visit = async (path) => {
      // Each visit starts with the key absent: emptied at the document's start, before the site's code runs.
      await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded' }); await clearOnNextLoad(page);
      const t0 = Date.now();
      if (['/', '/connect'].includes(path)) await openExperience(page, path); else await page.goto(`${SITE}${path}`, { waitUntil: 'domcontentloaded' });
      const before = await focusName(page);
      const at = await openedWithin(page, path.startsWith('/spectrum/') || (info.project.name === 'phone' && !['/', '/connect'].includes(path)) ? 10_000 : 12_000);
      return { at: at === null ? null : Date.now() - t0, before, after: at === null ? null : await focusName(page) };
    };
    // His phone draws no popup by itself on the content pages (measured on 4540, 2026-11-18): there the home page and Connect.
    const pages = info.project.name === 'phone' ? ['/', '/connect'] : ['/', '/connect', '/news', '/news/immortal-dragons-news-and-updates', '/podcast/54'];
    for (const path of pages) {
      const v = await visit(path);
      if (v.at === null) rows.push(`${path}: did not open by itself`);
      else { seen.push(`${path}: open ${v.at} ms after the address`); if (v.after !== v.before) rows.push(`${path}: on opening by itself it moved the focus from ${v.before} to ${v.after}`); }
    }
    // Never by itself: the tool pages on both decks; on the phone also /news, an article, /podcast and an episode.
    const never = ['/spectrum/influence-network', '/spectrum/disease-management', ...(info.project.name === 'phone' ? ['/news', '/news/immortal-dragons-news-and-updates', '/podcast', '/podcast/56'] : [])];
    for (const path of never) {
      const v = await visit(path);
      if (v.at !== null) rows.push(`${path}: opened by itself ${v.at} ms after the address (his site: never there on this deck)`); else seen.push(`${path}: closed for 10 s`);
    }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'open by itself on the home page and a Connect deep link (and on the laptop on /news, an article and an episode); never on the tool pages; the focus not moved')).toEqual([]);
  });

  test('[NAV] the popup comes back on every visit until the dismissal key holds a value: absent, it opens again after a reload; any value, it stays closed (owner 5c)', {
    tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, `${TABLE}: on every visit until subscribe_popup_dismissed_v2 holds a value`), ...plan('NAV-08')],
  }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(180_000);
    const rows = []; const seen = [];
    await page.addInitScript(CLEAR_AT_START, [POPUP_KEY]);
    await openExperience(page, '/');
    if (await key(page) !== null) rows.push(`the key was set at the start (${await key(page)}): the row does not count`);
    const first = await openedWithin(page, 12_000);
    if (first === null) rows.push('the first visit: it did not open by itself');
    // Key absent at the start of the next page: a reload brings it again.
    const kept = await key(page);
    await clearOnNextLoad(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    const k1 = await key(page);
    if (k1 !== null) rows.push(`the key was not absent after the reload (${k1}): the row does not count`);
    await waitHome(page);
    const again = await openedWithin(page, 12_000);
    if (kept !== null) seen.push(`(the key held "${kept}" before the reload, with the popup open)`);
    if (again === null) rows.push('the key absent: after a reload it did not open again'); else seen.push(`key absent: open again ${again} ms after the home page was ready`);
    // Key present, his value and another: closed.
    for (const value of ['true', '1794969193075']) {
      await page.evaluate(([k, v]) => localStorage.setItem(k, v), [POPUP_KEY, value]);
      await page.reload({ waitUntil: 'domcontentloaded' }); await waitHome(page);
      const at = await openedWithin(page, 10_000);
      if (at !== null) rows.push(`the key "${value}": it opened ${at} ms after the reload`); else seen.push(`key "${value}": closed for 10 s`);
    }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'with the key absent it opens again after a reload; with any value it stays closed')).toEqual([]);
  });

  test('[NAV] closing the popup by its close control or by a press outside it stores the key, and the next visit stays closed (owner 5c)', {
    tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, `${TABLE}: his close control and a press outside store it`), ...plan('NAV-08')],
  }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(180_000);
    const rows = []; const seen = [];
    await page.addInitScript(CLEAR_AT_START, [POPUP_KEY]);
    for (const how of ['its close control', 'a press outside it']) {
      await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded' }); await clearOnNextLoad(page);
      await openExperience(page, '/');
      if (await openedWithin(page, 12_000) === null) { rows.push(`${how}: it did not open by itself`); continue; }
      await page.waitForTimeout(800);
      const at = await page.evaluate((h) => {
        // The popup's email field (not the contact section's), as the layout worker finds it.
        const inp = [...document.querySelectorAll('input')].find((i) => /enter email/i.test(i.placeholder) && i.getBoundingClientRect().width > 20 && i.getBoundingClientRect().top < innerHeight && !i.closest('section[aria-label="Contact and subscribe"], #mobile-connect-content, [class*="page-footer-contact"]'));
        if (!inp) return null;
        const ib = inp.getBoundingClientRect();
        if (h === 'a press outside it') {
          let box = inp; for (let k = 0; k < 8 && box.parentElement; k += 1) { box = box.parentElement; if (getComputedStyle(box).position === 'fixed') break; }
          const r = box.getBoundingClientRect();
          return { x: Math.max(8, r.left > 40 ? r.left / 2 : innerWidth / 2), y: r.top > 120 ? Math.max(90, r.top / 2) : Math.min(innerHeight - 8, (r.bottom + innerHeight) / 2) };
        }
        let box = inp;
        for (let k = 0; k < 8 && box; k += 1) {
          box = box.parentElement; if (!box) break;
          const c = [...box.querySelectorAll('button, svg, [role=button]')].find((e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.width < 60 && r.top < ib.top; });
          if (c) { const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
        }
        return null;
      }, how);
      if (!at) { rows.push(`${how}: not found`); continue; }
      if (info.project.name === 'phone') await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(1200);
      const k = await key(page);
      if (await page.evaluate(POPUP_OPEN)) { rows.push(`${how}: still open`); continue; }
      if (k === null) { rows.push(`${how}: closed, the key not stored`); continue; }
      await page.reload({ waitUntil: 'domcontentloaded' }); await waitHome(page);
      const back = await openedWithin(page, 10_000);
      if (back !== null) rows.push(`${how}: stored "${k}", and it opened again ${back} ms after the reload`); else seen.push(`${how}: closed, "${k}" stored, closed on the next visit`);
    }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'each closes it and stores the key; the next visit stays closed')).toEqual([]);
  });

  // The lead's wording (2026-11-18): "Escape always closes it and returns focus; it can never be entered without a way
  // out". Tab staying inside the open popup is correct (the modal target in wave0-ux holds that); what is held here is
  // the way out: once the focus is in the popup, Escape closes it and the focus goes back to where it was before it
  // entered (the control focused last outside it, or the page itself if none was).
  test('[NAV] the popup that opened by itself always has a way out: Escape closes it and the focus returns to where it was', {
    tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, 'the lead, 2026-11-18: "Escape always closes it and returns focus; it can never be entered without a way out"; his site keeps it open on Escape'), ...plan('NAV-08')],
  }, async ({ page }, info) => {
    only(info, ['laptop']);
    test.setTimeout(120_000);
    await openExperience(page, '/');
    const at = await openedWithin(page, 12_000);
    expect(at, 'the popup opened by itself (the guard above holds when)').not.toBeNull();
    const WHERE = () => {
      const a = document.activeElement;
      const pop = a && a.closest('.page-footer');
      const inPopup = Boolean(pop && [...pop.querySelectorAll('h2,h3')].some((h) => /^\s*subscribe\s*$/i.test(h.textContent)));
      const name = !a || a === document.body ? 'the page' : `${a.tagName.toLowerCase()} "${(a.getAttribute('aria-label') || a.textContent || a.getAttribute('href') || '').trim().slice(0, 30)}"`;
      return { inPopup, name };
    };
    const rows = [];
    let outside = await page.evaluate(WHERE); let entered = null;
    for (let i = 0; i < 25 && !entered; i += 1) {
      await page.keyboard.press('Tab');
      const w = await page.evaluate(WHERE);
      if (w.inPopup) entered = w; else outside = w;
    }
    await page.keyboard.press('Escape'); await page.waitForTimeout(800);
    const after = await page.evaluate(WHERE);
    if (await page.evaluate(POPUP_OPEN)) rows.push(`still open after Escape (the focus ${entered ? `in it, on ${entered.name}` : 'never entered it in 25 Tab presses'})`);
    else if (entered && after.name !== outside.name) rows.push(`closed by Escape, the focus on ${after.name}, not back on ${outside.name} where it was before it entered`);
    expect(rows, measured(rows.join('; ') || (entered ? `the focus entered it on ${entered.name}; Escape closed it and the focus went back to ${after.name}` : 'the focus never entered it in 25 Tab presses; Escape closed it'), 'Escape closes it; the focus returns to where it was before it entered')).toEqual([]);
  });
});
