// Which typefaces actually DRAW a node's glyphs (Chrome projects only): CDP CSS.getPlatformFontsForNode.
// Computed font-family only says what was requested; this says which installed or web font rendered
// each run of glyphs (e.g. a Chinese label drawn half by a subset web font, half by a system fallback).

/**
 * @returns {Promise<Array<{ selector: string, index: number, text: string, fonts: Array<{ familyName: string, glyphCount: number }> }>>}
 */
export async function platformFonts(page, selector, { max = 20 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector });
    const out = [];
    for (const [index, nodeId] of nodeIds.slice(0, max).entries()) {
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
      const { outerHTML } = await cdp.send('DOM.getOuterHTML', { nodeId });
      out.push({ selector, index, text: outerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40), fonts: fonts.map((f) => ({ familyName: f.familyName, glyphCount: f.glyphCount })) });
    }
    return out;
  } finally {
    await cdp.detach().catch(() => {});
  }
}
