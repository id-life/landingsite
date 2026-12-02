// The real touch area of each control in the window (RWD-06), run in the page: the control's own box joined with the
// ::before a coarse pointer gets (on the control itself or an element inside it). The ::before box is
// read as w1-b4-checks' TAP_AREAS reads it (the Spectrum worker's tap-areas-real.mjs, 2026-11-19): its computed
// left/top (or right/bottom) inside the element's padding box plus its transform, every length scaled by how large the
// element is drawn. For a control whose area is under 44 px either way, the room around it: the free distance from
// the area to the nearest other control's box (or the window's edge) on each side, so "under 44 px" can be told apart
// from "as large as the room allows".
export const TOUCH_AREAS = () => {
  // A control inside a visually hidden box (sr-only: a 1 px box with its contents clipped away, as the tool pages'
  // hidden nav of his six links, ed96466) is not drawn and takes no touch, however large its own box reads: the one
  // shared rule (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const vis = (el) => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return false; if (getComputedStyle(el).pointerEvents === 'none') return false; if (hidden(el)) return false; for (let q = el; q; q = q.parentElement) { if (+getComputedStyle(q).opacity < 0.1) return false; } return true; };
  const SEL = 'a[href], button, [role="button"], input:not([type="hidden"]), select, textarea, [role="link"], [role="tab"]';
  const ctrls = [...document.querySelectorAll(SEL)].filter(vis).filter((el) => { const o = el.parentElement?.closest(SEL); return !o; });
  const name = (e) => `${e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') || e.textContent || e.getAttribute('href') || '').replace(/\s+/g, ' ').trim().slice(0, 24)}"`;
  const beforeBox = (e) => {
    const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); const pb = getComputedStyle(e, '::before');
    if (!pb || pb.content === 'none' || pb.content === 'normal') return null;
    const k = e.offsetWidth ? r.width / e.offsetWidth : 1; const aw = (parseFloat(pb.width) || 0) * k; const ah = (parseFloat(pb.height) || 0) * k;
    if (!aw || !ah) return null;
    if (cs.position !== 'static') {
      const m = pb.transform && pb.transform !== 'none' ? new DOMMatrixReadOnly(pb.transform) : new DOMMatrixReadOnly();
      const x = pb.left !== 'auto' ? parseFloat(pb.left) || 0 : pb.right !== 'auto' ? e.clientWidth - (parseFloat(pb.right) || 0) - aw / k : 0;
      const y = pb.top !== 'auto' ? parseFloat(pb.top) || 0 : pb.bottom !== 'auto' ? e.clientHeight - (parseFloat(pb.bottom) || 0) - ah / k : 0;
      const left = r.left + (e.clientLeft + x + m.e) * k; const top = r.top + (e.clientTop + y + m.f) * k;
      return { left, top, right: left + aw, bottom: top + ah };
    }
    let cb = e.parentElement; while (cb && getComputedStyle(cb).position === 'static') cb = cb.parentElement;
    const b = (cb || document.documentElement).getBoundingClientRect();
    const left = b.left + b.width / 2 - aw / 2; const top = b.top + b.height / 2 - ah / 2;
    return { left, top, right: left + aw, bottom: top + ah };
  };
  const rows = ctrls.map((el) => {
    const r = el.getBoundingClientRect();
    let a = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    // The control itself and anything inside it whose ::before is laid out absolutely (the site marks them `tap-area`, or
    // `player-tap` on the music player's buttons, whose areas are sized to the room around the pill).
    for (const t of [el, ...el.querySelectorAll('*')].filter((x) => { const pb = getComputedStyle(x, '::before'); return pb.content !== 'none' && pb.content !== 'normal' && pb.position === 'absolute' && pb.pointerEvents !== 'none'; })) {
      const b = beforeBox(t); if (b) a = { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
    }
    // And an empty, absolutely laid out element inside it that takes touches (the fitted area as an element:
    // useFittedTapArea's span on Download CSV, 9437d6a), by its own box.
    for (const t of el.querySelectorAll('*')) {
      const c = getComputedStyle(t);
      if (c.position !== 'absolute' || c.pointerEvents === 'none' || t.textContent.trim() || t.querySelector('svg, img')) continue;
      const b = t.getBoundingClientRect(); if (b.width < 1 || b.height < 1) continue;
      a = { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
    }
    return { el, name: name(el), drawn: { w: Math.round(r.width), h: Math.round(r.height) }, a, area: { w: Math.round(a.right - a.left), h: Math.round(a.bottom - a.top) } };
  });
  const room = (me) => {
    const others = rows.filter((o) => o !== me && !o.el.contains(me.el) && !me.el.contains(o.el)).map((o) => o.el.getBoundingClientRect());
    const ovY = (b) => b.bottom > me.a.top && b.top < me.a.bottom; const ovX = (b) => b.right > me.a.left && b.left < me.a.right;
    const gap = (list, f, edge) => Math.max(0, Math.round(Math.min(edge, ...list.map(f).filter((v) => v >= -0.5))));
    return {
      left: gap(others.filter((b) => ovY(b) && b.right <= me.a.left + 0.5), (b) => me.a.left - b.right, me.a.left),
      right: gap(others.filter((b) => ovY(b) && b.left >= me.a.right - 0.5), (b) => b.left - me.a.right, innerWidth - me.a.right),
      up: gap(others.filter((b) => ovX(b) && b.bottom <= me.a.top + 0.5), (b) => me.a.top - b.bottom, me.a.top),
      down: gap(others.filter((b) => ovX(b) && b.top >= me.a.bottom - 0.5), (b) => b.top - me.a.bottom, innerHeight - me.a.bottom),
    };
  };
  return rows.map((x) => {
    const small = x.area.w < 44 || x.area.h < 44;
    const rm = small ? room(x) : null;
    // As large as the room allows: on each short axis the area could not grow to 44 px without reaching another control.
    const roomBound = small && (x.area.w >= 44 || x.area.w + rm.left + rm.right < 44) && (x.area.h >= 44 || x.area.h + rm.up + rm.down < 44);
    return { name: x.name, drawn: x.drawn, area: x.area, small, room: rm, roomBound };
  });
};

/** One line per control still under 44 px: its drawn box, its touch area, and the room on each side. */
export const describeSmall = (rows) => rows.filter((r) => r.small).map((r) => `${r.name} drawn ${r.drawn.w}x${r.drawn.h}, area ${r.area.w}x${r.area.h}, room L${r.room.left} R${r.room.right} U${r.room.up} D${r.room.down}${r.roomBound ? ' (as large as the room allows)' : ''}`);
