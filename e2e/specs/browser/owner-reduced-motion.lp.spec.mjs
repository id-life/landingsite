// A held bar of the lead's round q list (2026-11-18): with the answers 1A, 5b and 5c putting back what moves and opens by
// itself (the logo swap every 8 s, the alternating words, the popup that opens by itself), a visitor who asks for
// reduced motion gets none of it: nothing swaps and nothing opens by itself (WCAG 2.2.2 Pause, Stop, Hide). A click on
// the logo still swaps it (5b: that is asked for). His site does not meet it (it swaps and opens either way), so this
// is a defect bar held for the preview, not parity.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { openExperience, POPUP_OPEN } from '../../lib/experience.mjs';

const WAITING = { type: 'waited', description: 'roadmap/w1-tree\'s put-backs of 1A with 5b and of 5c (ed72765, 9c06e54, 2e7be75, 8a291bb) with their reduced-motion rule; not on the preview yet' };
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);
const LOGO = () => {
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const s = [...document.querySelectorAll('svg')].find((e) => { const r = e.getBoundingClientRect(); if (!(r.width > 60 && r.left < 260 && r.top < 110 && r.bottom > 0) || hidden(e)) return false; let o = 1; for (let q = e; q && q.nodeType === 1; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return false; o *= +c.opacity; } return o > 0.5; });
  return s ? s.getAttribute('viewBox') : null;
};
/** The visible text runs in the window, sorted (the sections off screen, and their carousels, are not read). The music
 *  player's bar is left out, as in the alternation guard: its track name changes when a track ends, which is playback,
 *  not motion (measured on 4583, 2026-11-18: the suite's 4 s silent stub made the music, started at load, change track
 *  every 4 s, five names in 20 s; real tracks last minutes). */
const TEXT = () => {
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const out = new Set();
  const player = [...document.querySelectorAll('path[d^="M6.5 3.5h7v1h-7z"]')].map((p) => p.closest('.rounded-full')).filter(Boolean);
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.textContent.replace(/\s+/g, ' ').trim(); if (!t) continue;
    const el = n.parentElement; if (player.some((p) => p.contains(el))) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    let o = 1; let ok = !hidden(el); for (let q = el; ok && q && q.nodeType === 1; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') { ok = false; break; } o *= +c.opacity; }
    if (ok && o > 0.5) out.add(t.slice(0, 80));
  }
  return [...out].sort().join(' | ');
};

test.describe('reduced motion: nothing swaps or opens by itself', () => {
  test.use({ popup: true, reducedMotion: 'reduce' });

  test('[MOT] with reduced motion asked for, for 20 s on Mission and on Connect the logo and the words stay as they are and the popup does not open by itself', {
    tag: ['@guard'], annotation: [WAITING, ...finding('the lead, 2026-11-18 (round q): "reduced motion means nothing swaps or opens by itself", a held bar beside the owner\'s answers 1A, 5b and 5c'), ...plan('MOT-02')],
  }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(150_000);
    const rows = []; const seen = [];
    for (const route of ['/', '/connect']) {
      await openExperience(page, route);
      const rm = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
      if (!rm) { rows.push(`${route}: the page does not read reduced motion`); continue; }
      const logos = new Set(); const texts = new Set(); let popupAt = null; const t0 = Date.now();
      while (Date.now() - t0 < 20_000) {
        logos.add(await page.evaluate(LOGO)); texts.add(await page.evaluate(TEXT));
        if (popupAt === null && await page.evaluate(POPUP_OPEN)) popupAt = Date.now() - t0;
        await page.waitForTimeout(1000);
      }
      if (logos.size > 1) rows.push(`${route}: the logo swapped by itself (${[...logos].join(' / ')})`);
      if (texts.size > 1) {
        // Name the words that came and went, so the lane knows what moved.
        const runs = [...texts].map((x) => new Set(x.split(' | '))); const all = new Set(runs.flatMap((r) => [...r]));
        const moved = [...all].filter((x) => !runs.every((r) => r.has(x)));
        rows.push(`${route}: the visible text changed by itself (${texts.size} different texts in 20 s; came and went: ${moved.slice(0, 8).map((x) => `"${x.slice(0, 40)}"`).join(', ')}${moved.length > 8 ? `, ${moved.length} in all` : ''})`);
      }
      if (popupAt !== null) rows.push(`${route}: the popup opened by itself ${popupAt} ms in`);
      if (logos.size <= 1 && texts.size <= 1 && popupAt === null) seen.push(`${route}: still for 20 s`);
      // A press still swaps the logo (the layout worker's table: reduced motion, nothing swaps in 20 s, a press still does).
      if (route === '/') {
        const box = await page.evaluate(() => { const s = [...document.querySelectorAll('svg[viewBox="0 0 277 58"], svg[viewBox="0 0 190 29"]')].find((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.top < 120; }); if (!s) return null; const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
        const was = await page.evaluate(LOGO);
        if (!box) rows.push('/: no logo to press');
        else {
          if (info.project.name === 'phone') await page.touchscreen.tap(box.x, box.y); else await page.mouse.click(box.x, box.y);
          await page.waitForTimeout(700);
          const now = await page.evaluate(LOGO);
          if (now === was) rows.push(`/: a press on the logo did not swap it (${was})`); else seen.push(`/: a press swapped ${was} to ${now}`);
        }
      }
    }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'no swap, no change of words, no popup by itself for 20 s; a press on the logo still swaps it')).toEqual([]);
  });
});
