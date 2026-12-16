// Font roles (w1-system's request): every role resolves to its intended face from the first paint. A next/font class
// mismatch (the HTML naming a __variable_* class the CSS never defines) makes every role fall back to the next family
// in its list without any error: on 2026-11-16 Google served two different Oxanium files minutes apart, the client and
// server webpack caches kept different ones, and the page rendered in fallback faces.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { exists, read } from '../../lib/source.mjs';
import { SITE } from '../../lib/site.mjs';

/** The owner's palette switch in src/styles/tokens.ts ('current' or 'open'); 'current' when the file has none. */
const palette = () => {
  try { if (exists('src/styles/tokens.ts')) return read('src/styles/tokens.ts').match(/const FONT_PALETTE[^=]*=\s*'(current|open)'/)?.[1] ?? 'current'; } catch { /* default */ }
  return 'current';
};
// The face each role must start with (the first family of the computed font-family; next/font names them
// "__Oxanium_<hash>" or "Oxanium"), for the 'current' palette and the 'open' one (Oxanium for every commercial role).
const ROLES = (p) => [
  { sel: 'body', face: /poppins/i },
  { sel: '.font-text', face: /poppins/i },
  { sel: '.font-display', face: /oxanium/i },
  { sel: '.bilingual-font', face: /oxanium/i },
  { sel: '.font-title', face: p === 'open' ? /oxanium/i : /xirod/i },
  { sel: '.font-button', face: p === 'open' ? /oxanium/i : /migrena/i },
  { sel: '.font-menu', face: p === 'open' ? /oxanium/i : /tt ?lakes|ttLakes|__tt|tt_/i },
];

// In the page at DOMContentLoaded: the first computed family of each role (a probe element carrying the class), and
// every __variable_* class on <body> that no loaded same-origin stylesheet defines.
const READ_ROLES = (sels) => {
  const first = (ff) => ff.split(',')[0].trim().replace(/^["']|["']$/g, '');
  const out = {};
  for (const sel of sels) {
    if (sel === 'body') { out[sel] = first(getComputedStyle(document.body).fontFamily); continue; }
    const el = document.createElement('span');
    el.className = sel.slice(1);
    el.textContent = 'Aa';
    document.body.appendChild(el);
    out[sel] = first(getComputedStyle(el).fontFamily);
    el.remove();
  }
  const defined = new Set();
  for (const sheet of document.styleSheets) {
    let rules; try { rules = sheet.cssRules; } catch { continue; } // cross-origin: not ours
    const walk = (list) => { for (const r of list) { if (r.selectorText) for (const m of r.selectorText.matchAll(/\.(__variable_[\w-]+)/g)) defined.add(m[1]); if (r.cssRules) walk(r.cssRules); } };
    walk(rules);
  }
  const undefinedVars = [...document.body.classList].filter((c) => c.startsWith('__variable_') && !defined.has(c));
  return { families: out, undefinedVars };
};

test.describe('font roles', () => {
  for (const path of ['/', '/news']) {
    test(`[VIS] ${path}: every font role resolves to its intended face on first paint, and every font variable class on <body> is defined`, { tag: '@guard', annotation: finding('w1-system: a next/font class mismatch made every role fall back silently (the HTML named a font class the CSS never defined)') }, async ({ page }) => {
      const p = palette();
      const roles = ROLES(p);
      await page.goto(`${SITE}${path}`, { waitUntil: 'domcontentloaded' });
      const r = await page.evaluate(READ_ROLES, roles.map((x) => x.sel));
      const wrong = roles.filter((x) => !x.face.test(r.families[x.sel] ?? '')).map((x) => `${x.sel} -> ${r.families[x.sel] || 'none'}`);
      expect({ wrong, undefinedVars: r.undefinedVars }, measured(`palette '${p}'; ${roles.map((x) => `${x.sel} ${r.families[x.sel]}`).join(', ')}; undefined variable classes: ${r.undefinedVars.join(', ') || 'none'}`, 'each role starts with its face; no undefined __variable_* class')).toEqual({ wrong: [], undefinedVars: [] });
    });
  }
});
