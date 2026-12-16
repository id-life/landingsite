// The page crashed (round i; the lead, 2026-11-16): the one test that pressed play went red on the UAT with a message
// about keyboard toggling, was a target (red allowed), and nobody read a crash in it, while the page sat on the error
// screen. So every browser test fails when, during it, a page threw an uncaught error or ended on the error boundary
// (the site's "SOMETHING WENT WRONG", or Next's "Application error: a client-side exception has occurred"), and the
// failure says so first: "THE PAGE CRASHED: ...", in front of the test's own assertion message as well (lib/annotate.mjs
// measured()). A target may be red for its own reason, never for a crash.
// specs/browser/crash-allowlist.json lists page errors the original (4540) throws at the same step, with their text.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_HOST } from './site.mjs';

const ALLOW_FILE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'specs', 'browser', 'crash-allowlist.json');
const ALLOW = existsSync(ALLOW_FILE) ? JSON.parse(readFileSync(ALLOW_FILE, 'utf8')).entries : [];
export const BOUNDARY_TEXT = /something went wrong|application error: a client-side exception has occurred/i;

/** What crashed during the current test (one test at a time per worker); caught: errors a boundary caught (not crashes). */
export const crash = { errors: [], boundary: [], caught: [] };
export function resetCrash() { crash.errors = []; crash.boundary = []; crash.caught = []; }
export const allowedError = (message) => ALLOW.some((a) => new RegExp(a.match).test(message));

const firstLine = (m) => String(m ?? '').split('\n')[0].slice(0, 200);
const urlOf = (page) => { try { return page.url(); } catch { return '?'; } };
/** An uncaught page error, unless the original throws it too (crash-allowlist.json). */
/** Whether an address is on the site under test: the crash guards judge only its own pages (the lead, 2026-11-18). */
export const ownPage = (url) => { try { return new URL(url).host === SITE_HOST; } catch { return false; } };
export function notePageError(page, error) {
  if (!ownPage(urlOf(page))) return;
  const message = firstLine(error?.message ?? error);
  if (allowedError(message)) return;
  crash.errors.push({ message, url: urlOf(page) });
}

/** The page signalled that it shows the error boundary (CRASH_WATCH below). */
export function noteBoundary(href) { if (href && ownPage(href) && !crash.boundary.includes(href)) crash.boundary.push(href); }

/** The page signalled that an error boundary caught this error (CAUGHT_WATCH below). */
export function noteCaught(message) { crash.caught.push(firstLine(message)); }

/**
 * The page errors that were not caught: each error a boundary caught (crash.caught) takes out one page error with the
 * same message, since a caught error inside a 3D canvas reaches the page's error event as well (CAUGHT_WATCH).
 */
export function uncaughtErrors() {
  const pool = [...crash.caught];
  return crash.errors.filter((e) => { const i = pool.indexOf(e.message); if (i < 0) return true; pool.splice(i, 1); return false; });
}

/**
 * In the page (an init script, before any page script): tell a caught error from an uncaught one. @react-three/fiber 9
 * hands the browser's window.reportError to React as the canvas root's onCaughtError (and its onUncaughtError), so an
 * error that a boundary inside a canvas CAUGHT (a model that failed to load, removed by its ModelBoundary while the page
 * goes on) reaches the page's error event exactly like an uncaught one, and Playwright cannot tell them apart. React
 * calls onCaughtError(error, { componentStack, errorBoundary }) and onUncaughtError(error, { componentStack }), so the
 * wrapper reports an error as caught when its second argument names a boundary, then passes it on unchanged (the
 * page's own error listeners see what they saw before). The original's fiber 8 hands reportError to React for
 * recoverable errors only, without a boundary, so nothing changes there. An error screen stays a crash whatever React
 * calls the error: CRASH_WATCH looks at the page, not at the error.
 */
export const CAUGHT_WATCH = () => {
  const native = window.reportError;
  if (typeof native !== 'function') return;
  window.reportError = function reportError(error, info) {
    if (info && typeof info === 'object' && 'errorBoundary' in info) {
      try { window.__idlifeCrashSignal?.({ caught: String(error?.message ?? error) }); } catch { /* the page is going away */ }
    }
    return native.call(window, error);
  };
};

/** One line for the test's output when a boundary caught errors during it (a note, never a failure); null if none. */
export function caughtNote() {
  if (!crash.caught.length) return null;
  const distinct = [...new Set(crash.caught)];
  return `[idlife] caught by an error boundary, the page went on (not a crash): ${distinct.slice(0, 4).map((m) => `"${m}"`).join('; ')}${distinct.length > 4 ? `; and ${distinct.length - 4} more` : ''}`;
}

/**
 * In the page (an init script): watch for the error boundary while the test runs, so the crash is known before the
 * test's own assertion is written (an error caught by a boundary throws no page error). textContent, not innerText:
 * no layout; checked at most once a second, after DOM changes.
 */
export const CRASH_WATCH = (src) => {
  let pending = false;
  const re = new RegExp(src, 'i');
  // textContent first (no layout), then innerText to confirm (it leaves out script contents such as Next's payload).
  const check = () => { pending = false; try { if (re.test(document.body?.textContent ?? '') && re.test(document.body.innerText ?? '')) window.__idlifeCrashSignal?.(location.href); } catch { /* page going away */ } };
  const schedule = () => { if (!pending) { pending = true; setTimeout(check, 1000); } };
  const start = () => { schedule(); new MutationObserver(schedule).observe(document.documentElement, { subtree: true, childList: true, characterData: true }); };
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
};

/** Look at every open page: is any of them on the error boundary? */
export async function checkBoundary(pages) {
  for (const p of pages) {
    if (p.isClosed()) continue;
    const hit = await p.evaluate((src) => new RegExp(src, 'i').test(document.body?.innerText ?? ''), BOUNDARY_TEXT.source).catch(() => false);
    if (hit && !crash.boundary.includes(urlOf(p))) crash.boundary.push(urlOf(p));
  }
}

/** "THE PAGE CRASHED: ..." when something crashed during the test, else null. */
export function crashMessage() {
  const errors = uncaughtErrors();
  if (!errors.length && !crash.boundary.length) return null;
  const parts = [...crash.boundary.map((u) => `the error screen is on ${u}`), ...errors.map((e) => `uncaught page error "${e.message}" on ${e.url}`)];
  return `THE PAGE CRASHED: ${parts.slice(0, 4).join('; ')}${parts.length > 4 ? `; and ${parts.length - 4} more` : ''}`;
}
