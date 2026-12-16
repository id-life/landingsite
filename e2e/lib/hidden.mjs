// One rule for "never drawn", shared by every reader that walks the page for drawn boxes or text (the lead's ruling of
// 2026-11-21): an element is hidden when it or an ancestor is display none or visibility hidden or collapse, when an
// ancestor skips its contents (content-visibility hidden), or when it sits in a visually hidden box: an absolutely laid
// out box clipped to a rect of no area (the sr-only rect(0 0 0 0), or the older rect(1px 1px 1px 1px)), a clip-path of
// inset(50%) or more, or a box of at most 1 x 1 px that hides its overflow (the sr-only pattern). His site serves
// hidden profile, portfolio and navigation sections for crawlers that way; wave 2 puts them back, and their contents
// report real boxes that nobody ever sees (2026-11-21: the upright tablet guard counted their table cells as drawn).
// The rule is installed once in every guarded context (lib/fixtures.mjs installSafety) as window.__idlifeHidden(el),
// so a reader inside page.evaluate calls the one copy: `const hidden = window.__idlifeHidden;` and throws when it is
// missing (a page the safety fixture did not set up; a script with its own context adds HIDDEN_INIT itself).
// Opacity, size, viewport and overflow clipping (a clamp, a carousel's track) stay each reader's own business, never
// this rule's: it answers only "can this ever be drawn". specs/browser/hidden-readers.laptop.spec.mjs proves each reader
// family both ways against it.
export const HIDDEN_INIT = () => {
  // A clip rect applies to absolutely laid out boxes only (CSS 2.1 11.1.2); it hides everything when it has no area.
  const noAreaRect = (c) => {
    if (c.position !== 'absolute' && c.position !== 'fixed') return false;
    const m = /^rect\(([^)]*)\)$/.exec(c.clip || ''); if (!m) return false;
    const [t, r, b, l] = m[1].split(/[\s,]+/).map(parseFloat);
    return [t, r, b, l].every(Number.isFinite) && (b <= t || r <= l);
  };
  // inset(50%) (or more) from every side leaves no area; the computed value keeps one to four lengths.
  const insetAway = (c) => {
    const m = /^inset\(([^)]*)\)$/.exec(c.clipPath || ''); if (!m) return false;
    const v = m[1].split(/\s+round\s+/)[0].trim().split(/\s+/);
    if (!v.length || !v.every((x) => /%$/.test(x))) return false;
    const [t, r = t, b = t, l = r] = v.map(parseFloat);
    return t + b >= 100 || l + r >= 100;
  };
  const hides = (v) => v === 'hidden' || v === 'clip';
  const tiny = (c) => (hides(c.overflowX) || hides(c.overflowY)) && parseFloat(c.width) <= 1 && parseFloat(c.height) <= 1;
  const away = (c) => c.display === 'none' || c.visibility === 'hidden' || c.visibility === 'collapse' || noAreaRect(c) || insetAway(c) || tiny(c);
  // content-visibility hidden skips its CONTENTS, not its own box: it hides every descendant (and a text node's
  // parent's text), never the box that carries it.
  const hidden = (el) => {
    const start = el?.nodeType === 1 ? el : el?.parentElement;
    for (let q = start; q && q.nodeType === 1; q = q.parentElement) {
      const c = getComputedStyle(q);
      if (away(c) || (c.contentVisibility === 'hidden' && (q !== start || el?.nodeType !== 1))) return true;
    }
    return false;
  };
  try { Object.defineProperty(window, '__idlifeHidden', { value: hidden, configurable: false, enumerable: false, writable: false }); } catch { /* defined already */ }
};
/** For readers: the shared rule, or a clear harness error when the page was not set up by the safety fixture. */
export const HIDDEN_MISSING = 'harness: window.__idlifeHidden is missing (a page the safety fixture did not set up)';
