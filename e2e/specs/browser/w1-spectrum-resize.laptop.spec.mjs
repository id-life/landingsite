// Spectrum comes back to its own layout after the window's height changes and returns (round p, 2026-11-18). Checker A
// of the lead's no048 on the candidate merge/w1-b3 aa44969 (a fault on every build since 4575): on /spectrum at
// 1440x900, the window made 40 px lower and set back leaves the composition 13 px higher (an inline height of 738 px
// stays on it), 5 of 5; a change of width does not. The fix is with the Insights and Spectrum worker (roadmap/w1-sec-a).
// Here, on the laptop: 1440x900 made 40 px lower, 100 px lower, and 1280x720, each set back to 1440x900, with the papers
// closed and open; then every named box of Spectrum (its texts, logos and controls; the particle canvas left out) must be
// where a fresh load at 1440x900 puts it, within 1 px. Boxes are read once the section holds still (two reads half a
// second apart agree).
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { decision } from '../../lib/owner-decisions.mjs';
import { expectPapers, openPapers, spectrumAtRest } from '../../lib/spectrum.mjs';

const ALL = decision('spectrum-three-papers').contract.papers.length;
const HOME = { width: 1440, height: 900 };
const CHANGES = [{ width: 1440, height: 860 }, { width: 1440, height: 800 }, { width: 1280, height: 720 }];

/** The named, drawn boxes of Spectrum (texts, images, buttons), keyed by tag and words or file. */
const BOXES = () => {
  const root = document.getElementById('spectrum_page');
  if (!root) return null;
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const drawn = (el) => { if (hidden(el)) return false; let o = 1; for (let q = el; q && q.nodeType === 1; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return false; o *= +c.opacity; } return o > 0.05; };
  const out = {}; const seen = {};
  for (const el of root.querySelectorAll('*')) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'canvas') continue;
    const own = norm([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' '));
    if (!own && !['img', 'button', 'svg'].includes(tag)) continue;
    const name = own.slice(0, 40) || el.getAttribute('aria-label') || (el.getAttribute('src') || '').split('/').pop().split('?')[0] || el.getAttribute('alt') || '';
    if (!name) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || !drawn(el)) continue;
    const k0 = `${tag}|${name}`; seen[k0] = (seen[k0] ?? 0) + 1;
    out[seen[k0] > 1 ? `${k0}#${seen[k0]}` : k0] = [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
  }
  return out;
};
/** Spectrum's boxes once they hold still: two reads half a second apart that agree (at most 8 s). */
async function stillBoxes(page) {
  let prev = await page.evaluate(BOXES);
  for (let i = 0; i < 16; i += 1) {
    await page.waitForTimeout(500);
    const cur = await page.evaluate(BOXES);
    if (JSON.stringify(cur) === JSON.stringify(prev)) return cur;
    prev = cur;
  }
  return prev;
}
/**
 * Spectrum at 1440x900 by a fresh load, the papers in the state asked for; returns its boxes and the state read.
 * Each case gets its own page in a FRESH context (the lead, 2026-11-18, from the Insights and Spectrum lane's
 * measurement on 4583): a second load of the same address in one tab is a reload to the browser, which keeps
 * history.state, and since the history lane's ab810be the page restores the opened papers from it (the owner's 6a), so
 * the guard's press on "more" closed them again. The papers' state is read from "more"'s aria-expanded before any press,
 * never assumed.
 */
async function fresh(page, open) {
  await page.setViewportSize(HOME);
  const rest = await openPapers(page);
  const was = rest.more?.expanded ?? null;
  if (rest.more && (was === 'true') !== open) { await page.mouse.click(rest.more.x, rest.more.y); if (open) await expectPapers(page, ALL, 'the papers open'); }
  const now = (await spectrumAtRest(page)).more?.expanded ?? null;
  return { boxes: await stillBoxes(page), was, now };
}
/** Boxes of `got` more than 1 px from `want` (place or size), and the boxes one has and the other not. */
function compare(want, got) {
  const off = []; const missing = []; const extra = [];
  for (const [k, w] of Object.entries(want)) {
    const g = got[k];
    if (!g) { missing.push(k); continue; }
    const d = Math.max(...w.map((v, i) => Math.abs(v - g[i])));
    if (d > 1) off.push(`${k.slice(0, 40)} ${d} px (top ${w[1]} -> ${g[1]}, height ${w[3]} -> ${g[3]})`);
  }
  for (const k of Object.keys(got)) if (!want[k]) extra.push(k);
  return { off, missing, extra };
}

test('[RWD] Spectrum after the window\'s height changes and comes back (40 px, 100 px lower; 1280x720) is laid out as a fresh load at 1440x900, every box within 1 px, papers closed and open', {
  tag: ['@guard'],
  annotation: [
    { type: 'waited', description: 'the Insights and Spectrum worker\'s fix (roadmap/w1-sec-a), not in the candidate merge/w1-b3 aa44969' },
    ...finding('checker A of the lead\'s no048, 2026-11-18: on /spectrum at 1440x900 the window made 40 px lower and set back left the composition 13 px higher, an inline height of 738 px staying on it, 5 of 5 on aa44969 and on every build since 4575; a change of width does not'),
    ...plan('RWD-03', 'RWD-02'),
  ],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'laptop', 'the desktop deck at 1440x900');
  test.setTimeout(600_000);
  const rows = []; const seen = [];
  /** One case in its own fresh context; `fn` gets the page. */
  const own = async (name, fn) => {
    const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, `spectrum resize ${name}`);
    try { return await fn(await g.context.newPage()); } finally { await g.close(); }
  };
  const stated = (r, open) => (String(r.now === 'true') === String(open) ? '' : `; the papers ${r.now === 'true' ? 'open' : 'closed'} after the press (aria-expanded ${r.was} before, ${r.now} after), not as asked`);
  for (const open of [false, true]) {
    const ref = await own(`fresh, papers ${open ? 'open' : 'closed'}`, (page) => fresh(page, open));
    const want = ref.boxes;
    if (!want || !Object.keys(want).length) { rows.push(`papers ${open ? 'open' : 'closed'}: no Spectrum boxes to read`); continue; }
    if (stated(ref, open)) { rows.push(`papers ${open ? 'open' : 'closed'}, the fresh load${stated(ref, open)}`); continue; }
    for (const size of CHANGES) await own(`${size.width}x${size.height}, papers ${open ? 'open' : 'closed'}`, async (page) => {
      const r0 = await fresh(page, open);
      if (stated(r0, open)) { rows.push(`papers ${open ? 'open' : 'closed'}, ${size.width}x${size.height}: before the change${stated(r0, open)}`); return; }
      await page.setViewportSize(size);
      await page.waitForTimeout(1500);
      await page.setViewportSize(HOME);
      await spectrumAtRest(page);
      const got = await stillBoxes(page);
      const c = compare(want, got ?? {});
      const name = `papers ${open ? 'open' : 'closed'} (aria-expanded ${r0.now}), ${size.width}x${size.height} and back`;
      if (c.off.length || c.missing.length) rows.push(`${name}: ${c.off.length} of ${Object.keys(want).length} boxes moved${c.off.length ? ` (${c.off.slice(0, 4).join('; ')})` : ''}${c.missing.length ? `; ${c.missing.length} no longer drawn` : ''}`);
      else seen.push(`${name}: ${Object.keys(want).length} boxes as a fresh load`);
      if (await page.evaluate(() => document.body.innerText.includes('WebGL loading error'))) rows.push(`${name}: the site's WebGL loading error on the screen (this run does not count)`);
    });
  }
  expect(rows, measured(rows.join(' | ') || seen.join('; '), 'after each change and back, every box of Spectrum where a fresh load at 1440x900 puts it, within 1 px')).toEqual([]);
});
