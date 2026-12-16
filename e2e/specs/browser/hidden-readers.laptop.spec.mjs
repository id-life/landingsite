// Controls for the one rule of "never drawn" (lib/hidden.mjs; the lead's ruling of 2026-11-21): every reader family
// that walks the page for drawn boxes or text still goes red on a real DRAWN fault, and ignores the very same fault
// inside a visually hidden (sr-only) box, the way his site serves its hidden profile, portfolio and navigation
// sections for crawlers. Each page is built with setContent in the suite's guarded page, so it gets the rule the way
// every site page does (lib/fixtures.mjs installSafety). Before each hidden case the hidden copy is shown to report a
// real box, so that the rule, and not a size or window filter, is what leaves it out. Every word here is invented.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding } from '../../lib/annotate.mjs';
import { BOXES, CUT_TEXT, KEYED, LANG_SAMPLE, WORDS } from '../../lib/drawn-readers.mjs';
import { LAYOUT } from '../../lib/layout-walk.mjs';
import { SPECTRUM_STATE } from '../../lib/spectrum.mjs';
import { describeSmall, TOUCH_AREAS } from '../../lib/touch-area.mjs';
import { VISIBLE_BLOCKS } from '../../lib/visible-text.mjs';
import { VISIBLE_TEXT } from '../../lib/experience.mjs';

const RULE = finding('suite reader rule: one shared rule for what is never drawn (lib/hidden.mjs), the lead, 2026-11-21');
// Tailwind's sr-only, as his site and the build write it.
const SR = 'position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border-width:0';
const page0 = (body) => `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;font:16px/1.4 sans-serif;color:#222;background:#fff} .sr-only{${SR}}</style></head><body>${body}</body></html>`;

/** The page as built, with the shared rule present (a missing rule is a harness fault, said loudly). */
async function build(page, body) {
  await page.setContent(page0(body));
  expect(await page.evaluate(() => typeof window.__idlifeHidden), 'the guarded page carries the shared rule (lib/hidden.mjs) after setContent').toBe('function');
}
/** The hidden copy's own box: real (at least w x h px, inside the window), so only the rule can leave it out. */
async function expectRealBox(page, selector, w = 4, h = 4) {
  const b = await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { w: r.width, h: r.height, l: r.left, t: r.top }; }, selector);
  expect(b.w >= w && b.h >= h && b.l >= 0 && b.t >= 0 && b.l < 1440 && b.t < 900, `${selector} reports a real box (${JSON.stringify(b)})`).toBe(true);
}

test.describe('the shared rule for what is never drawn', () => {
  test('[ENG] the rule: hidden for sr-only, a no-area clip rect, clip-path inset(50%), display none and visibility hidden; drawn for a clamp, a static clip and a scroller', { tag: '@guard', annotation: RULE }, async ({ page }) => {
    await build(page, `
      <div id="sr" class="sr-only"><span id="sr-in">Quiet harbour lantern</span></div>
      <div id="rect1" style="position:absolute;top:0;left:0;clip:rect(1px,1px,1px,1px)"><span id="rect1-in">Quiet harbour bell</span></div>
      <div id="inset" style="clip-path:inset(50%)"><span id="inset-in">Quiet harbour rope</span></div>
      <div id="none" style="display:none"><span id="none-in">Quiet harbour net</span></div>
      <div id="vis" style="visibility:hidden"><span id="vis-in">Quiet harbour sail</span></div>
      <div id="cv" style="content-visibility:hidden"><span id="cv-in">Quiet harbour oar</span></div>
      <p id="plain">Quiet harbour mast</p>
      <div id="clamp" style="width:120px;height:20px;overflow:hidden"><span id="clamp-in">Quiet harbour keel and more words that run on</span></div>
      <div id="static-clip" style="clip:rect(0,0,0,0)"><span id="static-in">Quiet harbour deck</span></div>
      <div id="scroller" style="width:1px;height:1px;overflow:auto"><span id="scroller-in">Quiet harbour hull</span></div>
      <div id="tall" style="width:1px;height:40px;overflow:hidden"><span id="tall-in">Quiet harbour buoy</span></div>`);
    const read = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[id]')].map((e) => [e.id, window.__idlifeHidden(e)])));
    const textNode = await page.evaluate(() => window.__idlifeHidden(document.getElementById('sr-in').firstChild));
    expect({ ...read, textNode }).toEqual({
      sr: true, 'sr-in': true, rect1: true, 'rect1-in': true, inset: true, 'inset-in': true, none: true, 'none-in': true, vis: true, 'vis-in': true,
      // content-visibility hidden skips its contents, never its own box.
      cv: false, 'cv-in': true,
      plain: false, clamp: false, 'clamp-in': false,
      // clip applies to absolutely laid out boxes only; a scroller hides nothing; a 1 px wide box that is 40 px tall is not the sr-only box.
      'static-clip': false, 'static-in': false, scroller: false, 'scroller-in': false, tall: false, 'tall-in': false,
      textNode: true,
    });
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('[ENG] a page without JavaScript still carries the shared rule (the server-rendered readers, ssr-nojs)', { tag: '@guard', annotation: RULE }, async ({ page }) => {
    await build(page, `<div class="sr-only"><h1 id="h">Quiet harbour title</h1></div><h1>Quiet harbour heading</h1>`);
    expect(await page.evaluate(() => window.__idlifeHidden(document.getElementById('h')))).toBe(true);
  });
});

test.describe('every reader family: red on a drawn fault, green on the same fault in an sr-only box', () => {
  test('[ENG] box (BOXES and KEYED, the two-decks guard): a drawn table cell is a box; the same cells in an sr-only section are none', { tag: '@guard', annotation: RULE }, async ({ page }) => {
    const table = (id) => `<table id="${id}"><tr><td>Invented cell north</td><td>Invented cell south</td></tr></table>`;
    await build(page, `<main id="scope">${table('drawn')}</main>`);
    const drawn = await page.evaluate(BOXES, 'scope'); const keyedDrawn = await page.evaluate(KEYED);
    expect(Object.keys(drawn.boxes), 'BOXES reads the drawn cell').toContain('td|Invented cell north');
    expect(Object.keys(keyedDrawn.boxes), 'KEYED reads the drawn cell').toContain('td|Invented cell north');
    await build(page, `<main id="scope"><section class="sr-only" aria-label="Invented companies" style="top:40px;left:40px">${table('hid')}</section><p>Invented visible line</p></main>`);
    await expectRealBox(page, '#hid td');
    const hid = await page.evaluate(BOXES, 'scope'); const keyedHid = await page.evaluate(KEYED);
    expect(Object.keys(hid.boxes).filter((k) => k.startsWith('td|')), 'BOXES reads no cell of the sr-only section').toEqual([]);
    expect(Object.keys(keyedHid.boxes).filter((k) => k.startsWith('td|')), 'KEYED reads no cell of the sr-only section').toEqual([]);
    expect(Object.keys(hid.boxes), 'and still reads what is drawn').toContain('p|Invented visible line');
  });

  test('[ENG] overlap (LAYOUT, the header guard): text drawn under the fixed header is under it; the same text in an sr-only box is not', { tag: '@guard', annotation: RULE }, async ({ page }) => {
    const header = '<header style="position:fixed;top:0;left:0;right:0;height:80px;background:#fff"><a href="#x">Invented home</a></header>';
    const words = (id) => `<span id="${id}" style="display:inline-block;width:240px">Invented words under the bar</span>`;
    await build(page, `${header}<div style="position:absolute;top:20px;left:300px">${words('drawn')}</div>`);
    const drawn = await page.evaluate(LAYOUT);
    expect(drawn.under.join(' | '), 'LAYOUT finds the drawn text under the header').toContain('Invented words under');
    await build(page, `${header}<div class="sr-only" style="top:20px;left:300px">${words('hid')}</div>`);
    await expectRealBox(page, '#hid', 200, 10);
    const hid = await page.evaluate(LAYOUT);
    expect(hid.under.join(' | '), 'LAYOUT finds nothing under the header').not.toContain('Invented words under');
  });

  test('[ENG] tap area (TOUCH_AREAS): a drawn 20 px link is under 44 px; the same link in an sr-only nav is no control', { tag: '@guard', annotation: RULE }, async ({ page }) => {
    const link = (id) => `<a id="${id}" href="#x" style="display:inline-block;width:20px;height:20px">Ink</a>`;
    await build(page, `<nav style="position:absolute;top:300px;left:300px">${link('drawn')}</nav>`);
    const drawn = describeSmall(await page.evaluate(TOUCH_AREAS));
    expect(drawn.join(' | '), 'TOUCH_AREAS lists the drawn link as under 44 px').toContain('a "Ink" drawn 20x20');
    await build(page, `<nav class="sr-only" aria-label="Invented main" style="top:300px;left:300px">${link('hid')}</nav>`);
    await expectRealBox(page, '#hid', 20, 20);
    const hid = describeSmall(await page.evaluate(TOUCH_AREAS));
    expect(hid, 'TOUCH_AREAS lists no control of the sr-only nav').toEqual([]);
  });

  test('[ENG] contrast (WORDS, the content colours guard): a drawn pale word is read with its drawn colour; the same word in an sr-only box is not read', { tag: '@guard', annotation: RULE }, async ({ page }) => {
    const word = (id) => `<span id="${id}" style="color:rgb(230,230,230)">Invented pale word</span>`;
    await build(page, `<p>${word('drawn')}</p>`);
    const drawn = await page.evaluate(WORDS);
    expect(drawn.find((w) => w.run === 'Invented pale word')?.drawn, 'WORDS reads the drawn word in its pale colour').toEqual([230, 230, 230]);
    await build(page, `<div class="sr-only" style="top:40px;left:40px">${word('hid')}</div><p>Invented dark word</p>`);
    await expectRealBox(page, '#hid', 20, 10);
    const hid = await page.evaluate(WORDS);
    expect(hid.map((w) => w.run), 'WORDS reads only the drawn word').toEqual(['Invented dark word']);
  });

  test('[ENG] text fit (CUT_TEXT, the clamp guard; VISIBLE_BLOCKS and VISIBLE_TEXT, the text guards): a drawn cut line is cut; the same line in an sr-only box is neither cut nor text', { tag: '@guard', annotation: RULE }, async ({ page }) => {
    const line = (id) => `<p id="${id}" style="width:60px;overflow:hidden;white-space:nowrap;margin:0">Invented line that runs far past its box</p>`;
    await build(page, `<div style="position:absolute;top:40px;left:40px">${line('drawn')}</div>`);
    const drawn = await page.evaluate(CUT_TEXT);
    expect(drawn.map((c) => c.how).join(' | '), 'CUT_TEXT finds the drawn line cut').toMatch(/overflow hidden, \d+ px wide cut/);
    expect((await page.evaluate(VISIBLE_BLOCKS, 'viewport')).visible.map((b) => b.text).join(' | '), 'VISIBLE_BLOCKS reads the drawn line').toContain('Invented line that runs');
    expect(await page.evaluate(VISIBLE_TEXT), 'VISIBLE_TEXT reads the drawn line').toContain('Invented line that runs');
    await build(page, `<div class="sr-only" style="top:40px;left:40px">${line('hid')}</div><p style="position:absolute;top:200px">Invented short line</p>`);
    await expectRealBox(page, '#hid', 60, 10);
    expect(await page.evaluate(CUT_TEXT), 'CUT_TEXT finds nothing cut').toEqual([]);
    const blocks = await page.evaluate(VISIBLE_BLOCKS, 'viewport');
    expect(blocks.visible.map((b) => b.text), 'VISIBLE_BLOCKS reads only the drawn line').toEqual(['Invented short line']);
    expect(blocks.hidden.find((h) => /^Invented line that runs/.test(h.text))?.why, 'and names why the other is not read').toBe('sr-only');
    expect(await page.evaluate(VISIBLE_TEXT), 'VISIBLE_TEXT reads only the drawn line').toBe('Invented short line');
  });

  test('[ENG] reading order (SPECTRUM_STATE): a drawn list out of order reads out of order; the same list in an sr-only box is never the list read', { tag: '@guard', annotation: RULE }, async ({ page }) => {
    const c = { papers: ['Invented paper one', 'Invented paper two'], lists: [], supporters: 'Invented supporters', retired: null };
    const list = (id, order) => `<article><h3>Invented papers</h3><ul id="${id}" style="width:320px">${order.map((t) => `<li>${t}</li>`).join('')}</ul></article>`;
    await build(page, `<div id="spectrum_page">${list('drawn', ['Invented paper two', 'Invented paper one'])}</div>`);
    const drawn = await page.evaluate(SPECTRUM_STATE, c);
    expect(drawn.papers.map((p) => p.title), 'the drawn list reads in its drawn (wrong) order').toEqual(['Invented paper two', 'Invented paper one']);
    await build(page, `<div id="spectrum_page"><div class="sr-only" style="top:40px;left:40px">${list('hid', ['Invented paper two', 'Invented paper one'])}</div><div style="position:absolute;top:300px;left:40px">${list('shown', ['Invented paper one', 'Invented paper two'])}</div></div>`);
    await expectRealBox(page, '#hid li', 100, 10);
    const hid = await page.evaluate(SPECTRUM_STATE, c);
    expect(hid.papers.map((p) => p.title), 'the list read is the drawn one, in its order').toEqual(['Invented paper one', 'Invented paper two']);
    expect(hid.headings, 'and only the drawn heading counts').toEqual(['Invented papers']);
  });

  test('[ENG] language (LANG_SAMPLE, one language per element): a drawn line that changes language flips; the same change in an sr-only box is not read', { tag: '@guard', annotation: RULE }, async ({ page }) => {
    const flips = async (sel) => {
      const a = await page.evaluate(LANG_SAMPLE);
      await page.evaluate((s) => { document.querySelector(s).textContent = '测试文字'; }, sel);
      const b = await page.evaluate(LANG_SAMPLE);
      return Object.entries(b.texts).filter(([id, v]) => a.texts[id] && a.texts[id].lang !== v.lang).map(([, v]) => v.text);
    };
    await build(page, `<p><span id="drawn">Invented changing line</span></p>`);
    expect(await flips('#drawn'), 'the drawn line flips from en to zh').toEqual(['测试文字']);
    await build(page, `<div class="sr-only" style="top:40px;left:40px"><span id="hid">Invented changing line</span></div><p>Invented steady line</p>`);
    await expectRealBox(page, '#hid', 20, 10);
    expect(await flips('#hid'), 'nothing of the sr-only box is read, so nothing flips').toEqual([]);
  });
});
