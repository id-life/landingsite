// What a client that runs no JavaScript receives: metadata, structured data, landmarks, links.
import { httpTest as test, expect } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { BOT_UA, getPage } from '../../lib/http-cache.mjs';
import { anchors, bodyText, count, htmlLang, jsonLd, linkRel, meta, title } from '../../lib/html.mjs';
import { ROUTES, SITE } from '../../lib/site.mjs';

const all = async (request, fn) => {
  const out = [];
  for (const r of ROUTES) out.push({ r, ...(await fn((await getPage(request, r.path)).html, r)) });
  return out;
};

test.describe('server-rendered HTML', () => {
  test('[SEO] JSON-LD on each route parses', { tag: '@guard', annotation: finding('RUN/ssr/summary.json JSON-LD types per route') }, async ({ request }) => {
    const res = await all(request, (html) => {
      const blocks = jsonLd(html);
      let bad = 0;
      for (const b of blocks) { try { JSON.parse(b); } catch { bad += 1; } }
      return { n: blocks.length, bad };
    });
    expect(res.filter((x) => x.bad > 0).map((x) => x.r.path)).toEqual([]);
    expect(res.filter((x) => x.n === 0).map((x) => x.r.path), 'routes without JSON-LD').toEqual([]);
  });

  test('[SEO] a canonical link is present on each route', { tag: '@guard', annotation: finding('RUN/ssr/summary.json canonical per route') }, async ({ request }) => {
    const res = await all(request, (html) => ({ c: linkRel(html, 'canonical')[0]?.href ?? null }));
    expect(res.filter((x) => !x.c).map((x) => x.r.path)).toEqual([]);
  });

  test('[SEO] og:title, og:description and og:image present; the image returns 200', { tag: '@guard', annotation: finding('landingsite/src/app/layout.tsx metadata.openGraph') }, async ({ request }) => {
    const res = await all(request, (html) => ({ t: meta(html, 'property', 'og:title'), d: meta(html, 'property', 'og:description'), i: meta(html, 'property', 'og:image') }));
    expect(res.filter((x) => !x.t || !x.d).map((x) => x.r.path), 'routes without og:title/og:description').toEqual([]);
    // Episode pages have no og:image today (target below); every other route must keep one.
    expect(res.filter((x) => !x.i && x.r.key !== 'podcast-ep').map((x) => x.r.path), 'routes without og:image').toEqual([]);
    for (const img of [...new Set(res.map((x) => x.i).filter(Boolean))]) {
      // An image on the owner's own host (merge/w1-b4 eeeac70: https://www.id.life/og-cover.jpg) is a file this build
      // deploys there: its path is fetched from the build, never from the live site.
      const u = new URL(img, SITE);
      const at = /^(www\.)?id\.life$/i.test(u.hostname) ? new URL(`${u.pathname}${u.search}`, SITE).href : u.href;
      const st = (await request.head(at, { failOnStatusCode: false })).status();
      expect(st, `${img}${at !== u.href ? ` (fetched from the build: ${at})` : ''}`).toBe(200);
    }
  });

  test('[SEO] podcast episode pages have an og:image', { tag: '@target', annotation: finding('live /podcast/56: og:title and og:description but no og:image (twitter:card summary)') }, async ({ request }) => {
    const img = meta((await getPage(request, '/podcast/56')).html, 'property', 'og:image');
    expect(img, measured(img ? img : 'no og:image on /podcast/56', 'an og:image (episode cover)')).toBeTruthy();
  });

  test('[SEO] og:url, og:type and og:image dimensions present on each route', { tag: '@target', annotation: finding('RUN/ssr/summary.json: og:url / og:type / og:image:width missing', 'analysis seo-geo-code') }, async ({ request }) => {
    const res = await all(request, (html) => ({ missing: ['og:url', 'og:type', 'og:image:width', 'og:image:height'].filter((p) => !meta(html, 'property', p)) }));
    const bad = res.filter((x) => x.missing.length);
    expect(bad.length, measured(`${bad.length}/${res.length} routes miss some (e.g. ${bad[0]?.r.path}: ${bad[0]?.missing.join(', ')})`, '0 routes')).toBe(0);
  });

  test('[SEO] server-rendered titles are unique per route', { tag: '@guard', annotation: finding('live raw HTML 2026-11-14: 15 distinct titles') }, async ({ request }) => {
    const res = await all(request, (html) => ({ t: title(html) }));
    expect(res.filter((x) => !x.t).map((x) => x.r.path)).toEqual([]);
    expect(new Set(res.map((x) => x.t)).size).toBe(res.length);
  });

  // Retired 2026-11-18 (round q), overruled by the owner, answer 5i: "5i follow yours" (his titles; six of them carry no brand). Held by specs/http/owner-answers.spec.mjs.

  test('[SEO] html lang matches the language of the page text', { tag: '@target', annotation: finding('analysis seo-geo-code#6: html lang=en on Chinese pages') }, async ({ request }) => {
    const res = await all(request, (html) => {
      const text = bodyText(html);
      const cjk = (text.match(/[一-鿿]/g) ?? []).length;
      const latin = (text.match(/[A-Za-z]/g) ?? []).length;
      const lang = (htmlLang(html) ?? '').toLowerCase();
      // Mostly-Chinese text (CJK chars weigh ~ 3 latin letters) must not be declared English.
      const zhDominant = cjk * 3 > latin;
      return { lang, zhDominant, bad: zhDominant ? !lang.startsWith('zh') : !lang.startsWith('en') };
    });
    const bad = res.filter((x) => x.bad);
    expect(bad.length, measured(`${bad.length} routes mismatched (${bad.slice(0, 3).map((x) => `${x.r.path} lang=${x.lang}`).join(', ')})`, '0')).toBe(0);
  });

  test('[SEO] hreflang alternates exist on every route', { tag: '@target', annotation: finding('analysis seo-geo-code#6: no hreflang or locale URLs') }, async ({ request }) => {
    const res = await all(request, (html) => ({ n: linkRel(html, 'alternate').filter((l) => l.hreflang).length }));
    const without = res.filter((x) => x.n === 0);
    expect(without.length, measured(`${without.length}/${res.length} routes without hreflang`, '0')).toBe(0);
  });

  // Every route has exactly one <h1> in the markup (observed 2026-11-14); whether it is VISIBLE is the
  // target in specs/browser/ssr-nojs.laptop.spec.mjs.
  test('[SEO] raw HTML has exactly one h1 on every route', { tag: '@guard', annotation: finding('RUN/ssr/summary.json headings per route') }, async ({ request }) => {
    const res = await all(request, (html) => ({ n: count(html, 'h1') }));
    expect(res.filter((x) => x.n !== 1).map((x) => `${x.r.path}=${x.n}`)).toEqual([]);
  });

  test('[SEO] main, nav and footer landmarks exist in the raw HTML', { tag: '@target', annotation: finding('analysis quality-hygiene-a11y#4: no landmarks', 'RUN/pages/*/data.json fold.dom.landmarks') }, async ({ request }) => {
    const res = await all(request, (html) => ({ missing: ['main', 'nav', 'footer'].filter((t) => count(html, t) === 0) }));
    const bad = res.filter((x) => x.missing.length);
    expect(bad.length, measured(`${bad.length}/${res.length} routes miss some (e.g. ${bad[0]?.r.path}: ${bad[0]?.missing.join(',')})`, '0')).toBe(0);
  });

  test('[SEO] /news raw HTML links to its articles with real anchors', { tag: '@target', annotation: finding('analysis seo-geo-code#5: /news has zero internal anchors') }, async ({ request }) => {
    const { html } = await getPage(request, '/news', { ua: BOT_UA });
    const links = anchors(html).filter((a) => /^\/news\/[^/?#]+|^https:\/\/www\.id\.life\/news\/[^/?#]+/.test(a.href ?? ''));
    expect(links.length, measured(`${links.length} anchors to /news/<slug>`, '>= 6')).toBeGreaterThanOrEqual(6);
  });

  test('[SEO] the Googlebot and browser HTML are the same document', { tag: '@guard', annotation: finding('RUN/ssr/summary.json: same status/title for Googlebot and browser UA') }, async ({ request }) => {
    for (const p of ['/', '/news', '/podcast']) {
      const a = await getPage(request, p); const b = await getPage(request, p, { ua: BOT_UA });
      expect(b.status, p).toBe(a.status);
      expect(title(b.html), p).toBe(title(a.html));
    }
  });
});
