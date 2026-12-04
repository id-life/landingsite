// NAV-05 A3 (wave 2): "Laptop: 60 Tab presses from a fresh load never focus an element outside the viewport or with
// opacity below 0.1." The row, as the lead asked for it on 2026-11-21: each focus is read only after the move the Tab
// caused has landed (the deck's own state, <html data-section-phase="idle">, written by src/motion/sectionController.ts),
// and the focused element must then be on the screen (its box meets the window) and at full opacity (the product of its
// and its ancestors' opacity at least 0.99, nothing hidden). A Tab that moves nothing is read the same way: the phase
// is idle at once.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { openExperience } from '../../lib/experience.mjs';

const PRESSES = 60;
/** The deck has come to rest: no section move under way. Absent attribute (a content page): at rest. */
const IDLE = () => (document.documentElement.dataset.sectionPhase ?? 'idle') === 'idle';
const IDLE_NOT = () => (document.documentElement.dataset.sectionPhase ?? 'idle') !== 'idle';
/** The focused element: its name, its box against the window, and how drawn it is. */
const FOCUSED = () => {
  const a = document.activeElement;
  if (!a || a === document.body || a === document.documentElement) return null;
  const r = a.getBoundingClientRect();
  let o = 1; let hidden = false;
  for (let q = a; q && q.nodeType === 1; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') { hidden = true; break; } o *= +c.opacity; }
  const name = (a.getAttribute('aria-label') || a.textContent || a.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const onScreen = r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  return { what: `${a.tagName.toLowerCase()}${a.id ? `#${a.id}` : ''} "${name}"`, box: [r.left, r.top, r.width, r.height].map((v) => Math.round(v)), onScreen, opacity: Math.round(o * 100) / 100, hidden, section: a.closest('[id$="_page"]')?.id ?? null };
};

test('[NAV] laptop: 60 Tab presses from a fresh load, each focus read once the move it caused has landed, are each on the screen at full opacity', {
  tag: '@target',
  annotation: [...finding('NAV-05 A3: "60 Tab presses from a fresh load never focus an element outside the viewport or with opacity below 0.1"; the lead, 2026-11-21: read each focus only after the move it caused has landed (data-section-phase="idle"), on the screen and at full opacity'), ...plan('NAV-05')],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'laptop', 'runs on laptop');
  test.setTimeout(600_000);
  const g = await guardedContext(browser, info.project.use, info.workerIndex, 'sixty tabs');
  const rows = []; const seen = []; let moves = 0;
  try {
    const page = await g.context.newPage();
    await openExperience(page, '/');
    for (let i = 1; i <= PRESSES; i += 1) {
      await page.keyboard.press('Tab');
      // Let a move the press starts begin (up to 600 ms: the deck may start it a few frames late), then wait for it to
      // land (a move lasts about a second; 10 s is a fault).
      const moving = await page.waitForFunction(IDLE_NOT, null, { timeout: 600, polling: 25 }).then(() => true, () => false);
      if (moving) moves += 1;
      try { await page.waitForFunction(IDLE, null, { timeout: 10_000, polling: 50 }); } catch { rows.push(`Tab ${i}: the deck still moving 10 s after the press`); continue; }
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const f = await page.evaluate(FOCUSED);
      if (!f) { rows.push(`Tab ${i}: no element has the focus`); continue; }
      const bad = [!f.onScreen && `outside the window (box ${f.box.join(', ')})`, f.hidden && 'hidden', f.opacity < 0.99 && `at opacity ${f.opacity}`].filter(Boolean);
      if (bad.length) rows.push(`Tab ${i}: ${f.what}${f.section ? ` in #${f.section}` : ''} ${bad.join(', ')}`);
      else if (i % 10 === 0) seen.push(`Tab ${i}: ${f.what}${f.section ? ` in #${f.section}` : ''}`);
    }
  } finally { await g.close(); }
  expect(rows, measured(rows.slice(0, 8).join('; ') || `${PRESSES} presses, ${moves} moved the deck, every focus on the screen at full opacity (${seen.join('; ')})`, `${PRESSES} Tab presses, each focus read once its move landed: on the screen, opacity at least 0.99, nothing hidden`)).toEqual([]);
});
