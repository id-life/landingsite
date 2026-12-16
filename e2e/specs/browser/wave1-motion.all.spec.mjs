// Wave-1 tests the motion, design-system and 3D workers asked for (2026-11-16): the reduced-motion mode at rest, the
// Motion switch beside the logo, menu taps during a phone transition, the far-jump cover, and a browser without AVIF.
// Each test picks its devices.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, contentChars, expectSectionInView, navItems, openExperience, phoneState, screenTexts, tapNext, tapStart, waitScrollIdle } from '../../lib/experience.mjs';
import { waitStable } from '../../lib/phone.mjs';
import { SECTIONS } from '../../lib/site.mjs';

const only = (info, names, why) => test.skip(!names.includes(info.project.name), why ?? `${names.join(' and ')} only`);
const MIN_CONTENT_CHARS = 30; // a section at rest shows at least a heading and a line of its own text

/**
 * Walk the phone deck from the hero with START and the next arrow, calling onRest(path, step) at every rest. A phone
 * section can take several next taps (Portfolio, Insights and Spectrum page through their content), so a walk counts
 * taps, not sections, and ends at Connect's last step or when no next arrow is left. Returns the paths reached.
 */
async function walkPhone(page, onRest, { maxSteps = 24 } = {}) {
  const reached = [];
  await tapStart(page);
  for (let i = 0; i < maxSteps; i += 1) {
    await waitStable(page, { quietMs: 1000, maxMs: 8000 });
    const s = await phoneState(page);
    if (!reached.includes(s.path)) reached.push(s.path);
    await onRest(s.path, i);
    if (!s.arrows.some((a) => !a.up)) break;
    await tapNext(page);
  }
  return reached;
}

// ---------------- MOT-02: the reduced-motion mode at rest ----------------
test.describe('reduced motion at rest', () => {
  test.use({ reducedMotion: 'reduce' });
  test('[MOT] with reduced motion every section shows its content at rest, reached by the deck\'s own navigation', { tag: '@guard', annotation: [...finding('w1-motion: with reduced motion Portfolio, Spectrum and phone Insights each came up empty or stuck at their entrance start state at some point'), ...plan('MOT-02')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(240_000);
    await openExperience(page, '/');
    const rows = [];
    const read = async (name) => {
      await waitStable(page, { quietMs: 1000, maxMs: 8000 });
      rows.push({ name, path: new URL(page.url()).pathname, texts: await screenTexts(page) });
    };
    await read('Mission');
    if (info.project.name === 'laptop') {
      for (const s of SECTIONS.slice(1)) {
        await navItems(page).filter({ hasText: s.label }).first().click();
        await expectSectionInView(page, s.id);
        await waitScrollIdle(page);
        await read(s.name);
      }
    } else {
      // Every rest of the walk counts, not only each section's first: phone Insights came up empty on a later step.
      const reached = await walkPhone(page, async (path, i) => {
        rows.push({ name: `${path} step ${i}`, path, texts: await screenTexts(page) });
      });
      const missing = SECTIONS.slice(1).map((s) => s.href).filter((h) => !reached.includes(h));
      expect(missing, `the walk should reach every section (reached ${reached.join(', ')})`).toEqual([]);
    }
    // A rest's own content: the visible text that is not on every rest (fixed UI drops out, lib/experience.mjs).
    const chars = contentChars(rows.map((r) => r.texts));
    rows.forEach((r, i) => { r.chars = chars[i]; });
    const empty = rows.filter((r) => r.chars < MIN_CONTENT_CHARS);
    expect(empty.map((r) => r.name), measured(rows.map((r) => `${r.name} ${r.chars}`).join(', '), `every rest >= ${MIN_CONTENT_CHARS} visible characters of its own (text on every rest, the fixed UI, excluded)`)).toEqual([]);
  });
});

// ---------------- The phone header's controls fit beside the logo ----------------
// Narrowed 2026-11-16: it was '[MOT] phone: the Motion switch does not overlap the logo at 320, 360 and 390 px wide'.
// The switch is gone at the owner's word ("I do not want a motion switch"); what it also protected stays: on narrow
// phones no header control overlaps the logo, and every one stays inside the window.
test('[RWD] phone: no header control overlaps the logo, and each stays inside the window, at 320, 360 and 390 px wide', { tag: '@guard', annotation: [...finding('round f: the phone bar crowded the logo at 320 px; the owner removed the Motion switch on 2026-11-16'), ...plan('RWD-08')] }, async ({ browser }, info) => {
  only(info, ['phone'], 'drives its own phone widths from the phone project');
  test.setTimeout(240_000);
  const rows = [];
  for (const [width, height] of [[320, 568], [360, 740], [390, 844]]) {
    const g = await guardedContext(browser, info.project.use, info.workerIndex, `phone header ${width}`, { viewport: { width, height } });
    try {
      const page = await g.context.newPage();
      await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
      await openExperience(page, '/');
      const r = await page.evaluate(() => {
        const bar = document.querySelector('#mobile-nav') ?? document.querySelector('header');
        const logo = bar?.querySelector('svg, img');
        if (!bar || !logo) return { found: false };
        const b = logo.getBoundingClientRect();
        const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
        const vis = (e) => { const q = e.getBoundingClientRect(); if (q.width < 2 || q.height < 2 || hidden(e)) return false; for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.1) return false; } return true; };
        const controls = [...bar.querySelectorAll('button, a[href], [role="button"]')].filter(vis).filter((c) => !c.contains(logo));
        const out = controls.map((c) => {
          const a = c.getBoundingClientRect();
          const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)); const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          return { name: (c.getAttribute('aria-label') || c.textContent || c.tagName).trim().slice(0, 16), overlap: Math.round(ix * iy), inside: a.left >= -0.5 && a.right <= innerWidth + 0.5 };
        });
        return { found: true, controls: out };
      });
      rows.push({ width, ...r });
      await page.close();
    } finally { await g.close(); }
  }
  const bad = rows.filter((r) => !r.found || r.controls.some((c) => c.overlap > 0 || !c.inside));
  expect(bad.map((r) => r.width), measured(rows.map((r) => (r.found ? `${r.width} px: ${r.controls.map((c) => `${c.name} ${c.overlap ? `overlaps ${c.overlap} px²` : 'clear'}${c.inside ? '' : ' past the edge'}`).join(', ')}` : `${r.width} px: header or logo not found`)).join('; '), 'no control overlaps the logo, every control inside the window, at every width')).toEqual([]);
});

// ---------------- MOT-01: retargeting and the far-jump cover ----------------
test('[MOT] phone: a menu tap during a section transition retargets, and the URL names the section shown', { tag: '@target', annotation: [...finding('w1-motion: a second menu choice mid-transition must win, and the URL must follow the section on screen'), ...plan('MOT-01')] }, async ({ page }, info) => {
  only(info, ['phone'], 'phone tree');
  await openExperience(page, '/');
  const openMenu = () => page.locator('#mobile-nav button[aria-label*="menu" i], #mobile-nav div.ml-5').first().click();
  const item = (label) => page.locator('div.uppercase.text-center, nav a, [role="menu"] a, [role="dialog"] a').filter({ hasText: new RegExp(`^\\s*${label}`, 'i') }).filter({ visible: true }).first();
  await openMenu();
  await item('spectrum').tap({ timeout: 5000 });
  await page.waitForTimeout(250); // the first transition is under way (its theme change starts at once)
  await openMenu();
  await item('portfolio').tap({ timeout: 5000 });
  await waitStable(page, { quietMs: 1200, maxMs: 10_000 });
  const r = { path: new URL(page.url()).pathname, shown: await activeSection(page) };
  expect(r, measured(`after Spectrum then Portfolio mid-transition: URL ${r.path}, section on screen ${r.shown}`, 'URL /portfolio with portfolio_page on screen')).toEqual({ path: '/portfolio', shown: 'portfolio_page' });
});

test('[MOT] a far nav jump shows no single-frame jump over 25 % of the viewport, and its cover never covers the nav', { tag: '@target', annotation: [...finding('w1-motion: a jump of two or more sections fades a cover in the target\'s theme, jumps under it and fades it out; the nav stays on top'), ...plan('MOT-01')] }, async ({ page }, info) => {
  only(info, ['laptop'], 'desktop deck');
  await openExperience(page, '/');
  await waitScrollIdle(page);
  // Per animation frame: where Mission's section is (a jump moves every section by the same amount), how opaque the
  // cover is, and whether the cover is above any nav item (hit-tested with its pointer-events switched on for that
  // instant and restored before the frame paints).
  await page.evaluate(() => {
    const rec = { frames: [], done: false };
    window.__far = rec;
    const nav = document.querySelector('#nav'); const ref = document.getElementById('vision_page');
    const t0 = performance.now();
    const tick = () => {
      const cover = document.querySelector('[data-section-cover]');
      const cs = cover ? getComputedStyle(cover) : null;
      const op = cs && cs.visibility !== 'hidden' ? +cs.opacity : 0;
      let covered = false;
      if (cover && op > 0.05 && nav) {
        const prev = cover.style.pointerEvents; cover.style.pointerEvents = 'auto';
        for (const a of nav.querySelectorAll('a')) { const r = a.getBoundingClientRect(); if (r.width < 2) continue; if (document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === cover) { covered = true; break; } }
        cover.style.pointerEvents = prev;
      }
      rec.frames.push({ t: Math.round(performance.now() - t0), top: ref ? ref.getBoundingClientRect().top : 0, op, covered });
      if (performance.now() - t0 < 4000) requestAnimationFrame(tick); else rec.done = true;
    };
    requestAnimationFrame(tick);
  });
  await navItems(page).filter({ hasText: /^connect/i }).first().click();
  await expect.poll(() => page.evaluate(() => window.__far.done), { timeout: 15_000 }).toBe(true);
  const { frames, vh } = await page.evaluate(() => ({ frames: window.__far.frames, vh: innerHeight }));
  let worst = 0; let coveredFrames = 0;
  for (let i = 1; i < frames.length; i += 1) {
    const visible = Math.min(frames[i].op, frames[i - 1].op) < 0.9; // a jump under an opaque cover is not seen
    if (visible) worst = Math.max(worst, Math.abs(frames[i].top - frames[i - 1].top) / vh);
    if (frames[i].covered) coveredFrames += 1;
  }
  const path = new URL(page.url()).pathname;
  // The recording must have seen the jump: Mission's section travels at least one viewport between the first and the
  // last frame (else a 0 % worst move would only mean nothing was measured).
  const travel = Math.abs(frames.at(-1).top - frames[0].top) / vh;
  const coverSeen = frames.some((f) => f.op > 0.5);
  const r = { arrived: path === '/connect', recorded: travel >= 1, bigJump: worst > 0.25, coveredFrames };
  expect(r, measured(`${frames.length} frames; Mission travelled ${travel.toFixed(1)} viewports; cover ${coverSeen ? 'seen' : 'never above 0.5 opacity'}; largest visible frame-to-frame move ${(worst * 100).toFixed(1)} % of the viewport; cover above a nav item on ${coveredFrames} frames; URL ${path}`, '<= 25 %, 0 frames, /connect')).toEqual({ arrived: true, recorded: true, bigJump: false, coveredFrames: 0 });
});

// ---------------- PERF-14 / ENG-02: a browser without AVIF ----------------
// The models' textures are AVIF with EXT_texture_avif required, so a browser that cannot decode AVIF (Safari 15 and
// older, inside the support matrix's "latest two major versions") gets each model's error boundary. Emulated: the
// AVIF decode test three.js runs fails, and image requests no longer advertise image/avif.
const NO_AVIF = () => {
  const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true,
    get() { return d.get.call(this); },
    set(v) { d.set.call(this, typeof v === 'string' && v.startsWith('data:image/avif') ? 'data:image/png;base64,AAAA' : v); },
  });
};
test('[ENG] without AVIF support the experience still loads, every section is reached and no error text shows', { tag: '@target', annotation: [...finding('w1-3d second pass: the model textures are AVIF with EXT_texture_avif required; a browser without AVIF gets the model\'s error boundary, not the model'), ...plan('PERF-14', 'ENG-02')] }, async ({ page }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(180_000);
  await page.addInitScript(NO_AVIF);
  await page.route(/\.(png|jpe?g|webp|avif|gif)(\?|$)|\/_next\/image/, (route) => route.fallback({ headers: { ...route.request().headers(), accept: 'image/webp,image/png,image/*;q=0.8,*/*;q=0.5' } }));
  const avifErrors = [];
  page.on('console', (m) => { if (/AVIF required by asset but unsupported/i.test(m.text())) avifErrors.push(m.text().slice(0, 80)); });
  page.on('pageerror', (e) => { if (/AVIF/i.test(String(e.message))) avifErrors.push(String(e.message).slice(0, 80)); });
  let loaded = false;
  try { await openExperience(page, '/'); loaded = true; } catch { /* measured */ }
  const reached = [];
  if (loaded) {
    if (info.project.name === 'laptop') {
      for (const s of SECTIONS.slice(1)) {
        try { await navItems(page).filter({ hasText: s.label }).first().click({ timeout: 10_000 }); await expectSectionInView(page, s.id, 10_000); reached.push(s.name); } catch { break; }
      }
    } else {
      let paths = [];
      try { paths = await walkPhone(page, async () => {}); } catch { /* measured */ }
      for (const s of SECTIONS.slice(1)) if (paths.includes(s.href)) reached.push(s.name);
    }
  }
  const errorText = await page.evaluate(() => /Sorry WebGL loading error|Application error|Something went wrong/i.test(document.body.innerText)).catch(() => true);
  const r = { loaded, reached: reached.length, errorText };
  expect(r, measured(`loaded ${loaded}; reached ${reached.length}/6 sections after Mission (${reached.join(', ') || 'none'}); error text ${errorText}; ${avifErrors.length} "AVIF unsupported" errors (the emulation took effect: ${avifErrors.length > 0})`, 'loads, all 6 reached, no error text')).toEqual({ loaded: true, reached: 6, errorText: false });
});

