// Pixel checks that do not compare animated frames: "is there dark ink touching the viewport edge?"
// The hero wordmark (IMMORTAL DRAGONS) is drawn in the WebGL canvas, so its box cannot be read from
// the DOM; on the light hero background, near-black pixels in the outermost columns mean the wordmark
// runs off the screen. Decoded in the page (canvas getImageData), no image dependency.

/**
 * Count near-black pixels in the leftmost and rightmost `cols` columns between yFrom and yTo
 * (fractions of the viewport height). Returns { left, right, rows }.
 */
export async function edgeInk(page, { cols = 3, yFrom = 0.25, yTo = 0.75, maxLum = 70 } = {}) {
  const png = await page.screenshot({ type: 'png', animations: 'allow' });
  return page.evaluate(async ({ b64, cols: c, yFrom: f, yTo: t, maxLum: m }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
    const scale = img.width / innerWidth; const k = Math.max(1, Math.round(c * scale));
    const y0 = Math.round(img.height * f); const y1 = Math.round(img.height * t);
    const count = (x0) => {
      const d = ctx.getImageData(x0, y0, k, y1 - y0).data; let n = 0;
      for (let i = 0; i < d.length; i += 4) { const lum = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; if (lum < m && d[i + 3] > 200) n += 1; }
      return n;
    };
    // Positive control: ink across the whole band, so "no ink on the edge" cannot pass on a blank canvas.
    const all = ctx.getImageData(0, y0, img.width, y1 - y0).data; let total = 0;
    for (let i = 0; i < all.length; i += 16) { const lum = 0.2126 * all[i] + 0.7152 * all[i + 1] + 0.0722 * all[i + 2]; if (lum < m && all[i + 3] > 200) total += 1; }
    return { left: count(0), right: count(img.width - k), rows: y1 - y0, bandInk: total * 4 };
  }, { b64: png.toString('base64'), cols, yFrom, yTo, maxLum });
}
