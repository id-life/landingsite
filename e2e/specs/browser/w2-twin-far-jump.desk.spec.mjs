// MOT-09 (wave 2), the lead's ruling of 2026-11-21 on the empty Twin stage: after a far jump to the Digital Twin (from
// the menu, two or more sections away) no frame shows the Twin's stage without its figure. His site (4540) shows none
// in any run; wave 1 (600160b) shows 10 to 22 such frames in every run from Mission, Portfolio, Insights and Spectrum,
// 3 from Spectrum (the 3D lane's probe, the recorded comparison, 10 runs each). The measure is the lane's:
// every animation frame from the click, the stage counts as seen when #twin-three-wrapper is visible at opacity 0.02
// or more and no cover (the far-jump cover, his loader) is above 0.98; the figure counts as drawn from the first frame
// whose draw count on #model-canvas reaches the settled count (the median of the last ten drawing frames).
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan, waitingFor } from '../../lib/annotate.mjs';
import { activeSection, navItems, openExperience, waitExperienceReady, waitScrollIdle, wheelFlick } from '../../lib/experience.mjs';
import { GL_SPY } from '../../lib/spies.mjs';
import { ORIGINAL, ORIGINAL_IS_LOCAL, SECTIONS, SITE } from '../../lib/site.mjs';

const TWIN = SECTIONS.findIndex((s) => s.id === 'twin_page');
/** Far: two or more sections from the Twin (Presence and Connect are its neighbours). */
const FROM = SECTIONS.map((s, i) => [s, i]).filter(([, i]) => Math.abs(i - TWIN) >= 2);

const FRAME_REC = () => {
  const w = window; w.__farJump = { on: false, frames: [] };
  const raf = w.requestAnimationFrame.bind(w); let last = 0;
  const tick = () => {
    const r = w.__farJump;
    if (r.on && w.__gl) {
      const draws = w.__gl.contexts.filter((c) => !c.lost && c.canvas.isConnected && c.canvas.closest('#model-canvas')).reduce((s, c) => s + c.draws, 0);
      const wrap = document.getElementById('twin-three-wrapper'); const cs = wrap ? getComputedStyle(wrap) : null;
      const cover = document.querySelector('[data-section-cover]'); const cc = cover ? getComputedStyle(cover) : null;
      const loader = document.querySelector('[class*="z-[500]"]'); const lc = loader ? getComputedStyle(loader) : null;
      const loaderOp = lc && lc.visibility !== 'hidden' && lc.display !== 'none' ? +lc.opacity : 0;
      r.frames.push({ t: performance.now(), vis: cs ? cs.visibility : 'none', op: cs ? +cs.opacity : 0, coverOp: Math.max(cc && cc.visibility !== 'hidden' ? +cc.opacity : 0, loaderOp), d: draws - last });
      last = draws;
    }
    raf(tick);
  };
  raf(tick);
};
/** The frames where the stage is seen before the figure is drawn, and when the figure was first seen. */
function bareFrames(frames, t0) {
  const enter = frames.findIndex((f) => f.vis === 'visible');
  if (enter < 0) return { entered: false };
  const after = frames.slice(enter);
  const tail = after.filter((f) => f.d > 0).map((f) => f.d).slice(-10).sort((a, b) => a - b);
  const settled = tail.length ? tail[Math.floor(tail.length / 2)] : 0;
  const drawn = after.findIndex((f) => settled > 0 && f.d >= settled);
  const seen = (f) => f.op >= 0.02 && f.coverOp < 0.98;
  const bare = (drawn < 0 ? after : after.slice(0, drawn)).filter(seen);
  return { entered: true, drawnMs: drawn < 0 ? null : Math.round(after[drawn].t - t0), bare: bare.length, maxOp: bare.length ? +Math.max(...bare.map((f) => f.op)).toFixed(2) : 0 };
}

const WAITS = waitingFor('1c4a072', 'roadmap/w2-3d: the Twin canvas only at or next to the Twin (a7a3650), a far jump\'s cover waiting for the section it uncovers (3a3d114) and its derived limit (1c4a072); not merged (the lead gives the merged commit when the lane is accepted)');
const PROBE = 'the 3D lane\'s probe (the recorded comparison)';
/** One arrival at the Twin from section `i` (`how`: 'jump' by the menu, 'down' or 'up' by a wheel step), read from the
 *  input on: whether its stage was seen without its figure. */
async function arrive(browser, info, i, how) {
  const g = await guardedContext(browser, info.project.use, info.workerIndex, `${how} to the Twin from ${SECTIONS[i].name}`);
  try {
    const page = await g.context.newPage();
    await page.addInitScript(GL_SPY); await page.addInitScript(FRAME_REC);
    await openExperience(page, '/');
    await waitScrollIdle(page, { quietMs: 1200 });
    if (i !== 0) {
      await navItems(page).filter({ hasText: SECTIONS[i].label }).first().click();
      await expect.poll(() => activeSection(page), { timeout: 15_000 }).toBe(SECTIONS[i].id);
      await waitScrollIdle(page, { quietMs: 1200 });
    }
    await page.waitForTimeout(3000);
    const t0 = await page.evaluate(() => { window.__farJump.frames = []; window.__farJump.on = true; return performance.now(); });
    if (how === 'jump') await navItems(page).filter({ hasText: SECTIONS[TWIN].label }).first().click();
    else await wheelFlick(page, how === 'down' ? 300 : -300);
    await expect.poll(() => activeSection(page), { timeout: 15_000, message: `the Twin reached from ${SECTIONS[i].name}` }).toBe('twin_page');
    await page.waitForTimeout(4000);
    return bareFrames(await page.evaluate(() => { window.__farJump.on = false; return window.__farJump.frames; }), t0);
  } finally { await g.close(); }
}
const judge = (r, where, rows, seen) => {
  if (!r.entered) rows.push(`${where}: the Twin's stage never became visible`);
  else if (r.drawnMs === null) rows.push(`${where}: the figure was never drawn within 4 s of arriving`);
  else if (r.bare) rows.push(`${where}: ${r.bare} frames of the stage without its figure (opacity up to ${r.maxOp}), the figure drawn at ${r.drawnMs} ms`);
  else seen.push(`${where}: 0 bare frames, the figure drawn at ${r.drawnMs} ms`);
};

test('[MOT] after a far jump to the Digital Twin (from every section two or more away), no frame shows its stage without its figure', {
  tag: ['@guard', '@waiting'],
  annotation: [WAITS, ...finding(`the lead, 2026-11-21: an empty Twin stage after a far jump; ${PROBE}: 4540 0 bare frames in every run, 600160b 10 to 22`), ...plan('MOT-09')],
}, async ({ browser }, info) => {
  test.setTimeout(600_000);
  const rows = []; const seen = [];
  for (const [s, i] of FROM) judge(await arrive(browser, info, i, 'jump'), `jump from ${s.name}`, rows, seen);
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'no frame of the Twin\'s stage without its figure after a far jump, as on his site')).toEqual([]);
});

// Steps, a case of their own (the lead, 2026-11-21: jumps and steps apart): one section on from each neighbour.
// Wave 1 already shows none (the probe: 0 bare frames from Presence and from Connect, every run), so no waiting.
test('[MOT] after a step to the Digital Twin from either neighbour (Presence down, Connect up), no frame shows its stage without its figure', {
  tag: ['@guard'],
  annotation: [...finding(`the lead, 2026-11-21: an empty Twin stage; ${PROBE}: steps from Presence and Connect 0 bare frames on 4540 and on 600160b`), ...plan('MOT-09')],
}, async ({ browser }, info) => {
  test.setTimeout(300_000);
  const rows = []; const seen = [];
  judge(await arrive(browser, info, TWIN - 1, 'down'), 'step down from Presence', rows, seen);
  judge(await arrive(browser, info, TWIN + 1, 'up'), 'step up from Connect', rows, seen);
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'no frame of the Twin\'s stage without its figure after a step, as on his site')).toEqual([]);
});

// A direct, cold load of /digitaltwin (the lead, 2026-11-21): no bare frame, and his loader's own timing kept: the
// build's loader leaves no earlier than his by more than 100 ms and no later by more than 200 ms (the lane read his at
// 1.92 to 2.43 s). His site is read in the same run, the two alternated, three loads each, medians compared.
const LOADER_REC = () => {
  const w = window; w.__ld = []; const raf = w.requestAnimationFrame.bind(w);
  const tick = () => {
    const el = [...document.querySelectorAll('[class*="z-[500]"]')].find((e) => { const r = e.getBoundingClientRect(); return r.width > innerWidth * 0.5 && r.height > innerHeight * 0.5; });
    const prev = w.__ld[w.__ld.length - 1]; const cur = { t: Math.round(performance.now()), loader: Boolean(el) };
    if (!prev || prev.loader !== cur.loader) w.__ld.push(cur);
    if (performance.now() < 20000) raf(tick);
  };
  raf(tick);
};
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
test('[MOT] a direct, cold load of /digitaltwin shows no frame of the Twin\'s stage without its figure, and its loader leaves within -100 ms and +200 ms of his site\'s', {
  tag: ['@guard', '@waiting'],
  annotation: [WAITS, ...finding(`the lead, 2026-11-21: a direct Twin landing holds the loader (1c4a072); ${PROBE}: his loader leaves at 1.92 to 2.43 s`), ...plan('MOT-09')],
}, async ({ browser }, info) => {
  test.skip(!ORIGINAL_IS_LOCAL, 'his site is read only from a local build (IDLIFE_ORIGINAL_SITE)');
  test.setTimeout(600_000);
  const rows = []; const ends = { build: [], his: [] };
  for (let run = 0; run < 3; run += 1) {
    for (const [side, base] of [['his', ORIGINAL], ['build', SITE]]) {
      const g = await guardedContext(browser, info.project.use, info.workerIndex, `cold /digitaltwin on ${side} #${run}`);
      try {
        const page = await g.context.newPage();
        await page.addInitScript(LOADER_REC);
        if (side === 'build') { await page.addInitScript(GL_SPY); await page.addInitScript(FRAME_REC); await page.addInitScript(() => { const on = () => { if (window.__farJump) window.__farJump.on = true; else requestAnimationFrame(on); }; on(); }); }
        await page.goto(`${base}/digitaltwin`, { waitUntil: 'domcontentloaded' });
        await waitExperienceReady(page);
        await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('twin_page');
        await page.waitForTimeout(5000);
        const ld = await page.evaluate(() => window.__ld);
        const start = ld.find((f) => f.loader); const end = start ? ld.find((f) => f.t > start.t && !f.loader) : null;
        if (!end) rows.push(`${side} #${run}: no loader seen leaving`); else ends[side].push(end.t);
        if (side === 'build') { const r = bareFrames(await page.evaluate(() => window.__farJump.frames), 0); if (r.entered && r.bare) rows.push(`build #${run}: ${r.bare} frames of the stage without its figure (opacity up to ${r.maxOp})`); }
      } finally { await g.close(); }
    }
  }
  const b = ends.build.length ? median(ends.build) : null; const h = ends.his.length ? median(ends.his) : null;
  if (b !== null && h !== null && (b - h < -100 || b - h > 200)) rows.push(`the loader leaves at ${b} ms (median of ${ends.build.join(', ')}), his at ${h} ms (${ends.his.join(', ')}): ${b - h > 0 ? '+' : ''}${b - h} ms`);
  expect(rows, measured(rows.join('; ') || `0 bare frames; the loader leaves at ${b} ms, his at ${h} ms (${b - h > 0 ? '+' : ''}${b - h} ms)`, 'no bare frame on a direct cold load; the loader leaves within -100 and +200 ms of his')).toEqual([]);
});
