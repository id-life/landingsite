// The owner's answer 5h (2026-11-18): "5h. Follow yours", the lead's recommendation he followed: 5h2 put back, a press
// anywhere on the Portfolio chip copies the address. Measured on his site (4540, 6a90671) the same day: the chip is a
// 156x36 px box (laptop) holding "contact@id.life"; a press on the address, 12 px left of it and 12 px right of it (inside his laptop chip)
// each put "contact@id.life" on the clipboard (the phone also shows "Copied successfully"). The clipboard is read with
// the context's clipboard permission, emptied before each press.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { SITE } from '../../lib/site.mjs';

const WAITING = { type: 'waited', description: 'roadmap/w1-tree 8042484 (5h2: a press anywhere on the Portfolio chip copies the address), not on the preview yet' };
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);

test('[CON] Portfolio: a press anywhere on the contact chip (the address, its left end, its right end) copies contact@id.life, as on his site (owner 5h2)', {
  tag: ['@guard'], annotation: [WAITING, ...finding('the owner, 2026-11-18, answer 5h: "5h. Follow yours" (the lead\'s recommendation: 5h2 put back)', 'measured on his site: all three presses copy contact@id.life, laptop and phone'), ...plan('CON-01')],
}, async ({ page, context }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(120_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(SITE).origin });
  await arriveAt(page, '/portfolio'); await page.waitForTimeout(1500);
  const chip = await page.evaluate(() => {
    const leaf = [...document.querySelectorAll('#portfolio_page *')].find((x) => /^\s*contact@id\.life\s*$/.test(x.textContent || '') && x.children.length === 0 && x.getBoundingClientRect().width > 0);
    if (!leaf) return null; const r = leaf.getBoundingClientRect();
    // The drawn chip: the nearest box around the address with a border or a background.
    let drawn = leaf.parentElement;
    while (drawn && drawn !== document.body) { const s = getComputedStyle(drawn); if (s.borderTopWidth !== '0px' || !/^(rgba\(0, 0, 0, 0\)|transparent)$/.test(s.backgroundColor)) break; drawn = drawn.parentElement; }
    const d = drawn && drawn !== document.body ? drawn.getBoundingClientRect() : r;
    return { l: r.left, t: r.top, w: r.width, h: r.height, cl: d.left, cr: d.right, onScreen: r.top >= 0 && r.bottom <= innerHeight };
  });
  expect(chip?.onScreen, 'the chip with contact@id.life on the Portfolio screen').toBe(true);
  const rows = []; const seen = [];
  // No mail program is opened: a mailto navigation or request would show here.
  const mailto = []; page.on('request', (r) => { if (/^mailto:/i.test(r.url())) mailto.push(r.url()); }); page.on('framenavigated', (f) => { if (/^mailto:/i.test(f.url())) mailto.push(f.url()); });
  // The chip's two ends, 4 px inside its drawn box: "12 px left/right of the address" lay inside his laptop chip, but on
  // the phone the chip starts 3 px before the address (114x42 at 20 px, the address at 23 px, on both sites), so 12 px
  // left of it is the page; a tap is a point (radius 0, lib/fixtures.mjs), and Chrome's touch adjustment had pulled
  // that tap into the button.
  for (const [name, x] of [['the address', chip.l + chip.w / 2], ['its left end', chip.cl + 4], ['its right end', chip.cr - 4]]) {
    await page.evaluate(() => navigator.clipboard.writeText('').catch(() => {}));
    const y = chip.t + chip.h / 2;
    if (info.project.name === 'phone') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
    await page.waitForTimeout(1200);
    const clip = await page.evaluate(() => navigator.clipboard.readText().catch((e) => `unread (${e.name})`));
    const where = await page.evaluate(() => location.pathname);
    const toast = await page.evaluate(() => /copied successfully/i.test(document.body.innerText));
    if (clip.trim() !== 'contact@id.life') rows.push(`a press on ${name}: the clipboard holds "${clip.slice(0, 40)}"`); else seen.push(`${name}: copied`);
    if (where !== '/portfolio' || mailto.length) rows.push(`a press on ${name}: ${mailto.length ? `a mail link was followed (${mailto[0]})` : `the page went to ${where}`}`);
    // The toast on the phone only (the layout worker's table of his site: "Copied successfully" on the phone, none on the laptop).
    if (toast !== (info.project.name === 'phone')) rows.push(`a press on ${name}: the toast ${toast ? 'shown' : 'not shown'} on the ${info.project.name} (his: on the phone only)`);
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'contact@id.life on the clipboard after each of the three presses, no mail link followed, the toast on the phone only')).toEqual([]);
});
