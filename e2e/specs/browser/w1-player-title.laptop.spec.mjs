// The layout worker's proof on roadmap/w1-tree 04528ac (the lead, 2026-11-18): the music player's title is 12 px at
// 1280, 1440 and 1920 px wide, as on his site (4540); since wave 0 it read 13.84 px at 1920x1080. The title is the
// player bar's text (the fixed rounded bar holding the play or pause icon and the playlist icon, lib/player.mjs).
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';

const WAITING = { type: 'waited', description: 'roadmap/w1-tree 04528ac (the player title at his 12 px), not on the preview yet' };
const WINDOWS = ['1280x800', '1440x900', '1920x1080'];
const TITLE = () => {
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const LIST = 'path[d^="M6.5 3.5h7v1h-7z"]';
  const bar = [...document.querySelectorAll('div')].find((e) => /rounded-full/.test(String(e.className)) && e.querySelector(LIST) && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().width < 420);
  if (!bar) return null;
  const w = document.createTreeWalker(bar, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.textContent.trim(); if (t.length > 2 && !hidden(n.parentElement)) return { text: t.slice(0, 40), size: parseFloat(getComputedStyle(n.parentElement).fontSize) }; }
  return null;
};

test('[VIS] the music player\'s title is 12 px at 1280, 1440 and 1920 px wide, as on his site', {
  tag: ['@guard'], annotation: [WAITING, ...finding('the layout worker\'s proof, 2026-11-18: 13.84 px at 1920x1080 since wave 0; his site 12 px'), ...plan('VIS-02')],
}, async ({ browser }, info) => {
  test.setTimeout(240_000);
  const rows = []; const seen = [];
  for (const size of WINDOWS) {
    const [width, height] = size.split('x').map(Number);
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name }, info.workerIndex, `player title ${size}`);
    try {
      const page = await g.context.newPage();
      await arriveAt(page, '/');
      const t = await page.evaluate(TITLE);
      if (!t) rows.push(`${size}: no title in the player bar`);
      else if (Math.abs(t.size - 12) > 0.05) rows.push(`${size}: "${t.text}" at ${t.size} px`);
      else seen.push(`${size}: ${t.size} px`);
    } finally { await g.close(); }
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), '12 px at each width, as on his site')).toEqual([]);
});
