// Minimal, dependency-free readers for raw HTML (what a crawler that runs no JavaScript receives).
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? (m[2] ?? m[3] ?? m[4] ?? '') : null;
};
export const decode = (s) => (s ?? '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

export const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map((m) => m[0]);
export const head = (html) => (html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? html);

export function meta(html, key, value) {
  for (const t of tags(head(html), 'meta')) if ((attr(t, key) ?? '').toLowerCase() === value.toLowerCase()) return decode(attr(t, 'content'));
  return null;
}
export const linkRel = (html, rel) => tags(head(html), 'link').filter((t) => (attr(t, 'rel') ?? '').toLowerCase().split(/\s+/).includes(rel)).map((t) => ({ href: decode(attr(t, 'href')), hreflang: attr(t, 'hreflang'), type: attr(t, 'type'), as: attr(t, 'as'), sizes: attr(t, 'sizes') }));
export const title = (html) => decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? null);
export const htmlLang = (html) => attr(html.match(/<html\b[^>]*>/i)?.[0] ?? '', 'lang');
export const jsonLd = (html) => [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
export const anchors = (html) => tags(html, 'a').map((t) => ({ href: decode(attr(t, 'href')), target: attr(t, 'target') }));
export const count = (html, tag) => tags(html, tag).length;
export const viewportMeta = (html) => meta(html, 'name', 'viewport');
/** Body text with scripts, styles and tags removed. */
export const bodyText = (html) => decode((html.match(/<body\b[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
export { attr };

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/**
 * True when an opening tag hides its element from sighted visitors before any script runs (sr-only, aria-hidden,
 * hidden, display:none, visibility:hidden, opacity 0, zero height + overflow hidden). Same techniques as the
 * baseline probe probes/SEO/classify-ssr.mjs.
 */
export const hidesContent = (tag) => {
  const cls = attr(tag, 'class') ?? '';
  const style = (attr(tag, 'style') ?? '').replace(/\s+/g, '');
  // Tailwind 'hidden' with a breakpoint override (hidden md:block) is shown on some screens: not hidden.
  const twHidden = /(^|\s)hidden(\s|$)/.test(cls) && !/(^|\s)[\w-]+:(block|flex|grid|inline|inline-block|inline-flex|table|contents)(\s|$)/.test(cls);
  // Tailwind 'invisible' / 'opacity-0' (a script may reveal it later; until then nobody can read it), unless a
  // breakpoint variant shows it on some screens.
  const twInvisible = /(^|\s)(invisible|opacity-0)(\s|$)/.test(cls) && !/(^|\s)(sm|md|lg|xl|2xl|mobile|tablet|desktop|desktop2k):(visible|opacity-100)(\s|$)/.test(cls);
  return /(^|\s)(sr-only|visually-hidden)(\s|$)/.test(cls) || twHidden || twInvisible || /^true$/i.test(attr(tag, 'aria-hidden') ?? '') || /\shidden(\s|=|>|\/)/i.test(tag)
    || /display:none|visibility:hidden|(^|;)opacity:0(;|$)/i.test(style) || (/(^|;)(max-)?height:0(px)?(;|$)/.test(style) && /overflow:hidden/.test(style));
};
/**
 * Raw HTML with every element that hides its content removed (with its whole subtree). What a visitor of the
 * server-rendered page can actually read, before any script runs. Tag-depth scanner, no parser dependency.
 */
export function stripHidden(html) {
  const re = /<\/?([a-zA-Z][\w-]*)\b[^>]*>/g;
  let out = ''; let last = 0; let m;
  while ((m = re.exec(html))) {
    const [t, name] = m;
    if (t.startsWith('</') || VOID.has(name.toLowerCase()) || t.endsWith('/>') || !hidesContent(t)) continue;
    // Skip to the matching close tag of the same name.
    const open = new RegExp(`<(/?)${name}\\b[^>]*>`, 'gi'); open.lastIndex = m.index + t.length;
    let depth = 1; let e;
    while (depth && (e = open.exec(html))) { if (e[1]) depth -= 1; else if (!e[0].endsWith('/>')) depth += 1; }
    out += html.slice(last, m.index);
    last = e ? e.index + e[0].length : html.length;
    re.lastIndex = last;
  }
  return out + html.slice(last);
}
/** Body text a sighted visitor can read in the raw HTML (hidden subtrees removed). */
export const visibleBodyText = (html) => bodyText(stripHidden(html));
