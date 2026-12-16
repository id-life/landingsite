// Readers for the Spectrum section, shared by the guards of the owner's decisions of 2026-11-17
// (specs/browser/owner-spectrum.all.spec.mjs). Everything is found by what it holds, so the readers describe the
// original and a build alike: the papers are the list items that carry a paper's title, their heading is the heading
// of that group, the supporters are the logos, the fixed bottom controls are measured from the page.
import { expect } from '@playwright/test';
import { arriveAt } from './font-parity.mjs';
import { phoneState, tree } from './experience.mjs';
import { decision } from './owner-decisions.mjs';

const PAPERS = decision('spectrum-three-papers').contract;
const HEADING = decision('spectrum-heading').contract;

/**
 * In the page: what Spectrum shows now. `c` names what to look for: { papers: [title], lists: [heading], supporters:
 * heading, retired: text, focus: true to put the focus on the "more" control first }.
 * - papers: the items of the list that holds the first paper title on screen, in reading order (rows from the top,
 *   each from the left): { title, known (a title of the contract), top, bottom (of its last text line) };
 * - heading: the heading of the papers group; retired: where the retired heading text is still written in the
 *   document (text shown or hidden for crawlers, and aria-label, alt or title attributes; scripts are not text);
 * - more: the button of the papers group that says whether it is open (aria-expanded), with its name, the list it
 *   controls and whether it has the focus;
 * - bands: the boxes of the three bands of the desktop deck (the three lists, the supporters, the papers);
 * - logos: the supporters' logos on screen and how many have loaded;
 * - controls: the fixed controls along the bottom edge, measured: every position: fixed box that is painted, holds
 *   something to read or press, lies in the lower third of the window and wholly inside it, and is under a third of
 *   the window tall (the slogan, the section arrows, the player). The deck's full-window fixed layers, the header and
 *   the footer panel that waits below the window's edge are none of them. top is the highest top among them.
 * - settled: the section's entrance has ended (its column opaque and untransformed), so boxes are where they rest.
 */
export const SPECTRUM_STATE = (c) => {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const vw = innerWidth; const vh = innerHeight;
  const root = document.getElementById('spectrum_page') ?? document.body;
  const opacity = (el) => { let o = 1; for (let q = el; q; q = q.parentElement) { const s = getComputedStyle(q); if (s.display === 'none' || s.visibility === 'hidden') return 0; o *= +s.opacity; } return o; };
  const inWindow = (r) => r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs), so the papers his page lists for
  // crawlers in a hidden section (SpectrumSEO) are never read as the drawn list, its headings or its logos.
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const shown = (el) => inWindow(el.getBoundingClientRect()) && !hidden(el) && opacity(el) > 0.05;
  const r1 = (n) => Math.round(n * 10) / 10;
  const box = (r) => (r ? { top: r1(r.top), bottom: r1(r.bottom), left: r1(r.left), right: r1(r.right) } : null);
  const union = (rs) => { const b = rs.filter(Boolean); return b.length ? { top: Math.min(...b.map((r) => r.top)), bottom: Math.max(...b.map((r) => r.bottom)), left: Math.min(...b.map((r) => r.left)), right: Math.max(...b.map((r) => r.right)) } : null; };
  const lines = (el) => { const rg = document.createRange(); rg.selectNodeContents(el); return [...rg.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5); };
  const headings = [...root.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(shown);

  // The papers: the list that holds a paper's title, and the group (article) around it.
  const first = [...root.querySelectorAll('li')].find((li) => c.papers.includes(norm(li.textContent)) && shown(li));
  const list = first?.parentElement ?? null;
  const group = list ? (list.closest('article') ?? list.parentElement) : null;
  const items = list ? [...list.children].filter(shown).map((li) => { const ls = lines(li); const b = li.getBoundingClientRect(); return { title: norm(li.textContent), known: c.papers.includes(norm(li.textContent)), top: r1(b.top), left: r1(b.left), bottom: r1(ls.length ? Math.max(...ls.map((r) => r.bottom)) : b.bottom), opacity: r1(opacity(li)) }; }) : [];
  // Reading order: rows from the top (items whose tops lie within 4 px are one row), each row from the left.
  items.sort((a, b) => (Math.abs(a.top - b.top) > 4 ? a.top - b.top : a.left - b.left));
  const head = group ? [...group.querySelectorAll('h1,h2,h3,h4,h5,h6')].find(shown) ?? null : null;
  const button = group ? [...group.querySelectorAll('button[aria-expanded]')].find(shown) ?? null : null;
  const name = (el) => norm(el.getAttribute('aria-label') || el.innerText || el.textContent);
  // c.focus: put the focus on the control (the keyboard guard starts from its place in the tab order).
  if (c.focus && button) button.focus({ preventScroll: true });

  // The retired heading text, wherever the document still writes it.
  const retired = [];
  if (c.retired) {
    const re = new RegExp(c.retired.replace(/\s+/g, '\\s+'), 'i');
    const tw = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
    while (tw.nextNode()) { const p = tw.currentNode.parentElement; if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(p.tagName)) continue; if (re.test(tw.currentNode.nodeValue)) retired.push(`${p.tagName.toLowerCase()} "${norm(tw.currentNode.nodeValue).slice(0, 40)}"${shown(p) ? ' (on screen)' : ''}`); }
    for (const e of document.querySelectorAll('[aria-label],[alt],[title]')) for (const a of ['aria-label', 'alt', 'title']) if (re.test(e.getAttribute(a) ?? '')) retired.push(`${e.tagName.toLowerCase()} ${a}="${norm(e.getAttribute(a)).slice(0, 40)}"`);
  }

  // The three bands of the desktop deck.
  const groupOf = (h) => h.closest('article') ?? h.parentElement;
  const listHeads = (c.lists ?? []).map((t) => headings.find((h) => norm(h.textContent) === t)).filter(Boolean);
  const supportHead = headings.find((h) => norm(h.textContent).startsWith(c.supporters)) ?? null;
  // The supporters' logos: named "<institution> logo" on the desktop deck, by the institution alone on the phone deck,
  // and served from one folder on both.
  const logoEls = [...root.querySelectorAll('img')].filter((i) => (/ logo$/.test(i.alt) || /\/sponsors\//.test(i.currentSrc || i.getAttribute('src') || '')) && shown(i));
  const bands = {
    lists: listHeads.length === (c.lists ?? []).length ? box(union(listHeads.map((h) => groupOf(h).getBoundingClientRect()))) : null,
    supporters: supportHead && logoEls.length ? box(union([supportHead.getBoundingClientRect(), ...logoEls.map((i) => i.getBoundingClientRect())])) : null,
    papers: group && items.length ? box(union([head?.getBoundingClientRect(), list.getBoundingClientRect()])) : null,
  };

  // The fixed controls along the bottom edge.
  const parts = [...document.querySelectorAll('body *')].filter((e) => {
    if (getComputedStyle(e).position !== 'fixed' || opacity(e) <= 0.05 || hidden(e)) return false;
    const b = e.getBoundingClientRect();
    if (b.width < 8 || b.height < 8 || b.height >= vh / 3 || b.top < (vh * 2) / 3 || b.bottom > vh + 1 || b.right <= 0 || b.left >= vw) return false;
    return Boolean(norm(e.innerText) || e.querySelector('button, svg, img, canvas'));
  }).map((e) => { const b = e.getBoundingClientRect(); const text = norm(e.innerText).slice(0, 24); return { what: text ? `"${text}"` : `a ${Math.round(b.width)}x${Math.round(b.height)} px control`, ...box(b) }; });

  const fund = root.querySelector('.spectrum-fund');
  const fs = fund ? getComputedStyle(fund) : null;
  return {
    win: `${vw}x${vh}`, path: location.pathname,
    papers: items,
    heading: head ? { tag: head.tagName.toLowerCase(), text: norm(head.textContent) } : null,
    chinese: group ? [...group.querySelectorAll('p,span,h1,h2,h3,h4')].filter((e) => !e.children.length && /[㐀-鿿]/.test(e.textContent) && shown(e)).map((e) => norm(e.textContent))[0] ?? null : null,
    headings: headings.map((h) => norm(h.textContent).slice(0, 40)),
    retired,
    more: button ? { name: name(button), text: norm(button.innerText), expanded: button.getAttribute('aria-expanded'), controls: button.getAttribute('aria-controls'), listId: list?.id ?? '', focused: document.activeElement === button, x: r1(button.getBoundingClientRect().left + button.getBoundingClientRect().width / 2), y: r1(button.getBoundingClientRect().top + button.getBoundingClientRect().height / 2) } : null,
    bands,
    logos: { count: logoEls.length, loaded: logoEls.filter((i) => i.complete && i.naturalWidth > 1).length, bottom: logoEls.length ? r1(Math.max(...logoEls.map((i) => i.getBoundingClientRect().bottom))) : null, names: logoEls.map((i) => norm(i.alt).replace(/ logo$/, '') || (i.currentSrc || i.src).split('/').pop()) },
    lastLine: items.length ? Math.max(...items.map((p) => p.bottom)) : null,
    controls: { top: parts.length ? Math.min(...parts.map((p) => p.top)) : null, parts },
    settled: !fund || (+fs.opacity > 0.99 && (fs.transform === 'none' || fs.transform === 'matrix(1, 0, 0, 1, 0, 0)')),
  };
};

/** What SPECTRUM_STATE looks for, from the owner's decisions. */
export const LOOK_FOR = { papers: PAPERS.papers.map((p) => p.title), lists: PAPERS.lists, supporters: PAPERS.supporters.heading, retired: HEADING.retired };
export const spectrumState = (page) => page.evaluate(SPECTRUM_STATE, LOOK_FOR);

/** The titles of the papers a state shows, in reading order. */
export const titles = (s) => s.papers.map((p) => p.title);
/** A short name for a paper in a message: its first words. */
export const short = (t) => (t.length > 34 ? `${t.slice(0, 32).trim()}...` : t);

/**
 * Spectrum at rest: read until two readings half a second apart agree and the section's entrance has ended (at most
 * 8 s; the papers and the bands glide to their places when the group opens or closes). Returns the last reading, with
 * `still` false when it never came to rest.
 */
export async function spectrumAtRest(page, { maxMs = 8000 } = {}) {
  const key = (s) => JSON.stringify([s.headings, s.papers, s.bands, s.logos, s.more?.expanded, s.settled]);
  const t0 = Date.now(); let prev = await spectrumState(page);
  while (Date.now() - t0 < maxMs) {
    await page.waitForTimeout(500);
    const cur = await spectrumState(page);
    if (cur.settled && key(cur) === key(prev)) return { ...cur, still: true };
    prev = cur;
  }
  return { ...prev, still: false };
}

/**
 * Open /spectrum and bring the papers on screen: on the desktop deck they are on the section's one screen; on the
 * phone deck (the deck that is drawn, whatever the window's width) the section pages with its next arrow, and the papers are on the page that shows a paper's title,
 * whichever page that is (the walk stops there, after at most 8 pages, or when the arrow leaves Spectrum; a second and
 * a half after each tap, see walkPhonePages). Returns the state at rest.
 */
export async function openPapers(page) {
  await arriveAt(page, '/spectrum');
  let s = await spectrumAtRest(page);
  if ((await tree(page)) !== 'phone') return s;
  for (let i = 0; i < 8 && !s.papers.length; i += 1) {
    const st = await phoneState(page); const next = st.arrows.find((a) => !a.up);
    if (st.path !== '/spectrum' || !next) break;
    await page.touchscreen.tap(next.x, next.y);
    await page.waitForTimeout(1500);
    if ((await phoneState(page)).path !== '/spectrum') break;
    s = await spectrumAtRest(page);
  }
  return s;
}

/**
 * The phone deck's Spectrum pages, stepped with the section's next arrow from the section's address: one reading at
 * rest per page, until the arrow leaves Spectrum, there is no arrow, or two taps in a row change nothing (at most 10
 * pages). At a visitor's pace, a second and a half after each tap: the original ignores a tap that follows a page turn
 * within about a second (the first walker here tapped as soon as the page had changed and stopped at its second page).
 * Returns { pages: [state], left: the address the deck went to after the last page, or null when it stayed }.
 */
export async function walkPhonePages(page) {
  await arriveAt(page, '/spectrum');
  const sig = (s) => JSON.stringify([s.headings, s.papers.map((p) => p.title), s.logos.names]);
  const pages = []; let left = null; let again = false;
  for (let i = 0; i < 20 && pages.length < 10; i += 1) {
    const s = await spectrumAtRest(page);
    if (s.path !== '/spectrum') { left = s.path; break; }
    const same = pages.length > 0 && sig(pages.at(-1)) === sig(s);
    if (same && again) break; // a second tap changed nothing either: no further page
    again = same;
    if (!same) pages.push(s);
    const next = (await phoneState(page)).arrows.find((a) => !a.up);
    if (!next) break;
    await page.touchscreen.tap(next.x, next.y);
    await page.waitForTimeout(1500);
  }
  return { pages, left };
}

/** Wait until the papers group shows exactly `n` papers, all opaque (a paper fades in or out when the group toggles). */
export async function expectPapers(page, n, message) {
  await expect.poll(async () => { const s = await spectrumState(page); return s.papers.every((p) => p.opacity > 0.95) ? s.papers.length : -1; }, { timeout: 8000, message }).toBe(n).catch(() => {});
  return spectrumAtRest(page);
}
