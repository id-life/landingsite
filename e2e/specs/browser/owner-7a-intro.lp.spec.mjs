// The owner's 7A put back ("keep your full-screen loader and intro"), as the answers checker of a95e876 measured it
// (the lead, 2026-11-19; the recorded comparison, item 7A). With WebGL:
// - no frame before the loader shows the hero's poster, the wordmark, the tagline or the header (opacity above 0.01):
//   on a95e876 a still hero picture shows for 0 to about 430 ms before the loader; on his site nothing does;
// - a second visit in the same profile plays the intro again: the loader shows again, and the wordmark and the header
//   come in at the same times after the loader's end as on the first visit (within 100 ms); on a95e876 a repeat visit
//   skips the fly-in and cross-fades the settled hero instead;
// - the header's fade (the laptop's bar, the phone's header) starts within 50 ms of his, both counted from the frame in
//   which the loader leaves the DOM (the performance worker's reader, 2026-11-20: recorded comparison). His site's visits are read in the same run, one after each of the
//   build's, so both share the machine's load (IDLIFE_ORIGINAL_SITE, default http://127.0.0.1:4540, a local build only).
//   Counted from the loader's opacity instead, the build read about 60 ms late: the build's loader fades to nothing about
//   70 ms before it leaves the DOM, his about 15 ms, and the intro starts when it leaves on both.
// Every frame is read in the page (requestAnimationFrame from the document's start), so nothing between two reads is
// missed. The two existing no-WebGL rows stay where they are.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { openExperience, POPUP_OPEN } from '../../lib/experience.mjs';
import { ORIGINAL, ORIGINAL_IS_LOCAL, SITE } from '../../lib/site.mjs';

const WAITING = { type: 'waited', description: 'the 7A put-back (merged in merge/w1-b4 f0d9a03, not built on 4583 a95e876)' };
const MIN_FLY_IN = 0.02; // a fly-in moves the screen at +400 ms at least this far from settled (mean grey difference, 0 to 1)
const HEADER_WITHIN_MS = 50;
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);

/** Init script: every frame for 9 s, what is drawn: the loader, the header, the hero wordmark, the tagline, a poster. */
const FRAMES = () => {
  const F = (window.__frames = []); const t0 = performance.now();
  const op = (e) => { let o = 1; for (let q = e; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return 0; o *= parseFloat(c.opacity); } return o; };
  const inView = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const most = (els) => els.filter(inView).reduce((m, e) => Math.max(m, op(e)), 0);
  const tick = () => {
    if (document.body) {
      const loader = [...document.querySelectorAll('[class*="z-[500]"]')].some((e) => { const r = e.getBoundingClientRect(); return r.width > innerWidth * 0.5 && r.height > innerHeight * 0.5 && op(e) > 0.05; });
      const s = {
        loader,
        inDom: [...document.querySelectorAll('svg[viewBox="0 0 106 62"]')].some((x) => x.closest('[class*="z-[500]"]')),
        header: most([...document.querySelectorAll('#nav, #mobile-nav, header')]),
        wordmark: most([...document.querySelectorAll('svg[viewBox="0 0 277 58"]')].filter((e) => e.getBoundingClientRect().width > innerWidth / 5)),
        tagline: most([...document.querySelectorAll('svg[viewBox="0 0 650 27"]')]),
        // A picture counts only where it is on top at its centre (or cannot be hit-tested): on his site an 800x400 picture
        // sits under the page's fixed background (div.base-background) before the loader, in the DOM at opacity 1 and
        // not drawn (the screenshots of 2026-11-19).
        poster: most([...document.querySelectorAll('img')].filter((e) => { const r = e.getBoundingClientRect(); if (r.width <= innerWidth / 2) return false; if (getComputedStyle(e).pointerEvents === 'none') return true; const h = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))); return Boolean(h) && (h === e || e.contains(h)); })),
      };
      const last = F[F.length - 1];
      const key = (x) => `${x.loader}|${x.inDom}|${x.header.toFixed(2)}|${x.wordmark.toFixed(2)}|${x.tagline.toFixed(2)}|${x.poster.toFixed(2)}`;
      if (!last || key(last) !== key(s)) F.push({ t: Math.round(performance.now() - t0), ...s });
    }
    if (performance.now() - t0 < 9000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
/** The screen as a 64x40 grey thumbnail (0 to 255 per cell), from a screenshot: the dragon's fly-in is drawn on a WebGL
 *  canvas, which no DOM read sees. */
async function thumb(page) {
  const png = await page.screenshot({ type: 'png', animations: 'allow', scale: 'css' }).catch(() => null);
  if (!png) return null;
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 40;
    const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0, 64, 40);
    const d = ctx.getImageData(0, 0, 64, 40).data; const g = [];
    for (let i = 0; i < d.length; i += 4) g.push(Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]));
    return g;
  }, png.toString('base64')).catch(() => null);
}
/** The hero's motion after the loader's end: the screen at +400 and +900 ms against the settled screen at +4500 ms (the
 *  fly-in takes 0.21 + 2.1 s), as the mean absolute difference of the thumbnails (0 to 1). The fly-in moves the dragon
 *  across most of the screen; a visit that skips it is already (nearly) settled at +400 ms. `late` is how late each
 *  early screenshot came (ms). */
async function heroMotion(page) {
  let ended = false;
  for (const t = Date.now(); Date.now() - t < 9000 && !ended;) {
    ended = await page.evaluate(() => { const F = window.__frames || []; const s = F.findIndex((f) => f.loader); return s >= 0 && F.slice(s).some((f) => !f.loader); }).catch(() => false);
    if (!ended) await page.waitForTimeout(30);
  }
  if (!ended) return null;
  const t0 = Date.now(); const shots = {};
  for (const at of [400, 900, 4500]) {
    await page.waitForTimeout(Math.max(0, at - (Date.now() - t0)));
    const late = Date.now() - t0 - at; shots[at] = { late, grey: await thumb(page) };
  }
  const diff = (a, b) => (a && b ? Math.round((a.reduce((sum, x, i) => sum + Math.abs(x - b[i]), 0) / a.length / 255) * 10000) / 10000 : null);
  return { early: diff(shots[400].grey, shots[4500].grey), mid: diff(shots[900].grey, shots[4500].grey), late: [shots[400].late, shots[900].late] };
}
/** From a visit's frames: when the loader came and went, what showed before it, and when each part came in after it. */
function readVisit(F) {
  const start = F.find((f) => f.loader); const faded = start ? F.find((f) => f.t > start.t && !f.loader) : null;
  // The loader's end: the frame in which it leaves the DOM (as the performance worker's reader); `faded` is the first
  // frame in which it is no longer drawn above 0.05 ("off the screen"), the same frame as `end` when it stays drawn
  // until it leaves (his), earlier when it fades out first.
  const end = start ? F.find((f) => f.t > start.t && !f.inDom) : null;
  const before = start ? F.filter((f) => f.t < start.t) : F;
  const shown = ['poster', 'wordmark', 'tagline', 'header'].map((k) => { const f = before.find((x) => x[k] > 0.01); return f ? `${k} at ${f.t} ms (opacity ${f[k].toFixed(2)})` : null; }).filter(Boolean);
  const after = (k) => { if (!end) return null; const f = F.find((x) => x.t >= end.t && x[k] > 0.01); return f ? f.t - end.t : null; };
  return { loaderAt: start?.t ?? null, loaderEnd: end?.t ?? null, loaderFaded: faded?.t ?? null, shownBefore: shown, wordmarkAfter: after('wordmark'), headerAfter: after('header') };
}

test.describe('7A: the loader and the intro, as on his site', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('[MOT] with WebGL: nothing of the hero or the header before the loader; a second visit and a reload play the intro again; the header\'s fade within 50 ms of his site\'s, read in the same run', {
    // Also the @target of MOT-04, PERF-02 and PERF-13 (the lead, 2026-11-20): their "interactive within 3 s" is
    // overruled by 7A, and what remains of them, the intro finishing sooner behind his loader, is this row's reading of
    // the loader's end against his median in the same run (wave-gate.mjs counts a guard tagged @target as both).
    tag: ['@guard', '@target'], annotation: [WAITING, ...finding('the answers checker of a95e876, 2026-11-19 (7A): a still hero picture 0 to about 430 ms before the loader; a repeat visit without the fly-in; his site: blank until the loader, the intro on every visit'), ...plan('MOT-01', 'MOT-04', 'PERF-02', 'PERF-13')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(360_000);
    const rows = []; const seen = [];
    const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, '7A intro');
    try {
      await g.context.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
      await g.context.addInitScript(FRAMES);
      // Three visits in one browser profile (its cookies and localStorage): a new tab, a second new tab, and a reload of
      // that second tab (which keeps its sessionStorage too), so a skip remembered in either storage shows.
      const visits = []; const his = []; const HOW = ['a new tab', 'a second new tab', 'a reload of that tab'];
      const local = ORIGINAL_IS_LOCAL;
      if (!local) rows.push(`harness: IDLIFE_ORIGINAL_SITE ${ORIGINAL} is not a local build`);
      const h = local ? await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, '7A his site') : null;
      try {
        if (h) { await h.context.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} }); await h.context.addInitScript(FRAMES); }
        let page = null; let hp = null;
        /** One visit at `url` on `pg` (null: a new tab of `ctx`; else a reload of it), its frames and (build only) the fly-in. */
        const visit = async (ctx, pg, v, url, withMotion) => {
          if (v < 3) { if (pg) await pg.close(); pg = await ctx.newPage(); }
          // A control, by hand only: IDLIFE_7A_CONTROL=reduce asks the build's later visits for reduced motion, which makes
          // the site skip the fly-in (shouldSkipIntro), so the motion read below must go red on them.
          if (withMotion && v === 2 && process.env.IDLIFE_7A_CONTROL === 'reduce') await pg.emulateMedia({ reducedMotion: 'reduce' });
          const started = Date.now();
          if (v < 3) await pg.goto(`${url}/`, { waitUntil: 'commit', timeout: 60_000 });
          else await pg.reload({ waitUntil: 'commit', timeout: 60_000 });
          const motion = withMotion ? await heroMotion(pg) : null;
          await pg.waitForTimeout(Math.max(0, 9500 - (Date.now() - started)));
          return { pg, r: { ...readVisit(await pg.evaluate(() => window.__frames)), motion } };
        };
        for (let v = 1; v <= 3; v += 1) {
          const b = await visit(g.context, page, v, SITE, true); page = b.pg;
          const webgl = await page.evaluate(() => { try { return Boolean(document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl')); } catch { return false; } });
          if (!webgl) { rows.push(`harness: no WebGL in this browser (visit ${v})`); break; }
          visits.push(b.r);
          // His site's visit of the same kind right after, so both share the machine's load.
          if (h) { const o = await visit(h.context, hp, v, ORIGINAL, false); hp = o.pg; his.push(o.r); }
        }
        if (page) await page.close(); if (hp) await hp.close();
      } finally { if (h) await h.close(); }
      for (const [i, r] of visits.entries()) {
        const v = `visit ${i + 1} (${HOW[i]})`;
        if (r.loaderAt === null) { rows.push(`${v}: no loader seen`); continue; }
        if (r.shownBefore.length) rows.push(`${v}: before the loader (at ${r.loaderAt} ms): ${r.shownBefore.join(', ')}`);
        // The loader's exit as his (the lead, 2026-11-20, b747ae7): he fades only its logo and keeps its background
        // drawn until it leaves the DOM; the build before b747ae7 faded the whole overlay, 83 to 100 ms of no loader
        // before it left. `loaderFaded` is the first frame the overlay is drawn at 0.05 or less, `loaderEnd` the first
        // without it in the DOM: more than one frame (20 ms) between them is a loader gone before it left.
        if (r.loaderFaded != null && r.loaderEnd != null && r.loaderEnd - r.loaderFaded > 20) rows.push(`${v}: the loader's background stopped being drawn ${r.loaderEnd - r.loaderFaded} ms before the loader left the DOM (his keeps it drawn until it leaves)`);
        seen.push(`${v}: loader ${r.loaderAt} ms, off the screen ${r.loaderFaded} ms, out of the DOM ${r.loaderEnd} ms, then the wordmark at +${r.wordmarkAfter} ms and the header at +${r.headerAfter} ms; the screen against the settled one ${r.motion ? `${r.motion.early} at +400 ms, ${r.motion.mid} at +900 ms (shots ${r.motion.late.join('/')} ms late)` : 'not read'}`);
      }
      const [a] = visits;
      if (a && a.motion?.early != null && a.motion.early < MIN_FLY_IN) rows.push(`the first visit's screen at +400 ms was already as settled (difference ${a.motion.early}, under ${MIN_FLY_IN}): no fly-in`);
      for (const [i, b] of visits.entries()) {
        if (i === 0 || a.loaderEnd === null || b.loaderAt === null) continue;
        const v = `visit ${i + 1} (${HOW[i]})`;
        // The fly-in itself (the dragon, on the canvas): a later visit's screen must be as far from settled at +400 ms as
        // the first visit's (at least half).
        if (a.motion?.early == null || b.motion?.early == null) rows.push(`harness: the hero's motion not read on visit 1 and ${v}`);
        else if (a.motion.early >= MIN_FLY_IN && b.motion.early < a.motion.early / 2) rows.push(`${v}: the screen at +400 ms already as settled (difference ${b.motion.early}, the first visit's ${a.motion.early}): the fly-in not played again`);
        // A part read on neither visit is not judged here (the laptop deck keeps the DOM wordmark at opacity 0 and draws
        // it elsewhere, so both read null there; the fly-in read above covers the screen); read on one visit only is red.
        for (const k of ['wordmarkAfter', 'headerAfter']) if (a[k] === null && b[k] === null) { if (i === 1) seen.push(`the ${k.replace('After', '')} not read from the DOM`); }
        else if (a[k] === null || b[k] === null || Math.abs(a[k] - b[k]) > 100) rows.push(`${v}: the ${k.replace('After', '')} came in at +${b[k]} ms after its loader, the first visit's at +${a[k]} ms (the intro not played again)`);
      }
      // The header's fade (the laptop's bar, the phone's header) against his, both from the loader leaving the DOM.
      const hisAt = his.map((x) => x.headerAfter).filter((x) => x != null).sort((x, y) => x - y);
      const hisMid = hisAt.length ? hisAt[Math.floor(hisAt.length / 2)] : null;
      seen.push(`his site (${ORIGINAL}), interleaved: ${his.map((x, i) => `visit ${i + 1}: loader off the screen ${x.loaderFaded} ms, out of the DOM ${x.loaderEnd} ms, the header at +${x.headerAfter} ms`).join('; ') || 'not read'}`);
      if (local && hisMid === null) rows.push(`harness: his site's header not read after its loader (${his.length} visits)`);
      else if (hisMid !== null) for (const [i, r] of visits.entries()) if (r.headerAfter == null || Math.abs(r.headerAfter - hisMid) > HEADER_WITHIN_MS) rows.push(`visit ${i + 1} (${HOW[i]}): the ${info.project.name === 'laptop' ? 'bar' : 'header'}'s fade began ${r.headerAfter} ms after the loader left the DOM (his, the same run: ${hisMid} ms, of ${hisAt.join('/')})`);
    } finally { await g.close(); }
    test.info().annotations.push({ type: 'measured-detail', description: seen.join('; ') || 'nothing read' }); // kept with a red result too
    expect(rows, measured(rows.length ? rows.join('; ') : seen.join('; '), 'nothing of the hero or the header before the loader; the second visit\'s and the reload\'s intro as the first\'s (within 100 ms, the fly-in at least half as far from settled at +400 ms); the header\'s fade (the laptop\'s bar) within 50 ms of his, from the loader leaving the DOM, his read in the same run')).toEqual([]);
  });

  test('[CON] the subscribe field draws no "Email" label, on either version (his field has none)', {
    tag: ['@guard'], annotation: [{ type: 'waited', description: 'the Email label removed (merged in merge/w1-b4 f0d9a03, not built on 4583 a95e876)' }, ...finding('the answers checker of a95e876, 2026-11-19 (C8, item c): a visible "Email" label in the subscribe popup\'s field, text his site never served'), ...plan('CON-02')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(120_000);
    const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, 'email label');
    try {
      // The popup as a first visit gets it (no dismissal key): it opens by itself when the intro ends (the owner's 5c);
      // if it has not in 15 s, the header's SUBSCRIBE opens it.
      const page = await g.context.newPage();
      await openExperience(page, '/');
      for (const t0 = Date.now(); Date.now() - t0 < 15_000 && !(await page.evaluate(POPUP_OPEN).catch(() => false));) await page.waitForTimeout(250);
      if (!(await page.evaluate(POPUP_OPEN).catch(() => false))) {
        const btn = page.getByRole('button', { name: /^subscribe$/i }).filter({ visible: true }).first();
        if (await btn.count()) { if (info.project.name === 'phone') await btn.tap().catch(() => {}); else await btn.click().catch(() => {}); }
        await page.waitForTimeout(2500);
      }
      // The popup is the subscribe footer (lib/experience.mjs POPUP_OPEN: a .page-footer headed "Subscribe", its form on
      // the screen); only an "Email" drawn inside it counts. Any other "Email" in the page is named in the detail with
      // where it is, never judged here.
      const open = await page.evaluate(POPUP_OPEN).catch(() => false);
      const r = await page.evaluate(() => {
        const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
        const op = (e) => { let o = 1; for (let q = e; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return 0; o *= parseFloat(c.opacity); } return o; };
        const where = (e) => { const h = e.closest('[id]'); const r = e.getBoundingClientRect(); return `${e.tagName.toLowerCase()} in ${h ? `#${h.id}` : 'no id'}${e.closest('form') ? ', a form' : ''} at ${Math.round(r.left)},${Math.round(r.top)}`; };
        const popups = [...document.querySelectorAll('.page-footer')].filter((p) => [...p.querySelectorAll('h2,h3')].some((h) => /^\s*subscribe\s*$/i.test(h.textContent)) && p.getBoundingClientRect().width > 0 && op(p) > 0.3);
        const field = popups.flatMap((p) => [...p.querySelectorAll('input')]).find((i) => /mail/i.test(`${i.type} ${i.name} ${i.placeholder} ${i.getAttribute('aria-label') || ''}`) && i.getBoundingClientRect().width > 0 && op(i) > 0.5);
        const emails = [...document.querySelectorAll('label, span, p, div')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() === 'Email') && !hidden(e) && op(e) > 0.05); // a screen reader's label (sr-only) is not drawn: the one shared rule (lib/hidden.mjs)
        const inside = emails.filter((e) => popups.some((p) => p.contains(e))).map((e) => `${where(e)}, opacity ${op(e).toFixed(2)}`);
        const elsewhere = emails.filter((e) => !popups.some((p) => p.contains(e))).map((e) => `${where(e)}, opacity ${op(e).toFixed(2)}`);
        return { field: Boolean(field), labels: inside, elsewhere };
      });
      test.info().annotations.push({ type: 'measured-detail', description: `popup open: ${open}; "Email" outside the popup: ${r.elsewhere.join('; ') || 'none'}` });
      const ok = open && r.field;
      expect(ok ? r.labels : ['no subscribe popup with its field open (harness)'], measured(ok ? (r.labels.length ? `"Email" drawn in the popup: ${r.labels.join(', ')}` : 'the popup\'s field open, no "Email" drawn in it') : `no subscribe popup open (popup ${open}, its field ${r.field})`, 'no "Email" label drawn with the subscribe field')).toEqual([]);
    } finally { await g.close(); }
  });
});
