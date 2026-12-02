// The layout worker's proof on roadmap/w1-tree 04528ac (the lead, 2026-11-18): on the phone deck held upright on a
// tablet, Connect's form cut its Submit button ("Submi" at 820x1180, "Sub" at 1024x1366) before 04528ac. Held here: at
// 744x1133, 820x1180 and 1024x1366 the button's words end inside the button, and the button inside its form and the
// window.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';

const WAITING = { type: 'waited', description: 'roadmap/w1-tree 04528ac (the phone deck scaled up on an upright tablet, Connect\'s Submit whole), not on the preview yet' };
const WINDOWS = ['744x1133', '820x1180', '1024x1366'];

/** The Submit button of Connect's form: its box, its words' box (the text's own rectangles), its form's box. */
const SUBMIT = () => {
  const b = [...document.querySelectorAll('button, input[type="submit"]')].find((x) => /submit/i.test(x.textContent || x.value || '') && x.getBoundingClientRect().width > 0);
  if (!b) return null;
  b.scrollIntoView({ block: 'center' });
  const r = b.getBoundingClientRect(); const form = (b.closest('form') || b.parentElement).getBoundingClientRect();
  const range = document.createRange(); range.selectNodeContents(b);
  const words = [...range.getClientRects()].filter((x) => x.width > 0);
  const right = words.length ? Math.max(...words.map((x) => x.right)) : r.right;
  return { text: (b.textContent || b.value || '').trim(), button: Math.round(r.right * 10) / 10, words: Math.round(right * 10) / 10, form: Math.round(form.right * 10) / 10, vw: innerWidth, clipped: b.scrollWidth > b.clientWidth + 1 };
};

test('[RWD] an upright tablet (744x1133, 820x1180, 1024x1366): Connect\'s Submit button shows its whole word, inside its form and the window', {
  tag: ['@guard'], annotation: [WAITING, ...finding('the layout worker\'s proof, 2026-11-18: "Submi" at 820x1180 and "Sub" at 1024x1366 before 04528ac'), ...plan('RWD-02')],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'tablet-upright', 'the phone deck on an upright tablet');
  test.setTimeout(240_000);
  const rows = []; const seen = [];
  for (const size of WINDOWS) {
    const [width, height] = size.split('x').map(Number);
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name }, info.workerIndex, `submit ${size}`);
    try {
      const page = await g.context.newPage();
      await arriveAt(page, '/connect'); await page.waitForTimeout(1500);
      const s = await page.evaluate(SUBMIT); await page.waitForTimeout(800);
      const t = s && (await page.evaluate(SUBMIT));
      if (!t) { rows.push(`${size}: no Submit button on Connect`); continue; }
      const bad = [];
      if (t.clipped || t.words > t.button + 0.5) bad.push(`its words end at ${t.words}, the button at ${t.button}${t.clipped ? ' (the text overflows it)' : ''}`);
      if (t.button > t.form + 0.5) bad.push(`the button ends at ${t.button}, its form at ${t.form}`);
      if (t.button > t.vw) bad.push(`the button ends at ${t.button}, past the window's ${t.vw}`);
      if (bad.length) rows.push(`${size} "${t.text}": ${bad.join('; ')}`); else seen.push(`${size}: "${t.text}" inside (words ${t.words}, button ${t.button}, form ${t.form})`);
    } finally { await g.close(); }
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'the whole word inside the button, the button inside its form and the window')).toEqual([]);
});
