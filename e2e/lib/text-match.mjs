// Does a page show a string? One set of matching rules for the CON text inventory's compare
// (probes/CON/inventory-compare.mjs) and the suite's text guards (specs/browser/wave1-text.all.spec.mjs).
//   exact: the string is a whole word of the corpus ("Motion" is not shown because "Emotion" is), or, at 12 characters
//          or more, sits anywhere in it once white space is ignored;
//   loose: the same words in another case or punctuation (NFKC, lower case, no punctuation or white space): a long
//          string may sit anywhere, a short one must equal a whole string or span.
// A block (a box's text with its spans as parts) is shown when its text is, or when every one of its parts is.

export const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
export const nospace = (s) => String(s).replace(/\s+/g, '');
export const loose = (s) => String(s).normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

/** A corpus to match against, from strings (texts and parts). */
export function corpus(texts) {
  const t = texts.map(norm).filter(Boolean);
  return { exact: t.join('\n'), ns: t.map(nospace).join('\u0000'), lo: t.map(loose).join('\u0000'), loSet: new Set(t.map(loose)) };
}

const wordChar = (c) => Boolean(c) && /[\p{L}\p{N}]/u.test(c) && !/[㐀-鿿]/.test(c);
export const hasWord = (hay, s) => {
  if (!s) return false;
  for (let i = hay.indexOf(s); i >= 0; i = hay.indexOf(s, i + 1)) {
    const okL = !wordChar(s[0]) || !wordChar(hay[i - 1]); const okR = !wordChar(s[s.length - 1]) || !wordChar(hay[i + s.length]);
    if (okL && okR) return true;
  }
  return false;
};
export const exactIn = (s, c) => hasWord(c.exact, s) || (nospace(s).length >= 12 && c.ns.includes(nospace(s)));
export const looseOne = (s, c) => { const l = loose(s); return Boolean(l) && (l.length >= 12 ? c.lo.includes(l) : c.loSet.has(l)); };
/** The block's words, exactly, are on the page. */
export const shownIn = (s, parts, c) => Boolean(c) && (exactIn(s, c) || (parts.length > 1 && parts.every((p) => exactIn(p, c))));
/** The block's words are on the page in another case or punctuation. Pure symbols ("→", "·") match exactly or not at all. */
export const looseIn = (s, parts, c) => Boolean(c) && (looseOne(s, c) || (parts.length > 1 && parts.some((p) => loose(p)) && parts.every((p) => !loose(p) || looseOne(p, c))));
