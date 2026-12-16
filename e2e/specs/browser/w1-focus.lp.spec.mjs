// The keyboard and the deck, as fixed on 2026-11-17 (staging 3cf61db: roadmap/w1-tree 7930e2b and before it b3e76c2),
// as guards. The faults, all present on the build the owner had then (e87912a):
// - "Skip to content" moved the focus to the main region, which began with the header, so the next Tab landed on the
//   logo and walked the header again: nothing was skipped (the sweep of Connect, finding 8);
// - after a press on plain text (the papers heading, the section title) Tab started again from the top of the page,
//   the logo, instead of the next control after the pressed place (the sweep of Spectrum, finding 3);
// - a section reached by Tab alone was not drawn: its controls took the focus while the section stood at its entrance,
//   title and lists at opacity 0 (finding 4; the original does the same, a defect fixed properly by the owner's rule);
// - on the phone, two quick taps on Connect's round button ("Previous: Digital Twin section") went to Digital Twin and
//   straight back, because the round button is replaced by two arrows and the second tap is taken by Next (the sweep of
//   Connect, finding 3);
// - the deck moves only on a real Tab or Shift+Tab into another section: a focus set by script, a window that gets the
//   focus back, or a dialog that returns the focus must not move it. These two guards need the site commit 5a0e360
//   (ScrollSmoother's own focus handler turned off), which staging 3cf61db did not have: they were tagged @waiting
//   until the UAT build merge/w1-b3 62f9fde held it, and pass there (the lead's run of 2026-11-17), so they are in the
//   gate.
// The steps are the sweeps' and the layout worker's checks (the layout worker's scripts: focus-checks,
// tab-walk, tab-cases, focus-matrix, connect-tap).
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, phoneState, tree, waitScrollIdle } from '../../lib/experience.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';

const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);
const SWEEPS = 'the independent sweeps of 2026-11-17 (check no041 of the lead)';

/** Where the focus is: its element, whether it is in the header, which section holds it, and its name. */
const FOCUS = () => {
  const a = document.activeElement;
  if (!a || a === document.body) return { where: 'the page body', header: false, section: null, name: '' };
  const name = (a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return { where: `${a.tagName.toLowerCase()} "${name}"`, header: Boolean(a.closest('#nav, #mobile-nav, header, [role="banner"]')), section: a.closest('[id$="_page"]')?.id ?? null, name, skip: /skip to content/i.test(name) };
};
const focusOf = (page) => page.evaluate(FOCUS);
/** The deck's place: the address and the section in view. */
const place = async (page) => ({ path: await page.evaluate(() => location.pathname), section: (await tree(page)) === 'desktop' ? await activeSection(page) : null });

test.describe('keyboard and the deck (fixed 2026-11-17)', () => {
  test('[NAV] "Skip to content" moves the focus past the header: the next Tab reaches a control of the page, never the header', {
    tag: '@guard', annotation: [...finding(`${SWEEPS}, sweep-connect finding 8: after the skip link the next Tab landed on the logo and walked the header again (e87912a)`), ...plan('NAV-05')],
  }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(120_000);
    const rows = [];
    for (const route of ['/connect', '/spectrum']) {
      await arriveAt(page, route);
      await page.evaluate(() => { document.activeElement?.blur?.(); });
      let f = null;
      for (let i = 0; i < 3; i += 1) { await page.keyboard.press('Tab'); f = await focusOf(page); if (f.skip) break; }
      if (!f?.skip) { rows.push(`${route}: no "Skip to content" in the first three Tabs (the focus: ${f?.where})`); continue; }
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1200);
      await page.keyboard.press('Tab');
      await page.waitForTimeout(300);
      const next = await focusOf(page);
      if (next.header || next.where === 'the page body') rows.push(`${route}: after the skip link the next Tab is on ${next.where}${next.header ? ', in the header' : ''}`);
    }
    expect(rows, measured(rows.join('; ') || 'after the skip link the next Tab reached a control of the page on /connect and /spectrum', 'the next Tab after "Skip to content" is not in the header')).toEqual([]);
  });

  test('[NAV] laptop: after a press on plain text, Tab goes to the next control after the pressed place, not back to the top', {
    tag: '@guard', annotation: [...finding(`${SWEEPS}, sweep-portfolio-spectrum finding 3: after a press on the papers heading or the Spectrum title, Tab went to the logo in the header (e87912a); the original goes to the next link after the pressed place`), ...plan('NAV-05')],
  }, async ({ page }, info) => {
    only(info, ['laptop']);
    test.setTimeout(120_000);
    await arriveAt(page, '/spectrum');
    await page.waitForTimeout(1500);
    const rows = [];
    // The plain texts pressed: the section's title and the papers group's heading, found by what they are.
    const POINTS = () => {
      const sec = document.getElementById('spectrum_page');
      const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.top >= 0 && r.bottom <= innerHeight; };
      const heads = [...sec.querySelectorAll('h1, h2, h3, h4')].filter(vis);
      const title = heads[0];
      const papers = heads.find((h) => /papers|peer|reviews/i.test(h.textContent));
      return [title, papers].filter(Boolean).map((h, i) => { h.setAttribute('data-press', String(i)); const r = h.getBoundingClientRect(); return { i, text: h.textContent.replace(/\s+/g, ' ').trim().slice(0, 30), x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 }; });
    };
    const points = await page.evaluate(POINTS);
    expect(points.length, 'the Spectrum title and the papers heading on screen').toBeGreaterThan(0);
    for (const p of points) {
      await page.mouse.click(p.x, p.y);
      await page.waitForTimeout(300);
      await page.keyboard.press('Tab');
      await page.waitForTimeout(300);
      const r = await page.evaluate((i) => {
        const h = document.querySelector(`[data-press="${i}"]`); const a = document.activeElement;
        return { after: Boolean(h && a && (h.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)), inSection: Boolean(a?.closest('#spectrum_page')), header: Boolean(a?.closest('#nav, header')), what: a ? `${a.tagName.toLowerCase()} "${(a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30)}"` : 'none' };
      }, p.i);
      if (!r.after || !r.inSection || r.header) rows.push(`after a press on "${p.text}", Tab went to ${r.what}${r.header ? ' in the header' : r.inSection ? '' : ' outside Spectrum'}`);
    }
    expect(rows, measured(rows.join('; ') || 'Tab went on from the pressed place both times', 'the next control after the pressed text, in Spectrum')).toEqual([]);
  });

  test('[NAV] laptop: Tab from Insights into Spectrum brings Spectrum to rest, drawn, with the focus on screen', {
    tag: '@guard', annotation: [...finding(`${SWEEPS}, sweep-portfolio-spectrum finding 4: reached by Tab alone, Spectrum was not drawn (title and lists at opacity 0) while its controls had the focus, on e87912a and on the original; fixed by moving the deck on a Tab into another section`), ...plan('NAV-05', 'NAV-02')],
  }, async ({ page }, info) => {
    only(info, ['laptop']);
    test.setTimeout(120_000);
    await arriveAt(page, '/insights');
    await page.evaluate(() => { const s = document.getElementById('insights_page'); const a = [...s.querySelectorAll('a[href], button')].filter((e) => e.getBoundingClientRect().width > 0 && !e.closest('[inert]')).pop(); a?.focus({ preventScroll: true }); });
    let entered = false;
    for (let i = 0; i < 60 && !entered; i += 1) { await page.keyboard.press('Tab'); await page.waitForTimeout(150); entered = await page.evaluate(() => Boolean(document.activeElement?.closest('#spectrum_page'))); }
    expect(entered, 'Tab from the last control of Insights reaches Spectrum within 60 presses').toBe(true);
    await page.waitForTimeout(3000);
    const r = await page.evaluate(() => {
      // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
      const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
      const sec = document.getElementById('spectrum_page'); const a = document.activeElement; const ar = a.getBoundingClientRect();
      const title = [...sec.querySelectorAll('h1, h2')].find((h) => h.textContent.trim() && !hidden(h));
      let o = 1; for (let q = title; q; q = q.parentElement) o *= +getComputedStyle(q).opacity;
      return { titleOpacity: Math.round(o * 100) / 100, focusOnScreen: ar.bottom > 0 && ar.top < innerHeight && ar.width > 0, focus: (a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30) };
    });
    const section = await activeSection(page);
    expect({ section, drawn: r.titleOpacity > 0.9, focusOnScreen: r.focusOnScreen }, measured(`3 s after Tab reached "${r.focus}": the section in view ${section ?? 'none'}, Spectrum's title at opacity ${r.titleOpacity}, the focused control ${r.focusOnScreen ? 'on' : 'off'} screen`, 'Spectrum in view, its title drawn, the focus on screen')).toEqual({ section: 'spectrum_page', drawn: true, focusOnScreen: true });
  });

  // The way back (check B's 30-tab, 7 of 7 on staging 3cf61db): Shift+Tab from Spectrum into Insights, then on into
  // Portfolio, brings each to rest as it is entered, drawn, the focused control on screen.
  test('[NAV] laptop: Shift+Tab from Spectrum back into Insights, then into Portfolio, brings each to rest, drawn, with the focus on screen', {
    tag: '@guard', annotation: [...finding('check B of 2026-11-17 (the lead\'s no045 pre-UAT check, items[2], its 30-tab script): Shift+Tab back brought Insights to rest after 4 presses and Portfolio after 28, each drawn with its focus ring (staging 3cf61db, 7 of 7)'), ...plan('NAV-05', 'NAV-02')],
  }, async ({ page }, info) => {
    only(info, ['laptop']);
    test.setTimeout(240_000);
    /** What of a section is drawn in the window (characters of its text at opacity above 0.9), and the focused control. */
    const SECTION_DRAWN = (sid) => {
      const sec = document.getElementById(sid); const a = document.activeElement; const ar = a ? a.getBoundingClientRect() : null;
      const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
      const chain = (el) => { let o = 1; for (let q = el; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return 0; o *= +c.opacity; } return o; };
      // The section's text counts only where it can be drawn (the shared rule); the focused control is judged by its
      // opacity alone, as before: where the focus lands is that guard's own question, not a reading of drawn content.
      const drawnChain = (el) => (hidden(el) ? 0 : chain(el));
      const range = document.createRange(); let drawn = 0;
      const w = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { const t = w.currentNode; const txt = (t.textContent || '').replace(/\s+/g, ' ').trim(); if (!txt || !t.parentElement) continue; range.selectNodeContents(t); const b = range.getBoundingClientRect(); if (b.width < 2 || b.bottom <= 0 || b.top >= innerHeight) continue; if (drawnChain(t.parentElement) > 0.9) drawn += txt.length; }
      return { drawn, focusOnScreen: Boolean(ar) && ar.bottom > 0 && ar.top < innerHeight && ar.width > 0 && chain(a) > 0.9, focus: a ? (a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30) : '' };
    };
    // Each section at rest by its own address: what of it a visitor sees drawn (the reference, as check B's).
    const ref = {};
    for (const [id, path] of [['insights_page', '/insights'], ['portfolio_page', '/portfolio']]) { await arriveAt(page, path); await page.waitForTimeout(2500); ref[id] = (await page.evaluate(SECTION_DRAWN, id)).drawn; }
    await arriveAt(page, '/spectrum');
    await page.waitForTimeout(1500);
    // The focus on Spectrum's first control, set without a key (so no Tab rule acts before the walk).
    await page.evaluate(() => { const a = [...document.getElementById('spectrum_page').querySelectorAll('a[href], button')].find((e) => e.getBoundingClientRect().width > 0 && !e.closest('[inert]')); a?.focus({ preventScroll: true }); });
    const rows = []; const seen = [];
    for (const [id, name] of [['insights_page', 'Insights'], ['portfolio_page', 'Portfolio']]) {
      let entered = false; let presses = 0;
      for (; presses < 80 && !entered; presses += 1) { await page.keyboard.press('Shift+Tab'); await page.waitForTimeout(220); entered = await page.evaluate((sid) => Boolean(document.activeElement?.closest(`#${sid}`)), id); }
      if (!entered) { rows.push(`Shift+Tab did not reach ${name} in 80 presses`); break; }
      await page.waitForTimeout(3000);
      const r = await page.evaluate(SECTION_DRAWN, id);
      const section = await activeSection(page);
      seen.push(`${name} after ${presses} presses: in view ${section}, ${r.drawn} characters drawn (${ref[id]} at rest by its address)`);
      if (section !== id) rows.push(`Shift+Tab into ${name} ("${r.focus}"): the section in view is ${section ?? 'none'}`);
      if (r.drawn < 0.9 * ref[id]) rows.push(`Shift+Tab into ${name}: ${r.drawn} characters of it drawn, ${ref[id]} at rest by its address`);
      if (!r.focusOnScreen) rows.push(`Shift+Tab into ${name}: the focused control "${r.focus}" not on screen or not drawn`);
    }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'each section entered by Shift+Tab in view, drawn as at rest by its address (90 % of its characters), its focused control on screen')).toEqual([]);
  });

  // With the dialog guard below: on staging 3cf61db a focus() without preventScroll still moved the deck
  // (ScrollSmoother's own focusin handler scrolls any focused element into view; 5a0e360 turns it off), on e87912a too.
  test('[NAV] laptop: a focus set by script into another section, or the window getting the focus back, does not move the deck', {
    tag: '@guard', annotation: [...finding('w1-tree 7930e2b, the Tab rule: the deck moves only on a real Tab or Shift+Tab into another section (tab-cases.mjs of the layout worker)'), ...plan('NAV-05', 'NAV-02')],
  }, async ({ page }, info) => {
    only(info, ['laptop']);
    test.setTimeout(120_000);
    await arriveAt(page, '/insights');
    await page.waitForTimeout(1500);
    const start = await place(page);
    const rows = [];
    // Each step is judged against where the deck stood just before it, and the deck is put back on Insights after a
    // step that moved it, so one fault is not counted three times.
    const step = async (what, fn) => {
      const before = await place(page);
      await page.evaluate(fn);
      await page.waitForTimeout(3000);
      const p = await place(page);
      if (p.path !== before.path || p.section !== before.section) { rows.push(`${what}: the deck went from ${before.path} to ${p.path}`); await arriveAt(page, '/insights'); await page.waitForTimeout(1500); }
    };
    await step('focus() on a Spectrum link', () => { const a = [...document.querySelectorAll('#spectrum_page a[href]')].find((e) => e.getBoundingClientRect().width > 0) ?? document.querySelector('#spectrum_page a[href]'); a?.focus(); });
    await step('focus({ preventScroll: true }) on a Presence control', () => { const a = document.querySelector('#engagement_page a[href], #engagement_page button'); a?.focus({ preventScroll: true }); });
    await step('the window losing and getting back the focus', () => { window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')); });
    expect(rows, measured(rows.join('; ') || `the deck stayed on ${start.path} through all three`, 'the deck where it was')).toEqual([]);
  });

  test('[NAV] after a dialog closes (SUBSCRIBE, the playlist; the phone menu), a focus set by script into another section does not move the deck', {
    tag: '@guard',
    annotation: [...finding('w1-tree, 2026-11-17: after the SUBSCRIBE popup has been opened once, a script focus() into another section scrolled the window and the deck followed (on 4546 too); cause ScrollSmoother\'s own focusin handler (focus-matrix.mjs of the layout worker)'), ...plan('NAV-05', 'NAV-08')],
  }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(240_000);
    const phone = info.project.name === 'phone';
    // The dialogs' openers, found by what they are: the centre of the one named, or null.
    const OPENER_AT = (name) => {
      const vis = (e) => e.getBoundingClientRect().width > 0;
      const e = name === 'SUBSCRIBE' ? [...document.querySelectorAll('header button, header div, #mobile-nav button, #mobile-nav div')].find((x) => /^subscribe$/i.test(x.textContent.trim()) && vis(x))
        : name === 'playlist' ? [...document.querySelectorAll('button[aria-label]')].find((x) => /playlist/i.test(x.getAttribute('aria-label')) && vis(x))
          : [...document.querySelectorAll('button[aria-label]')].find((x) => /^(open )?menu$/i.test(x.getAttribute('aria-label')) && vis(x));
      if (!e) return null;
      const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    const rows = [];
    for (const name of ['SUBSCRIBE', 'playlist', 'menu']) {
      if (name === 'menu' && !phone) continue;
      await arriveAt(page, '/insights');
      await page.waitForTimeout(1500);
      const xy = await page.evaluate(OPENER_AT, name);
      if (!xy) { rows.push(`${name}: no control to open it`); continue; }
      if (phone) await page.touchscreen.tap(xy.x, xy.y); else await page.mouse.click(xy.x, xy.y);
      await page.waitForTimeout(1500);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(2500);
      const before = await place(page);
      await page.evaluate(() => { const a = document.querySelector('#spectrum_page a[href], #engagement_page a[href], #connect_page a[href]'); a?.focus(); });
      await page.waitForTimeout(3000);
      const after = await place(page);
      if (after.path !== before.path || after.section !== before.section) rows.push(`${name} opened and closed, then a script focus: the deck went from ${before.path} to ${after.path}`);
    }
    expect(rows, measured(rows.join('; ') || 'the deck stayed after every dialog cycle', 'the deck where it was')).toEqual([]);
  });

  test('[NAV] phone: two quick taps on Connect\'s round button (120 and 285 ms apart) go to Digital Twin and stay there', {
    tag: '@guard', annotation: [...finding(`${SWEEPS}, sweep-connect finding 3: the round button is replaced by two arrows after the first tap, the second tap was taken by Next and the deck came back to Connect (8 of 8 on e87912a; the original stays on Digital Twin)`), ...plan('NAV-02', 'RWD-02')],
  }, async ({ page }, info) => {
    only(info, ['phone']);
    test.setTimeout(180_000);
    const rows = [];
    // 480 ms is left out: in this suite's runs the original (4540) also came back to Connect at 480 ms (2026-11-17),
    // although the sweep traced it staying; at 120 and 285 ms the original stays and e87912a came back.
    for (const gap of [120, 285]) {
      await arriveAt(page, '/connect');
      await page.waitForTimeout(1500);
      // The contact panel opens by itself on the phone's Connect and covers the button: a tap above it closes it.
      await page.touchscreen.tap(195, 150);
      await page.waitForTimeout(1200);
      const prev = (await phoneState(page)).arrows.find((a) => a.up);
      if (!prev) { rows.push(`${gap} ms: no round button on Connect`); continue; }
      await page.touchscreen.tap(prev.x, prev.y);
      await page.waitForTimeout(gap);
      await page.touchscreen.tap(prev.x, prev.y);
      await page.waitForTimeout(4000);
      const path = await page.evaluate(() => location.pathname);
      if (path !== '/digitaltwin') rows.push(`${gap} ms apart: the deck ended on ${path}`);
    }
    expect(rows, measured(rows.join('; ') || 'on /digitaltwin after each pair of taps', 'Digital Twin after two quick taps, as the original')).toEqual([]);
  });
});

// ---- After the Tab key (round l, 2026-11-17) ----
// An independent checker (check B of the lead's no045, regressions[0] and items[2]; its 30-tab and 31-stay scripts):
// the Tab rule takes for a Tab press any focus change that comes while Tab was the last key pressed. So when the
// window comes back, the browser's focus event on the still-focused link sends the deck back to that link's section
// (5 of 5 on d537cfc, the build before 4575 stays), and a script's focus() after a Tab moves the deck too. The lead's
// rule: the deck follows a focus change only when that change is the direct result of a Tab key press in this page.
// The fix is on roadmap/w1-tab (the shell worker: 045de8b, 2c442fc). These guards were tagged @waiting until the UAT
// build merge/w1-b3 62f9fde held it, and pass there (the lead's run of 2026-11-17), so they are in the gate.
const CHECKER_B = 'check B of 2026-11-17 (the lead\'s no045 pre-UAT check; its 30-tab and 31-stay scripts)';
/** Where the deck stands on the laptop: the address, the section in view, the scroll. */
const deckAt = async (page) => ({ ...(await page.evaluate(() => ({ path: location.pathname, y: Math.round(scrollY) }))), section: await activeSection(page) });
const moved = (a, b) => a.path !== b.path || a.section !== b.section || Math.abs(a.y - b.y) > 2;
/** The site's own message when a WebGL context cannot be had: a run that shows it does not count. */
const webglError = (page) => page.evaluate(() => document.body.innerText.includes('WebGL loading error'));
/** The window goes away and comes back: a second tab brought to the front and back, or the page only told so. */
async function awayAndBack(page, context, real) {
  if (real) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false }).catch(() => {});
    const other = await context.newPage();
    await other.goto('about:blank');
    await other.bringToFront();
    await page.waitForTimeout(1200);
    const away = await page.evaluate(() => document.hasFocus());
    await page.bringToFront();
    await page.waitForTimeout(600);
    await other.close();
    await page.waitForTimeout(800);
    return `another tab brought to the front and back (the page's focus ${away} while away, ${await page.evaluate(() => document.hasFocus())} after)`;
  }
  await page.evaluate(() => { const a = document.activeElement; window.dispatchEvent(new Event('blur')); if (a && a !== document.body) { a.dispatchEvent(new FocusEvent('blur')); a.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); } });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const a = document.activeElement; window.dispatchEvent(new Event('focus')); if (a && a !== document.body) { a.dispatchEvent(new FocusEvent('focus')); a.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); } });
  return 'the page only told it lost and got back the focus (the window\'s blur and focus, the focused link\'s focus events)';
}

test.describe('the deck after the Tab key (roadmap/w1-tab)', () => {
  test('[NAV] laptop: a Spectrum link focused by Tab, the deck wheeled on to Presence, the window away and back: the deck stays on Presence', {
    tag: '@guard', annotation: [...finding(`${CHECKER_B}, regressions[0]: when the window came back the deck went from Presence back to Spectrum by itself, 5 of 5 on staging 3cf61db (4 with another tab really in front, 1 with the page only told); the build before stayed, 2 of 2`), ...plan('NAV-05', 'NAV-02')],
  }, async ({ browser }, info) => {
    only(info, ['laptop']);
    test.setTimeout(480_000);
    const rows = []; const seen = [];
    for (const real of [true, false]) {
      const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, `tab-stay ${real ? 'real' : 'told'}`);
      try {
        const page = await g.context.newPage();
        await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
        // The focus walked by Tab alone from Insights into Spectrum (check B's case 6, the same on every build: 52 presses
        // on d537cfc, 195 on the build before, which has no working skip link to shorten it).
        await arriveAt(page, '/insights');
        await page.waitForTimeout(1500);
        let f = null;
        for (let i = 0; i < 300; i += 1) { await page.keyboard.press('Tab'); await page.waitForTimeout(200); f = await focusOf(page); if (f.section === 'spectrum_page') break; }
        if (f?.section !== 'spectrum_page') { rows.push(`${real ? 'real' : 'told'}: 300 Tabs from Insights never reached Spectrum (the focus: ${f?.where})`); continue; }
        await page.waitForTimeout(2500);
        // The wheel, until the deck rests on Presence: the focused link is left behind by the wheel, not by a key.
        let mark = await deckAt(page);
        for (let i = 0; i < 4 && mark.section !== 'engagement_page'; i += 1) { await page.mouse.move(60, 450); await page.mouse.wheel(0, 300); await page.waitForTimeout(3200); await waitScrollIdle(page); mark = await deckAt(page); }
        if (mark.section !== 'engagement_page') { rows.push(`${real ? 'real' : 'told'}: four wheel notches left the deck on ${mark.section} ${mark.path}, not on Presence`); continue; }
        const how = await awayAndBack(page, g.context, real);
        await page.waitForTimeout(2500); await waitScrollIdle(page);
        const end = await deckAt(page);
        seen.push(`${how}: ${end.section} ${end.path}`);
        if (moved(mark, end)) rows.push(`${how}: the deck went from ${mark.section} ${mark.path} (scroll ${mark.y}) to ${end.section} ${end.path} (scroll ${end.y}), the focus still on ${f.where}`);
        if (await webglError(page)) rows.push(`${real ? 'real' : 'told'}: the site's WebGL loading error on the screen (this run does not count)`);
      } finally { await g.close(); }
    }
    expect(rows, measured(rows.join('; ') || `the deck stayed on Presence (${seen.join('; ')})`, 'the deck where the wheel put it, the window away and back')).toEqual([]);
  });

  test('[NAV] laptop: after a Tab press, a script\'s focus() on a link of another section does not move the deck (0, 100 and 2000 ms after it)', {
    tag: '@guard', annotation: [...finding(`${CHECKER_B}, items[2]: after one Tab, a script's focus() on a Spectrum link took the deck from Insights to Spectrum at rest (the shell worker's brief: 1 of 1); without a Tab before it a script's focus no longer moves the deck on d537cfc`), ...plan('NAV-05', 'NAV-02')],
  }, async ({ page }, info) => {
    only(info, ['laptop']);
    test.setTimeout(300_000);
    const rows = []; let n = 0;
    for (const after of [0, 100, 2000]) {
      for (const preventScroll of [false, true]) {
        await arriveAt(page, '/insights');
        await page.waitForTimeout(1500);
        await page.keyboard.press('Tab');
        await page.waitForTimeout(after);
        const mark = await deckAt(page);
        const what = await page.evaluate((ps) => { const a = [...document.querySelectorAll('#spectrum_page a[href]')].find((e) => e.getBoundingClientRect().width > 0) ?? document.querySelector('#spectrum_page a[href]'); if (!a) return null; a.focus(ps ? { preventScroll: true } : undefined); return `"${(a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24)}"${document.activeElement === a ? '' : ' (focus refused)'}`; }, preventScroll);
        if (!what) { rows.push('no link in Spectrum to focus'); break; }
        await page.waitForTimeout(3000); await waitScrollIdle(page);
        const end = await deckAt(page); n += 1;
        if (moved(mark, end)) rows.push(`focus(${preventScroll ? '{ preventScroll: true }' : ''}) on ${what} ${after} ms after a Tab: the deck went from ${mark.section} ${mark.path} to ${end.section} ${end.path}`);
      }
    }
    if (await webglError(page)) rows.push('the site\'s WebGL loading error on the screen (this run does not count)');
    expect(rows, measured(rows.join('; ') || `the deck stayed on Insights in all ${n} cases`, 'the deck where it was, whatever key came before')).toEqual([]);
  });

  // The retarget case the shell worker added to the Tab rule (roadmap/w1-tab 045de8b): a Tab press back out of a
  // section while the deck is still moving toward it retargets the move, so the deck ends where the focus is.
  test('[NAV] laptop: Tab out of a section and straight back with the opposite key 150 ms later: when the deck rests, the focused control is on the screen', {
    tag: '@guard', annotation: [...finding('the lead, 2026-11-17: the retarget case of the shell worker\'s Tab rule (roadmap/w1-tab 045de8b): Tab out of a section and straight back 150 ms later left the focused control out of sight when the deck came to rest, 2 of 2 on staging 3cf61db'), ...plan('NAV-05', 'NAV-02')],
  }, async ({ page }, info) => {
    only(info, ['laptop']);
    test.setTimeout(300_000);
    /** The focused control: whether it is in the window and drawn, and the section that holds it. */
    const FOCUSED = () => {
      const a = document.activeElement; if (!a || a === document.body) return { onScreen: false, section: null, name: 'the page body' };
      const r = a.getBoundingClientRect(); let o = 1; for (let q = a; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') { o = 0; break; } o *= +c.opacity; }
      return { onScreen: r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && o > 0.5, section: a.closest('[id$="_page"]')?.id ?? null, name: (a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30) };
    };
    const rows = []; const seen = [];
    // Insights to Spectrum and back with Shift+Tab; Spectrum to Insights and back with Tab. Twice each.
    for (const [start, first, back, label] of [['insights_page', 'Tab', 'Shift+Tab', 'Tab out of Insights, Shift+Tab back'], ['spectrum_page', 'Shift+Tab', 'Tab', 'Shift+Tab out of Spectrum, Tab back']]) {
      for (let k = 1; k <= 2; k += 1) {
        await arriveAt(page, start === 'insights_page' ? '/insights' : '/spectrum');
        await page.waitForTimeout(1500);
        // The focus on the section's edge control (its last on Insights, its first on Spectrum), set without a key.
        await page.evaluate((id) => { const all = [...document.getElementById(id).querySelectorAll('a[href], button')].filter((e) => e.getBoundingClientRect().width > 0 && !e.closest('[inert]')); const a = id === 'insights_page' ? all[all.length - 1] : all[0]; a?.focus({ preventScroll: true }); }, start);
        await page.keyboard.press(first);
        await page.waitForTimeout(150);
        await page.keyboard.press(back);
        await page.waitForTimeout(3000); await waitScrollIdle(page);
        const f = await page.evaluate(FOCUSED);
        const deck = await deckAt(page);
        seen.push(`${label} #${k}: the focus on "${f.name}" in ${f.section}, the deck on ${deck.section}`);
        if (!f.onScreen) rows.push(`${label} #${k}: the focused control "${f.name}" (in ${f.section ?? 'no section'}) is off the screen; the deck rests on ${deck.section} ${deck.path}`);
      }
    }
    if (await webglError(page)) rows.push('the site\'s WebGL loading error on the screen (this run does not count)');
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'the focused control on the screen when the deck rests')).toEqual([]);
  });
});

