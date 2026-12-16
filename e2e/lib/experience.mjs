// Helpers for the client-only WebGL experience (the seven section routes).
// Two trees: desktop (#nav with seven .nav-item links, pinned sections with ids from nav.ts, wheel-driven section
// jumps) and phone (#mobile-nav, START pill, 40 px arrow circles, no document scroll; sections are identified by URL +
// visible heading). Which one a window gets is the site's rule (768 px wide on the original, 600 px on wave 1's first
// builds, the owner's two-versions rule from 2026-11-18), so the suite never decides it by width: tree() reads the
// navigation that is drawn (the site gives the one header the id #nav on the desktop deck, #mobile-nav on the phone).
import { expect } from '@playwright/test';
import { SECTIONS, SITE } from './site.mjs';

export const LOAD_TIMEOUT = 75_000;

/** Navigate to an experience route and wait until the loader is gone and the nav has faded in. */
export async function openExperience(page, path = '/', { timeout = LOAD_TIMEOUT } = {}) {
  await page.goto(`${SITE}${path}`, { waitUntil: 'domcontentloaded' });
  await waitExperienceReady(page, { timeout });
}

export async function waitExperienceReady(page, { timeout = LOAD_TIMEOUT } = {}) {
  await page.waitForFunction(() => {
    if (document.querySelector('[class*="z-[500]"]')) return false; // the global 3D loader overlay
    const nav = document.querySelector('#nav') || document.querySelector('#mobile-nav');
    if (!nav) return false;
    const op = parseFloat(getComputedStyle(nav).opacity);
    return op > 0.95;
  }, null, { timeout, polling: 250 });
}

/** The deck that is drawn: 'desktop', 'phone', or 'none' before the experience has mounted. */
export const tree = (page) => page.evaluate(() => (document.querySelector('#nav') ? 'desktop' : document.querySelector('#mobile-nav') ? 'phone' : 'none'));

/** Desktop tree: the section element whose box contains the viewport centre. */
export const activeSection = (page) => page.evaluate((ids) => {
  const mid = innerHeight / 2;
  for (const id of ids) {
    const el = document.getElementById(id);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.height > 0 && r.top <= mid && r.bottom > mid) return id;
  }
  return null;
}, SECTIONS.map((s) => s.id));

export const state = (page) => page.evaluate(() => ({ y: Math.round(scrollY), path: location.pathname, title: document.title }));

/**
 * Install an in-page scroll recorder, run action, then wait until scrollY has not changed for
 * quietMs. Returns { settleMs (from action to the last scroll change), moved, from, to }.
 * Polls in the page with rAF timestamps, so it measures the page, not the test runner.
 */
export async function measureScroll(page, action, { quietMs = 900, maxMs = 9000 } = {}) {
  await page.evaluate(() => {
    const w = window;
    w.__scrollRec = { t0: 0, last: 0, y0: scrollY, y: scrollY, changes: 0 };
    const tick = (ts) => {
      const r = w.__scrollRec;
      if (!r) return;
      if (scrollY !== r.y) { r.y = scrollY; r.last = performance.now(); r.changes += 1; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.evaluate(() => { window.__scrollRec.t0 = performance.now(); });
  await action();
  await page.waitForFunction(({ quietMs: q, maxMs: m }) => {
    const r = window.__scrollRec;
    const now = performance.now();
    if (now - r.t0 > m) return true;
    const since = r.last ? now - r.last : now - r.t0;
    return since >= q && now - r.t0 >= q;
  }, { quietMs, maxMs }, { polling: 100, timeout: maxMs + 5000 });
  return page.evaluate(() => {
    const r = window.__scrollRec;
    window.__scrollRec = null;
    return { settleMs: r.last ? Math.round(r.last - r.t0) : 0, moved: r.changes > 0, from: Math.round(r.y0), to: Math.round(r.y) };
  });
}

/** One trusted wheel flick at the viewport centre. */
export async function wheelFlick(page, deltaY = 300) {
  const vp = page.viewportSize();
  await page.mouse.move(Math.round(vp.width / 2), Math.round(vp.height / 2));
  await page.mouse.wheel(0, deltaY);
}

/** Wait until the page has stopped scrolling (scrollY stable for quietMs). */
export async function waitScrollIdle(page, { quietMs = 900, maxMs = 9000 } = {}) {
  return measureScroll(page, async () => {}, { quietMs, maxMs });
}

export const navItems = (page) => page.locator('#nav a.nav-item');

/** Desktop: wait until a given section contains the viewport centre. */
export async function expectSectionInView(page, id, timeout = 12_000) {
  await expect.poll(() => activeSection(page), { timeout, message: `section #${id} should contain the viewport centre` }).toBe(id);
}

/** Resolve once the page has made no new request for quietMs (max maxMs). Returns the request count. */
export async function waitNetworkQuiet(safety, { quietMs = 3000, maxMs = 30_000 } = {}) {
  const t0 = Date.now(); let n = safety.all.length; let since = Date.now();
  while (Date.now() - t0 < maxMs) {
    await new Promise((r) => setTimeout(r, 250));
    if (safety.all.length !== n) { n = safety.all.length; since = Date.now(); } else if (Date.now() - since >= quietMs) break;
  }
  return safety.all.length;
}

/** Init script: remember which elements came from the server HTML, and record LCP candidates. */
export const LCP_INIT = () => {
  window.__ssrNodes = new WeakSet();
  const mark = () => { for (const el of document.querySelectorAll('body *')) window.__ssrNodes.add(el); };
  document.addEventListener('DOMContentLoaded', mark, { once: true });
  window.__lcp = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp.push(e); }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch {}
};
export const LCP_READ = () => {
  const e = window.__lcp[window.__lcp.length - 1];
  if (!e) return null;
  const el = e.element;
  return { t: Math.round(e.startTime), size: e.size, url: e.url || '', tag: el?.tagName ?? null, text: (el?.textContent || '').trim().slice(0, 60), ssr: el ? window.__ssrNodes.has(el) : false, connected: el ? el.isConnected : false };
};

// ---- usable page (resilience) ----
/** In-page: true once the client app has mounted (loader overlay or a nav node exists). */
export const APP_MOUNTED = () => Boolean(document.querySelector('[class*="z-[500]"], #nav, #mobile-nav'));
/**
 * In-page: the visitor can use the page: no loader overlay, and either the site's nav is visible
 * (opacity > 0.95) or at least 3 links are really on top (hit-tested) inside the viewport.
 */
export const PAGE_USABLE = () => {
  if (document.querySelector('[class*="z-[500]"]')) return false;
  const nav = document.querySelector('#nav') || document.querySelector('#mobile-nav');
  if (nav && +getComputedStyle(nav).opacity > 0.95) return true;
  const shown = (a) => {
    const r = a.getBoundingClientRect(); if (r.width <= 4 || r.height <= 4 || r.top < 0 || r.top >= innerHeight) return false;
    let q = a; while (q) { const c = getComputedStyle(q); if (+c.opacity < 0.5 || c.visibility === 'hidden') return false; q = q.parentElement; }
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return Boolean(hit && (hit === a || a.contains(hit)));
  };
  return [...document.querySelectorAll('a[href]')].filter(shown).length >= 3;
};
/** In-page: a short description of the state, for measured messages. */
export const USABILITY_STATE = () => ({
  loader: Boolean(document.querySelector('[class*="z-[500]"]')),
  nav: (() => { const n = document.querySelector('#nav') || document.querySelector('#mobile-nav'); return n ? +(+getComputedStyle(n).opacity).toFixed(2) : null; })(),
  errorText: /Sorry WebGL loading error|Application error|Something went wrong/i.test(document.body.innerText),
});
/** Wait (up to timeout) for PAGE_USABLE; returns { usable, state }. A timeout is the measured outcome. */
export async function waitUsable(page, { timeout = 25_000 } = {}) {
  await expect.poll(() => page.evaluate(APP_MOUNTED), { timeout: 30_000, message: 'the client app should mount' }).toBe(true);
  let usable = false;
  try { await expect.poll(() => page.evaluate(PAGE_USABLE), { timeout, intervals: [1000] }).toBe(true); usable = true; } catch { /* measured below */ }
  return { usable, state: await page.evaluate(USABILITY_STATE) };
}

// ---- subscribe popup ----
/**
 * In-page: the subscribe POPUP is open = a `.page-footer #subscribe-form` (Footer.tsx on desktop,
 * MobileFooter.tsx on phones) is fully inside the viewport and nothing above it is transparent. Inline
 * forms (FooterContact on Connect, NewsFooter on /news) are not the popup.
 */
// The popup is the .page-footer that carries the SUBSCRIBE heading (the phone Connect panel reuses the
// .page-footer class but has no such heading).
export const POPUP_OPEN = () => [...document.querySelectorAll('.page-footer')].filter((p) => [...p.querySelectorAll('h2,h3')].some((h) => /^\s*subscribe\s*$/i.test(h.textContent))).flatMap((p) => [...p.querySelectorAll('form')]).some((el) => {
  const r = el.getBoundingClientRect();
  if (r.width < 10 || r.height < 10 || r.top < 0 || r.bottom > innerHeight) return false;
  let p = el; while (p) { const c = getComputedStyle(p); if (+c.opacity < 0.3 || c.visibility === 'hidden' || c.display === 'none') return false; p = p.parentElement; }
  return true;
});

/** Open the popup through the header SUBSCRIBE control (retrying while the intro still blocks it). */
export async function openSubscribePopup(page) {
  await expect(async () => {
    if (!(await page.evaluate(POPUP_OPEN))) {
      const btn = page.locator('#subscribe-btn, #mobile-nav, header, nav').getByText(/^\s*subscribe\s*$/i).filter({ visible: true }).first();
      if (await btn.count()) await btn.click({ timeout: 3000 }).catch(() => {});
    }
    await expect.poll(() => page.evaluate(POPUP_OPEN), { timeout: 2500 }).toBe(true);
  }).toPass({ timeout: 30_000, intervals: [1000] });
}

// ---- visible text ----
/**
 * In-page: the text a visitor can read right now (string). Excludes text under opacity < 0.5,
 * visibility hidden, display none, aria-hidden, anything inside a visually hidden box (sr-only: the one shared rule,
 * lib/hidden.mjs), and text outside the viewport unless { all: true } (then whole document height counts, still
 * excluding hidden text).
 */
export const VISIBLE_TEXT = (opts = {}) => {
  const all = Boolean(opts.all);
  const out = [];
  const isHidden = window.__idlifeHidden; if (!isHidden) throw new Error('harness: window.__idlifeHidden is missing');
  const hidden = (el) => {
    if (isHidden(el)) return true;
    let q = el;
    while (q && q !== document.documentElement) {
      const c = getComputedStyle(q);
      if (+c.opacity < 0.5 || c.visibility === 'hidden' || c.display === 'none' || q.getAttribute?.('aria-hidden') === 'true') return true;
      q = q.parentElement;
    }
    return false;
  };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const t = w.currentNode.textContent.replace(/\s+/g, ' ').trim();
    if (!t) continue;
    const el = w.currentNode.parentElement; if (!el) continue;
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName)) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    if (!all && (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth)) continue;
    if (!hidden(el)) out.push(t);
  }
  return out.join(' ');
};
export const visibleText = (page, opts = {}) => page.evaluate(VISIBLE_TEXT, opts);

// ---- evaluation WITHOUT a user gesture ----
// Playwright's page.evaluate / waitForFunction run with userGesture: true in Chromium, which gives the
// page user activation and unlocks audio autoplay. Audio tests must observe the page through this
// helper (CDP Runtime.evaluate, userGesture false) or they measure the harness, not the site.
const sessions = new WeakMap();
export async function rawEval(page, fn, arg) {
  if (!sessions.has(page)) sessions.set(page, await page.context().newCDPSession(page));
  const cdp = sessions.get(page);
  const expression = `(${fn.toString()})(${arg === undefined ? '' : JSON.stringify(arg)})`;
  const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: false });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

/** openExperience without granting user activation (see rawEval). */
export async function openExperienceNoGesture(page, path = '/', { timeout = LOAD_TIMEOUT } = {}) {
  await page.goto(`${SITE}${path}`, { waitUntil: 'domcontentloaded' });
  const ready = () => {
    if (document.querySelector('[class*="z-[500]"]')) return false;
    const nav = document.querySelector('#nav') || document.querySelector('#mobile-nav');
    return Boolean(nav) && parseFloat(getComputedStyle(nav).opacity) > 0.95;
  };
  await expect.poll(() => rawEval(page, ready), { timeout, intervals: [250] }).toBe(true);
}

// ---- phone tree ----
export const PHONE_STATE = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05 && r.bottom > 0 && r.top < innerHeight; };
  // Arrow controls by accessible name first (a fixed build uses <button aria-label="Next section">),
  // falling back to today's 40 px clickable divs. The guard judges behaviour, not markup.
  const arrowEls = [...new Set([...document.querySelectorAll('button[aria-label$=" section" i], [role="button"][aria-label$=" section" i], div.h-10.w-10.rounded-full')])];
  const arrows = arrowEls.filter(vis).map((el) => { const r = el.getBoundingClientRect(); const label = el.getAttribute('aria-label') || ''; return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, up: /^previous/i.test(label) || !!el.querySelector('.rotate-180'), tag: el.tagName, label }; });
  const s = [...document.querySelectorAll('p')].find((p) => p.textContent.trim() === 'START' && vis(p));
  const start = s ? (() => { const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })() : null;
  return { path: location.pathname, arrows, start, y: scrollY };
};

export const phoneState = (page) => page.evaluate(PHONE_STATE);

export async function tapStart(page) {
  const s = await phoneState(page);
  expect(s.start, 'START pill should be visible on the phone hero').not.toBeNull();
  await page.touchscreen.tap(s.start.x, s.start.y);
}

/** Tap the "next" arrow circle; resolves once the path or on-screen state changed (or timeout). */
export async function tapNext(page) {
  const s = await phoneState(page);
  const down = s.arrows.find((a) => !a.up);
  expect(down, 'a next-arrow should be visible').toBeTruthy();
  await page.touchscreen.tap(down.x, down.y);
}

/**
 * In-page: the visible, non-clipped texts on screen, one per text node, in document order. Text nodes, not leaf
 * elements: a headline written as "BIOMARKER<br>VISUALIZATION" sits in an element with a child, and a leaf-element
 * scan never saw it (phone Digital Twin counted as empty).
 */
const SCREEN_TEXTS = () => {
  const out = [];
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const isHidden = window.__idlifeHidden; if (!isHidden) throw new Error('harness: window.__idlifeHidden is missing');
  const range = document.createRange();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const node = w.currentNode; const el = node.parentElement;
    const t = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (!t || !el || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName)) continue;
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    let p = el; let hidden = isHidden(el);
    while (!hidden && p && p !== document.body) { const c = getComputedStyle(p); if (c.display === 'none' || +c.opacity < 0.05 || c.visibility === 'hidden') { hidden = true; break; } p = p.parentElement; }
    if (!hidden) out.push(t);
  }
  // Pictures that carry content: a visible <img> of 2 to 60 % of the viewport (a full-bleed background is not content),
  // as an "img <file>" token. Phone
  // Digital Twin sets its headline as four word images (alt="", a finding of its own) beside a one-word link, so a
  // text-only count called it empty.
  for (const img of document.querySelectorAll('img')) {
    const r = img.getBoundingClientRect();
    if (r.width * r.height < 0.02 * innerWidth * innerHeight || r.width * r.height > 0.6 * innerWidth * innerHeight || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    let p = img; let hidden = isHidden(img);
    while (!hidden && p && p !== document.body) { const c = getComputedStyle(p); if (c.display === 'none' || +c.opacity < 0.05 || c.visibility === 'hidden') { hidden = true; break; } p = p.parentElement; }
    if (!hidden) out.push(`\u0000img ${(img.currentSrc || img.src).split('?')[0].split('/').pop()}`);
  }
  return out;
};
export const screenTexts = (page) => page.evaluate(SCREEN_TEXTS);

/** Visible, non-clipped text length on screen, fixed UI included (for "is anything on screen at all"). */
export const visibleTextLength = async (page) => (await screenTexts(page)).filter((t) => !t.startsWith('\u0000img ')).reduce((n, t) => n + t.length, 0);

/**
 * A blank-screen test over a walk: each screen's content, in characters, where content is the visible text that is
 * NOT on every screen of the walk. Fixed UI (the header bar, the Motion switch, the player, the SCROLL cue) shows the
 * same text everywhere, so it drops out whatever its markup, while a section's own text differs from screen to screen.
 * (A rule by position could not tell them apart: ScrollSmoother's #wrapper, Mission's statement and Connect are
 * position-fixed layers too, and small ones, so "exclude fixed" counted every desktop-deck screen as blank.)
 * screens: arrays of texts from screenTexts(). Needs at least two different screens to tell UI from content.
 */
export function contentChars(screens) {
  const every = new Set(screens[0] ?? []);
  for (const s of screens.slice(1)) { const here = new Set(s); for (const t of [...every]) if (!here.has(t)) every.delete(t); }
  // An image token counts as 30 characters (MIN_CONTENT_CHARS of the guards): a content picture is content.
  return screens.map((s) => s.filter((t) => !every.has(t)).reduce((n, t) => n + (t.startsWith('\u0000img ') ? 30 : t.length), 0));
}

/** In-page: running finite CSS/Web animations, and a signature of every visible element's effective
 *  opacity and position (GSAP tweens do not show up as Web Animations, but they move these numbers). */
export const SETTLE_STATE = () => {
  const running = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming?.().iterations !== Infinity).length;
  let sig = '';
  for (const e of document.querySelectorAll('h1,h2,h3,h4,p,a,span,li,button,img')) {
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.bottom <= 0 || r.top >= innerHeight) continue;
    let o = 1; for (let q = e; q; q = q.parentElement) o *= +getComputedStyle(q).opacity;
    sig += `${Math.round(r.top)}:${Math.round(r.left)}:${o.toFixed(2)}|`;
    if (sig.length > 40_000) break;
  }
  return { running, sig };
};

/**
 * Wait until the page has visually settled: no finite animation running and the opacity/position
 * signature unchanged over two samples stableMs apart (max maxMs). Needed before axe: scanning a
 * half-faded reveal reports colour-contrast on elements that end fully opaque. Returns the waited ms.
 */
export async function waitVisuallySettled(page, { stableMs = 1000, maxMs = 15_000 } = {}) {
  const t0 = Date.now();
  let prev = await page.evaluate(SETTLE_STATE).catch(() => null);
  while (Date.now() - t0 < maxMs) {
    await page.waitForTimeout(stableMs);
    const cur = await page.evaluate(SETTLE_STATE).catch(() => null);
    if (cur && prev && cur.running === 0 && cur.sig === prev.sig) return Date.now() - t0;
    prev = cur;
  }
  return Date.now() - t0;
}
