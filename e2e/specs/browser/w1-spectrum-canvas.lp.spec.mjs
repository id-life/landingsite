// The dotted particle field behind the Spectrum lists stays where the owner's rest picture has it (round m, 2026-11-17).
// An independent checker (check A of the lead's no045 pre-UAT check, items[2]; its a03-rest-pixels script, three fresh
// sessions per build and size): the particle canvas (a p5 canvas, 1280 x 750 at opacity 0.3, in
// #spectrum-particle-container) sits lower on the merged build than on the build before, where the composition's scale
// is exactly 1: 16 px at 1920x1080 (top 165 -> 181), 12 px at 1440x900 (75 -> 87), 11 px at 1280x800 (25 -> 36), 17 px
// at 2000x1144 (197 -> 214). On the phone (390x844) its canvas (#spectrum-particle-container-mobile-pages) is at the
// same place on both. The particles move, so pixels cannot settle it: the canvas's box is read. The rest picture is the
// owner's: the box must be the build before's (e87912a, read by check A, the same in its six sessions). The fix is
// the Insights and Spectrum worker's (roadmap/w1-sec-a 435387c); the guard waited for it until the UAT build
// merge/w1-b3 62f9fde held it, and passes there (the lead's run of 2026-11-17).
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';

/** The build before's box of the particle canvas at rest: [left, top, width, height] in CSS px (check A, e87912a). */
const LAPTOP = { '1920x1080': [320, 165, 1280, 750], '1440x900': [80, 75, 1280, 750], '1280x800': [0, 25, 1280, 750], '2000x1144': [360, 197, 1280, 750] };
// The phone's, read by this suite's phone (the iPhone's agent and pixel ratio 3) on the build before and on d537cfc
// alike (2026-11-17): check A's phone, a plain Chrome agent at ratio 1, read -163, 212, 717 x 420 on both builds.
const PHONE = [-29, 291, 448, 263];

/** The particle canvas of Spectrum's lists and its box, read twice half a second apart until it holds still. */
const BOX = (sel) => { const c = document.querySelector(sel); if (!c) return null; const r = c.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v)); };
async function boxAtRest(page, sel) {
  let last = null;
  for (let i = 0; i < 20; i += 1) {
    const b = await page.evaluate(BOX, sel);
    if (b && last && b.join() === last.join()) return b;
    last = b; await page.waitForTimeout(500);
  }
  return last;
}

test('[VIS] the particle canvas behind the Spectrum lists stays where the build before had it at rest (1920x1080, 1440x900, 1280x800, 2000x1144; the phone)', {
  tag: '@guard',
  annotation: [
    ...finding('check A of 2026-11-17 (the lead\'s no045 pre-UAT check, items[2], its a03-rest-pixels script): the particle canvas sat 16, 12, 11 and 17 px lower at rest at 1920x1080, 1440x900, 1280x800 and 2000x1144 on staging 3cf61db than on the build before, 3 of 3 sessions each; the same place on the phone'),
    ...plan('VIS-03', 'RWD-01'),
  ],
}, async ({ browser }, info) => {
  test.skip(!['laptop', 'phone'].includes(info.project.name), 'the laptop at four sizes and the phone');
  test.setTimeout(300_000);
  const phone = info.project.name === 'phone';
  const cases = phone ? { [`${info.project.use.viewport.width}x${info.project.use.viewport.height}`]: PHONE } : LAPTOP;
  const sel = phone ? '#spectrum-particle-container-mobile-pages canvas' : '#spectrum-particle-container canvas';
  const rows = []; const seen = [];
  for (const [size, want] of Object.entries(cases)) {
    const [width, height] = size.split('x').map(Number);
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name }, info.workerIndex, `spectrum canvas ${size}`);
    try {
      const page = await g.context.newPage();
      await arriveAt(page, '/spectrum');
      await page.mouse.move(2, height / 2);
      const got = await boxAtRest(page, sel);
      seen.push(`${size} ${got ? got.join(',') : 'none'}`);
      if (!got) rows.push(`${size}: no particle canvas (${sel})`);
      else if (got.some((v, i) => Math.abs(v - want[i]) > 1)) rows.push(`${size}: the canvas at left ${got[0]}, top ${got[1]}, ${got[2]} x ${got[3]}; the build before ${want[0]}, ${want[1]}, ${want[2]} x ${want[3]}${got[1] !== want[1] ? ` (${got[1] - want[1] > 0 ? `${got[1] - want[1]} px lower` : `${want[1] - got[1]} px higher`})` : ''}`);
      if (await page.evaluate(() => document.body.innerText.includes('WebGL loading error'))) rows.push(`${size}: the site's WebGL loading error on the screen (this run does not count)`);
    } finally { await g.close(); }
  }
  expect(rows, measured(rows.join('; ') || `the canvas where the build before had it (${seen.join('; ')})`, 'the particle canvas\'s box at rest within 1 px of the build before\'s')).toEqual([]);
});
