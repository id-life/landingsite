// The owner's answer Q11 (2026-11-18): "A" (text that is not on the page but people still read, such as picture
// descriptions, is written only from words already on the same page). For Presence's 41 photos the content worker
// (roadmap/w1-answers-content) gives each the event name of the card it belongs to, as his card shows it; the list,
// photo file to card name, is specs/browser/presence-alt-reference.json (from the content worker's run of 2026-11-18
// alt-changes.json: 41 photos, 10 events). His site gives them no such text, so this is red there by design.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { TESTS_DIR } from '../../lib/site.mjs';

const WAITING = { type: 'waited', description: 'roadmap/w1-answers-content (the Presence photos named by their card), not on the preview yet' };
const ALT = new Map(JSON.parse(readFileSync(join(TESTS_DIR, 'specs', 'browser', 'presence-alt-reference.json'), 'utf8')));

test('[SEO] Presence: every photo the cards draw is described by its card\'s event name (Q11)', {
  tag: ['@guard'], annotation: [WAITING, ...finding('the owner, 2026-11-18, Q11: "A" (descriptions written only from words already on the same page)'), ...plan('CON-19')],
}, async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop', 'the laptop deck opens each card on hover');
  test.setTimeout(240_000);
  await arriveAt(page, '/presence'); await page.waitForTimeout(2000);
  // A card's photos are drawn when its point is opened: hover each point in turn (the laptop deck opens a card on hover)
  // and gather every photo drawn. Laptop only: the phone deck opens its cards by its own tour, and a tap on a book's
  // point leaves the site. A document of another host is never loaded.
  await page.context().route('**/*', (route, req) => (req.resourceType() === 'document' && new URL(req.url()).host !== new URL(page.url()).host ? route.abort('blockedbyclient') : route.fallback()));
  const READ = () => [...document.querySelectorAll('img')].map((i) => ({ file: decodeURIComponent((i.getAttribute('src') || '').split('?')[0].split('/').pop()), srcset: i.getAttribute('srcset') || '', alt: i.getAttribute('alt') }));
  const imgs = await page.evaluate(READ);
  const points = await page.evaluate(() => [...new Set([...document.querySelectorAll('[class*="world-map-dot-"]')].map((e) => (/world-map-dot-((?:book-|sponsor-)?\d+)(?!\S*content)/.exec(String(e.className)) || [])[1]).filter(Boolean))]);
  for (const id of points) {
    // Hover only: a click on a book's or a sponsor's point leaves for its own site.
    await page.hover(`.world-map-dot-${id}`, { force: true }).catch(() => {});
    await page.waitForTimeout(900);
    imgs.push(...(await page.evaluate(READ)));
  }
  const found = new Map();
  for (const im of imgs) for (const f of ALT.keys()) if (im.file === f || im.file.includes(f.replace(/\.webp$/, '')) || im.srcset.includes(f)) found.set(f, im.alt);
  // Judged: every listed photo the page draws. Hovering opens the cards of some points only (13 of the 41 photos on
  // 4581, 2026-11-18), so at least 10 must be judged for the run to count; the others are named as not drawn.
  const rows = []; const judged = [];
  for (const [f, name] of ALT) if (found.has(f)) { judged.push(f); if (found.get(f) !== name) rows.push(`${f}: alt "${found.get(f) ?? 'none'}" (its card: "${name}")`); }
  if (judged.length < 10) rows.push(`only ${judged.length} of the ${ALT.size} photos drawn by hovering the points: too few to judge`);
  expect(rows, measured(rows.slice(0, 6).join('; ') + (rows.length > 6 ? `; ${rows.length} in all` : '') || `${judged.length} of the ${ALT.size} photos drawn, each described by its card's event name (${ALT.size - judged.length} not drawn by hovering)`, 'every drawn photo of the list described by its card\'s event name, at least 10 judged')).toEqual([]);
});
