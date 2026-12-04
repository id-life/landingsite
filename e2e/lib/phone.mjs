// Phone-tree helpers shared by the phone specs (touch, Chromium projects; swipe uses CDP).
import { expect } from '@playwright/test';
import { phoneState } from './experience.mjs';

/** A trusted finger swipe through CDP (Chromium only). */
export async function swipe(page, x, y, dx, dy, ms = 300) {
  const cdp = await page.context().newCDPSession(page);
  const steps = 12;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i += 1) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }] });
    await new Promise((r) => setTimeout(r, ms / steps));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

/** Signature of the leaf text fully inside the viewport (sorted), to detect "something changed". */
export const VISIBLE_TEXTS = () => [...document.querySelectorAll('h1,h2,h3,h4,p,span,a,li,div')].filter((e) => {
  if (e.children.length) return false;
  const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
  return r.width > 2 && r.height > 2 && r.top >= 0 && r.bottom <= innerHeight && cs.visibility !== 'hidden' && +cs.opacity > 0.05 && e.textContent.trim();
}).map((e) => e.textContent.trim().slice(0, 40)).sort().join('|');
export const visibleTexts = (page) => page.evaluate(VISIBLE_TEXTS);

/** Wait until the visible text has not changed for quietMs (entrance animations done). */
export async function waitStable(page, { quietMs = 1500, maxMs = 10_000 } = {}) {
  const t0 = Date.now(); let last = await visibleTexts(page); let since = Date.now();
  while (Date.now() - t0 < maxMs) {
    await new Promise((r) => setTimeout(r, 250));
    const now = await visibleTexts(page);
    if (now !== last) { last = now; since = Date.now(); } else if (Date.now() - since >= quietMs) return;
  }
}

/** Phone hero is ready when the START pill is on screen. */
export const heroReady = (page) => expect.poll(async () => Boolean((await phoneState(page)).start), { timeout: 20_000, message: 'START pill visible' }).toBe(true);

/**
 * Run action, then record in the page (every animation frame, for windowMs) when the on-screen text
 * last changed and when the visible elements' opacity/transform last moved. Returns the settle time
 * in ms after the action (time of the last change), measured by the page clock.
 */
export async function measureSettle(page, action, { windowMs = 3500 } = {}) {
  await page.evaluate((win) => {
    const sig = () => {
      let s = '';
      // Text elements only: canvases and decorative images animate forever by design.
      for (const e of document.querySelectorAll('h1,h2,h3,p,span,a')) {
        const r = e.getBoundingClientRect();
        if (r.bottom <= 0 || r.top >= innerHeight || r.width < 2) continue;
        const c = getComputedStyle(e);
        s += `${Math.round(r.top)}:${Math.round(r.left)}:${(+c.opacity).toFixed(2)}|`;
        if (s.length > 20000) break;
      }
      return s;
    };
    window.__settle = { t0: 0, last: 0, prev: sig(), done: false };
    const tick = () => {
      const st = window.__settle;
      if (!st || st.done) return;
      const now = performance.now();
      if (st.t0 && now - st.t0 > win) { st.done = true; return; }
      const s = sig();
      if (s !== st.prev) { st.prev = s; if (st.t0) st.last = now; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, windowMs);
  await page.evaluate(() => { window.__settle.t0 = performance.now(); });
  await action();
  await expect.poll(() => page.evaluate(() => window.__settle.done), { timeout: windowMs + 5000 }).toBe(true);
  return page.evaluate(() => (window.__settle.last ? Math.round(window.__settle.last - window.__settle.t0) : 0));
}
