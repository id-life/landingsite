// Media and hidden-markup checks over HTTP (no browser). The resources.id.life list is read from the
// site source (SITE_REPO, read-only) and checked with HEAD requests only.
import { httpTest as test, expect } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { getPage } from '../../lib/http-cache.mjs';
import { attr } from '../../lib/html.mjs';
import { grep } from '../../lib/source.mjs';
import { SITE } from '../../lib/site.mjs';

/** Outer HTML of every element whose start tag carries aria-hidden="true" (depth-matched by tag name). */
function ariaHiddenBlocks(html) {
  const out = [];
  for (const m of html.matchAll(/<(\w+)\b[^>]*\baria-hidden=["']true["'][^>]*>/gi)) {
    const name = m[1].toLowerCase(); const re = new RegExp(`<(/?)${name}\\b[^>]*>`, 'gi');
    re.lastIndex = m.index + m[0].length; let depth = 1; let end = html.length; let t;
    while (depth > 0 && (t = re.exec(html))) { if (t[1]) depth -= 1; else if (!t[0].endsWith('/>')) depth += 1; if (depth === 0) end = re.lastIndex; }
    out.push(html.slice(m.index, end));
  }
  return out;
}

test.describe('media and hidden markup', () => {
  test('[ENG] every resources.id.life URL in the source answers 200', { tag: '@target', annotation: finding('assets-images-fonts#23: two sponsor video URLs miss a path separator and 404') }, async ({ request }) => {
    test.setTimeout(180_000);
    const urls = [...new Set(grep(/https:\/\/resources\.id\.life\//).flatMap((h) => h.text.match(/https:\/\/resources\.id\.life\/[^'"`\s)]+/g) ?? []).filter((u) => !u.includes('${')))];
    expect(urls.length, 'resources.id.life URLs found in src').toBeGreaterThan(0);
    const bad = [];
    for (let i = 0; i < urls.length; i += 8) {
      await Promise.all(urls.slice(i, i + 8).map(async (u) => {
        const r = await request.head(u, { failOnStatusCode: false, timeout: 20_000 }).catch((e) => ({ status: () => `error ${e.message.slice(0, 40)}` }));
        if (r.status() !== 200) bad.push(`${u.replace('https://resources.id.life/', '')} ${r.status()}`);
      }));
    }
    expect(bad.length, measured(`${bad.length}/${urls.length} non-200 (${bad.slice(0, 3).join(', ')})`, '0')).toBe(0);
  });

  test('[SEO] no aria-hidden block on /spectrum pages holds outbound links', { tag: '@target', annotation: finding('seo-geo-code#8: the /spectrum hidden layer is aria-hidden and carries 28 outbound links') }, async ({ request }) => {
    const host = new URL(SITE).host.replace(/^www\./, '');
    const res = [];
    for (const p of ['/spectrum', '/spectrum/disease-management', '/spectrum/influence-network']) {
      const blocks = ariaHiddenBlocks((await getPage(request, p)).html);
      const out = blocks.flatMap((b) => [...b.matchAll(/<a\b[^>]*>/gi)].map((a) => attr(a[0], 'href') ?? '')).filter((h) => /^https?:\/\//.test(h) && !h.includes(host));
      res.push({ p, n: out.length });
    }
    const total = res.reduce((a, r) => a + r.n, 0);
    expect(total, measured(res.map((r) => `${r.p}: ${r.n}`).join(', '), '0 outbound links inside aria-hidden')).toBe(0);
  });
});
