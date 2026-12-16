// The owner's Spectrum, as guards (his decisions of 2026-11-17, recorded in lib/owner-decisions.mjs:
// spectrum-three-papers and spectrum-heading). His words: the layout was too crowded; keep just the three most cited
// papers, the rest behind a "more" button that opens them on the page, ordered by citation count; move the papers down
// and the sponsors to the middle, "otherwise the logos are squeezed out"; and the small heading reads "Papers &
// Reviews 论文与综述", no longer "Peer Reviews".
// These change his original, so each guard is red on the original (the reference server) by design: it shows six
// papers at rest under "Peer Reviews", in the order lists, papers, supporters, has no "more", and in a wide, short
// laptop window (1536x730, 1920x960) its logos run under the bottom controls.
// - [CON] three papers at rest, the three most cited, most cited first (seven laptop windows, the tablet, the phone's
//   papers page). "Most cited" is the order recorded with the decision (the Crossref counts read that day); the page
//   carries no count, and a guard that read the order from the site's own content file could only prove that the site
//   sorts, not that these are the three. specs/static/owner-decisions.spec.mjs holds that record and the site's
//   content file together.
// - [CON] the heading, its Chinese name, and "Peer Reviews" written nowhere in the document.
// - [VIS] the bands run lists, supporters, papers from top to bottom, none over another.
// - [RWD] every supporter logo and the last paper line end above the fixed bottom controls, which are measured from
//   the page (lib/spectrum.mjs), at the seven laptop windows.
// - [NAV] "more" opens the other three in place and closes them again, by pointer and by keyboard, the address
//   unchanged and no page error.
// Everything is found by what it holds (a paper's title, a logo, a heading), so the same readers describe the original.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { runMemo } from '../../lib/runmemo.mjs';
import { cite, decision } from '../../lib/owner-decisions.mjs';
import { expectPapers, LOOK_FOR, openPapers, short, SPECTRUM_STATE, spectrumAtRest, spectrumState, titles } from '../../lib/spectrum.mjs';
import { tree } from '../../lib/experience.mjs';

// One after another in one worker: the first four tests share one reading of the section per window (restAt), and two
// workers starting together would each load all seven windows before either had stored it.
test.describe.configure({ mode: 'default' });

const PAPERS = decision('spectrum-three-papers');
const HEADING = decision('spectrum-heading');
const C = PAPERS.contract;
const ALL = C.papers.map((p) => p.title);
const THREE = ALL.slice(0, C.atRest);
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);
const own = (info) => { const v = info.project.use.viewport; return `${v.width}x${v.height}`; };
/** The windows a test reads on this device: the decision's laptop windows, or the device's own. */
const windowsOf = (info) => (info.project.name === 'laptop' ? C.windows : [own(info)]);
const list = (ts) => ts.map(short).join(' | ') || 'none';
/** Rows that say the same thing at several windows, said once: "<windows>: <what>". */
const grouped = (rows) => { const m = new Map(); for (const r of rows) m.set(r.what, [...(m.get(r.what) ?? []), r.size]); return [...m].map(([what, sizes]) => `${sizes.join(', ')}: ${what}`).join('; '); };

/**
 * Spectrum at rest at one window, read once per run and shared by the tests of this file (lib/runmemo.mjs): a context
 * of that size, the section opened by its address, the phone deck paged to its papers.
 */
const restAt = (browser, info, size) => runMemo(`owner-spectrum|${info.project.name}|${size}|r${info.repeatEachIndex}`, async () => {
  const [width, height] = size.split('x').map(Number);
  const g = await guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name }, info.workerIndex, `spectrum at rest ${size}`);
  try { return await openPapers(await g.context.newPage()); } finally { await g.close(); }
});

test('[CON] /spectrum at rest shows exactly three papers, the three most cited, most cited first', {
  tag: '@guard', annotation: finding(`${cite(PAPERS, 'Keep just 3 papers (the 3 most cited)')}; citation counts read at Crossref on ${C.citationsRead}: ${C.papers.map((p) => p.citations).join(', ')}`),
}, async ({ browser }, info) => {
  test.setTimeout(420_000);
  const rows = [];
  for (const size of windowsOf(info)) {
    const s = await restAt(browser, info, size);
    const got = titles(s);
    rows.push({ size, ok: s.still && JSON.stringify(got) === JSON.stringify(THREE), what: `${got.length} at rest (${list(got)})${s.still ? '' : ', never at rest'}` });
  }
  const bad = rows.filter((r) => !r.ok);
  expect(bad.map((r) => r.size), measured(grouped(bad.length ? bad : rows), `exactly these three, in this order, at every window: ${list(THREE)}`)).toEqual([]);
});

test('[CON] /spectrum: the papers are headed "Papers & Reviews 论文与综述", and the page nowhere reads "Peer Reviews"', {
  tag: '@guard', annotation: finding(cite(HEADING)),
}, async ({ browser }, info) => {
  test.setTimeout(180_000);
  const s = await restAt(browser, info, info.project.name === 'laptop' ? '1440x900' : own(info));
  const got = { heading: s.heading?.text ?? null, chinese: s.chinese, retired: s.retired.length };
  expect(got, measured(`the papers' heading reads ${s.heading ? `"${s.heading.text}"` : 'nothing (no papers group on screen)'} with ${s.chinese ? `"${s.chinese}"` : 'no Chinese name'}; "${HEADING.contract.retired}" is written ${s.retired.length} times in the document${s.retired.length ? `: ${s.retired.slice(0, 3).join(', ')}` : ''}`, `"${HEADING.contract.heading}" with "${HEADING.contract.chinese}", and "${HEADING.contract.retired}" nowhere, shown or hidden`)).toEqual({ heading: HEADING.contract.heading, chinese: HEADING.contract.chinese, retired: 0 });
});

test('[VIS] /spectrum: the bands run lists, supporters, papers from top to bottom', {
  tag: '@guard', annotation: finding(cite(PAPERS, 'Move it down, move the sponsors to the middle')),
}, async ({ browser }, info) => {
  only(info, ['laptop', 'tablet-side']);
  test.setTimeout(420_000);
  const rows = [];
  for (const size of windowsOf(info)) {
    const s = await restAt(browser, info, size);
    const found = C.bands.filter((b) => s.bands[b]);
    const order = [...found].sort((a, b) => s.bands[a].top - s.bands[b].top);
    // In order, and none over another (a pixel of slack for rounding).
    const apart = order.every((b, i) => i === 0 || s.bands[order[i - 1]].bottom <= s.bands[b].top + 1);
    const where = C.bands.map((b) => (s.bands[b] ? `${b} ${Math.round(s.bands[b].top)} to ${Math.round(s.bands[b].bottom)}` : `${b} not found`)).join(', ');
    rows.push({ size, ok: s.still && found.length === C.bands.length && JSON.stringify(order) === JSON.stringify(C.bands) && apart, what: `${order.join(', ') || 'no band found'}${found.length === C.bands.length ? '' : ` (${C.bands.filter((b) => !s.bands[b]).join(', ')} not found)`}${apart ? '' : ', one over another'}${s.still ? '' : ', never at rest'}`, where: `at ${size}: ${where} px` });
  }
  const bad = rows.filter((r) => !r.ok);
  expect(bad.map((r) => r.size), measured(`${grouped(bad.length ? bad : rows)} (${(bad[0] ?? rows[0]).where})`, `${C.bands.join(', ')} from top to bottom, none over another, at ${rows.map((r) => r.size).join(', ')}`)).toEqual([]);
});

test(`[RWD] /spectrum: every supporter logo and the last paper line end above the fixed bottom controls, at ${C.windows.length} laptop windows`, {
  tag: '@guard', annotation: finding(`${cite(PAPERS, 'Otherwise the logos are squeezed out')}; the original runs its logos under the bottom controls at 1536x730 and 1920x960`),
}, async ({ browser }, info) => {
  only(info, ['laptop']);
  test.setTimeout(420_000);
  const rows = [];
  for (const size of C.windows) {
    const s = await restAt(browser, info, size);
    const top = s.controls.top;
    // How far each ends above the controls' top (negative: under them); half a pixel of slack for rounding.
    const logos = top === null || s.logos.bottom === null ? null : +(top - s.logos.bottom).toFixed(1);
    const papers = top === null || s.lastLine === null ? null : +(top - s.lastLine).toFixed(1);
    const ok = s.still && s.logos.count >= C.supporters.logos && logos !== null && papers !== null && logos >= -0.5 && papers >= -0.5;
    const gap = (d) => (d === null ? 'nowhere (not found)' : d >= -0.5 ? `${d} px above it` : `${-d} px BELOW it`);
    rows.push({ size, ok, text: `${size}: ${top === null ? 'no fixed bottom controls found' : `the controls' top is at ${top} px; ${s.logos.count} logos, which end ${gap(logos)}; the last paper line ends ${gap(papers)}`}${s.still ? '' : '; never at rest'}`, parts: s.controls.parts.map((p) => p.what).join(', ') });
  }
  const bad = rows.filter((r) => !r.ok);
  expect(bad.map((r) => r.size), measured(`${(bad.length ? bad : rows).map((r) => r.text).join('; ')} (the controls measured: ${(bad[0] ?? rows[0]).parts || 'none'})`, `at each of ${C.windows.join(', ')}: all ${C.supporters.logos} logos on screen, and the logos and the last paper line end above the top of the fixed bottom controls`)).toEqual([]);
});

/** Press the "more" control as a visitor does on this deck: a tap on the phone deck, a click at its centre otherwise. */
async function press(page, s) {
  if ((await tree(page)) === 'phone') await page.touchscreen.tap(s.more.x, s.more.y); else await page.mouse.click(s.more.x, s.more.y);
}

test('[NAV] /spectrum: "more" opens the other three papers in place, most cited first, and closes them again', {
  tag: '@guard', annotation: finding(cite(PAPERS, 'the rest is a more> button, clicking it to expand on this page is fine; it can simply be ordered by citation count')),
}, async ({ page }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(180_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.split('\n')[0].slice(0, 120)));
  const rest = await openPapers(page);
  const url = page.url();
  const steps = [];
  const note = (step, s, want, open) => steps.push({ step, ok: Boolean(s.more) && JSON.stringify(titles(s)) === JSON.stringify(want) && s.more.expanded === String(open) && s.more.name === (open ? C.more.open : C.more.closed) && Boolean(s.more.listId) && s.more.controls === s.more.listId && page.url() === url, text: `${step}: ${titles(s).length} papers (${list(titles(s))}); ${s.more ? `the control is named "${s.more.name}", aria-expanded ${s.more.expanded}, ${s.more.listId && s.more.controls === s.more.listId ? 'controls the list' : `aria-controls "${s.more.controls ?? ''}" is not the list's id "${s.more.listId}"`}` : 'no control in the papers group that opens more'}${page.url() === url ? '' : `; the address became ${page.url()}`}` });
  note('at rest', rest, THREE, false);
  if (rest.more) {
    await press(page, rest);
    const open = await expectPapers(page, ALL.length, 'the other papers should appear');
    note('pressed once', open, ALL, true);
    if (open.more) {
      await press(page, open);
      note('pressed again', await expectPapers(page, C.atRest, 'the other papers should go'), THREE, false);
    }
  }
  const bad = steps.filter((s) => !s.ok);
  expect({ steps: bad.map((s) => s.step), stepsTaken: steps.length, pageErrors: errors }, measured(`${(bad.length ? bad : steps).map((s) => s.text).join('; ')}${errors.length ? `; page errors: ${errors.slice(0, 2).join(' | ')}` : '; no page error'}`, `three at rest under a control named "${C.more.closed}"; all six after a press, most cited first (${list(ALL.slice(C.atRest))} after the three), the control then named "${C.more.open}"; three again after another; the address unchanged; no page error`)).toEqual({ steps: [], stepsTaken: 3, pageErrors: [] });
});

test('[NAV] /spectrum: "more" is reached with Tab, Enter and Space each open and close it, and the focus stays on it', {
  tag: '@guard', annotation: finding(`${cite(PAPERS, 'the rest is a more> button')}; a control that only a pointer can use is no control for a keyboard visitor`),
}, async ({ page }, info) => {
  only(info, ['laptop', 'phone']);
  test.setTimeout(180_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.split('\n')[0].slice(0, 120)));
  const rest = await openPapers(page);
  const url = page.url();
  const steps = [];
  if (!rest.more) steps.push({ step: 'at rest', ok: false, text: `no control in the papers group that opens more; ${titles(rest).length} papers at rest` });
  else {
    // Tab to it: put the focus on it by script only to find its place in the tab order, step back to the control before
    // it with Shift+Tab, then press Tab as a visitor does. A control taken out of the tab order is stepped over.
    await page.evaluate(SPECTRUM_STATE, { ...LOOK_FOR, focus: true });
    await page.keyboard.press('Shift+Tab');
    const before = await spectrumState(page);
    await page.keyboard.press('Tab');
    const at = await spectrumState(page);
    steps.push({ step: 'Tab', ok: Boolean(at.more?.focused) && !before.more?.focused, text: `Tab from the control before it ${at.more?.focused ? 'lands on it' : 'does not land on it'}${before.more?.focused ? ' (Shift+Tab never left it)' : ''}` });
    // Each key in both directions.
    for (const [key, n] of [['Enter', ALL.length], ['Space', C.atRest], ['Space', ALL.length], ['Enter', C.atRest]]) {
      await page.keyboard.press(key);
      const s = await expectPapers(page, n, `${key} should leave ${n} papers`);
      const open = n === ALL.length;
      steps.push({ step: `${key} ${open ? 'opens' : 'closes'}`, ok: titles(s).length === n && s.more?.expanded === String(open) && Boolean(s.more?.focused) && page.url() === url, text: `${key}: ${titles(s).length} papers, aria-expanded ${s.more?.expanded ?? 'gone'}, the focus ${s.more?.focused ? 'stays on it' : 'left it'}${page.url() === url ? '' : `, the address became ${page.url()}`}` });
    }
  }
  const bad = steps.filter((s) => !s.ok);
  expect({ steps: bad.map((s) => s.step), pageErrors: errors }, measured(`${(bad.length ? bad : steps).map((s) => s.text).join('; ')}${errors.length ? `; page errors: ${errors.slice(0, 2).join(' | ')}` : '; no page error'}`, 'Tab reaches the control; Enter opens and closes it, Space opens and closes it (six papers, then three); the focus stays on it; the address unchanged; no page error')).toEqual({ steps: [], pageErrors: [] });
});
