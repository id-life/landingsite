// The phone's Spectrum pages in the desktop's order, as a guard (the owner's decision of 2026-11-17, recorded in
// lib/owner-decisions.mjs: spectrum-phone-order). Asked whether the phone should follow the desktop, where he had put
// the supporters' logos between the lists and the papers, he answered "要改和桌面一致" (it should change to match the
// desktop).
// The phone deck shows Spectrum a page at a time, stepped with the section's next arrow. The guard walks the pages at
// three phone sizes and reads what each page holds (lib/spectrum.mjs: the list headings, the supporters' heading and
// logos, the papers), never a page number: the lists come first, in the desktop's order; then the supporters' logos,
// all of them; then the papers, on one page, and that page is the last (the next arrow leaves Spectrum after it).
// On the original (the reference server) the papers are the third page and the logos the last two, so this guard is
// red there by design. A build that puts the papers anywhere but last is red too.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { cite, decision } from '../../lib/owner-decisions.mjs';
import { short, walkPhonePages } from '../../lib/spectrum.mjs';

const ORDER = decision('spectrum-phone-order');
const C = ORDER.contract;
const DESK = decision('spectrum-three-papers').contract;

/** What one page holds: the list headings on it, whether it is a page of the supporters, whether it holds the papers. */
const holds = (s) => ({
  lists: DESK.lists.filter((name) => s.headings.includes(name)),
  supporters: s.headings.some((h) => h.startsWith(DESK.supporters.heading)) || s.logos.count > 0,
  papers: s.papers.length > 0,
});
const kinds = (h) => [h.lists.length ? 'lists' : null, h.supporters ? 'supporters' : null, h.papers ? 'papers' : null].filter(Boolean);
/** One page in a message: "3 Proudly Supporting, 10 logos". */
const say = (s, i) => { const h = holds(s); return `${i + 1} ${[...h.lists, h.supporters ? `${DESK.supporters.heading}, ${s.logos.count} logos` : null, h.papers ? `${s.heading?.text ?? 'papers'}, ${s.papers.length} papers (${short(s.papers[0].title)} first)` : null].filter(Boolean).join(' + ') || `nothing of Spectrum (${s.headings.join(', ') || 'no heading'})`}`; };

test(`[NAV] phone /spectrum: the pages run in the desktop's order, the lists, the supporters' logos, then the papers as the last page (${C.windows.join(', ')})`, {
  tag: '@guard', annotation: finding(cite(ORDER)),
}, async ({ browser }, info) => {
  test.setTimeout(360_000);
  const rows = [];
  for (const size of C.windows) {
    const [width, height] = size.split('x').map(Number);
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name }, info.workerIndex, `phone spectrum pages ${size}`);
    let walk;
    try { walk = await walkPhonePages(await g.context.newPage()); } finally { await g.close(); }
    const each = walk.pages.map(holds);
    // The kinds of page in the order they come; pages of one kind in a row count once.
    const order = each.flatMap(kinds).filter((k, i, all) => k !== all[i - 1]);
    const lists = each.flatMap((h) => h.lists);
    const logos = new Set(walk.pages.filter((_, i) => each[i].supporters).flatMap((s) => s.logos.names)).size;
    const paperPages = each.map((h, i) => (h.papers ? i + 1 : 0)).filter(Boolean);
    const faults = [];
    if (JSON.stringify(order) !== JSON.stringify(C.order)) faults.push(`the order is ${order.join(', ') || 'nothing'}`);
    if (JSON.stringify(lists) !== JSON.stringify(DESK.lists)) faults.push(`the lists come as ${lists.join(', ') || 'none'}`);
    if (logos < DESK.supporters.logos) faults.push(`${logos} of ${DESK.supporters.logos} logos shown over the supporters' pages`);
    if (paperPages.length !== 1) faults.push(`the papers are on ${paperPages.length} pages`);
    else if (paperPages[0] !== walk.pages.length) faults.push(`the papers are page ${paperPages[0]} of ${walk.pages.length}, not the last`);
    if (!walk.left) faults.push('after the last page the next arrow does not leave Spectrum');
    rows.push({ size, faults, text: `${size}: ${walk.pages.length} pages: ${walk.pages.map(say).join(' | ')}${walk.left ? `; then the arrow leaves for ${walk.left}` : ''}` });
  }
  const bad = rows.filter((r) => r.faults.length);
  expect(bad.map((r) => r.size), measured(bad.length ? bad.map((r) => `${r.text}: ${r.faults.join('; ')}`).join(' || ') : rows.map((r) => r.text).join(' || '), `at every size: the lists first (${DESK.lists.join(', ')}), then the supporters' pages with all ${DESK.supporters.logos} logos, then the papers on one page, the last of the section`)).toEqual([]);
});
