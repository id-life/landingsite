// A minute after the last input no animation frame is requested (round n, 2026-11-18). Re-check C of the lead's no047
// (item 2; its 23-probe-pause and 28-probe-pause-sections scripts) on the UAT build merge/w1-b3 62f9fde: the experience
// pauses after 60 s without input (MOT-03), and each section's address, opened and never touched, stops requesting
// animation frames by 70 s after the page is ready, except two: the Digital Twin goes on with about 60 requests a second
// (laptop and phone) and the phone's Presence with 9 to 10 a second; the build before does exactly the same. The fix
// is the motion worker's (roadmap/w1-jump). It waited for that fix until the candidate merge/w1-b3 aa44969 held it, and
// passes there (the lead's waiting run of 2026-11-18), so it is in the gate.
// Here, the checker's way: each of the three in a fresh context, opened by its address and never touched (no pointer,
// key, wheel or touch; the page is read through CDP without a user gesture); an init script counts the calls of
// window.requestAnimationFrame and passes them on unchanged; from 70 to 90 s after the page is ready the count must not
// grow. A count that never grew at all means the counter did not take, and fails.
// SLOW: about 100 s per section, 3.5 minutes for the three, so it is @slow like the idle Back guard: it runs only with
// IDLIFE_SLOW=1 (the gate's @slow part) and otherwise skips before any browser starts.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { openExperienceNoGesture, rawEval } from '../../lib/experience.mjs';
import { POPUP_KEY } from '../../lib/site.mjs';

const SLOW = process.env.IDLIFE_SLOW === '1';
/** From when, and for how long, the requests are counted (seconds after the page is ready). */
const FROM = 70; const FOR = 20;

/** In the page from its start: count every call of requestAnimationFrame, passing it on unchanged. */
const COUNT_FRAMES = () => {
  if (window.__raf) return;
  const own = window.requestAnimationFrame.bind(window);
  const st = (window.__raf = { n: 0 });
  window.requestAnimationFrame = (cb) => { st.n += 1; return own(cb); };
};
const READ = () => ({ n: window.__raf ? window.__raf.n : -1, t: performance.now(), path: location.pathname, webglError: document.body.innerText.includes('WebGL loading error') });

test.skip(!SLOW, 'slow: 90 s without input per section; runs with IDLIFE_SLOW=1 (the gate\'s @slow part)');

test('[MOT] a minute after the last input no animation frame is requested: the Digital Twin (laptop and phone) and the phone\'s Presence, opened and never touched', {
  tag: ['@guard', '@slow'],
  annotation: [
    ...finding('re-check C of 2026-11-17 (the lead\'s no047, item 2, its 28-probe-pause-sections script): from 70 to 90 s after an untouched page is ready the Digital Twin requests about 60 animation frames a second on the laptop and the phone, and the phone\'s Presence 9 to 10; every other section 0 (the UAT build merge/w1-b3 62f9fde and the build before alike)'),
    ...plan('MOT-03'),
  ],
}, async ({ browser }, info) => {
  test.skip(!['laptop', 'phone'].includes(info.project.name), 'the laptop and phone decks');
  test.setTimeout(420_000);
  const paths = info.project.name === 'phone' ? ['/digitaltwin', '/presence'] : ['/digitaltwin'];
  const rows = []; const seen = [];
  for (const path of paths) {
    const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, `idle frames ${path}`);
    try {
      await g.context.addInitScript(COUNT_FRAMES);
      await g.context.addInitScript((k) => { try { localStorage.setItem(k, 'true'); } catch {} }, POPUP_KEY);
      const page = await g.context.newPage();
      await openExperienceNoGesture(page, path);
      const t0 = Date.now();
      await page.waitForTimeout(15_000);
      const early = await rawEval(page, READ);
      await page.waitForTimeout(FROM * 1000 - (Date.now() - t0));
      const a = await rawEval(page, READ);
      await page.waitForTimeout(FOR * 1000);
      const b = await rawEval(page, READ);
      const rate = (x, y) => Math.round(((y.n - x.n) * 1000) / Math.max(1, y.t - x.t) * 10) / 10;
      const before = rate(early, a);
      if (b.webglError) rows.push(`${path}: the site's WebGL loading error on the screen (this run does not count)`);
      if (early.n < 0 || a.n <= 0) rows.push(`${path}: the frame counter did not take (${a.n} requests counted by ${FROM} s), so nothing was read`);
      else if (b.n > a.n) rows.push(`${path}: ${b.n - a.n} animation frames requested from ${FROM} to ${FROM + FOR} s without input (${rate(a, b)} a second; ${before} a second from 15 to ${FROM} s)`);
      else seen.push(`${path}: none from ${FROM} to ${FROM + FOR} s (${before} a second from 15 to ${FROM} s)`);
    } finally { await g.close(); }
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), `no animation frame requested from ${FROM} to ${FROM + FOR} s after an untouched page is ready`)).toEqual([]);
});
