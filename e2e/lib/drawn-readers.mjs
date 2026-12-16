// In-page readers of drawn boxes, colours, cut text and language, moved out of the specs that use them (2026-11-21) so
// that their controls (specs/browser/hidden-readers.lp.spec.mjs) call the very code the specs run. Each one decides
// "never drawn" by the one shared rule (lib/hidden.mjs, window.__idlifeHidden); its opacity, size and window filters
// are its own. Moved unchanged otherwise:
// - BOXES, KEYED: specs/browser/w1-two-decks.tablet.spec.mjs (the box family);
// - WORDS: specs/browser/content-colours.lp.spec.mjs (the contrast family);
// - CUT_TEXT: specs/browser/wave1-clamp.all.spec.mjs (the text-fit family);
// - LANG_SAMPLE: specs/browser/wave0.lp.spec.mjs (the language family).

/** The named, drawn boxes in the window: of one section's element (`scope`), or of the whole screen. */
export const BOXES = (scope) => {
  const root = scope ? document.getElementById(scope) : document.body;
  if (!root) return null;
  const vw = innerWidth; const vh = innerHeight;
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  // Not drawn either: anything inside a visually hidden box (sr-only: a 1 px box with its contents clipped away), such
  // as the hidden profile and portfolio sections his site serves for crawlers (put back by wave 2's content lane):
  // their cells report real boxes, none of which is ever seen. The one shared rule (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const drawn = (el) => { if (hidden(el)) return false; let o = 1; for (let q = el; q && q.nodeType === 1; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return false; o *= +c.opacity; } return o > 0.5; };
  const boxes = {}; const seen = {}; const clip = {};
  /** Whether a box reaches past an ancestor that clips it (a scroll box or an overflow-hidden row). */
  const clipped = (el, r) => {
    for (let q = el.parentElement; q && q !== document.body; q = q.parentElement) {
      const c = getComputedStyle(q); if (c.overflowX === 'visible' && c.overflowY === 'visible') continue;
      const a = q.getBoundingClientRect();
      if (r.left < a.left - 1 || r.right > a.right + 1 || r.top < a.top - 1 || r.bottom > a.bottom + 1) return true;
    }
    return false;
  };
  // The Presence map's dots, each named by its id (its drawn circle), so a dot is held to his place by itself.
  for (const d of root.querySelectorAll('[class*="world-map-dot-"]')) {
    const id = (String(d.className).match(/world-map-dot-((?:sponsor-|book-)?\d+)(\s|$)/) || [])[1]; const c = id && d.querySelector('svg circle');
    if (!c || !drawn(c)) continue;
    const r = c.getBoundingClientRect(); if (r.width < 2 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
    boxes[`dot|${id}`] = [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
  }
  for (const el of root.querySelectorAll('*')) {
    const tag = el.tagName.toLowerCase();
    const own = norm([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' '));
    if (!own && !['img', 'svg', 'button', 'input', 'video'].includes(tag)) continue;
    const name = own.slice(0, 40) || el.getAttribute('aria-label') || (el.getAttribute('src') || '').split('/').pop().split('?')[0] || el.getAttribute('alt') || el.getAttribute('placeholder') || '';
    if (!name) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
    // No fixed-layer filter: the original draws every section's content inside fixed containers (measured on 4540,
    // 2026-11-18), so a section is read whole, its own controls included, and paired by name with the original's.
    if (!drawn(el)) continue;
    // A list item is paired as a paragraph: the Twin's feature list became list markup in an accessibility fix where
    // his site draws paragraphs (the Presence and Twin lane, 2026-11-18: the li boxes within 1.5 px of his p boxes).
    const k0 = `${tag === 'li' ? 'p' : tag}|${name}`; seen[k0] = (seen[k0] ?? 0) + 1;
    const key = seen[k0] > 1 ? `${k0}#${seen[k0]}` : k0;
    boxes[key] = [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
    if (clipped(el, r)) clip[key] = 1;
  }
  return { vw, vh, boxes, clip };
};

/** The named, drawn boxes of the whole screen, keyed as BOXES keys them. */
export const KEYED = () => {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim(); const out = {}; const seen = {}; const clip = {};
  const heading = (el) => { for (let q = el.parentElement; q && q !== document.body; q = q.parentElement) { const h = q.querySelector('h1, h2, h3'); if (h) return norm(h.textContent).slice(0, 24); } return ''; };
  // As BOXES: nothing inside a visually hidden (sr-only) box counts as drawn (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const drawn = (el) => { if (hidden(el)) return false; let o = 1; for (let q = el; q && q.nodeType === 1; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return false; o *= +c.opacity; } return o > 0.5; };
  const clipped = (el, r) => { for (let q = el.parentElement; q && q !== document.body; q = q.parentElement) { const c = getComputedStyle(q); if (c.overflowX === 'visible' && c.overflowY === 'visible') continue; const a = q.getBoundingClientRect(); if (r.left < a.left - 1 || r.right > a.right + 1 || r.top < a.top - 1 || r.bottom > a.bottom + 1) return true; } return false; };
  for (const el of document.body.querySelectorAll('*')) {
    const tag = el.tagName.toLowerCase();
    const own = norm([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' '));
    if (!own && !['img', 'svg', 'button', 'input', 'video'].includes(tag)) continue;
    let name = own.slice(0, 40) || el.getAttribute('aria-label') || (el.getAttribute('src') || '').split('/').pop().split('?')[0] || el.getAttribute('alt') || el.getAttribute('placeholder') || '';
    if (!name) continue;
    if (!own) name = `${name}@${heading(el)}`;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    // A box wholly outside the window counts only when a scroll box or a paging row clips it and it starts within half a
    // window of the edge (a row's next card): it is then read on both sides, so a card the tablet's row starts inside the
    // window and the phone's just outside it is judged; the far end of a long row is not (its place is the scroll's).
    const away = r.right <= 0 || r.left >= innerWidth;
    const cut = clipped(el, r);
    if (r.bottom <= 0 || r.top >= innerHeight) continue;
    if (away && (!cut || r.left >= 1.5 * innerWidth || r.right <= -0.5 * innerWidth)) continue;
    if (!drawn(el)) continue;
    const k0 = `${tag}|${name}`; seen[k0] = (seen[k0] ?? 0) + 1; const key = seen[k0] > 1 ? `${k0}#${seen[k0]}` : k0;
    out[key] = [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
    if (cut) clip[key] = 1;
  }
  return { vw: innerWidth, vh: innerHeight, boxes: out, clip };
};

/** In the page: every drawn word with its run's text, computed colour, effective opacity and drawn colour on white. */
export const WORDS = () => {
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const out = []; const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const run = n.nodeValue.replace(/\s+/g, ' ').trim(); if (!run) continue;
    const el = n.parentElement; if (!el || el.closest('script,style,noscript,svg') || hidden(el)) continue;
    let o = 1; let hid = false;
    for (let q = el; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') { hid = true; break; } o *= +c.opacity; }
    const r = el.getBoundingClientRect(); if (hid || o < 0.05 || r.width < 1) continue;
    const colour = getComputedStyle(el).color; const m = colour.match(/[\d.]+/g).map(Number); const a = (m[3] ?? 1) * o;
    const drawn = m.slice(0, 3).map((v) => Math.round(v * a + 255 * (1 - a)));
    out.push({ run, colour, opacity: Math.round(o * 100) / 100, drawn });
  }
  return out;
};

/** In the page: the visible text in the window that is cut, with how. */
export const CUT_TEXT = () => {
  const vw = innerWidth; const vh = innerHeight; const out = [];
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const visible = (el) => { if (hidden(el)) return false; let o = 1; for (let q = el; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return false; o *= +c.opacity; } return o > 0.05; };
  for (const el of document.querySelectorAll('body *')) {
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(' ').replace(/\s+/g, ' ').trim();
    if (own.length < 3) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw || !visible(el)) continue;
    const c = getComputedStyle(el); const lh = parseFloat(c.lineHeight) || parseFloat(c.fontSize) * 1.2;
    const slackY = Math.max(4, lh / 2);
    const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    const hidesY = c.overflowY === 'hidden' || c.overflowY === 'clip'; const hidesX = c.overflowX === 'hidden' || c.overflowX === 'clip';
    let how = null;
    if (c.webkitLineClamp && c.webkitLineClamp !== 'none' && el.scrollHeight > el.clientHeight + slackY) how = `line clamp ${c.webkitLineClamp}`;
    else if (c.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) how = 'ellipsis';
    else if (hidesY && el.clientHeight > 0 && el.scrollHeight > el.clientHeight + slackY) how = `overflow hidden, ${el.scrollHeight - el.clientHeight} px of ${el.scrollHeight} cut`;
    else if (hidesX && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + Math.max(4, parseFloat(c.fontSize) / 2) && c.whiteSpace !== 'normal') how = `overflow hidden, ${el.scrollWidth - el.clientWidth} px wide cut`;
    else if (/(\.\.\.|…)$/.test(own)) how = 'ends in an ellipsis';
    if (how) out.push({ text: text.slice(0, 200), how });
  }
  return out;
};

/** Every visible element with its own text, classified by script: zh (has CJK), en (Latin only). */
export const LANG_SAMPLE = () => {
  const w = window;
  w.__langIds ??= new WeakMap(); w.__langNext ??= 1;
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const out = {};
  for (const e of document.querySelectorAll('body *')) {
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    // The music player marquee (AudioTitle) shows the current track title: a new track is not a language swap.
    if (!own || e.closest('script,style,noscript') || e.closest('[class~="h-[14px]"][class~="overflow-hidden"]')) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    let q = e; let away = hidden(e);
    while (q && !away) { const c = getComputedStyle(q); if (+c.opacity < 0.5 || c.visibility === 'hidden' || c.display === 'none') { away = true; break; } q = q.parentElement; }
    if (away) continue;
    const lang = /[㐀-鿿]/.test(own) ? (/[A-Za-z]{2}/.test(own) ? 'mixed' : 'zh') : /[A-Za-z]/.test(own) ? 'en' : null;
    if (!lang) continue;
    if (!w.__langIds.has(e)) w.__langIds.set(e, w.__langNext++);
    out[w.__langIds.get(e)] = { lang, text: own.slice(0, 40) };
  }
  const shown = (id) => { const el = document.getElementById(id); if (!el) return false; const c = getComputedStyle(el); const r = el.getBoundingClientRect(); return r.width > 0 && +c.opacity > 0.5 && c.visibility !== 'hidden'; };
  return { texts: out, logo: `${shown('logo-en') ? 'EN' : ''}${shown('logo-cn') ? 'ZH' : ''}` };
};
