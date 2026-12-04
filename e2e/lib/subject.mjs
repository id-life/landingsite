// Is a section's subject (its 3D scene, particles, map or figure) on the screen? (lead, 2026-11-16: the Connect
// jellyfish has not been drawn since wave 0, and no DOM text or box check could see it.) Most subjects are drawn in
// WebGL or p5 canvases, whose pixels a page cannot read back, so the measure is screenshots of one region: as the
// visitor sees it, and with the subject's painting elements hidden. The share of pixels that differ is the share of the
// region the subject paints. Decoded in the page (canvas 2D getImageData), no image dependency, the same way
// lib/pixels.mjs reads the hero wordmark.

const STYLE_ID = 'idlife-hide-subject';
const MARK = 'data-idlife-subject';

/** Per-pixel difference, 0..255 on the largest channel, above which a pixel counts as painted by the subject. */
export const PIXEL_DELTA = 24;
/** Elements smaller than this share of the window are never hidden: icons, and the player's 120x60 visualizer canvas. */
export const MIN_ELEMENT_AREA = 0.03;

/** Screenshot of a region in CSS pixels (fractions of the viewport), as base64 PNG. */
async function shot(page, region) {
  const { width, height } = page.viewportSize();
  const clip = { x: Math.round(region[0] * width), y: Math.round(region[1] * height), width: Math.round((region[2] - region[0]) * width), height: Math.round((region[3] - region[1]) * height) };
  return (await page.screenshot({ type: 'png', clip, scale: 'css', animations: 'allow', caret: 'hide' })).toString('base64');
}

/** Hide (or show again) every element matching `hide` that covers at least MIN_ELEMENT_AREA of the window. */
async function setHidden(page, hide, hidden) {
  return page.evaluate(({ id, mark, hide: sel, hidden: h, minArea }) => new Promise((resolve) => {
    let n = 0;
    if (h) {
      for (const el of document.querySelectorAll(sel)) {
        const r = el.getBoundingClientRect();
        const a = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
        if (a >= minArea * innerWidth * innerHeight) { el.setAttribute(mark, ''); n += 1; }
      }
      if (!document.getElementById(id)) { const s = document.createElement('style'); s.id = id; s.textContent = `[${mark}] { visibility: hidden !important; }`; document.head.appendChild(s); }
    } else {
      document.getElementById(id)?.remove();
      for (const el of document.querySelectorAll(`[${mark}]`)) el.removeAttribute(mark);
    }
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(n)));
  }), { id: STYLE_ID, mark: MARK, hide, hidden, minArea: MIN_ELEMENT_AREA });
}

/**
 * Compare two PNGs of one region in the page. Returns { share, grid } where share is the fraction of pixels whose
 * largest channel differs by more than delta, and grid (cols x rows cells) holds each cell's share.
 */
async function diff(page, a, b, { delta = PIXEL_DELTA, cols = 24, rows = 16 } = {}) {
  return page.evaluate(async ({ a: pa, b: pb, delta: d, cols: c, rows: r }) => {
    const load = async (b64) => { const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode(); const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0); return ctx.getImageData(0, 0, img.width, img.height); };
    const A = await load(pa); const B = await load(pb);
    const w = Math.min(A.width, B.width); const h = Math.min(A.height, B.height);
    const cells = new Array(c * r).fill(0); const sizes = new Array(c * r).fill(0); let n = 0;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * A.width + x) * 4; const j = (y * B.width + x) * 4;
        const m = Math.max(Math.abs(A.data[i] - B.data[j]), Math.abs(A.data[i + 1] - B.data[j + 1]), Math.abs(A.data[i + 2] - B.data[j + 2]));
        const k = Math.min(r - 1, Math.floor((y / h) * r)) * c + Math.min(c - 1, Math.floor((x / w) * c));
        sizes[k] += 1; if (m > d) { n += 1; cells[k] += 1; }
      }
    }
    return { share: n / (w * h), grid: cells.map((v, k) => (sizes[k] ? Math.round((v / sizes[k]) * 1000) / 1000 : 0)), cols: c, rows: r };
  }, { a, b, delta, cols, rows });
}

/**
 * Share of a region painted by the subject: { share, noise, hidden, tookMs, grid, noiseGrid }. `hide` selects the
 * subject's painting elements (default every canvas). hidden counts the elements hidden (0 means the selector found
 * nothing to hide, and the share is 0 by construction).
 *
 * One read is three shots of the region: the subject hidden, shown, hidden again. share is what differs between the
 * shown shot and the hidden one after it. noise is what differs between the two hidden shots, that is everything that
 * changed in the region WHILE THE READ WAS TAKEN other than the subject itself (carousels, timers, a card coming in;
 * the subject's own motion, a panning map or a turning model, is no part of it). A share is read against it, and
 * atRest() says whether a read was taken at rest at all.
 *
 * Until 2026-11-17 the noise was read after the share, from two hidden shots 250 ms apart. The phone's Presence tours
 * its event cards: every 2.5 s the map strip scrolls to the next place and a card comes in, for about 0.8 s. A noise
 * read that fell into that read up to 27 % where the section at rest reads under 0.5 %, and took it off a share the
 * motion had no part in (the guard failed inside a full run at 5.8 % against 7.4 % with the map fully drawn: share
 * 8.4 %, noise 2.7 %); a share read that fell into it was inflated instead (up to 32 %). Bracketing the shown shot
 * makes the noise the motion that could have touched that share, and nothing else.
 */
export async function subjectShare(page, region = [0, 0, 1, 1], { hide = 'canvas', ...opts } = {}) {
  const t0 = Date.now();
  const hidden = await setHidden(page, hide, true);
  const before = await shot(page, region);
  await setHidden(page, hide, false);
  const shown = await shot(page, region);
  await setHidden(page, hide, true);
  const after = await shot(page, region);
  await setHidden(page, hide, false);
  const tookMs = Date.now() - t0;
  const d = await diff(page, shown, after, opts);
  const z = await diff(page, before, after, opts);
  return { share: d.share, noise: z.share, tookMs, hidden, grid: d.grid, noiseGrid: z.grid, cols: d.cols, rows: d.rows };
}

/**
 * A read counts as taken AT REST when no more than this share of the region changed during it, other than the subject.
 * Measured on the phone's Presence, on the original and on a build, through the deck and by the address, 404 reads
 * back to back (scripts/discovery/presence-tour.spec.mjs), each read under a card compared with that card's own value
 * (the median of its reads during which at most 0.2 % changed): in 258 reads up to 0.5 % changed, and their net share
 * lay between 0.27 % under and 0.10 % over the card's own; in 21 reads 0.5 to 1.2 % changed (the tail of a move),
 * 1.06 % under to 0.42 % over; in 125 reads more changed (the strip in motion, up to 35 %), and the net was up to
 * 19 % under and 1.3 % over. In the 30 s after arriving 47 to 62 reads were at rest, 13 to 21 of them at or over the
 * guard's bar there.
 */
export const REST_BAR = 0.005;
/** Was this read taken at rest? */
export const atRest = (m) => m.noise <= REST_BAR;

/**
 * The subject's share of a region AT REST: reads back to back (about 0.3 s each) for up to `ms`, and returns the best
 * read taken at rest (the largest net share: share less noise) as { ...read, net, rest: true, reads, still, seconds }.
 * A read during which the region moved is not judged, whichever way it errs. Stops as soon as a read at rest reaches
 * `enough`. Should the region never come to rest, the quietest read is returned with rest: false.
 *
 * A subject may fade in, and a section may tour: the phone's Presence shows its map under 13 cards in turn, always in
 * one order from the moment of arriving, and at rest the map paints 4 % to 11 % of its region depending on the card
 * and on how much of the map the strip has scrolled into view. The best read at rest is the most the subject paints in
 * that time. A build is judged by it, and the reference holds the same for the original
 * (specs/browser/wave1-subject.lp.spec.mjs in reference mode), so the two are one measure.
 */
export async function subjectAtRest(page, region, { hide = 'canvas', ms = 30_000, enough = Infinity, gapMs = 150, ...opts } = {}) {
  let best = null; let quietest = null; let reads = 0; let still = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const m = await subjectShare(page, region, { hide, ...opts });
    // What else changed while the read was taken (an idle animation) is taken off: the net share counts.
    m.net = Math.max(0, m.share - m.noise);
    reads += 1;
    if (!quietest || m.noise < quietest.noise) quietest = m;
    if (atRest(m)) { still += 1; if (!best || m.net > best.net) best = m; if (m.net >= enough) break; }
    await page.waitForTimeout(gapMs);
  }
  return { ...(best ?? quietest), rest: Boolean(best), reads, still, seconds: (Date.now() - t0) / 1000 };
}

/**
 * The 3D worker's measure (its canvas-subject.mjs, 2026-11-15), ported: every element but the
 * canvases is made transparent (and the canvases' ancestors lose their backgrounds), so only what the canvases draw is
 * left over the page background; then, in a region (fractions of the viewport), the share of pixels that differ from
 * the region's most common colour (5-bit quantised) by more than 24 in any channel. hideAllButCanvases() is applied
 * once (the canvases keep drawing), canvasSubject() can then be read as often as needed. Returns a fraction (0..1).
 */
export const hideAllButCanvases = (page) => page.evaluate(() => {
  const keep = new Set();
  for (const c of document.querySelectorAll('canvas')) for (let n = c; n; n = n.parentElement) keep.add(n);
  for (const el of document.body.querySelectorAll('*')) if (!keep.has(el)) el.style.setProperty('opacity', '0', 'important');
  for (const n of keep) if (n.tagName !== 'CANVAS' && n !== document.documentElement && n !== document.body) n.style.setProperty('background', 'transparent', 'important');
});

export async function canvasSubject(page, region) {
  const b64 = (await page.screenshot({ type: 'png', scale: 'css', animations: 'allow', caret: 'hide' })).toString('base64');
  return page.evaluate(async ({ b64: data, region: [x0, y0, x1, y1] }) => {
    const img = new Image(); img.src = `data:image/png;base64,${data}`; await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
    const W = img.width; const H = img.height;
    const px = ctx.getImageData(Math.round(x0 * W), Math.round(y0 * H), Math.max(1, Math.round((x1 - x0) * W)), Math.max(1, Math.round((y1 - y0) * H))).data;
    const counts = new Map();
    for (let i = 0; i < px.length; i += 4) { const k = ((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3); counts.set(k, (counts.get(k) ?? 0) + 1); }
    const bgKey = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const bg = [((bgKey >> 10) & 31) * 8 + 4, ((bgKey >> 5) & 31) * 8 + 4, (bgKey & 31) * 8 + 4];
    let n = 0;
    for (let i = 0; i < px.length; i += 4) if (Math.max(Math.abs(px[i] - bg[0]), Math.abs(px[i + 1] - bg[1]), Math.abs(px[i + 2] - bg[2])) > 24) n += 1;
    return n / (px.length / 4);
  }, { b64, region });
}

/**
 * The box (fractions of the viewport) the subject paints, from a full-viewport measure: the cells whose share, less the
 * noise in that cell, is at least a quarter of the largest cell's and at least three times the window's noise; then the
 * largest 4-connected group of such cells (by painted share), bounded. Used on the original to name each region.
 */
export function paintedBox(m) {
  const net = m.grid.map((v, k) => Math.max(0, v - (m.noiseGrid?.[k] ?? 0)));
  const top = Math.max(...net);
  const on = net.map((v) => top > 0 && v >= 0.25 * top && v >= 3 * m.noise && v > 0);
  const seen = new Array(on.length).fill(false); let best = null;
  for (let k = 0; k < on.length; k += 1) {
    if (!on[k] || seen[k]) continue;
    const stack = [k]; seen[k] = true; const cells = [];
    while (stack.length) {
      const q = stack.pop(); cells.push(q); const x = q % m.cols; const y = Math.floor(q / m.cols);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx; const ny = y + dy; const nk = ny * m.cols + nx;
        if (nx >= 0 && ny >= 0 && nx < m.cols && ny < m.rows && on[nk] && !seen[nk]) { seen[nk] = true; stack.push(nk); }
      }
    }
    const sum = cells.reduce((s, q) => s + net[q], 0);
    if (!best || sum > best.sum) best = { cells, sum };
  }
  if (!best) return { box: null, cells: 0 };
  const xs = best.cells.map((q) => q % m.cols); const ys = best.cells.map((q) => Math.floor(q / m.cols));
  const r3 = (v) => Math.round(v * 1000) / 1000;
  return { box: [Math.min(...xs) / m.cols, Math.min(...ys) / m.rows, (Math.max(...xs) + 1) / m.cols, (Math.max(...ys) + 1) / m.rows].map(r3), cells: best.cells.length };
}

/**
 * Census of what paints the screen that DOM text and box checks cannot see: canvases, videos, images, CSS background
 * images and SVG art in view, with their boxes (CSS px) and share of the window.
 */
export const PAINT_CENSUS = () => {
  const vw = innerWidth; const vh = innerHeight; const out = [];
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const visible = (el) => { if (hidden(el)) return false; let p = el; while (p && p !== document.documentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false; p = p.parentElement; } return true; };
  const inView = (r) => r.width >= 8 && r.height >= 8 && r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh;
  const box = (r) => `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;
  const area = (r) => Math.round((Math.max(0, Math.min(r.right, vw) - Math.max(0, r.left)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(0, r.top)) * 1000) / (vw * vh)) / 10;
  for (const el of document.querySelectorAll('canvas, video, img, svg, picture')) {
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
    if (el.tagName.toLowerCase() === 'svg' && el.parentElement?.closest('svg')) continue;
    const r = el.getBoundingClientRect(); if (!inView(r) || !visible(el)) continue;
    const tag = el.tagName.toLowerCase();
    if (tag === 'svg' && r.width * r.height < 0.004 * vw * vh) continue; // icons
    const src = tag === 'img' ? (el.currentSrc || el.src).split('?')[0].split('/').pop() : tag === 'video' ? (el.currentSrc || el.querySelector('source')?.src || '').split('/').pop() : '';
    out.push({ kind: tag, box: box(r), pctOfWindow: area(r), src, cls: String(el.getAttribute('class') ?? '').slice(0, 60) });
  }
  for (const el of document.querySelectorAll('body *')) {
    const c = getComputedStyle(el); if (!c.backgroundImage || c.backgroundImage === 'none' || !/url\(/.test(c.backgroundImage)) continue;
    const r = el.getBoundingClientRect(); if (!inView(r) || !visible(el)) continue;
    out.push({ kind: 'background-image', box: box(r), pctOfWindow: area(r), src: (c.backgroundImage.match(/url\("?([^")]+)/)?.[1] ?? '').split('?')[0].split('/').pop(), cls: String(el.getAttribute('class') ?? '').slice(0, 60) });
  }
  return out;
};
