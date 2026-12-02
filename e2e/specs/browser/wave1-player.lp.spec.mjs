// The players survive being used (round i; the owner, on the UAT of 2026-11-16: pressing the music player's play
// button took the whole page to the error screen, "SOMETHING WENT WRONG", every time, on laptop and phone). Cause:
// play changes a prop of the wave animation, which disposes the wave and creates a new one a moment later (its library
// is imported lazily since PERF-10); the player still held the old instance and called start() on it, the library
// throws on a disposed instance, and an exception in an effect goes to the error boundary. Fixed in 3c54b14
// (Siriwave.tsx: a disposed wave ignores start()). No test pressed play: the wave-1 player tests read labels and sizes.
//
// Here every press is made as a visitor makes it, and after each the page must still be the page: no error boundary
// on screen and no uncaught page error. Audio requests are answered by the safety fixture with a 4 s silent MP3, so the
// player's own logic runs (play, the wave, the end of a track) without downloading music. Laptop and phone.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { openExperience, openExperienceNoGesture, rawEval } from '../../lib/experience.mjs';
import { SITE } from '../../lib/site.mjs';

// Tracing off (the audio worker's finding, 2026-11-18): with tracing on, Playwright can leave a page marked as already
// touched before any press, which would put the no-gesture test in the other test's state. Each test checks its state.
test.use({ trace: 'off' });

const BOUNDARY = /something went wrong/i;
const dismissPopup = (page) => page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });

/** Record page errors; return a check that reports the state after a step. */
function watch(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.split('\n')[0].slice(0, 160)));
  return async (step) => {
    const boundary = await page.evaluate((src) => new RegExp(src, 'i').test(document.body.innerText), BOUNDARY.source).catch(() => true);
    return { step, boundary, errors: [...errors] };
  };
}

/** Press a control by its accessible name, wait, and record the state. A control that is missing is recorded too. */
async function press(page, check, steps, label, name) {
  const b = page.getByRole('button', { name }).filter({ visible: true }).first();
  if (!(await b.count())) { steps.push({ step: label, boundary: false, errors: [], missing: true }); return false; }
  await b.click({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(2500);
  steps.push(await check(label));
  return true;
}

const verdict = (steps) => {
  const bad = steps.filter((s) => s.boundary || s.errors.length || s.missing);
  const first = bad[0];
  return {
    ok: bad.length === 0,
    text: steps.map((s) => `${s.step}: ${s.missing ? 'control not found' : s.boundary ? 'ERROR SCREEN' : s.errors.length ? `page error "${s.errors.at(-1)}"` : 'ok'}`).join('; '),
    first: first ? `${first.step}` : 'none',
  };
};

// The harness state is explicit (the lead, 2026-11-18, after roadmap/w1-audio b57bae2 put back his site's try at load):
// a page Playwright waits on through page.evaluate or waitForFunction has had a user gesture as far as the browser is
// concerned, so the try at load succeeds and the music is already playing; a first-time visitor's page has had none,
// so the try is refused and the control shows play. Each state is its own test and checks it is in that state
// (navigator.userActivation.hasBeenActive, read without a gesture) before the first press. His site behaves the same.
/** The presses after the first: the other of play and pause, then the first again, the playlist and another track. */
async function rest(page, check, steps, first) {
  const other = first === 'play' ? /^pause music$/i : /^play music$/i; const same = first === 'play' ? /^play music$/i : /^pause music$/i;
  await press(page, check, steps, first === 'play' ? 'pause' : 'play', other);
  await press(page, check, steps, first === 'play' ? 'play again' : 'pause again', same);
  await press(page, check, steps, 'open the playlist', /playlist$/i);
  // Another track: the second row of the open playlist.
  const rows = page.locator('[role="dialog"] .cursor-pointer.truncate').filter({ visible: true });
  if (await rows.count() > 1) { await rows.nth(1).click({ timeout: 8000 }).catch(() => {}); await page.waitForTimeout(2500); steps.push(await check('another track')); } else steps.push({ step: 'another track', boundary: false, errors: [], missing: true });
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(1000);
  steps.push(await check('playlist closed'));
}

test('[ENG] the music player: play, pause, play again, the playlist and another track leave the page working', { tag: '@guard', annotation: [...finding('round i: the owner pressed play on the UAT of 2026-11-16 and the whole page went to the error screen (fixed in 3c54b14)'), ...plan('ENG-02', 'PERF-10')] }, async ({ page }) => {
  // A first-time visitor: no gesture before the first press (the try at load, where a build makes one, is refused).
  test.setTimeout(150_000);
  await dismissPopup(page);
  const check = watch(page);
  await openExperienceNoGesture(page, '/');
  await page.waitForTimeout(3000);
  const active = await rawEval(page, () => navigator.userActivation.hasBeenActive);
  expect(active, 'harness: the page was already activated before the first press (navigator.userActivation.hasBeenActive); this row does not judge the site').toBe(false);
  const steps = [];
  await press(page, check, steps, 'play', /^play music$/i);
  await rest(page, check, steps, 'play');
  const v = verdict(steps);
  expect(v.ok, measured(`no gesture before the first press; ${v.text}`, 'every step leaves the page out of the error screen, with no page error')).toBe(true);
});

test('[ENG] the music player after the page had a gesture (the music may already play): pause or play as shown, then the same presses leave the page working', { tag: '@guard', annotation: [...finding('the lead, 2026-11-18: with the try at load put back (roadmap/w1-audio b57bae2, as on his site), a page that had a gesture plays at load; the guard presses whichever of play and pause is shown'), ...plan('ENG-02', 'PERF-10')] }, async ({ page }) => {
  test.setTimeout(150_000);
  await dismissPopup(page);
  const check = watch(page);
  await openExperience(page, '/');
  await page.waitForTimeout(3000);
  const active = await rawEval(page, () => navigator.userActivation.hasBeenActive);
  expect(active, 'the harness gave the page a gesture (Playwright waited on it through waitForFunction)').toBe(true);
  const steps = [];
  const shown = (await page.getByRole('button', { name: /^pause music$/i }).filter({ visible: true }).count()) ? 'pause' : 'play';
  await press(page, check, steps, shown === 'pause' ? 'pause (it was playing)' : 'play', shown === 'pause' ? /^pause music$/i : /^play music$/i);
  await rest(page, check, steps, shown);
  const v = verdict(steps);
  expect(v.ok, measured(`a gesture before the first press, the control showing ${shown}; ${v.text}`, 'every step leaves the page out of the error screen, with no page error')).toBe(true);
});

test('[ENG] the episode page\'s player: play, pause and play again leave the page working', { tag: '@guard', annotation: [...finding('round i: a single press broke a page on the UAT of 2026-11-16; the episode player was never pressed by any test'), ...plan('ENG-02', 'PERF-10')] }, async ({ page }) => {
  test.setTimeout(120_000);
  await dismissPopup(page);
  const check = watch(page);
  await page.goto(`${SITE}/podcast/56`, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  // The episode player's play control: a named button where a build names it; the original's unnamed 30 px circle left
  // of the progress bar otherwise.
  const named = page.getByRole('button', { name: /^(play|pause)( episode| podcast)?$/i }).filter({ visible: true }).first();
  const unnamed = page.locator('div.cursor-pointer.flex-1').filter({ visible: true }).last().locator('xpath=preceding-sibling::div[1]');
  const control = (await named.count()) ? named : unnamed;
  const steps = [];
  for (const label of ['play', 'pause', 'play again']) {
    if (!(await control.count())) { steps.push({ step: label, boundary: false, errors: [], missing: true }); break; }
    await control.click({ timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(2500);
    steps.push(await check(label));
  }
  const v = verdict(steps);
  expect(v.ok, measured(v.text, 'every step leaves the page out of the error screen, with no page error')).toBe(true);
});
