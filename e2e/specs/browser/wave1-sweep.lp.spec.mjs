// Every control can be pressed once without breaking the page (round i; the lead, 2026-11-16: "this is the second time
// a single press broke a page"; the owner found the play-button crash within minutes, no test had pressed play).
// On every page and section, laptop and phone: every visible interactive control is pressed once (buttons, links that
// stay on the page, tabs, arrows, toggles, pointer-cursor controls; text fields get typed into, never submitted by
// Enter), and after each press the page must be out of the error boundary, with no uncaught page error (an error a
// boundary caught is the page working: lib/crash.mjs), and with no console error that the original does not also
// produce under the sweep (specs/browser/sweep-reference.json, made by running this file on the original with
// IDLIFE_SWEEP_REFERENCE=<dir>, then scripts/sweep-reference.mjs; console lines the suite causes by blocking writes do
// not count). What is let through: media GETs (the context reads real audio, so a player is pressed in the state a
// visitor has); what is not: every write. The newsletter is answered by the suite's mocks and the Influence Network
// form's write by a local 200; nothing reaches a real endpoint, and the production site is never loaded (a press that
// would open it is stopped). Links that leave the page, open another site or a new window are not pressed (counted as
// skipped); the controls of a menu or popup that a return to the page closes are pressed only as far as they stay
// open. The test prints, per page, how many controls it pressed and which it could not reach. At most 120 per page.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { mockNewsletter } from '../../lib/newsletter.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { BOUNDARY_TEXT, crash } from '../../lib/crash.mjs';
import { SITE, TESTS_DIR } from '../../lib/site.mjs';

const ROUTES = ['/', '/portfolio', '/insights', '/spectrum', '/presence', '/digitaltwin', '/connect', '/news', '/news/immortal-dragons-news-and-updates', '/podcast', '/podcast?c=lt', '/podcast/56', '/spectrum/influence-network', '/spectrum/disease-management'];
const MAX_PRESSES = 120;
// The site's "SOMETHING WENT WRONG" and Next's "Application error", the same text the crash fixture watches for.
const BOUNDARY = BOUNDARY_TEXT;
const REF_FILE = join(TESTS_DIR, 'specs', 'browser', 'sweep-reference.json');
const REF_OUT = process.env.IDLIFE_SWEEP_REFERENCE;
const REF = existsSync(REF_FILE) ? JSON.parse(readFileSync(REF_FILE, 'utf8')) : { console: {} };

// Console lines that are not the page's code failing, so they never count as a new error:
// - what the suite causes: the safety fixture aborts every write and blocked host with "blockedbyclient" (Chrome logs
//   "Failed to load resource: net::ERR_BLOCKED_BY_CLIENT"), and which pages write differs between builds;
// - a load cut short or refused: the sweep leaves pages mid-load (a press navigates, the return reloads the route), so
//   fetches, textures and images in flight fail ("Failed to fetch", "Couldn't load texture blob:", net::ERR_ABORTED),
//   on the original as on a build, and differently in each run (4540 wrote one of these on /news in one run, another in
//   the next, never the same). A missing file is the asset tests' business (specs/http), not a press's.
// Errors of the page's code (an exception logged by a handler, a disposed player started) still count.
const HARNESS = /net::ERR_BLOCKED_BY_CLIENT/;
const LOADING = /^Failed to load resource\b|Failed to fetch|net::ERR_|Couldn't load texture|NetworkError|Load failed|AbortError|The user aborted a request|Refused to execute script/i;
const PRODUCTION = /^https?:\/\/(www\.)?id\.life(\/|\?|#|$)/;
/**
 * A console message as compared across builds: its first line only (a stack names minified functions that differ
 * between builds), with addresses, numbers and quoted values blanked.
 */
export const normalise = (m) => m.split('\n')[0].replace(/https?:\/\/\S+/g, '<url>').replace(/\b\d+(\.\d+)?\b/g, '<n>').replace(/(["'`]).*?\1/g, '<s>').replace(/\s+/g, ' ').trim().slice(0, 160);

/** In the page: mark every visible control not inside another control, return its description. */
const MARK = () => {
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || hidden(e)) return false; for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05 || c.pointerEvents === 'none') return false; } return true; };
  const isControl = (e) => e.matches('button, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="menuitem"], a[href], input, select, textarea, summary') || getComputedStyle(e).cursor === 'pointer';
  for (const e of document.querySelectorAll('[data-sweep]')) e.removeAttribute('data-sweep');
  const out = [];
  for (const e of document.querySelectorAll('body *')) {
    if (!isControl(e) || !vis(e)) continue;
    if (e.parentElement && e.parentElement.closest('button, [role="button"], a[href], summary') ) continue;
    if (getComputedStyle(e).cursor === 'pointer' && e.parentElement && getComputedStyle(e.parentElement).cursor === 'pointer' && !e.matches('button, a[href], input, select, textarea')) continue;
    const r = e.getBoundingClientRect();
    const name = (e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent || e.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 32);
    let leaves = false;
    if (e.matches('a[href]')) {
      const u = new URL(e.href, location.href);
      leaves = u.origin !== location.origin || e.target === '_blank' || ((u.pathname !== location.pathname || u.search !== location.search) && !u.hash);
    }
    const id = String(out.length); e.setAttribute('data-sweep', id);
    out.push({ id, tag: e.tagName.toLowerCase(), type: e.getAttribute('type') || '', name, leaves, y: Math.round(r.top + scrollY), key: `${e.tagName.toLowerCase()}|${name}|${Math.round(r.left)}|${Math.round(r.top + scrollY)}` });
  }
  return out;
};

for (const route of ROUTES) {
  test(`[ENG] every control on ${route} can be pressed once without breaking the page`, {
    tag: '@guard',
    annotation: [...finding('round i: the owner pressed play on the UAT of 2026-11-16 and the page went to the error screen; no test had pressed play'), ...plan('ENG-02', 'ENG-08')],
  }, async ({ browser }, info) => {
    test.setTimeout(420_000);
    const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, `sweep ${route}`, {}, { media: 'real' });
    const failures = []; const pageErrors = []; const consoleErrors = []; const pressed = []; const unreachable = []; const skipped = [];
    // The control being pressed: an error is usually written while its click is still being dispatched, before the
    // press is counted, so it is charged to this, not to the last control counted.
    let pressing = 'load';
    // Page errors no boundary caught (lib/crash.mjs: a model failure a boundary catches inside a 3D canvas reaches the
    // page's error event too, and is the page working, not a crash).
    const uncaught = () => { const pool = [...crash.caught]; return pageErrors.filter((e) => { const i = pool.indexOf(e.message); if (i < 0) return true; pool.splice(i, 1); return false; }); };
    try {
      const page = await g.context.newPage();
      await mockNewsletter(page, 'success');
      // The Influence Network form's write, answered locally: the sweep may press its submit, nothing leaves.
      await page.route(/\/character-relation(\/|$|\?)/, (r) => (r.request().method() === 'GET' ? r.fallback() : r.fulfill({ status: 200, contentType: 'application/json', body: '{"code":200,"message":"success","data":null}' })));
      // The production site is never loaded: a press that would open it is stopped (the page then returns to the route).
      await page.route(PRODUCTION, (r) => (r.request().isNavigationRequest() ? r.abort('blockedbyclient') : r.fallback()));
      await page.addInitScript(() => { window.open = () => null; });
      // With the presses just before it, so a worker can repeat the sequence (a crash may need the state they leave).
      page.on('pageerror', (e) => pageErrors.push({ after: pressing, trail: pressed.slice(-4).join(' > '), message: e.message.split('\n')[0].slice(0, 200) }));
      page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push({ after: pressing, text: normalise(m.text()) }); });
      await arriveAt(page, route);
      /** Press one control (type into a field, choose in a select); false when it could not be reached in time. */
      const press = async (next, timeout) => {
        const el = page.locator(`[data-sweep="${next.id}"]`);
        const label = `${next.tag}${next.name ? ` "${next.name}"` : ''}`;
        pressing = label;
        const ok = await (async () => {
          try {
            if (/^(input|textarea)$/.test(next.tag) && !/^(submit|button|checkbox|radio|reset)$/.test(next.type)) { await el.fill('sweep', { timeout }); return true; }
            if (next.tag === 'select') { await el.selectOption({ index: 1 }, { timeout }); return true; }
            await el.click({ timeout });
            return true;
          } catch { return false; }
        })();
        if (!ok) return false;
        pressed.push(label);
        await page.waitForTimeout(800);
        if (await page.evaluate((src) => new RegExp(src, 'i').test(document.body.innerText), BOUNDARY.source).catch(() => true)) failures.push(`error screen after ${label} (pressed before it: ${pressed.slice(-5, -1).join(' > ') || 'nothing'})`);
        // Back to the page as it was: close what opened, return if a press navigated.
        await page.keyboard.press('Escape').catch(() => {});
        const here = await page.evaluate(() => location.pathname + location.search).catch(() => '');
        if (here !== route) { await arriveAt(page, route); }
        return true;
      };
      const done = new Set(); const missed = [];
      for (let round = 0; round < MAX_PRESSES; round += 1) {
        const controls = await page.evaluate(MARK);
        const next = controls.find((c) => !done.has(c.key));
        if (!next) break;
        done.add(next.key);
        if (next.leaves) { skipped.push(next.name || next.tag); continue; }
        if (!(await press(next, 3000))) { missed.push(next); continue; }
        if (failures.length || uncaught().length) break;
      }
      // A second try for a named button that could not be pressed in 3 s (covered for a moment by an intro, a pop-up, a
      // transition): 8 s, once, after everything else, at most 6 (the deck keeps many pointer divs of other sections in
      // the DOM that no click reaches, and retrying them all doubled the run). On 2026-11-17 the phone home's
      // "Play music" was missed this way once.
      const named = (m) => `${m.tag}${m.name ? ` "${m.name}"` : ''}`;
      let retried = 0;
      for (const m of missed) {
        if (m.tag !== 'button' || !m.name || retried >= 6 || failures.length || uncaught().length) { unreachable.push(named(m)); continue; }
        retried += 1;
        const again = (await page.evaluate(MARK)).find((c) => c.key === m.key);
        if (!again || !(await press(again, 8000))) unreachable.push(named(m));
      }
    } finally { await g.close(); }
    for (const e of uncaught()) failures.push(`page error after ${e.after} (pressed before it: ${e.trail || 'nothing'}): ${e.message.slice(0, 140)}`);
    const device = info.project.name;
    if (REF_OUT) {
      mkdirSync(REF_OUT, { recursive: true });
      writeFileSync(join(REF_OUT, `${device}__${encodeURIComponent(route)}.json`), JSON.stringify({ site: SITE, device, route, pressed: pressed.length, console: [...new Set(consoleErrors.map((c) => c.text))] }));
      return;
    }
    // Known: what the original writes anywhere under the sweep, not only on this page and device. A press can take the
    // page into the experience and back, so one page's console holds another's errors (on 4540 the 3D loader's
    // "Couldn't load texture blob" came on /news in one run and on /podcast/56 in another).
    // Also what the original wrote in a later run of this file, kept in the reference's extra with where it was seen.
    const known = new Set([...Object.values(REF.console ?? {}).flatMap((d) => Object.values(d).flat()), ...(REF.extra ?? []).map((x) => x.text)]);
    const fresh = consoleErrors.filter((c) => !known.has(c.text) && !HARNESS.test(c.text) && !LOADING.test(c.text));
    console.log(`${route} (${device}): pressed ${pressed.length}, skipped ${skipped.length} (leave the page), could not reach ${unreachable.length}${unreachable.length ? `: ${[...new Set(unreachable)].slice(0, 12).join(', ')}` : ''}; console errors not on the original: ${fresh.length}`);
    for (const c of fresh.slice(0, 8)) console.log(`  console after ${c.after}: ${c.text}`);
    const problems = [...failures, ...[...new Map(fresh.map((c) => [c.text, `console error after ${c.after}: ${c.text}`])).values()]];
    expect(problems, measured(`${pressed.length} controls pressed, ${skipped.length} skipped (they leave the page), ${unreachable.length} not reachable; ${problems.length ? problems.slice(0, 4).join('; ') : 'no error screen, page error or new console error'}`, 'no error screen, no uncaught page error, no console error the original does not produce')).toEqual([]);
  });
}
