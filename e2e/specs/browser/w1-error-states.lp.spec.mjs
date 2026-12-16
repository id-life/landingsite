// The error states as drawn (the lead, 2026-11-20, under the owner's rule of no text he never showed; the served and
// source rows are specs/http/error-copy.spec.mjs and specs/static/error-copy.spec.mjs). Each failure is made in the
// browser, never on the server:
// - a section's data: the Insights rows' requests to the content API are aborted; the failed part draws "Reload" only,
//   and a press on it, once the requests pass again, brings the row back (a7cbd18);
// - the podcast list (/podcast) is a server component that fetches on the server, so no browser can make it fail; its
//   failure branch is held in the source (specs/static/error-copy.spec.mjs: "Reload" only, a7cbd18);
// - a route error, a section error and the global error: the build's own test hook, ?force-error=route|section|global
//   in the address (the content lane's ForcedError, compiled only into non-production builds; route works on / and
//   /news, section on / only, global on first loads only; a client navigation goes through the router). The route
//   error draws the site's header and "Reload" only (183715f), the section error "Reload" only, the global error the
//   framework's sentence only;
// - a listed chunk that fails to download on a first load (its request blocked, not rewritten): the route error 5 of 5
//   on both versions (src/lib/server-chunk-retry.ts).
// His site draws its own states (a route error without the header, a dead page on /), so these are build-only rows.
// Nowhere is one of the six retired error words drawn.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { crash } from '../../lib/crash.mjs';
import { SITE } from '../../lib/site.mjs';

const WAITING = { type: 'waited', description: 'merge/w1-b4 633ddb2, 183715f and a7cbd18 (in the source from b007da4), until a build holds them' };
const WHY = finding('the lead, 2026-11-20: a failed section, section data or podcast list draws "Reload" only; a failed route the header and "Reload"; the global error the framework\'s sentence; a press on Reload retries; none of the six retired words is drawn');
const RETIRED = ['PAGE NOT FOUND', 'Something went wrong', 'Try again 重试', '页面加载出错', '加载失败', '节目列表暂时无法加载'];
const FRAMEWORK = 'Application error: a client-side exception has occurred (see the browser console for more information).';
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);
const API = /^https:\/\/id-platform\.id\.life\//;

/** In the page: the words drawn (text nodes shown at opacity above 0.05 in a box over 1x1 px), outside the site's
 *  header (`header`, #nav, #mobile-nav) unless `withHeader`; and each failed part (role=alert) with its own words. */
const DRAWN = (withHeader) => {
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const shown = (el) => { const r = el.getBoundingClientRect(); if (r.width <= 1 || r.height <= 1 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth || hidden(el)) return false; /* in the window: a skip link waits above it */ for (let q = el; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity <= 0.05) return false; } return true; };
  const words = (root) => { const out = []; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.textContent.replace(/\s+/g, ' ').trim(); const el = n.parentElement; if (!t || !el || !shown(el)) continue; if (!withHeader && el.closest('header, #nav, #mobile-nav')) continue; out.push(t); } return out.join(' '); };
  return { all: document.body ? words(document.body) : '', header: Boolean(document.querySelector('header, #nav, #mobile-nav')), failed: [...document.querySelectorAll('[role="alert"]')].filter(shown).map((a) => words(a)) };
};
const retiredIn = (text) => RETIRED.filter((s) => text.toLowerCase().includes(s.toLowerCase()));
/** Press the drawn Reload (a button or link whose words are Reload, any case). */
async function pressReload(page, info) {
  const b = page.getByRole('button', { name: /^\s*reload\s*$/i }).or(page.getByRole('link', { name: /^\s*reload\s*$/i })).filter({ visible: true }).first();
  if (!(await b.count())) return false;
  if (info.project.name === 'phone') await b.tap(); else await b.click();
  return true;
}
/** The crash record (lib/crash.mjs) while a chunk is forced to throw: the error screen and the page errors it makes are
 *  the state under test, not a crash, so what was recorded from `mark()` on is dropped once that state is read; anything
 *  after it (the retry) is judged as usual. */
const mark = () => ({ e: crash.errors.length, b: crash.boundary.length });
const forget = (m) => { crash.errors.length = Math.min(crash.errors.length, m.e); crash.boundary.length = Math.min(crash.boundary.length, m.b); };
test.describe('error states as drawn', () => {
  test('[CON] the Insights rows\' data, its requests aborted: "Reload" only in each failed part, a press on each brings the data back', {
    tag: ['@guard'], annotation: [WAITING, ...WHY, ...plan('CON-01', 'ENG-08')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(240_000);
    const rows = []; const seen = [];
    for (const [route, what, re] of [['/insights', 'the Insights rows\' data', /\/(insights\/with-geo|podcast\/list|longevity-weekly\/list)/]]) {
      const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, `failed data ${route}`, {}, { noCache: true });
      try {
        await g.context.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', String(Date.now())); } catch {} });
        const block = { on: true, n: 0 };
        await g.context.route((u) => API.test(u.href) && re.test(u.pathname), (r) => { if (!block.on) return r.fallback(); block.n += 1; return r.abort('failed'); });
        const page = await g.context.newPage();
        await page.goto(`${SITE}${route}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        // The data layer retries before it gives up: wait for a failed part.
        let d = null;
        for (const t0 = Date.now(); Date.now() - t0 < 30_000;) { d = await page.evaluate(DRAWN, false); if (d.failed.length) break; await page.waitForTimeout(500); }
        const where = `${route} (${what}, ${block.n} requests aborted)`;
        if (!block.n) { rows.push(`${where}: no request to the content API was made to abort (harness)`); continue; }
        if (!d.failed.length) { rows.push(`${where}: no failed part (role=alert) drawn in 30 s; drawn: "${d.all.slice(0, 120)}"`); continue; }
        const extra = d.failed.filter((t) => !/^\s*reload\s*$/i.test(t));
        if (extra.length) rows.push(`${where}: a failed part draws "${extra[0].slice(0, 80)}", not "Reload" only`);
        const bad = retiredIn((await page.evaluate(DRAWN, true)).all);
        if (bad.length) rows.push(`${where}: draws ${bad.map((s) => `"${s}"`).join(', ')}`);
        // The retry: the requests pass again, a press on Reload, and every failed part goes.
        block.on = false;
        // Each failed part has its own Reload: every one is pressed (the Insights screen fails its rows one by one).
        let presses = 0; let after = d;
        for (const t0 = Date.now(); Date.now() - t0 < 30_000 && after.failed.length;) {
          if (await pressReload(page, info)) presses += 1;
          await page.waitForTimeout(1500); after = await page.evaluate(DRAWN, false);
        }
        if (!presses) { rows.push(`${where}: no Reload control to press`); continue; }
        if (after.failed.length) rows.push(`${where}: still ${after.failed.length} failed part(s) after ${presses} presses on Reload in 30 s with the requests passing`);
        seen.push(`${where}: ${d.failed.length} failed part(s), each "${d.failed[0]}"; ${presses} presses on Reload, then ${after.failed.length}`);
      } finally { await g.close(); }
    }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'each failed part draws "Reload" only, none of the retired words, and a press on it brings the data back')).toEqual([]);
  });

  // Rewritten 2026-11-20 with the content lane's forcing (roadmap/w1-answers-content 39170f2, evidence in
  // the recorded comparison). The chunk rewriting it replaces also broke a module several chunks
  // carry (next/dynamic), so whichever copy ran first decided the state: that was the "global error" seen on 29d2e6b.
  test('[CON] forced by ?force-error: a route error (on / and /news, on a first load and by a router navigation) draws the site\'s header and "Reload" only and a press asks the server again; a section error "Reload" only; the global error the framework\'s sentence only', {
    tag: ['@target'], annotation: [{ type: 'waited', description: 'the content lane\'s ?force-error hook (39170f2), until a build holds it' }, ...WHY, ...plan('CON-01', 'ENG-08')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(300_000);
    const rows = []; const seen = [];
    const open = async (name) => {
      const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, name, {}, { noCache: true });
      await g.context.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', String(Date.now())); } catch {} });
      const page = await g.context.newPage();
      page.on('pageerror', () => {}); // the forced error is the point
      return { g, page };
    };
    const routeError = async (page, where, path) => {
      const d = await page.evaluate(DRAWN, false); const full = (await page.evaluate(DRAWN, true)).all;
      const bad = retiredIn(full);
      if (bad.length) rows.push(`${where}: draws ${bad.map((x) => `"${x}"`).join(', ')}`);
      if (!d.header) rows.push(`${where}: no site header`);
      if (!/^\s*reload\s*$/i.test(d.all)) { rows.push(`${where}: draws "${d.all.slice(0, 140)}" under the header, not "Reload" only`); return; }
      // The retry: a press on Reload asks the server for the page again (app/error.tsx: router.refresh() then reset()).
      // The address still carries the forcing, so the page comes back to the error; the bar is the request.
      const asked = []; const onReq = (r) => { if (new URL(r.url()).pathname === path) asked.push(r.url()); };
      page.on('request', onReq);
      const pressed = await pressReload(page, info);
      await expect.poll(() => asked.length, { timeout: 5000 }).toBeGreaterThan(0).catch(() => {});
      page.off('request', onReq);
      if (!pressed) rows.push(`${where}: no Reload control to press`);
      else if (!asked.length) rows.push(`${where}: a press on Reload asked the server for nothing in 5 s`);
      seen.push(`${where}: header, "Reload"; a press: ${asked.length} request(s) for ${path}`);
    };
    // The route error, on a first load of / and of /news.
    for (const path of ['/', '/news']) {
      const { g, page } = await open(`route ${path}`);
      try {
        const m = mark();
        await page.goto(`${SITE}${path}?force-error=route`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        await page.waitForTimeout(4000);
        await routeError(page, `route error, first load of ${path}`, path);
        forget(m);
      } finally { await g.close(); }
    }
    // The route error by a client navigation through the router.
    {
      const { g, page } = await open('route by navigation');
      try {
        await page.goto(`${SITE}/podcast`, { waitUntil: 'load', timeout: 60_000 });
        await page.waitForTimeout(2000);
        const m = mark();
        const pushed = await page.evaluate(() => { const r = window.next?.router; if (!r?.push) return false; r.push('/news?force-error=route'); return true; });
        await page.waitForTimeout(4000);
        if (!pushed) rows.push('route error by a router navigation: no window.next.router in the page (harness)');
        else await routeError(page, 'route error, router navigation /podcast -> /news', '/news');
        forget(m);
      } finally { await g.close(); }
    }
    // The section error on /: the failed part draws "Reload" only, the experience's header kept.
    {
      const { g, page } = await open('section /');
      try {
        const m = mark();
        await page.goto(`${SITE}/?force-error=section`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        let d = null;
        for (const t0 = Date.now(); Date.now() - t0 < 20_000;) { d = await page.evaluate(DRAWN, false); if (/reload/i.test(d.all)) break; await page.waitForTimeout(500); }
        const full = (await page.evaluate(DRAWN, true)).all;
        const bad = retiredIn(full);
        if (bad.length) rows.push(`section error on /: draws ${bad.map((x) => `"${x}"`).join(', ')}`);
        if (!/^\s*reload\s*$/i.test(d.all)) rows.push(`section error on /: draws "${d.all.slice(0, 140)}" outside the header, not "Reload" only`);
        seen.push(`section error on /: header ${d.header}, "${d.all.slice(0, 40)}"`);
        forget(m);
      } finally { await g.close(); }
    }
    // The global error, on a first load (the root layout never remounts on a navigation).
    {
      const { g, page } = await open('global /');
      try {
        const m = mark();
        await page.goto(`${SITE}/?force-error=global`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        await page.waitForTimeout(4000);
        const full = (await page.evaluate(DRAWN, true)).all;
        if (full !== FRAMEWORK) rows.push(`global error: draws "${full.slice(0, 140)}", not the framework's sentence only`);
        seen.push(`global error: "${full.slice(0, 60)}"`);
        await page.close(); forget(m);
      } finally { await g.close(); }
    }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'the route error: the header and "Reload", a press asks the server again; the section error: "Reload" only; the global error: the framework\'s sentence; none of the retired words')).toEqual([]);
  });

  // A listed chunk whose download fails on a first load (src/lib/server-chunk-retry.ts): its request is blocked (not
  // rewritten), five first loads on each version, and every one reaches the route error (the header and "Reload"),
  // never a dead page.
  test('[CON] a listed /news chunk that fails to download on a first load: the route error (the site\'s header and "Reload") 5 of 5', {
    tag: ['@target'], annotation: [{ type: 'waited', description: 'the content lane\'s server-chunk-retry (src/lib/server-chunk-retry.ts), until a build holds it' }, ...WHY, ...plan('CON-01', 'ENG-08')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(300_000);
    const runs = [];
    for (let i = 0; i < 5; i += 1) {
      const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, `blocked chunk ${i}`, {}, { noCache: true });
      try {
        await g.context.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', String(Date.now())); } catch {} });
        let blocked = 0;
        await g.context.route(/\/_next\/static\/chunks\/app\/news\/page-[^/]+\.js/, (r) => { blocked += 1; return r.abort('failed'); });
        const page = await g.context.newPage();
        page.on('pageerror', () => {});
        const m = mark();
        await page.goto(`${SITE}/news`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        let d = null;
        for (const t0 = Date.now(); Date.now() - t0 < 15_000;) { d = await page.evaluate(DRAWN, false); if (/^\s*reload\s*$/i.test(d.all)) break; await page.waitForTimeout(500); }
        forget(m);
        runs.push({ blocked, ok: blocked > 0 && d.header && /^\s*reload\s*$/i.test(d.all), drawn: d.all.slice(0, 60), header: d.header });
      } finally { await g.close(); }
    }
    const good = runs.filter((r) => r.ok).length;
    expect(good, measured(`${good} of 5 first loads reached the route error (${runs.map((r) => (r.ok ? 'error page' : r.blocked ? `header ${r.header}, "${r.drawn}"` : 'no chunk matched (harness)')).join('; ')})`, '5 of 5: the header and "Reload"')).toBe(5);
  });
});
