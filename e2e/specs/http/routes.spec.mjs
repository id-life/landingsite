// Status codes, redirects and error handling, without a browser.
import { httpTest as test, expect } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { getPage } from '../../lib/http-cache.mjs';
import { IS_PROD, NOT_FOUND_PATH, ROUTES, SITE } from '../../lib/site.mjs';
import { anchors } from '../../lib/html.mjs';
import { followLongTalk, LONG_TALK_NEW } from '../../lib/longtalk.mjs';

test.describe('routes', () => {
  for (const r of ROUTES) {
    test(`[SEO] ${r.path} returns 200`, { tag: '@guard', annotation: finding('RUN/ssr/summary.json status per route', 'lib/devices.mjs ROUTES') }, async ({ request }) => {
      if (r.key === 'podcast-lt') {
        // SEO-09 moves Long Talk to /podcast/long-talk and answers the old address with 308: either way the old
        // address must still land on the Long Talk page (200 directly, or a permanent move there and then 200).
        const f = await followLongTalk(request);
        const ok = f.page.status === 200 && f.page.longTalk && (f.steps.length === 0 || (f.steps.length === 1 && /^30[18] /.test(f.steps[0]) && f.steps[0].endsWith(LONG_TALK_NEW)));
        expect(ok, `/podcast?c=lt: first answer ${f.status}, hops [${f.steps.join(', ')}], page ${f.page.status}, Long Talk page ${f.page.longTalk}`).toBe(true);
        return;
      }
      const { status } = await getPage(request, r.path);
      expect(status, `${r.path} status`).toBe(200);
    });
  }

  test('[SEO] unknown top-level path returns 404', { tag: '@guard', annotation: finding('RUN/ssr/http-checks.json https://www.id.life/PORTFOLIO = 404') }, async ({ request }) => {
    const { status } = await getPage(request, NOT_FOUND_PATH);
    expect(status).toBe(404);
  });

  test('[SEO] trailing slash redirects to the canonical path (308)', { tag: '@guard', annotation: finding('RUN/ssr/http-checks.json https://www.id.life/portfolio/ -> 308 /portfolio') }, async ({ request }) => {
    const res = await request.get(`${SITE}/portfolio/`, { maxRedirects: 0, failOnStatusCode: false });
    expect(res.status()).toBe(308);
    expect(res.headers().location).toMatch(/\/portfolio$/);
  });

  test('[SEO] http and apex redirect to https://www (308)', { tag: '@guard', annotation: finding('RUN/ssr/http-checks.json http://id.life/, https://id.life/ -> 308') }, async ({ request }) => {
    test.skip(!IS_PROD, 'apex and http redirects exist only on the production domain');
    for (const [from, to] of [['http://www.id.life/', 'https://www.id.life/'], ['https://id.life/', 'https://www.id.life/'], ['https://id.life/portfolio', 'https://www.id.life/portfolio'], ['http://id.life/', 'https://id.life/']]) {
      const res = await request.get(from, { maxRedirects: 0, failOnStatusCode: false });
      expect(res.status(), from).toBe(308);
      expect(res.headers().location, from).toBe(to);
    }
  });

  test('[SEO] unknown podcast id returns 404, not 500', { tag: '@target', annotation: finding('EVIDENCE.md verified facts: unknown /podcast/<id> returns 500', 'RUN/ssr/http-checks.json') }, async ({ request }) => {
    const { status } = await getPage(request, '/podcast/999999');
    expect(status, measured(`HTTP ${status}`, 'HTTP 404')).toBe(404);
  });

  test('[SEO] unknown news slug returns 404, not 500', { tag: '@target', annotation: finding('EVIDENCE.md verified facts: unknown /news/<slug> returns 500', 'RUN/ssr/http-checks.json') }, async ({ request }) => {
    const { status } = await getPage(request, '/news/does-not-exist');
    expect(status, measured(`HTTP ${status}`, 'HTTP 404')).toBe(404);
  });

  test('[NAV] the 404 page links back into the site', { tag: '@target', annotation: finding('RUN/pages/*/notfound fold.png: bare 404, no navigation', 'analysis content-ia#5') }, async ({ request }) => {
    const { html } = await getPage(request, NOT_FOUND_PATH);
    const internal = anchors(html).filter((a) => a.href && (a.href.startsWith('/') || a.href.startsWith(SITE)) && !a.href.startsWith('/_next'));
    expect(internal.length, measured(`${internal.length} internal links on the 404 page`, '>= 1')).toBeGreaterThanOrEqual(1);
  });

  for (const path of ['/privacy', '/terms']) {
    test(`[CON] ${path} page exists (200)`, { tag: '@target', annotation: finding('EVIDENCE.md verified facts: no privacy or terms page', 'analysis content-ia#3') }, async ({ request }) => {
      const { status } = await getPage(request, path);
      expect(status, measured(`HTTP ${status}`, 'HTTP 200')).toBe(200);
    });
  }
});
