// Spectrum's "more", as fixed on 2026-11-17 (staging 3cf61db: roadmap/w1-sec-a a0d9091 and 0daf981), as guards. The
// faults (the independent sweep of Spectrum, sweep-portfolio-spectrum,
// findings 1, 2, 5 and 7; the worker's checks in the Spectrum worker's scripts) were all present on the
// build the owner had then (e87912a):
// - with the papers opened, a 1536x730 window showed the second row of papers under the fixed bottom controls (the
//   slogan over a title, the section arrows on another, a press on it taken by an arrow);
// - in a short window the column was a little taller than the window, so the first wheel notch only nudged it and the
//   second changed section;
// - "more" moves and shrinks when pressed and a paper slid under the pointer, so a double click, or a second press
//   140 ms to 0.5 s later, opened that paper in a new tab;
// - on the phone the papers closed again whenever the visitor left the papers page.
// The fix: the composition is scaled against its open height (hidden copies of the lists give that height while they
// are closed) and fits between the header and the bottom controls, the column clips instead of scrolling, a group's
// links and its own control take no press while its list opens or closes, the opened state lives outside the pages,
// and the phone frames clip instead of hiding overflow. Those hidden copies are part of the fix, so one guard holds
// that no reader of the suite counts them as shown text.
// Everything is found by what it holds (lib/spectrum.mjs: the papers by their titles, "more" as the papers group's
// button with aria-expanded, the bottom controls measured from the page). A paper opened by mistake goes nowhere: in
// these tests every page of another site is answered locally.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, navItems, phoneState } from '../../lib/experience.mjs';
import { decision } from '../../lib/owner-decisions.mjs';
import { expectPapers, openPapers, short, spectrumAtRest, spectrumState } from '../../lib/spectrum.mjs';
import { VISIBLE_BLOCKS } from '../../lib/visible-text.mjs';
import { SECTIONS, SITE } from '../../lib/site.mjs';

const C = decision('spectrum-three-papers').contract;
const ALL = C.papers.map((p) => p.title);
const PRESENCE = SECTIONS.find((x) => x.href === '/presence').id; // engagement_page
const SPECTRUM = SECTIONS.find((x) => x.href === '/spectrum').id;
const SWEEP = 'the independent sweep of 2026-11-17 (sweep-portfolio-spectrum)';
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);
const phone = (info) => info.project.name === 'phone';

// Proof switch, never set in a normal run: IDLIFE_CPU_SLOWDOWN=4 slows every page of these contexts' processor 4x (CDP
// Emulation.setCPUThrottlingRate), to prove a timing bar on a busy machine (the double press, 2026-11-18).
const SLOWDOWN = Number(process.env.IDLIFE_CPU_SLOWDOWN || 0);

/** A context of the project's device at `size` (or its own), every page of another site answered locally. */
async function context(browser, info, name, size) {
  const [width, height] = (size ?? `${info.project.use.viewport.width}x${info.project.use.viewport.height}`).split('x').map(Number);
  const g = await guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name }, info.workerIndex, name);
  if (SLOWDOWN > 1) g.context.on('page', (p) => { g.context.newCDPSession(p).then((s) => s.send('Emulation.setCPUThrottlingRate', { rate: SLOWDOWN })).catch(() => {}); });
  const host = new URL(SITE).host;
  await g.context.route((u) => u.host !== host && !/(^|\.)id\.life$/.test(u.hostname), (r) => (r.request().isNavigationRequest() ? r.fulfill({ contentType: 'text/html', body: '<title>another site</title>' }) : r.fallback()));
  return g;
}

/** Press a point as the device does: a click on the laptop, a tap on the phone. */
const pressAt = (page, info, x, y) => (phone(info) ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));

/** The header's bottom edge, the window's height, and what of Spectrum lies outside the band between header and controls. */
const OUT_OF_BAND = () => {
  const header = document.querySelector('#nav, #mobile-nav');
  return { headerBottom: header ? Math.round(header.getBoundingClientRect().bottom * 10) / 10 : 0, vh: innerHeight };
};
/** Every paper line, logo and list heading of a state that lies under the controls, above the header or past the window. */
function outOfBand(s, band) {
  const bad = [];
  const ctl = s.controls.top ?? band.vh;
  for (const p of s.papers) {
    if (p.bottom > ctl + 0.5) bad.push(`"${short(p.title)}" ends at ${p.bottom}, ${Math.round((p.bottom - ctl) * 10) / 10} px under the bottom controls (${ctl})`);
    if (p.top < band.headerBottom - 0.5) bad.push(`"${short(p.title)}" starts at ${p.top}, above the header's bottom (${band.headerBottom})`);
  }
  if (s.logos.count && s.logos.bottom > ctl + 0.5) bad.push(`the logos end at ${s.logos.bottom}, under the bottom controls (${ctl})`);
  for (const [name, b] of Object.entries(s.bands)) if (b && b.top < band.headerBottom - 0.5) bad.push(`the ${name} band starts at ${b.top}, above the header's bottom (${band.headerBottom})`);
  return bad;
}

test.describe('Spectrum "more" (fixed 2026-11-17)', () => {
  // ---------------- short windows: at rest and opened, everything between the header and the bottom controls --------
  test('[RWD] Spectrum at 1536x730, 1366x641 and 1280x720: at rest and with "more" opened, every paper, logo and band lies between the header and the fixed bottom controls', {
    tag: '@guard', annotation: [...finding(`${SWEEP} finding 1: with the papers opened at 1536x730 the second row lay 38 px inside the bottom controls, the slogan printed over a title and the section arrows on another (e87912a)`), ...plan('RWD-01', 'CON-11')],
  }, async ({ browser }, info) => {
    only(info, ['laptop']);
    test.setTimeout(360_000);
    const rows = [];
    for (const size of ['1536x730', '1366x641', '1280x720']) {
      const g = await context(browser, info, `spectrum fit ${size}`, size);
      try {
        const page = await g.context.newPage();
        const rest = await openPapers(page);
        const band = await page.evaluate(OUT_OF_BAND);
        const atRest = outOfBand(rest, band);
        if (!rest.more) { rows.push(`${size}: no "more" control`); continue; }
        await page.mouse.click(rest.more.x, rest.more.y);
        const open = await expectPapers(page, ALL.length, `${size}: the six papers after "more"`);
        const opened = open.papers.length === ALL.length ? outOfBand(open, await page.evaluate(OUT_OF_BAND)) : [`${open.papers.length} papers after "more"`];
        if (atRest.length) rows.push(`${size} at rest: ${atRest.join('; ')}`);
        if (opened.length) rows.push(`${size} opened: ${opened.join('; ')}`);
      } finally { await g.close(); }
    }
    expect(rows, measured(rows.join(' | ') || 'at all three windows, at rest and opened, everything lies between the header and the bottom controls', 'nothing of Spectrum under the bottom controls, above the header or past the window, at rest and opened')).toEqual([]);
  });

  test('[NAV] Spectrum at 1280x720 and 1536x730: one wheel notch over the section leaves it for Presence', {
    tag: '@guard', annotation: [...finding(`${SWEEP} finding 5: the column was 15 and 10 px taller than the window, so the first notch scrolled it and only the second changed section (e87912a); the original also leaves at once`), ...plan('NAV-05', 'RWD-01')],
  }, async ({ browser }, info) => {
    only(info, ['laptop']);
    test.setTimeout(240_000);
    const rows = [];
    for (const size of ['1280x720', '1536x730']) {
      const g = await context(browser, info, `spectrum wheel ${size}`, size);
      try {
        const page = await g.context.newPage();
        await openPapers(page);
        const [w, h] = size.split('x').map(Number);
        await page.mouse.move(w / 2, h / 2);
        await page.mouse.wheel(0, 120);
        await expect.poll(() => activeSection(page), { timeout: 4000 }).toBe(PRESENCE).catch(() => {});
        const at = await activeSection(page);
        if (at !== PRESENCE) rows.push(`${size}: after one notch the section in view is ${at ?? 'none'}`);
      } finally { await g.close(); }
    }
    expect(rows, measured(rows.join('; ') || 'one notch leaves Spectrum at both windows', 'one wheel notch from Spectrum shows Presence')).toEqual([]);
  });

  // ---------------- a fast second press ends where the first press asked ----------------
  // The site takes no press on "more" while its list moves (about 600 ms: ignored up to 594 ms, taken from 613 ms in the
  // candidate's check of 2026-11-18), and after that a press at the same place toggles the list back, by the rule now in
  // force (the place stays the control). So a press 500 ms later sits 100 ms from that boundary, and a busy machine
  // moves it either side (red in the candidate's guard run on the laptop, 1 run in 9 for the layout worker). Ignored is
  // held where it must be, the double press and 140 and 300 ms; at 500 ms only what holds at any gap: no page, no
  // navigation, and the list in one of the two states the rule allows (open if ignored, closed if toggled back).
  test('[NAV] a second press on "more" right after the first (a double press, 140 or 300 ms later) leaves the list open; 500 ms later it leaves it open or closed, nothing else; no press opens a page or moves the address; on the open list a second press 140 ms after closing leaves it closed', {
    tag: '@guard', annotation: [...finding(`${SWEEP} finding 2: "more" moves and shrinks when pressed and a paper slid under the pointer: a double click opened the third paper in a new tab on the laptop, a double tap the first on the phone (e87912a)`), ...plan('CON-11', 'NAV-05')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(420_000);
    const rows = []; let seen500 = '?';
    for (const how of ['double', 140, 300, 500, 'close']) {
      const g = await context(browser, info, `spectrum second press ${how}`);
      try {
        let pages = 0; g.context.on('page', () => { pages += 1; });
        const page = await g.context.newPage(); pages = 0;
        const rest = await openPapers(page);
        if (!rest.more) { rows.push(`${how}: no "more" control`); continue; }
        const { x, y } = rest.more;
        if (how === 'close') {
          await pressAt(page, info, x, y);
          const open = await expectPapers(page, ALL.length, 'open before closing');
          await pressAt(page, info, open.more.x, open.more.y);
          await page.waitForTimeout(140);
          await pressAt(page, info, open.more.x, open.more.y);
        } else if (how === 'double') {
          if (phone(info)) { await page.touchscreen.tap(x, y); await page.waitForTimeout(90); await page.touchscreen.tap(x, y); } else await page.mouse.dblclick(x, y);
        } else {
          await pressAt(page, info, x, y);
          await page.waitForTimeout(how);
          await pressAt(page, info, x, y);
        }
        await page.waitForTimeout(1500);
        const s = await spectrumAtRest(page);
        const open = s.more?.expanded === 'true' && s.papers.length === ALL.length;
        const closed = s.more?.expanded === 'false' && s.papers.length === C.atRest;
        const bad = [];
        if (pages) bad.push(`${pages} new page${pages > 1 ? 's' : ''} opened`);
        if (s.path !== '/spectrum') bad.push(`the address became ${s.path}`);
        // 500 ms: either state of the rule (ignored, or toggled back); otherwise the one the first press asked for.
        const ok = how === 500 ? open || closed : how === 'close' ? closed : open;
        if (!ok) bad.push(`the list is ${s.more?.expanded === 'true' ? 'open' : 'closed'} with ${s.papers.length} papers`);
        const state = open ? 'open' : closed ? 'closed' : 'neither';
        if (how === 500) seen500 = state;
        if (bad.length) rows.push(`${how === 'close' ? 'closing, then 140 ms' : typeof how === 'number' ? `${how} ms` : 'double press'}: ${bad.join(', ')}`);
      } finally { await g.close(); }
    }
    expect(rows, measured(rows.join(' | ') || `every second press ended in a state the rule allows (500 ms: ${seen500}): no page opened, the address kept`, 'open after a double press and at 140 and 300 ms, open or closed at 500 ms, closed after the closing pair; no new page, the address /spectrum')).toEqual([]);
  });

  // ---------------- the opened state is kept ----------------
  test('[NAV] the opened papers stay open after leaving and coming back (laptop: by the menu; phone: past the last page and back, by the arrows)', {
    tag: '@guard', annotation: [...finding(`${SWEEP} finding 7: on the phone the papers closed again whenever the visitor left the papers page, on the laptop they stayed open (e87912a)`), ...plan('CON-11')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(240_000);
    const g = await context(browser, info, 'spectrum kept state');
    let what;
    try {
      const page = await g.context.newPage();
      const rest = await openPapers(page);
      expect(rest.more, 'a "more" control on the papers page').toBeTruthy();
      await pressAt(page, info, rest.more.x, rest.more.y);
      const open = await expectPapers(page, ALL.length, 'the six papers after "more"');
      expect(open.papers.length, 'the list opened').toBe(ALL.length);
      let way;
      if (phone(info)) {
        // Past the papers page (the last) into Presence, back by the previous arrow, then forward to the papers again.
        const next = (await phoneState(page)).arrows.find((a) => !a.up);
        await page.touchscreen.tap(next.x, next.y); await page.waitForTimeout(1500);
        const left = (await phoneState(page)).path;
        const prev = (await phoneState(page)).arrows.find((a) => a.up);
        if (prev) { await page.touchscreen.tap(prev.x, prev.y); await page.waitForTimeout(1500); }
        let s = await spectrumAtRest(page);
        for (let i = 0; i < 8 && s.path === '/spectrum' && !s.papers.length; i += 1) {
          const n = (await phoneState(page)).arrows.find((a) => !a.up); if (!n) break;
          await page.touchscreen.tap(n.x, n.y); await page.waitForTimeout(1500); s = await spectrumAtRest(page);
        }
        way = `to ${left} by the next arrow and back`;
      } else {
        await navItems(page).filter({ hasText: /^\s*presence/i }).first().click();
        await expect.poll(() => activeSection(page), { timeout: 8000 }).toBe(PRESENCE).catch(() => {});
        await page.waitForTimeout(800);
        await navItems(page).filter({ hasText: /^\s*spectrum/i }).first().click();
        await expect.poll(() => activeSection(page), { timeout: 8000 }).toBe(SPECTRUM).catch(() => {});
        way = 'to Presence by the menu and back';
      }
      const back = await spectrumAtRest(page);
      what = { way, expanded: back.more?.expanded ?? 'no control', papers: back.papers.length, path: back.path };
    } finally { await g.close(); }
    expect({ expanded: what.expanded, papers: what.papers }, measured(`opened, then ${what.way}: the list is ${what.expanded === 'true' ? 'open' : 'closed'} with ${what.papers} papers (${what.path})`, 'still open, all six papers')).toEqual({ expanded: 'true', papers: ALL.length });
  });

  // ---------------- the phone frame ----------------
  test('[RWD] phone: "more" focused by Tab, by script or scrolled into view moves nothing sideways; it stays inside the window', {
    tag: '@guard', annotation: [...finding('w1-sec-a a0d9091, rule D: "The phone frames clip instead of hiding overflow, so focusing or scrolling "more" into view can no longer shift the page sideways"'), ...plan('RWD-02', 'CON-11')],
  }, async ({ browser }, info) => {
    only(info, ['phone']);
    test.setTimeout(180_000);
    const g = await context(browser, info, 'spectrum phone frame');
    const rows = [];
    try {
      const page = await g.context.newPage();
      const rest = await openPapers(page);
      expect(rest.more, 'a "more" control on the papers page').toBeTruthy();
      const SIDEWAYS = () => {
        const b = [...document.querySelectorAll('#spectrum_page button[aria-expanded], button[aria-expanded]')].find((e) => e.getBoundingClientRect().width > 0 && /more|fewer|less/i.test(e.getAttribute('aria-label') || e.textContent));
        let max = 0; let who = '';
        for (let el = b; el; el = el.parentElement) if (el.scrollLeft > max) { max = el.scrollLeft; who = `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`; }
        const r = b?.getBoundingClientRect();
        return { focused: document.activeElement === b, scrollLeft: Math.max(max, scrollX), who: scrollX > max ? 'the window' : who, right: r ? Math.round(r.right) : null, left: r ? Math.round(r.left) : null, vw: innerWidth };
      };
      const check = (how, d) => {
        if (d.scrollLeft > 0) rows.push(`${how}: ${d.who} scrolled ${d.scrollLeft} px sideways`);
        if (d.right !== null && (d.right > d.vw + 0.5 || d.left < -0.5)) rows.push(`${how}: "more" spans ${d.left} to ${d.right} px in a ${d.vw} px window`);
      };
      let reached = false;
      for (let i = 0; i < 120 && !reached; i += 1) { await page.keyboard.press('Tab'); reached = (await page.evaluate(SIDEWAYS)).focused; }
      await page.waitForTimeout(400);
      if (reached) check('after Tab', await page.evaluate(SIDEWAYS)); else rows.push('Tab never reached "more" in 120 presses');
      await page.evaluate(() => { const b = [...document.querySelectorAll('button[aria-expanded]')].find((e) => e.getBoundingClientRect().width > 0 && /more|fewer|less/i.test(e.getAttribute('aria-label') || e.textContent)); b?.focus(); });
      await page.waitForTimeout(400);
      check('after focus()', await page.evaluate(SIDEWAYS));
      await page.evaluate(() => { const b = [...document.querySelectorAll('button[aria-expanded]')].find((e) => e.getBoundingClientRect().width > 0 && /more|fewer|less/i.test(e.getAttribute('aria-label') || e.textContent)); b?.scrollIntoView(); });
      await page.waitForTimeout(400);
      check('after scrollIntoView()', await page.evaluate(SIDEWAYS));
    } finally { await g.close(); }
    expect(rows, measured(rows.join('; ') || 'nothing scrolled sideways, "more" inside the window after Tab, focus() and scrollIntoView()', 'no frame or window scrolled sideways, "more" inside the window')).toEqual([]);
  });

  // ---------------- the measuring copies are not shown text ----------------
  test('[CON] the hidden copies that measure the opened lists are never shown text: each paper title is read once at rest and once opened, the copies are hidden from assistive technology and hold no tab stop', {
    tag: '@guard', annotation: [...finding('w1-sec-a a0d9091: hidden copies of the collapsible lists give the open height while they are closed; the suite\'s text guards and inventory must not count them, and a screen reader must not read the papers twice'), ...plan('CON-11', 'NAV-05')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(180_000);
    const g = await context(browser, info, 'spectrum copies');
    const rows = [];
    try {
      // IDLIFE_SPECTRUM_LEAK_COPIES=1, for proving the guard can fail, never in a normal run: the measuring copies are
      // put back into the page as a visitor and assistive technology would meet them (no aria-hidden, visible).
      if (process.env.IDLIFE_SPECTRUM_LEAK_COPIES) {
        await g.context.addInitScript(() => { setInterval(() => { for (const u of document.querySelectorAll('[data-open-measure]')) { for (let q = u; q && !q.matches('article'); q = q.parentElement) { q.removeAttribute('aria-hidden'); q.style.visibility = 'visible'; } } }, 200); });
        test.info().annotations.push({ type: 'proof', description: 'IDLIFE_SPECTRUM_LEAK_COPIES: the measuring copies made visible and readable on purpose' });
      }
      const page = await g.context.newPage();
      const rest = await openPapers(page);
      // Every element that holds a paper's title, with whether a visitor or assistive technology can meet it.
      const COPIES = (titles) => {
        const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
        const out = [];
        // A screen-reader-only region (a clipped box of 1 px, the summary kept for crawlers and screen readers) is meant
        // for assistive technology and is not a measuring copy: the one shared rule for what is never drawn
        // (lib/hidden.mjs). A copy it also leaves out for display none or visibility hidden yields no row either way
        // (it is unseen, and its tab stops are not counted).
        const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
        // The list a visitor reads: the one holding the first paper title painted on screen. Every other list item that
        // holds a paper's title (outside a screen-reader-only region) is a copy, however it is styled.
        const paintedLi = (li) => { let o = 1; for (let q = li; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return false; o *= +c.opacity; } const r = li.getBoundingClientRect(); return o > 0.05 && r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight; };
        const all = [...document.querySelectorAll('li')].filter((li) => titles.includes(norm(li.textContent)) && !hidden(li));
        const shownList = all.find(paintedLi)?.parentElement ?? null;
        for (const li of all) {
          const t = norm(li.textContent);
          let hiddenCss = false; let ariaHidden = false; let inert = false;
          for (let q = li; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') hiddenCss = true; if (q.getAttribute('aria-hidden') === 'true') ariaHidden = true; if (q.inert) inert = true; }
          const stops = [...li.querySelectorAll('a[href], button, [tabindex]')].filter((e) => !(e.tabIndex < 0) && !inert && !hiddenCss);
          out.push({ title: t, copy: li.parentElement !== shownList, unseen: hiddenCss || ariaHidden || inert, stops: stops.length });
        }
        return out;
      };
      const read = async (state) => {
        const els = await page.evaluate(COPIES, ALL);
        const copies = els.filter((e) => e.copy);
        for (const e of copies) { if (!e.unseen) rows.push(`${state}: a hidden copy of "${short(e.title)}" is not hidden from assistive technology`); if (e.stops) rows.push(`${state}: a hidden copy of "${short(e.title)}" holds ${e.stops} tab stop(s)`); }
        const blocks = (await page.evaluate(VISIBLE_BLOCKS, 'viewport')).visible.map((b) => b.text);
        const times = (t) => blocks.filter((b) => b.includes(t)).length;
        const want = state === 'opened' ? ALL : ALL.slice(0, C.atRest);
        for (const t of ALL) { const n = times(t); const w = want.includes(t) ? 1 : 0; if (n !== w) rows.push(`${state}: "${short(t)}" read ${n} time(s) as shown text, ${w} expected`); }
        return copies.length;
      };
      const atRest = await read('at rest');
      if (rest.more) { await pressAt(page, info, rest.more.x, rest.more.y); await expectPapers(page, ALL.length, 'opened'); }
      const opened = await read('opened');
      test.info().annotations.push({ type: 'measured-copies', description: `${atRest} hidden copies at rest, ${opened} opened` });
    } finally { await g.close(); }
    expect(rows, measured(rows.join('; ') || 'each title read once where it is shown, the copies hidden from assistive technology with no tab stop', 'every paper title read once as shown text where shown, never from a hidden copy')).toEqual([]);
  });
});

// ---- A slow second press where "more" was (round m, 2026-11-17) ----
// An independent checker (check A of the lead's no045 pre-UAT check, new_on_staging_right_on_before B and
// slow_second_press_per_size; its a02-second-press script): the guard above holds a second press for about 0.6 s. After
// that it goes to whatever has slid under the pointer, which is the blank part of a paper's line (its link's box): at
// 1536x730, 1366x641 and 1200x600 a second press 1.5 s after the first opens "The GLP-1-Mitochondria Axis in Metabolic
// Aging" in a new tab, 13 of 13 on staging 3cf61db (0 of 12 on the build before, an empty heading row there); at 1440x900
// and on the phone it opens a paper on both builds. The lead's rule: the place where the control was pressed stays the
// control until the visitor leaves it, and a paper's link is its words (roadmap/w1-sec-a e51c70f; the guard waited for
// it until the UAT build merge/w1-b3 62f9fde held it, and passes there, the lead's run of 2026-11-17).
// The rule changes on touch after the re-checks of the same night (the lead; the Spectrum worker has it): there the place
// also ends 3 s after the press, since a finger has no hover to leave it with and on a wide phone a title's words lie
// under part of the 44 px place (re-check A, item 6 (3): 2 of the place's 25 points at 390x844, 10 of 25 at 430x932).
// So on the phone the second press comes 0.7, 1.5 or 2.2 s after the first, under 2.5 s, and the other side is a guard
// of its own below: from 4 s on, a tap on a title's words inside the old place opens that paper. The mouse side is
// unchanged: 0.7, 1.5 and 3 s at six laptop windows. Also coming on touch: the whole row of a text link becomes the link
// again, so nothing here taps the blank part of a line on a phone and expects nothing to happen.
test.describe('Spectrum "more": a slow second press (roadmap/w1-sec-a)', () => {
  test('[NAV] a second press where "more" was, opening and closing, opens no page and keeps the address: 0.7, 1.5 or 3 s after the first at six laptop windows, 0.7, 1.5 or 2.2 s on two phones', {
    tag: '@guard',
    annotation: [
      ...finding('check A of 2026-11-17 (the lead\'s no045 pre-UAT check, new_on_staging_right_on_before B, its a02-second-press script): a second press 1.5 s after "more", at the same place, opened the third paper in a new tab at 1536x730, 1366x641 and 1200x600 on staging 3cf61db (13 of 13; the build before 0 of 12), and a paper at 1440x900 and on the phone on both builds'),
      ...plan('CON-11', 'NAV-05'),
    ],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(900_000);
    const sizes = phone(info) ? ['390x844', '375x667'] : ['1440x900', '1280x720', '1536x730', '1366x641', '1200x600', '1920x1080'];
    // On touch the place ends 3 s after the press, so the phone's second press stays under 2.5 s (see above).
    const gaps = phone(info) ? [700, 1500, 2200] : [700, 1500, 3000];
    const rows = []; let n = 0;
    for (const size of sizes) {
      const g = await context(browser, info, `spectrum slow second press ${size}`, size);
      try {
        let pages = 0; g.context.on('page', () => { pages += 1; });
        const page = await g.context.newPage();
        for (const dir of ['opening', 'closing']) {
          for (const after of gaps) {
            const rest = await openPapers(page);
            if (!rest.more) { rows.push(`${size}: no "more" control`); break; }
            let at = { x: rest.more.x, y: rest.more.y };
            if (dir === 'closing') {
              await pressAt(page, info, at.x, at.y);
              const open = await expectPapers(page, ALL.length, `${size}: the six papers before closing`);
              if (!open.more) { rows.push(`${size}: no control to close the list`); break; }
              at = { x: open.more.x, y: open.more.y };
            }
            pages = 0;
            await pressAt(page, info, at.x, at.y);
            await page.waitForTimeout(after);
            await pressAt(page, info, at.x, at.y);
            await page.waitForTimeout(1500);
            const path = await page.evaluate(() => location.pathname);
            n += 1;
            const bad = [];
            if (pages) bad.push(`${pages} new page${pages > 1 ? 's' : ''} opened`);
            if (path !== '/spectrum') bad.push(`the address became ${path}`);
            if (bad.length) rows.push(`${size}, ${dir}, the second press ${after} ms after the first: ${bad.join(', ')}`);
          }
        }
        if (await page.evaluate(() => document.body.innerText.includes('WebGL loading error'))) rows.push(`${size}: the site\'s WebGL loading error on the screen (this run does not count)`);
      } finally { await g.close(); }
    }
    expect(rows, measured(rows.length ? `${rows.length} of ${n} second presses went past the control: ${rows.join('; ')}` : `${n} second presses at the place of the control, no page opened, the address kept`, 'no new page and no navigation after a second press at the same place, at any of the delays, opening and closing')).toEqual([]);
  });

  test('[NAV] phone: 4 or 6 s after "more" was tapped, a tap on a paper title\'s words inside the place where "more" was opens that paper', {
    tag: '@guard',
    annotation: [
      ...finding('re-check A of 2026-11-17 (the lead\'s no047, item 6 (3)): on a phone, straight after "more", a tap on the part of a paper\'s title that lies inside the 44 px place where "more" was closes the list instead of opening the paper (390x844: 2 of the place\'s 25 points, 430x932: 10 of 25); on the UAT build the place holds until a touch lands elsewhere'),
      ...plan('CON-11', 'NAV-05'),
    ],
  }, async ({ browser }, info) => {
    only(info, ['phone']);
    test.setTimeout(600_000);
    const rows = []; const seen = [];
    for (const size of ['390x844', '430x932']) {
      for (const after of [4000, 6000]) {
        const g = await context(browser, info, `spectrum words in the old place ${size} ${after}`, size);
        try {
          const opened = []; g.context.on('page', (p) => opened.push(p));
          const page = await g.context.newPage();
          const rest = await openPapers(page);
          if (!rest.more) { rows.push(`${size}: no "more" control`); continue; }
          const place = await page.evaluate(PLACE_AT, [rest.more.x, rest.more.y]);
          if (!place) { rows.push(`${size}: no button at the centre of "more"`); continue; }
          await page.touchscreen.tap(rest.more.x, rest.more.y);
          await page.waitForTimeout(after);
          const w = await page.evaluate(WORDS_IN, { pl: place, titles: ALL });
          if (!w) { rows.push(`${size}, ${after} ms after "more": no paper title's words inside the place where "more" was, so nothing to tap (this guard cannot read here)`); continue; }
          const before = opened.length;
          await page.touchscreen.tap(w.x, w.y);
          // The paper opens in a new tab or in this one; every page of another site is answered locally.
          let got = null;
          for (let i = 0; i < 30 && !got; i += 1) {
            await page.waitForTimeout(100);
            got = [...opened.slice(before).map((p) => p.url()), page.url()].find((u) => u === w.href) ?? null;
          }
          if (got) { seen.push(`${size} ${after} ms: "${short(w.title)}" opened (tapped ${Math.round(w.area)} px² of its words inside the place)`); continue; }
          const s = await spectrumState(page);
          const went = opened.slice(before).map((p) => p.url());
          rows.push(`${size}, ${after} ms after "more": a tap on the words of "${short(w.title)}" at ${Math.round(w.x)},${Math.round(w.y)}, inside the place, opened ${went.length ? went.join(', ') : 'nothing'}; the list is ${s.more?.expanded === 'true' ? 'open' : 'closed'} (${s.papers.length} papers)`);
          if (await page.evaluate(() => document.body.innerText.includes('WebGL loading error'))) rows.push(`${size}: the site's WebGL loading error on the screen (this run does not count)`);
        } finally { await g.close(); }
      }
    }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'from 4 s after the press, a tap on a title\'s words inside the old place opens that paper')).toEqual([]);
  });
});

/** The place a tap on the control at (x, y) makes on touch: the control's box, widened to 44 px around its centre (the 44 px place of re-check A). */
const PLACE_AT = ([x, y]) => {
  const b = document.elementFromPoint(x, y)?.closest('button');
  if (!b) return null;
  const r = b.getBoundingClientRect(); const cx = r.left + r.width / 2; const cy = r.top + r.height / 2;
  return { left: Math.min(r.left, cx - 22), right: Math.max(r.right, cx + 22), top: Math.min(r.top, cy - 22), bottom: Math.max(r.bottom, cy + 22) };
};
/** The largest piece of a paper title's words (its text lines) inside the place that the browser's hit test finds there. */
const WORDS_IN = ({ pl, titles }) => {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const root = document.getElementById('spectrum_page') ?? document.body;
  let best = null;
  for (const a of root.querySelectorAll('li a[href]')) {
    if (!titles.includes(norm(a.closest('li')?.textContent))) continue;
    const rg = document.createRange(); rg.selectNodeContents(a);
    for (const r of rg.getClientRects()) {
      const l = Math.max(r.left, pl.left); const t = Math.max(r.top, pl.top); const rr = Math.min(r.right, pl.right); const b = Math.min(r.bottom, pl.bottom);
      if (rr - l < 2 || b - t < 2) continue;
      const x = (l + rr) / 2; const y = (t + b) / 2; const hit = document.elementFromPoint(x, y);
      if (!hit || !a.contains(hit)) continue;
      if (!best || (rr - l) * (b - t) > best.area) best = { x, y, area: (rr - l) * (b - t), href: a.href, title: norm(a.closest('li').textContent) };
    }
  }
  return best;
};
