// 3D performance made deterministic (replaces the quarantined idle-CPU target): which 3D assets load
// before the visitor needs them, whether the loader waits for them, and what the GPU is asked to do
// (WebGL spy: contexts, draw calls per canvas, texture bytes, MSAA samples). Laptop, phone, tablet.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, kb, mb, measured, plan } from '../../lib/annotate.mjs';
import { openExperience, waitNetworkQuiet } from '../../lib/experience.mjs';
import { runMemo } from '../../lib/runmemo.mjs';
import { GL_READ, GL_SPY } from '../../lib/spies.mjs';
import { weigh } from '../../lib/weight.mjs';
import { belowFold, MODEL_RE } from '../../lib/models.mjs';
import { deckOf } from '../../lib/site.mjs';

// Records when the global loader overlay disappears (after it has appeared), by the page clock.
const LOADER_WATCH = () => {
  // The default resource-timing buffer holds 250 entries; the first visit makes more, so later model
  // requests would silently fall out of the list.
  performance.setResourceTimingBufferSize(5000);
  window.__loader = { seen: false, goneAt: null };
  const check = () => {
    const el = document.querySelector('[class*="z-[500]"]');
    if (el) window.__loader.seen = true;
    else if (window.__loader.seen && window.__loader.goneAt === null) window.__loader.goneAt = performance.now();
  };
  new MutationObserver(check).observe(document, { childList: true, subtree: true });
};

// Below the fold: the jellyfish on the phone (it has no Digital Twin); the twin, its environment map and the jellyfish
// on the desktop deck. Either naming scheme (lib/models.mjs).
// By the deck a project gets (lib/site.mjs DECK_OF): an upright tablet has the phone deck, a tablet on its side the desktop one.
const BELOW_FOLD = { phone: MODEL_RE.jellyfish, desktop: { test: belowFold } };

/** One instrumented visit to / and then /connect per project and repeat (memoised on disk). */
const glVisit = (browser, info) => runMemo(`glvisit|${info.project.name}|r${info.repeatEachIndex}`, async () => {
  const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, 'gl visit /connect');
  const page = await g.context.newPage();
  await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
  await page.addInitScript(GL_SPY);
  await page.addInitScript(LOADER_WATCH);
  await openExperience(page, '/');
  await waitNetworkQuiet(g.rec, { quietMs: 2000, maxMs: 15_000 });
  const home = await page.evaluate(GL_READ);
  const loader = await page.evaluate(() => window.__loader);
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => ({ name: e.name, start: Math.round(e.startTime) })));
  // Off-screen work: on Connect (the last section) every earlier canvas is off screen. Two 2 s windows.
  await openExperience(page, '/connect');
  await new Promise((r) => setTimeout(r, 2000));
  const a = await page.evaluate(GL_READ);
  await new Promise((r) => setTimeout(r, 2000)); // measurement window
  const b = await page.evaluate(GL_READ);
  await page.close();
  await g.close();
  const offscreen = b.contexts.map((c, i) => ({ ...c, drawsInWindow: c.draws - (a.contexts[i]?.draws ?? 0) })).filter((c) => !c.shown && c.connected);
  return { home, loader, resources, connect: b, offscreen };
});

test.describe('deferred 3D assets and GPU work', () => {
  test('[PERF] the first visit does not fetch below-the-fold 3D assets (phone and tablet)', { tag: '@target', annotation: finding('assets-images-fonts#2, gl-3d#1, perf-bundle#2 (laptop twin: findings.laptop.spec.mjs)') }, async ({ visit }, info) => {
    test.skip(info.project.name === 'laptop', 'laptop is covered by findings.laptop.spec.mjs');
    const v = await visit('/');
    const hits = v.requests.filter((r) => BELOW_FOLD[deckOf(info)].test(r.url));
    const w = await weigh(hits);
    expect(hits.length, measured(`${hits.length} requests, ${kb(w.total)} KB (${hits.map((h) => h.url.split('/').pop()).join(', ')})`, '0 before the visitor reaches those sections')).toBe(0);
  });

  test('[PERF] the loader hides before any below-the-fold 3D asset is requested', { tag: '@target', annotation: finding('perf-bundle#2, gl-3d#1: one global loader gates the UI on every Three.js asset') }, async ({ browser }, info) => {
    const m = await glVisit(browser, info);
    expect(m.loader.goneAt, 'the loader overlay should appear and then go').not.toBeNull();
    const early = m.resources.filter((r) => BELOW_FOLD[deckOf(info)].test(r.name) && r.start < m.loader.goneAt);
    expect(early.length, measured(`${early.length} below-the-fold assets requested before the loader went (at ${Math.round(m.loader.goneAt)} ms): ${early.map((e) => `${e.name.split('/').pop()}@${e.start}ms`).join(', ')}`, '0')).toBe(0);
  });

  test('[PERF] off-screen canvases issue no draw calls', { tag: '@target', annotation: [...finding('gl-3d#2, gsap-scroll#9, perf-bundle#12: no canvas ever pauses (frameloop "always")'), ...plan('MOT-03')] }, async ({ browser }, info) => {
    test.skip(deckOf(info) === 'phone', 'the phone tree keeps no off-screen WebGL canvas drawing on Connect (observed 2026-11-15: 0)');
    const m = await glVisit(browser, info);
    const busy = m.offscreen.filter((c) => c.drawsInWindow > 0);
    expect(busy.length, measured(`${busy.length} off-screen canvases drew during 2 s on Connect (${busy.map((c) => `${c.size}: ${c.drawsInWindow} draws`).join(', ')})`, '0')).toBe(0);
  });

  test('[PERF] at most one live WebGL context on the desktop tree', { tag: '@target', annotation: finding('gl-3d#9, gl-3d#8: several always-on WebGL canvases') }, async ({ browser }, info) => {
    test.skip(deckOf(info) === 'phone', 'the phone tree runs one WebGL context (observed 2026-11-15)');
    const m = await glVisit(browser, info);
    const live = m.home.contexts.filter((c) => c.connected && !c.lost).length;
    const bar = 1;
    expect(live, measured(`${live} live WebGL contexts on / (${m.home.contexts.map((c) => c.size).join(', ')})`, `<= ${bar}`)).toBeLessThanOrEqual(bar);
  });

  // Desktop half not judged here: ANGLE on Metal clamps the 8x request to MAX_SAMPLES (4), so this GPU
  // reports 4 whatever the code asks for. On phones any multisampled buffer is a cost the finding names.
  test('[PERF] phones allocate no multisampled render buffer', { tag: '@target', annotation: finding('gl-3d#4: post-processing defaults to 8x MSAA HalfFloat at full DPR') }, async ({ browser }, info) => {
    test.skip(deckOf(info) !== 'phone', 'desktop requests are clamped to MAX_SAMPLES 4 on this GPU, so the 8x default is not visible');
    const m = await glVisit(browser, info);
    const all = [...m.home.msaa, ...m.connect.msaa];
    const bad = all.filter((s) => s > 0);
    expect(bad.length, measured(`sample counts requested: ${all.join(', ') || 'none'}`, 'none on phones')).toBe(0);
  });

  test('[PERF] texture bytes uploaded on the first visit stay under 64 MB', { tag: '@target', annotation: finding('gl-3d#6, gl-3d#16, assets-images-fonts#7: about 206 MB of RGBA textures') }, async ({ browser }, info) => {
    test.skip(deckOf(info) === 'phone', 'the phone tree uploads about 9.5 MB (observed 2026-11-15)');
    const m = await glVisit(browser, info);
    expect(m.home.texBytes, measured(`${mb(m.home.texBytes)} MB of texture data uploaded by the time / is ready`, '< 64 MB')).toBeLessThan(64e6);
  });
});
