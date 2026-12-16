// What a visitor SEES as text, in the page (run with page.evaluate(VISIBLE_BLOCKS, mode)). One definition for the CON
// text inventory (probes/CON/text-inventory.mjs) and the suite's text guards (specs/browser/wave1-text.all.spec.mjs),
// so the guard and the inventory it is checked against can never disagree on what "visible" means.
//
// Visible means rendered: not display:none or visibility:hidden, not inside a visually hidden box (sr-only; the one
// shared rule, lib/hidden.mjs window.__idlifeHidden), effective opacity above 0, a colour that is not fully
// transparent, a font size above 0, and a line box that keeps some area after every ancestor on its containing-block
// chain that hides overflow (hidden or clip) has clipped it (so a clamped excerpt's hidden lines and zero-height
// wrappers do not count; a scroller, overflow auto or scroll, hides nothing the visitor can scroll to).
// mode 'viewport': inside the viewport; mode 'document': anywhere in the document's height, never wholly left or right of
// the viewport (off-canvas). Inputs count with their placeholder or value. Strings are grouped by their nearest box
// that is not inline, with their spans kept as parts; recorded as rendered (CSS text-transform applied). Each block
// records whether it sits in fixed UI. Returns { path, visible: [{ text, parts, tag, fixed }], hidden: [{ text, why }] }.
export const VISIBLE_BLOCKS = (mode) => {
  const vw = innerWidth; const vh = innerHeight;
  const isHidden = window.__idlifeHidden; if (!isHidden) throw new Error('harness: window.__idlifeHidden is missing');
  const blockOf = (el) => { for (let q = el; q && q !== document.body; q = q.parentElement) { const d = getComputedStyle(q).display; if (d && !d.startsWith('inline') && d !== 'contents') return q; if (d === 'inline-flex' || d === 'inline-block' || d === 'inline-grid') return q; } return document.body; };
  const why = (el) => {
    let o = 1;
    for (let q = el; q; q = q.parentElement) {
      const c = getComputedStyle(q);
      if (c.display === 'none') return 'display:none';
      if (c.visibility === 'hidden' || c.visibility === 'collapse') return 'visibility:hidden';
      if (c.contentVisibility === 'hidden') return 'content-visibility:hidden';
      o *= parseFloat(c.opacity);
    }
    if (o <= 0.001) return 'opacity:0';
    const c = getComputedStyle(el);
    if (parseFloat(c.fontSize) === 0) return 'font-size:0';
    const m = c.color.match(/rgba?\(([^)]+)\)/); if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean); if (p.length >= 4 && parseFloat(p[3]) === 0) return 'transparent colour'; }
    return null;
  };
  // Clip box from the ancestors on the containing-block chain that clip overflow (fixed escapes all, absolute the static).
  const clipOf = (el) => {
    let x0 = -1e9, y0 = -1e9, x1 = 1e9, y1 = 1e9; let skip = 'none';
    for (let q = el; q && q !== document.documentElement && q !== document.body; q = q.parentElement) {
      const c = getComputedStyle(q);
      // A scroller (overflow auto or scroll) does not hide its content: the visitor reaches it by scrolling it. Only
      // overflow hidden or clip hides (a line clamp, a zero-height wrapper); a visually hidden box is the shared rule's.
      const hides = (v) => v === 'hidden' || v === 'clip';
      const clips = (hides(c.overflowX) || hides(c.overflowY)) && (q === el || skip === 'none' || (skip === 'static' && c.position !== 'static'));
      if (q !== el && skip === 'static' && c.position !== 'static') skip = 'none';
      if (clips) { const b = q.getBoundingClientRect(); x0 = Math.max(x0, b.left); y0 = Math.max(y0, b.top); x1 = Math.min(x1, b.right); y1 = Math.min(y1, b.bottom); }
      if (c.position === 'fixed') return { x0, y0, x1, y1, fixed: true };
      if (c.position === 'absolute') skip = 'static';
    }
    return { x0, y0, x1, y1, fixed: false };
  };
  const shown = (rects, clip, fixed) => rects.some((q) => {
    const l = Math.max(q.left, clip.x0); const t = Math.max(q.top, clip.y0); const r = Math.min(q.right, clip.x1); const b = Math.min(q.bottom, clip.y1);
    if (r - l < 2 || b - t < 2) return false;
    if (r <= 0 || l >= vw) return false; // wholly left or right of the viewport: off-canvas
    if (mode === 'viewport' || fixed) return b > 0 && t < vh;
    return true; // document mode: anywhere in the scrollable height
  });
  const blocks = new Map(); const hidden = [];
  // The text as rendered: text-transform applied, so a case change made in CSS reads as the visitor sees it.
  const rendered = (el, t) => {
    const tt = getComputedStyle(el).textTransform;
    if (tt === 'uppercase') return t.toUpperCase();
    if (tt === 'lowercase') return t.toLowerCase();
    if (tt === 'capitalize') return t.replace(/(^|\s)(\p{L})/gu, (m, s, c) => s + c.toUpperCase());
    return t;
  };
  const add = (block, text, el, fixed) => { if (!blocks.has(block)) blocks.set(block, { parts: [], tag: block.tagName.toLowerCase(), fixed: false }); const b = blocks.get(block); b.parts.push(rendered(el, text)); if (fixed) b.fixed = true; };
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (tw.nextNode()) {
    const n = tw.currentNode; const t = n.nodeValue.replace(/\s+/g, ' ').trim(); if (!t) continue;
    const el = n.parentElement; if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TITLE)$/.test(el.tagName)) continue;
    const w = why(el);
    if (w) { hidden.push({ text: t, why: w }); continue; }
    // Never drawn by the shared rule; the class name only labels the reason for the inventory.
    if (isHidden(el)) { hidden.push({ text: t, why: el.closest('.sr-only') ? 'sr-only' : 'visually hidden' }); continue; }
    const rg = document.createRange(); rg.selectNodeContents(n);
    const clip = clipOf(el);
    if (!shown([...rg.getClientRects()], clip, clip.fixed)) { hidden.push({ text: t, why: 'clipped or off screen' }); continue; }
    add(blockOf(el), t, el, clip.fixed);
  }
  // Inputs show their value or placeholder; buttons made of <input> show their value.
  for (const i of document.querySelectorAll('input, textarea, select')) {
    if (i.type === 'hidden' || why(i) || isHidden(i)) continue;
    const c = clipOf(i); if (!shown([i.getBoundingClientRect()], c, c.fixed)) continue;
    const t = (i.tagName === 'SELECT' ? i.selectedOptions?.[0]?.textContent : (/^(submit|button|reset)$/.test(i.type) ? i.value : (i.value || i.placeholder))) ?? '';
    if (t.trim()) add(i, t.replace(/\s+/g, ' ').trim(), i);
  }
  const visible = [...blocks.values()].map((b) => ({ text: b.parts.join(' ').replace(/\s+/g, ' ').trim(), parts: b.parts, tag: b.tag, fixed: b.fixed }));
  return { path: location.pathname + location.search, visible, hidden };
};

// Every visible text run on the first screen with its computed font size (the owner's rule on font sizes,
// 2026-11-16 night: specs/browser/wave1-font.all.spec.mjs and scripts/font-parity.mjs). A run is one text node (or an
// input's placeholder or value), in document order, judged visible by the same rules as VISIBLE_BLOCKS in viewport mode.
// Returns [{ text, size, tag, input, region, fx, fy }] with text as in the DOM (white space collapsed), size the
// computed font-size of its element in CSS px, fx and fy where the run starts as a share of the window's width and
// height, and region where on the page it sits, so that the same words in the header and in the page are never paired
// with each other (lib/font-parity.mjs pairRuns):
//   header  inside #nav or #mobile-nav (the site header bar of both builds) or role=banner. Not every <header>
//           element: the original puts each deck section's title in a <header> inside the section (#spectrum_page),
//           which is page content;
//   footer  inside role=contentinfo, or a <footer> outside the deck sections and outside article, aside, main, nav
//           and section;
//   fixed   inside a position: fixed box smaller than half the window (the player bar, the slogan line, fixed
//           buttons; the full-window fixed wrappers of the scrolled deck do not count);
//   main    the rest.
export const VISIBLE_RUNS = () => {
  const vw = innerWidth; const vh = innerHeight;
  const isHidden = window.__idlifeHidden; if (!isHidden) throw new Error('harness: window.__idlifeHidden is missing');
  const regionOf = (el) => {
    for (let q = el; q && q !== document.body; q = q.parentElement) {
      const role = q.getAttribute('role');
      if (q.id === 'nav' || q.id === 'mobile-nav' || role === 'banner') return 'header';
      if (role === 'contentinfo' || (q.tagName === 'FOOTER' && !q.parentElement?.closest('[id$="_page"], article, aside, main, nav, section'))) return 'footer';
    }
    for (let q = el; q && q !== document.body; q = q.parentElement) {
      if (getComputedStyle(q).position !== 'fixed') continue;
      const b = q.getBoundingClientRect();
      if (b.width * b.height < 0.5 * vw * vh) return 'fixed';
    }
    return 'main';
  };
  const hidden = (el) => {
    if (isHidden(el)) return true;
    let o = 1;
    for (let q = el; q; q = q.parentElement) {
      const c = getComputedStyle(q);
      if (c.display === 'none' || c.visibility === 'hidden' || c.visibility === 'collapse' || c.contentVisibility === 'hidden') return true;
      o *= parseFloat(c.opacity);
    }
    if (o <= 0.001) return true;
    const c = getComputedStyle(el);
    if (parseFloat(c.fontSize) === 0) return true;
    const m = c.color.match(/rgba?\(([^)]+)\)/); if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean); if (p.length >= 4 && parseFloat(p[3]) === 0) return true; }
    return false;
  };
  const clipOf = (el) => {
    let x0 = -1e9, y0 = -1e9, x1 = 1e9, y1 = 1e9; let skip = 'none';
    for (let q = el; q && q !== document.documentElement && q !== document.body; q = q.parentElement) {
      const c = getComputedStyle(q);
      const hides = (v) => v === 'hidden' || v === 'clip';
      const clips = (hides(c.overflowX) || hides(c.overflowY)) && (q === el || skip === 'none' || (skip === 'static' && c.position !== 'static'));
      if (q !== el && skip === 'static' && c.position !== 'static') skip = 'none';
      if (clips) { const b = q.getBoundingClientRect(); x0 = Math.max(x0, b.left); y0 = Math.max(y0, b.top); x1 = Math.min(x1, b.right); y1 = Math.min(y1, b.bottom); }
      if (c.position === 'fixed') return { x0, y0, x1, y1 };
      if (c.position === 'absolute') skip = 'static';
    }
    return { x0, y0, x1, y1 };
  };
  const shown = (rects, clip) => rects.some((q) => {
    const l = Math.max(q.left, clip.x0); const t = Math.max(q.top, clip.y0); const r = Math.min(q.right, clip.x1); const b = Math.min(q.bottom, clip.y1);
    return r - l >= 2 && b - t >= 2 && r > 0 && l < vw && b > 0 && t < vh;
  });
  // The drawn size: the computed font size times every CSS zoom and every transform's vertical scale from the element
  // up (the lead, 2026-11-18: the Influence Network's graph is scaled by its zoom, so its computed font size stays put
  // while the text drawn grows). Kept beside `size`, which stays the computed size every other guard reads.
  const drawnFactor = (el) => {
    let f = 1;
    for (let q = el; q && q.nodeType === 1; q = q.parentElement) {
      const c = getComputedStyle(q);
      const z = parseFloat(c.zoom); if (Number.isFinite(z) && z > 0) f *= z;
      const t = c.transform;
      if (t && t !== 'none') {
        const m = t.match(/matrix(3d)?\(([^)]+)\)/);
        if (m) { const v = m[2].split(',').map(Number); f *= m[1] ? Math.hypot(v[4], v[5], v[6]) : Math.hypot(v[2], v[3]); }
      }
    }
    return f;
  };
  const out = [];
  // Where the run starts on the screen, as a share of the window (fx across, fy down): two runs of the same words are
  // told apart by place when region and size do not tell them apart (lib/font-parity.mjs pairRuns).
  const at = (r) => ({ fx: Math.round((r.left / vw) * 1000) / 1000, fy: Math.round((r.top / vh) * 1000) / 1000 });
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (tw.nextNode()) {
    const n = tw.currentNode; const t = n.nodeValue.replace(/\s+/g, ' ').trim(); if (!t) continue;
    const el = n.parentElement; if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TITLE)$/.test(el.tagName)) continue;
    if (hidden(el)) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    const rects = [...rg.getClientRects()];
    if (!shown(rects, clipOf(el))) continue;
    out.push({ text: t.slice(0, 120), size: Math.round(parseFloat(getComputedStyle(el).fontSize) * 100) / 100, drawn: Math.round(parseFloat(getComputedStyle(el).fontSize) * drawnFactor(el) * 100) / 100, tag: el.tagName.toLowerCase(), input: false, region: regionOf(el), ...at(rects.find((q) => q.width >= 2 && q.height >= 2) ?? rects[0]) });
  }
  for (const i of document.querySelectorAll('input, textarea, select')) {
    if (i.type === 'hidden' || hidden(i)) continue;
    if (!shown([i.getBoundingClientRect()], clipOf(i))) continue;
    const t = (i.tagName === 'SELECT' ? i.selectedOptions?.[0]?.textContent : (/^(submit|button|reset)$/.test(i.type) ? i.value : (i.value || i.placeholder))) ?? '';
    if (t.trim()) out.push({ text: t.replace(/\s+/g, ' ').trim().slice(0, 120), size: Math.round(parseFloat(getComputedStyle(i).fontSize) * 100) / 100, tag: i.tagName.toLowerCase(), input: true, region: regionOf(i), ...at(i.getBoundingClientRect()) });
  }
  return out;
};
