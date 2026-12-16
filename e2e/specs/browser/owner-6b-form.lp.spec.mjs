// The owner's answer 6b (2026-11-18): "6(b) The Influence Network form opens only when clicked (yours opens by itself
// after 3 s) -> YES". Measured by the history worker on his site (the history worker's run of 2026-11-18 (form-open_)*):
// his site opens the form by itself about 1.8 s after a fresh load, after a full-page leave and Back, and after a
// reload, and closes it only by its close control; the w1-jump build a40cd15 keeps it closed until "BE PART OF IT +"
// ("JOIN +" on the phone) is pressed. The form's fixed panel is read from the screen (on screen = its box crosses the
// window by more than 20 px). Every non-GET request is refused by the safety fixture and the form is never filled, so
// nothing is ever submitted. A new behaviour on his word, so red on his site (4540) and on aa44969 by design.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { SITE } from '../../lib/site.mjs';

const PATH = '/spectrum/influence-network';
const WAITING = { type: 'waited', description: 'roadmap/w1-jump a40cd15 (the Influence Network form opens only when its control is pressed); not on the preview yet' };
const ANSWER = 'the owner, 2026-11-18, answer 6b: "6(b) The Influence Network form opens only when clicked (yours opens by itself after 3 s) -> YES"';
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);

/** The form's fixed panel: on screen or not, and its top. */
const PANEL = () => {
  const f = document.querySelector('form');
  if (!f) return { form: false, onScreen: false, top: null };
  let root = f; while (root.parentElement && getComputedStyle(root).position !== 'fixed') root = root.parentElement;
  const r = root.getBoundingClientRect();
  return { form: true, onScreen: r.top < innerHeight - 20 && r.bottom > 20, top: Math.round(r.top), glError: /WebGL loading error/i.test(document.body.innerText.slice(0, 4000)) };
};
/** Reads every 250 ms for `ms`: the first moment the panel is on screen (null when never). */
async function watchClosed(page, ms) {
  const t0 = Date.now(); let openedAt = null; let last = null;
  while (Date.now() - t0 < ms) {
    last = await page.evaluate(PANEL).catch(() => last);
    if (last?.onScreen) { openedAt = Date.now() - t0; break; }
    await page.waitForTimeout(250);
  }
  return { openedAt, last };
}
const control = (page) => page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /BE PART OF IT|JOIN \+/.test(x.textContent || '') && x.getBoundingClientRect().width > 0);
  if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: b.textContent.trim() };
});

test('[CON] /spectrum/influence-network: the form stays closed until its control is pressed (20 s fresh, 10 s after a full-page leave and Back, 10 s after a reload; the control opens it within 1 s)', {
  tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, 'measured on his site: opens by itself about 1.8 s after a fresh load, after Back and after a reload (laptop and phone)'), ...plan('CON-01')],
}, async ({ page }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(360_000);
  const rows = []; const seen = [];
  // Every non-GET request is answered here by a mock (the safety route would abort it), so the page runs as for a
  // visitor whose writes succeed, and nothing reaches a server.
  const mocked = [];
  await page.route('**/*', (route, req) => (['GET', 'HEAD'].includes(req.method()) ? route.fallback() : (mocked.push(`${req.method()} ${req.url().slice(0, 80)}`), route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))));
  const say = (name, w, ms) => { if (w.openedAt !== null) rows.push(`${name}: on screen by itself ${w.openedAt} ms in (top ${w.last?.top})`); else seen.push(`${name}: closed for ${ms / 1000} s`); };
  await page.goto(`${SITE}${PATH}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  say('fresh load', await watchClosed(page, 20_000), 20_000);
  // A full-page leave (a new document) and Back.
  await page.goto(`${SITE}/news`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForTimeout(1500);
  await page.goBack({ waitUntil: 'domcontentloaded' });
  const back = await page.evaluate(() => location.pathname);
  if (back !== PATH) rows.push(`Back led to ${back}`); else say('after a full-page leave and Back', await watchClosed(page, 10_000), 10_000);
  await page.reload({ waitUntil: 'domcontentloaded' });
  say('after a reload', await watchClosed(page, 10_000), 10_000);
  // Closed now (or the rows above say why not): the control opens it.
  const b = await control(page);
  if (!b) rows.push('the "BE PART OF IT +" / "JOIN +" control is not on screen');
  else {
    if (info.project.name === 'phone') await page.touchscreen.tap(b.x, b.y); else await page.mouse.click(b.x, b.y);
    const w = await watchClosed(page, 1000);
    if (w.openedAt === null) rows.push(`a press on "${b.text}": not on screen within 1 s (top ${w.last?.top})`); else seen.push(`"${b.text}" opened it in ${w.openedAt} ms`);
  }
  // Three rounds: open by the control, close by the form's own close control (the control at the panel's top right),
  // closed for 10 s each time (the history worker's form-open.mjs, rounds 1 to 3).
  const CLOSE = () => {
    const f = document.querySelector('form'); if (!f) return null; let root = f; while (root.parentElement && getComputedStyle(root).position !== 'fixed') root = root.parentElement;
    const rr = root.getBoundingClientRect();
    const best = [...root.querySelectorAll('svg')].map((x) => x.closest('div,button')).filter(Boolean).map((c) => ({ r: c.getBoundingClientRect() })).filter(({ r }) => r.top - rr.top < 90 && rr.right - r.right < 90).sort((a, b) => b.r.right - a.r.right)[0];
    return best ? { x: best.r.left + best.r.width / 2, y: best.r.top + best.r.height / 2 } : null;
  };
  const tap = (x, y) => (info.project.name === 'phone' ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  for (let round = 1; round <= 3; round += 1) {
    if (!(await page.evaluate(PANEL)).onScreen) { const c = await control(page); if (!c) { rows.push(`round ${round}: the control is not on screen`); break; } await tap(c.x, c.y); await page.waitForTimeout(1200); }
    if (!(await page.evaluate(PANEL)).onScreen) { rows.push(`round ${round}: the control did not open it`); break; }
    // The panel slides in: wait for it to rest (its top the same twice, 300 ms apart) before finding its close control.
    for (let i = 0, last = null; i < 10; i += 1) { const t = (await page.evaluate(PANEL)).top; if (t === last) break; last = t; await page.waitForTimeout(300); }
    const x = await page.evaluate(CLOSE);
    if (!x) { rows.push(`round ${round}: no close control on the form`); break; }
    await tap(x.x, x.y);
    let closed = false; for (let i = 0; i < 8 && !closed; i += 1) { await page.waitForTimeout(250); closed = !(await page.evaluate(PANEL)).onScreen; }
    if (!closed) { rows.push(`round ${round}: a press on its close control at ${Math.round(x.x)},${Math.round(x.y)} did not close it within 2 s`); break; }
    const w = await watchClosed(page, 10_000);
    if (w.openedAt !== null) rows.push(`round ${round}: closed by its close control, on screen again ${w.openedAt} ms later`); else seen.push(`round ${round}: closed for 10 s`);
  }
  if ((await page.evaluate(PANEL)).glError) rows.push('the site\'s WebGL loading error on the screen (this run does not count)');
  seen.push(`${mocked.length} non-GET request(s) answered by the mock`);
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'closed for 20 s fresh, 10 s after Back and 10 s after a reload; on screen within 1 s of a press on its control; three rounds of open by the control, close by its close control, closed for 10 s')).toEqual([]);
});
