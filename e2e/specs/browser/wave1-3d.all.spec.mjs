// Wave-1 targets for the 3D experience: fail-safe rendering (ENG-02), pausing hidden work (MOT-03), GPU tiers
// (MOT-06), the Influence Network layout (MOT-12), GSAP hygiene (MOT-14), particles (PERF-05) and the hero
// wordmark (VIS-03). Laptop, phone and tablet; each test picks its devices. WebGL work is counted with the
// init-script spies of lib/spies.mjs (draw calls per context) and an animation-frame counter, so the measures are
// deterministic on a shared machine (counts, not CPU time).
import { test, expect } from '../../lib/fixtures.mjs';
import { siteFetch } from '../../lib/preview-bypass.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, navItems, openExperience, openExperienceNoGesture, phoneState, rawEval, tapNext, tapStart, waitScrollIdle } from '../../lib/experience.mjs';
import { GL_READ, GL_SPY, NO_WEBGL } from '../../lib/spies.mjs';
import { SECTIONS, SITE } from '../../lib/site.mjs';
import { MODEL_RE } from '../../lib/models.mjs';

const only = (info, names, why) => test.skip(!names.includes(info.project.name), why ?? `${names.join(' and ')} only`);
/** Counts executed requestAnimationFrame callbacks (window.__raf) and real frames (window.__frames). */
const RAF_COUNTER = () => {
  const orig = window.requestAnimationFrame.bind(window);
  window.__raf = 0; window.__frames = 0;
  const loop = () => { window.__frames += 1; orig(loop); };
  orig(loop);
  window.requestAnimationFrame = (cb) => orig((t) => { window.__raf += 1; cb(t); });
};
/** A visible poster: an img, svg, picture, video poster or background image covering >= 40 % of the viewport. */
const POSTER = () => {
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const vis = (el) => { if (hidden(el)) return false; let q = el; while (q) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.5) return false; q = q.parentElement; } return true; };
  const area = innerWidth * innerHeight;
  const cover = (r) => Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / area;
  const cands = [...document.querySelectorAll('img, svg, picture, video, [style*="background-image"]')].filter((e) => !e.closest('canvas'));
  return cands.some((e) => cover(e.getBoundingClientRect()) >= 0.4 && vis(e));
};
const NAV_STATE = () => {
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const vis = (el) => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || hidden(el)) return false; let q = el; while (q) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.5) return false; q = q.parentElement; } return true; };
  const navLinks = [...document.querySelectorAll('#nav a, header nav a, nav[aria-label] a')].filter(vis).length;
  const menu = [...document.querySelectorAll('button, [role="button"]')].some((b) => /menu|navigation|菜单/i.test(`${b.getAttribute('aria-label') ?? ''} ${b.textContent}`) && vis(b));
  return { navLinks, menu, sorry: /Sorry/.test(document.body.innerText), h1: [...document.querySelectorAll('h1')].some(vis) };
};

/** Draw calls per frame on visible canvases over 2 s at rest on a route. */
async function drawsPerFrame(page, p) {
  await openExperience(page, p);
  await waitScrollIdle(page, { quietMs: 1500 });
  await page.waitForTimeout(2500);
  const f0 = await page.evaluate(() => window.__frames); const g0 = await page.evaluate(GL_READ);
  await page.waitForTimeout(2000);
  const f1 = await page.evaluate(() => window.__frames); const g1 = await page.evaluate(GL_READ);
  const draws = g1.contexts.reduce((s, c, i) => s + (c.shown ? c.draws - (g0.contexts[i]?.draws ?? 0) : 0), 0);
  return Math.round(draws / Math.max(1, f1 - f0));
}

test.describe('wave 1 3D experience', () => {
  // ---------------- ENG-02: fail safe ----------------
  test("[ENG] without WebGL, within 3 s a hero poster and the navigation show, no 'Sorry' text, and no 3D model is downloaded", { tag: ['@target', '@timing'], annotation: [...finding("ENG-02: without WebGL the loader stays past 30 s on production; wave 0's 15 s fail-open shows 'Sorry WebGL loading error!'"), ...plan('ENG-02')] }, async ({ page, safety }, info) => {
    only(info, ['laptop', 'phone']);
    await page.addInitScript(NO_WEBGL);
    await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);
    const s = await page.evaluate(NAV_STATE);
    const poster = await page.evaluate(POSTER);
    const models = safety.all.filter((r) => /\/models\/[^?]*\.glb/.test(r.url)).length;
    const navOk = info.project.name === 'phone' ? s.menu || s.navLinks >= 3 : s.navLinks >= 7;
    expect({ poster, navOk, sorry: s.sorry, models }, measured(`at 3 s: poster ${poster}; nav links ${s.navLinks}, menu ${s.menu}; 'Sorry' ${s.sorry}; ${models} .glb requests`, 'poster, navigation (7 links / a menu), no Sorry, 0 models')).toEqual({ poster: true, navOk: true, sorry: false, models: 0 });
  });

  test("[ENG] with the jellyfish model blocked, navigation and the hero render by 10 s with no 'Sorry' text", { tag: ['@target', '@timing'], annotation: [...finding("ENG-02: with animal2_v2.glb failing the laptop page is blank except 'Sorry WebGL loading error!'"), ...plan('ENG-02')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    await page.addInitScript(GL_SPY);
    let jellyAsked = 0;
    await page.route(MODEL_RE.jellyfish, (route) => { jellyAsked += 1; return route.abort('failed'); });
    test.setTimeout(150_000);
    await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded' });
    // Judged at 10 s and again at 40 s: the jellyfish loads late (deferred until idle since wave 0), so a failure
    // that blanks the page shows up after the first check.
    const judge = async (at) => {
      const st = await page.evaluate(NAV_STATE);
      const g0 = (await page.evaluate(GL_READ)).contexts.map((c) => c.draws);
      await page.waitForTimeout(500);
      const g1 = await page.evaluate(GL_READ);
      const hero = g1.contexts.some((c, i) => c.shown && c.draws > (g0[i] ?? 0)) || (await page.evaluate(POSTER));
      const navOk = info.project.name === 'phone' ? st.menu || st.navLinks >= 3 : st.navLinks >= 7;
      return { at, navOk, hero, sorry: st.sorry, nav: `${st.navLinks} links, menu ${st.menu}` };
    };
    await page.waitForTimeout(10_000);
    const a = await judge('10 s on /');
    // Then the section that shows the jellyfish (its load is deferred, so this is where the failure lands).
    if (info.project.name === 'laptop') await navItems(page).filter({ hasText: /^connect/i }).first().click().catch(() => {});
    else await openExperience(page, '/connect').catch(() => {});
    await page.waitForTimeout(15_000);
    const b = await judge('15 s on Connect');
    const ok = [a, b].every((r) => r.navOk && r.hero && !r.sorry);
    expect(ok, measured(`${[a, b].map((r) => `${r.at}: nav ${r.nav}; a canvas drawing or poster ${r.hero}; 'Sorry' ${r.sorry}`).join('; ')}; jellyfish requests aborted: ${jellyAsked}`, 'navigation, a drawing scene, no Sorry, on / at 10 s and on Connect')).toBe(true);
  });

  test('[ENG] after every canvas loses its WebGL context a poster shows within 1 s, and the scene draws again within 2 s of the restore', { tag: ['@target', '@timing'], annotation: [...finding('ENG-02: a lost GL context empties the hero with no message'), ...plan('ENG-02')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 120)));
    await page.addInitScript(GL_SPY);
    await openExperience(page, '/');
    await page.waitForTimeout(1500);
    await page.evaluate(() => { window.__lose = [...document.querySelectorAll('canvas')].map((c) => (c.getContext('webgl2') || c.getContext('webgl'))?.getExtension('WEBGL_lose_context')).filter(Boolean); window.__lose.forEach((e) => e.loseContext()); });
    let poster = false;
    try { await expect.poll(() => page.evaluate(POSTER), { timeout: 1000, intervals: [100] }).toBe(true); poster = true; } catch { /* measured */ }
    const before = (await page.evaluate(GL_READ)).contexts.reduce((a, c) => a + c.draws, 0);
    await page.evaluate(() => window.__lose.forEach((e) => e.restoreContext()));
    let redrawn = false;
    try { await expect.poll(async () => (await page.evaluate(GL_READ)).contexts.reduce((a, c) => a + c.draws, 0) > before, { timeout: 2000, intervals: [200] }).toBe(true); redrawn = true; } catch { /* measured */ }
    expect({ poster, redrawn, errors: errors.length }, measured(`poster within 1 s ${poster}; draws again within 2 s ${redrawn}; ${errors.length} uncaught errors (${errors[0] ?? ''})`, 'poster, redraw, no uncaught error')).toEqual({ poster: true, redrawn: true, errors: 0 });
  });

  // ---------------- MOT-03: render only what is visible ----------------
  test('[MOT] at rest on Mission and on Connect: fewer than 120 animation-frame callbacks per second and no draw call on a hidden canvas', { tag: ['@target', '@timing'], annotation: [...finding('MOT-03: 364-487 rAF callbacks per second at idle; the hidden Twin canvas draws 2,397 calls/s on Mission'), ...plan('MOT-03')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    await page.addInitScript(RAF_COUNTER);
    await page.addInitScript(GL_SPY);
    // A first-time visitor's page: no user activation (page.evaluate would give it one, and under 5a the first
    // activation starts the music, whose wave draws by design: 124-125 rAF/s here on 417b90d was that playing state).
    // Opened and read through CDP with userGesture false (lib/experience.mjs rawEval), default autoplay policy.
    const rows = [];
    for (const p of ['/', '/connect']) {
      await openExperienceNoGesture(page, p);
      await page.waitForTimeout(3500);
      const a = await rawEval(page, () => ({ raf: window.__raf, gl: null }));
      const g0 = await rawEval(page, GL_READ);
      await page.waitForTimeout(2500);
      const b = await rawEval(page, () => window.__raf);
      const g1 = await rawEval(page, GL_READ);
      const hiddenDraws = g1.contexts.reduce((s, c, i) => s + (!c.shown ? c.draws - (g0.contexts[i]?.draws ?? 0) : 0), 0);
      rows.push({ p, rafPerS: Math.round((b - a.raf) / 2.5), hiddenDraws });
    }
    const bad = rows.filter((r) => r.rafPerS >= 120 || r.hiddenDraws > 0);
    expect(bad.map((r) => r.p), measured(rows.map((r) => `${r.p}: ${r.rafPerS} rAF/s, ${r.hiddenDraws} hidden-canvas draws in 2.5 s`).join('; '), '< 120 rAF/s and 0 hidden draws on both')).toEqual([]);
  });

  test('[MOT] after 60 s without input, drawing and animation frames stop, and they resume on the next input', { tag: ['@target', '@timing'], annotation: [...finding('MOT-03: nothing pauses; a 60 s inactivity timer should stop every loop'), ...plan('MOT-03')] }, async ({ page }, info) => {
    only(info, ['laptop']);
    test.setTimeout(200_000);
    await page.addInitScript(RAF_COUNTER);
    await page.addInitScript(GL_SPY);
    // A first-time visitor's page, as in the row above: no activation, read with userGesture false (rawEval).
    await openExperienceNoGesture(page, '/');
    await page.waitForTimeout(62_000);
    const sample = async () => { const r0 = await rawEval(page, () => window.__raf); const d0 = (await rawEval(page, GL_READ)).contexts.reduce((a, c) => a + c.draws, 0); await page.waitForTimeout(2000); return { raf: (await rawEval(page, () => window.__raf)) - r0, draws: (await rawEval(page, GL_READ)).contexts.reduce((a, c) => a + c.draws, 0) - d0 }; };
    const idle = await sample();
    await page.mouse.move(400, 300); await page.mouse.move(600, 400);
    const resumed = await sample();
    // The same with music: one click starts it (5a), then 62 s with no input while tracks start and end by themselves.
    // A track starting or stopping is not input (MOT-03 A3 makes no exception for a page with music). The suite's
    // silent stub ends every 4 s, so the playlist changes track about 15 times in the minute: the strict form of "a
    // track changes by itself while the page is idle" (2026-11-20: since 317ba6c every play and pause woke the idle
    // pause, 250 rAF and 726 draws in 2 s on 4a087c4; fixed in 67329d9). The click is in the hero's empty space.
    await page.mouse.click(700, 600); await page.mouse.move(5, 5);
    await page.waitForTimeout(62_000);
    const music = await sample();
    const ok = idle.raf === 0 && idle.draws === 0 && resumed.draws > 0 && music.raf === 0 && music.draws === 0;
    expect(ok, measured(`after 62 s idle: ${idle.raf} rAF callbacks and ${idle.draws} draws in 2 s; after input: ${resumed.draws} draws; after one click that starts the music and 62 s with tracks changing by themselves: ${music.raf} rAF and ${music.draws} draws in 2 s`, '0 and 0 while idle, with or without music; drawing again after input')).toBe(true);
  });

  // ---------------- MOT-06: tiers and budgets ----------------
  test('[PERF] phone: the hero issues at most 150 draw calls per frame at rest', { tag: '@target', annotation: [...finding('MOT-06: the phone hero issues about 711 draw calls per frame at rest (R3F guidance: a few hundred at most); the wordmark and taglines are per-shape SVG meshes'), ...plan('MOT-06')] }, async ({ page }, info) => {
    only(info, ['phone']);
    await page.addInitScript(RAF_COUNTER);
    await page.addInitScript(GL_SPY);
    const n = await drawsPerFrame(page, '/');
    expect(n, measured(`${n} draw calls per frame on the phone hero`, '<= 150')).toBeLessThanOrEqual(150);
  });

  test('[PERF] laptop: the hero stays at 40 draw calls per frame or fewer at rest', { tag: '@guard', annotation: [...finding('MOT-06: the laptop hero issues about 18 draw calls per frame; the tier work must not raise it'), ...plan('MOT-06')] }, async ({ page }, info) => {
    only(info, ['laptop']);
    await page.addInitScript(RAF_COUNTER);
    await page.addInitScript(GL_SPY);
    const n = await drawsPerFrame(page, '/');
    expect(n, measured(`${n} draw calls per frame on the laptop hero`, '<= 40')).toBeLessThanOrEqual(40);
  });

  test('[ENG] the hero 3D scene is drawing within 20 s of a first visit', { tag: '@guard', annotation: [...finding('ENG-02, ENG-11, PERF-14, ENG-04: fail-safe rendering, a CSP (Draco needs wasm-unsafe-eval and blob: workers), model re-encoding and the Next 16 / R3F 9 move must not stop the hero from rendering'), ...plan('ENG-02', 'ENG-11', 'PERF-14', 'ENG-04')] }, async ({ page }) => {
    await page.addInitScript(GL_SPY);
    await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded' });
    await expect.poll(async () => { const g0 = (await page.evaluate(GL_READ)).contexts.map((c) => c.draws); await page.waitForTimeout(400); const g1 = await page.evaluate(GL_READ); return g1.contexts.some((c, i) => c.shown && c.draws > (g0[i] ?? 0)); }, { timeout: 20_000, intervals: [500], message: 'a visible WebGL canvas must be drawing' }).toBe(true);
  });

  // The trigger is deterministic: every animation frame is made at least 40 ms long (under 25 fps, a mid-range phone in
  // the 3D sections), switched on only after the first reading. 4x CPU throttling depended on machine load: this Mac
  // kept 60 fps at 4x, so the target passed or failed by the load of the moment.
  test('[PERF] the 3D canvas exposes its quality tier and DPR, and lowers the DPR within 5 s once frames take 40 ms', { tag: ['@target', '@timing'], annotation: [...finding('MOT-06: one pipeline with fixed settings on every device; no tier, no PerformanceMonitor'), ...plan('MOT-06')] }, async ({ page }, info) => {
    only(info, ['phone']);
    await page.addInitScript(() => {
      window.__slowFrames = false;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => raf((t) => { if (window.__slowFrames) { const end = performance.now() + 40; while (performance.now() < end) { /* a long frame */ } } cb(t); });
    });
    await openExperience(page, '/');
    const read = () => page.evaluate(() => { const el = document.querySelector('[data-tier][data-dpr], canvas[data-dpr]') ?? document.querySelector('[data-dpr]'); return el ? { tier: el.getAttribute('data-tier'), dpr: Number(el.getAttribute('data-dpr')) } : null; });
    const before = await read();
    let after = before;
    let fps = null;
    if (before) {
      await page.evaluate(() => { window.__slowFrames = true; });
      try { await expect.poll(async () => { after = await read(); return after && after.dpr < before.dpr; }, { timeout: 5000, intervals: [250] }).toBe(true); } catch { /* measured */ }
      fps = await page.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const tick = () => { n += 1; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else res(n); }; requestAnimationFrame(tick); }));
      await page.evaluate(() => { window.__slowFrames = false; });
    }
    const ok = Boolean(before?.tier) && Boolean(after) && after.dpr < before.dpr;
    expect(ok, measured(before ? `tier ${before.tier}, DPR ${before.dpr} -> ${after?.dpr} within 5 s of 40 ms frames (${fps} fps measured)` : 'no data-tier / data-dpr attribute on the 3D canvas', 'a tier and a DPR that drops within 5 s')).toBe(true);
  });

  // ---------------- MOT-12: the Influence Network comes to rest ----------------
  test('[MOT] the Influence Network graph comes to rest: at most one layout per 3 s from 30 s on', { tag: ['@target', '@timing'], annotation: [...finding('MOT-12: maxLayoutTimes 500000: about 60 layouts per second at 5, 30, 60 and 90 s with no input'), ...plan('MOT-12')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(120_000);
    await page.goto(`${SITE}/spectrum/influence-network`, { waitUntil: 'load' });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const layouts = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'LayoutCount')?.value ?? 0;
    await page.waitForTimeout(30_000);
    const a = await layouts();
    await page.waitForTimeout(3000);
    const b = await layouts();
    await cdp.detach().catch(() => {});
    expect(b - a, measured(`${b - a} layouts between 30 s and 33 s`, '<= 1')).toBeLessThanOrEqual(1);
  });

  // ---------------- MOT-14: GSAP hygiene ----------------
  test("[ENG] a walk through every section logs no GSAP or 'not found' console warning", { tag: '@target', annotation: [...finding("MOT-14: 11 'GSAP target not found' / 'Element not found' warnings on the laptop home at load, 1 on the phone"), ...plan('MOT-14')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    const warns = [];
    page.on('console', (m) => { if (/warn|error/.test(m.type()) && /GSAP|not found/i.test(m.text())) warns.push(m.text().slice(0, 80)); });
    await openExperience(page, '/');
    if (info.project.name === 'laptop') {
      for (const s of SECTIONS.slice(1)) { await navItems(page).filter({ hasText: s.label }).first().click().catch(() => {}); await waitScrollIdle(page, { quietMs: 900 }); }
    } else {
      await tapStart(page).catch(() => {});
      for (let i = 0; i < 6; i += 1) { await page.waitForTimeout(1200); if ((await phoneState(page)).arrows.some((a) => !a.up)) await tapNext(page).catch(() => {}); }
    }
    await page.waitForTimeout(1000);
    expect(warns.length, measured(`${warns.length} warnings (${[...new Set(warns)].slice(0, 3).join(' | ')}); ended on ${await activeSection(page)}`, '0')).toBe(0);
  });

  // ---------------- PERF-05: particles ----------------
  test('[PERF] a cold visit to / downloads no particle stencil and no p5 code while the visitor stays on the hero', { tag: '@target', annotation: [...finding('PERF-05: two copies of p5 (482 kB gzip) requested as soon as Home renders; 49 stencil PNGs (1.9 MiB) on laptops, 106 requests on phones'), ...plan('PERF-05')] }, async ({ visit }, info) => {
    only(info, ['laptop', 'phone']);
    const v = await visit('/');
    const stencils = v.requests.filter((r) => /\/imgs\/particle\//.test(r.url)).length;
    const scripts = [...new Set(v.requests.filter((r) => r.type === 'script' && r.url.startsWith(SITE)).map((r) => r.url))];
    let p5 = 0;
    for (const u of scripts) { const body = await (await siteFetch(u)).text(); if ((body.match(/p5\.Vector|\.createCanvas\(|noLoop\(\)/g)?.length ?? 0) > 3) p5 += 1; }
    expect({ stencils, p5 }, measured(`${stencils} requests under /imgs/particle/, ${p5} p5 chunks on the hero`, '0 and 0')).toEqual({ stencils: 0, p5: 0 });
  });

  // ---------------- VIS-03: a DOM wordmark ----------------
  test('[VIS] without WebGL, a DOM wordmark naming the fund is visible within 1 s of first contentful paint', { tag: ['@target', '@timing'], annotation: [...finding('VIS-03: the wordmark is a 512 px WebGL texture; nothing branded in the DOM for first paint or the no-WebGL case'), ...plan('VIS-03')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    await page.addInitScript(NO_WEBGL);
    await page.addInitScript(() => { window.__fcp = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') window.__fcp = e.startTime; }).observe({ type: 'paint', buffered: true }); });
    // What the row reads (the performance worker, 2026-11-20, the recorded comparison): an
    // h1 whose text names the fund ("Immortal Dragons" or 不朽真龙), counted as visible when it holds an svg or img drawn
    // at least 120x16 px, inside the window, at opacity 0.5 or more. Since 0857557 the h1 is `display: contents` (its own
    // box 0x0), the name is in a visually hidden span and the two wordmark pictures are aria-hidden without a label
    // (54ed7a9), so reading a named picture missed the poster that 417b90d draws 78-90 ms after navigation. The first
    // visible moment is stamped in the page on every frame from document start, not polled.
    await page.addInitScript(() => {
      window.__wordmarkAt = 0;
      // Never drawn: the one shared rule (lib/hidden.mjs), read when a frame is judged (this script may run first).
      const hidden = (el) => { if (!window.__idlifeHidden) throw new Error('harness: window.__idlifeHidden is missing'); return window.__idlifeHidden(el); };
      const vis = (el) => { const r = el.getBoundingClientRect(); if (r.width < 120 || r.height < 16 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth || hidden(el)) return false; for (let q = el; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.5) return false; } return true; };
      const look = () => {
        if (window.__wordmarkAt) return;
        const h1s = [...document.querySelectorAll('h1')].filter((h) => /immortal dragons|不朽真龙/i.test(h.textContent ?? ''));
        if (h1s.some((h) => [...h.querySelectorAll('svg, img')].some(vis))) { window.__wordmarkAt = performance.now(); return; }
        if (performance.now() < 8000) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded' });
    let at = 0;
    try { await expect.poll(async () => { at = await page.evaluate(() => window.__wordmarkAt); return at > 0; }, { timeout: 8000, intervals: [100] }).toBe(true); } catch { /* measured */ }
    // The paint entry can arrive after the wordmark is already on screen (the poster paints that early), so wait for
    // it before judging; a wordmark seen before first contentful paint counts as 0 ms after it.
    let fcp = 0;
    try { await expect.poll(async () => { fcp = await page.evaluate(() => window.__fcp); return fcp > 0; }, { timeout: 5000, intervals: [100] }).toBe(true); } catch { /* measured */ }
    const delay = at && fcp ? Math.max(0, Math.round(at - fcp)) : null;
    expect(delay !== null && delay <= 1000, measured(at ? `wordmark visible ${delay} ms after FCP (${Math.round(fcp)} ms)` : 'no visible DOM wordmark naming the fund within 8 s', '<= 1000 ms after FCP')).toBe(true);
  });
});
