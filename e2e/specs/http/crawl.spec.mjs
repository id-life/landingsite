// robots, sitemap, llms.txt and the well-known files a crawler, a phone or a security researcher looks for.
import { httpTest as test, expect } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { getPage } from '../../lib/http-cache.mjs';
import { linkRel } from '../../lib/html.mjs';
import { SITE } from '../../lib/site.mjs';

const sitemapUrls = async (request) => {
  const { status, html } = await getPage(request, '/sitemap.xml');
  expect(status).toBe(200);
  return [...html.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
};

test.describe('crawl files', () => {
  test('[SEO] robots.txt allows the AI crawlers and names the sitemap', { tag: '@guard', annotation: finding('live robots.txt 2026-11-14', 'RUN/ssr/http-checks.json') }, async ({ request }) => {
    const { status, html } = await getPage(request, '/robots.txt');
    expect(status).toBe(200);
    for (const bot of ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'OAI-SearchBot', 'Google-Extended', 'Googlebot']) expect(html, bot).toMatch(new RegExp(`User-Agent:\\s*${bot}`, 'i'));
    expect(html).not.toMatch(/^\s*Disallow:\s*\/\s*$/im);
    expect(html).toMatch(/Sitemap:\s*https:\/\/www\.id\.life\/sitemap\.xml/i);
  });

  test('[SEO] every sitemap URL returns 200', { tag: '@guard', annotation: finding('RUN/probes/CON/live-sitemap.xml (55 URLs)') }, async ({ request }) => {
    const urls = await sitemapUrls(request);
    expect(urls.length, 'sitemap URL count (floor)').toBeGreaterThanOrEqual(14);
    const bad = [];
    for (let i = 0; i < urls.length; i += 4) {
      await Promise.all(urls.slice(i, i + 4).map(async (u) => {
        const target = u.replace('https://www.id.life', SITE);
        const res = await request.head(target, { maxRedirects: 0, failOnStatusCode: false });
        if (res.status() !== 200) bad.push(`${res.status()} ${u}`);
      }));
    }
    expect(bad).toEqual([]);
  });

  test('[SEO] llms.txt returns 200 with the fund facts', { tag: '@guard', annotation: finding('RUN/probes/CON/live-llms.txt') }, async ({ request }) => {
    const { status, html, headers } = await getPage(request, '/llms.txt');
    expect(status).toBe(200);
    expect(headers['content-type']).toMatch(/text\/plain/);
    expect(html).toMatch(/Immortal Dragons/);
    expect(html.length).toBeGreaterThan(1000);
  });

  test('[SEO] no sitemap URL carries a query string', { tag: '@target', annotation: finding('live sitemap.xml lists https://www.id.life/podcast?c=lt') }, async ({ request }) => {
    const withQuery = (await sitemapUrls(request)).filter((u) => u.includes('?'));
    expect(withQuery.length, measured(`${withQuery.length} (${withQuery.slice(0, 3).join(', ')})`, '0')).toBe(0);
  });

  test('[SEO] a podcast feed (RSS) exists and is advertised', { tag: '@target', annotation: finding('EVIDENCE.md: no RSS or podcast feed') }, async ({ request }) => {
    const { html } = await getPage(request, '/podcast');
    const alt = linkRel(html, 'alternate').filter((l) => /rss|atom/.test(l.type ?? ''));
    let ok = false; let detail = `${alt.length} feed <link> in /podcast head`; let denied = null;
    if (alt.length) {
      // Hop by hop, so a refusal by the feed's host is told from a fault of the site (the lead, 2026-11-21: since that
      // day the host answers this machine and a second network 302 with "X-Tengine-Error: denied by IP ACL" to an
      // HTML page titled 403). A refusal by a host that is not the site's skips the row with what the host said: it
      // proves nothing either way, and is never counted green.
      const siteHost = new URL(SITE).host; let url = new URL(alt[0].href, SITE).href; const hops = [];
      for (let i = 0; i < 6; i += 1) {
        const res = await request.get(url, { failOnStatusCode: false, maxRedirects: 0 });
        const host = new URL(url).host; const h = res.headers(); const body = res.status() < 300 || res.status() >= 400 ? await res.text() : '';
        hops.push(`${url} -> ${res.status()}${h.location ? ` ${h.location}` : ''}${h['x-tengine-error'] ? ` (X-Tengine-Error: ${h['x-tengine-error']})` : ''}`);
        if (host !== siteHost && (/denied/i.test(h['x-tengine-error'] ?? '') || ((/text\/html/.test(h['content-type'] ?? '')) && /<title>[^<]*403/i.test(body)))) denied ??= `the feed's host ${host} refused this machine`;
        if (res.status() >= 300 && res.status() < 400 && h.location) { url = new URL(h.location, url).href; continue; }
        ok = res.status() === 200 && /<rss|<feed/.test(body);
        break;
      }
      detail += `; ${hops.join('; ')}`;
    }
    if (denied && !ok) { measured(`${detail}; ${denied}`, 'a feed link that returns RSS/Atom'); test.skip(true, `${denied} (${detail.slice(0, 300)}): not a fault of the site, and not proof of the feed`); }
    expect(ok, measured(detail, 'a feed link that returns RSS/Atom')).toBe(true);
  });

  test('[RWD] a web app manifest is linked and served', { tag: '@target', annotation: finding('EVIDENCE.md: no manifest') }, async ({ request }) => {
    const { html } = await getPage(request, '/');
    const link = linkRel(html, 'manifest')[0];
    const status = link ? (await request.get(new URL(link.href, SITE).href, { failOnStatusCode: false })).status() : 'no <link rel=manifest>';
    expect(status, measured(String(status), '200')).toBe(200);
  });

  test('[RWD] an apple-touch-icon is linked and served', { tag: '@target', annotation: finding('EVIDENCE.md: no apple-touch-icon') }, async ({ request }) => {
    const { html } = await getPage(request, '/');
    const link = linkRel(html, 'apple-touch-icon')[0];
    const href = link ? new URL(link.href, SITE).href : `${SITE}/apple-touch-icon.png`;
    const status = (await request.head(href, { failOnStatusCode: false })).status();
    expect(status, measured(`${link ? 'linked' : 'not linked'}; ${href} -> ${status}`, 'linked and 200')).toBe(200);
    expect(Boolean(link)).toBe(true);
  });

  test('[ENG] /.well-known/security.txt exists', { tag: '@target', annotation: finding('EVIDENCE.md: no security.txt') }, async ({ request }) => {
    const { status, html } = await getPage(request, '/.well-known/security.txt');
    expect(status === 200 && /Contact:/i.test(html), measured(`HTTP ${status}`, '200 with a Contact: field')).toBe(true);
  });

  test('[SEO] favicon is served', { tag: '@guard', annotation: finding('live /favicon.ico 200') }, async ({ request }) => {
    const res = await request.head(`${SITE}/favicon.ico`, { failOnStatusCode: false });
    expect(res.status()).toBe(200);
  });
  test('[SEO] theme-color and a scalable icon are declared, and favicon.ico is 10 KB or smaller', { tag: '@target', annotation: finding('seo-geo-code#25, assets-images-fonts#18: no theme-color, no SVG icon, an oversized favicon') }, async ({ request }) => {
    const { html } = await getPage(request, '/');
    const theme = Boolean(/<meta[^>]+name=["']theme-color["']/i.test(html));
    const svgIcon = linkRel(html, 'icon').some((l) => /svg/.test(l.type ?? '') || /\.svg(\?|$)/.test(l.href ?? ''));
    const fav = await request.head(`${SITE}/favicon.ico`, { failOnStatusCode: false });
    const size = Number(fav.headers()['content-length'] ?? 0);
    expect({ theme, svgIcon, small: size > 0 && size <= 10_240 }, measured(`theme-color ${theme}, SVG icon ${svgIcon}, favicon.ico ${(size / 1024).toFixed(1)} KB`, 'all three')).toEqual({ theme: true, svgIcon: true, small: true });
  });

});
