// Security and caching headers of the site and its asset hosts. HEAD or tiny GETs only.
import { httpTest as test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { getPage } from '../../lib/http-cache.mjs';
import { IS_PROD, SITE } from '../../lib/site.mjs';
import { modelUrls } from '../../lib/models.mjs';

// A cover image seen in the baseline (11.6 MB). HEAD only: never downloaded.
const CDN_SAMPLE = 'https://cdn.id.life/id-platform-io/node_cover/e3dfb7bd-200c-4fa2-bcd7-5d56088c5729.png';
const RESOURCES_SAMPLE = 'https://resources.id.life/id-life-cover-2.webp';
const MUSIC_LIST = 'https://id-platform.id.life/music-player/list';

test.describe('response headers', () => {
  test('[ENG] security headers present (HSTS, nosniff, frame, referrer, permissions)', { tag: '@guard', annotation: finding('live headers of / 2026-11-14') }, async ({ request }) => {
    const { headers } = await getPage(request, '/');
    // HSTS is added by Vercel's edge, so a non-production server (next start) is not expected to send it.
    if (IS_PROD) expect(headers['strict-transport-security']).toMatch(/max-age=\d{7,}/);
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toMatch(/DENY|SAMEORIGIN/);
    expect(headers['referrer-policy']).toBeTruthy();
    expect(headers['permissions-policy']).toBeTruthy();
  });

  test('[ENG] a Content-Security-Policy header is present', { tag: '@target', annotation: finding('live headers of /: no content-security-policy') }, async ({ request }) => {
    const { headers } = await getPage(request, '/');
    const csp = headers['content-security-policy'] ?? headers['content-security-policy-report-only'] ?? '';
    expect(csp.length, measured(csp ? `CSP ${csp.slice(0, 60)}` : 'no CSP header', 'a CSP header')).toBeGreaterThan(0);
  });

  test('[ENG] HSTS has includeSubDomains and preload', { tag: '@target', annotation: finding('live headers: strict-transport-security: max-age=63072000') }, async ({ request }) => {
    const { headers } = await getPage(request, '/');
    const h = headers['strict-transport-security'] ?? '';
    expect(/includeSubDomains/i.test(h) && /preload/i.test(h), measured(`"${h}"`, 'max-age; includeSubDomains; preload')).toBe(true);
  });

  test('[PERF] hashed /_next/static assets are immutable', { tag: '@guard', annotation: finding('RUN/pages/desktop/home/data.json cache-control of _next/static') }, async ({ request }) => {
    const { html } = await getPage(request, '/');
    const assets = [...new Set([...html.matchAll(/\/_next\/static\/[^"'\s)]+\.(?:js|css)/g)].map((m) => m[0]))].slice(0, 6);
    expect(assets.length).toBeGreaterThan(0);
    for (const a of assets) {
      const res = await request.head(`${SITE}${a}`);
      expect(res.headers()['cache-control'], a).toMatch(/immutable/);
      expect(res.headers()['cache-control'], a).toMatch(/max-age=31536000/);
    }
  });

  test('[PERF] /models/* are immutable and compressed', { tag: '@guard', annotation: finding('RUN/pages/desktop/home/data.json: /models/test-v3.glb public,max-age=31536000,immutable') }, async ({ request }) => {
    test.skip(!IS_PROD, 'compression and cache headers of static files come from the Vercel edge');
    // The twin and the jellyfish, under the served commit's names (lib/models.mjs).
    for (const m of [modelUrls().twin, modelUrls().jellyfish]) {
      const res = await request.head(`${SITE}${m}`, { headers: { 'accept-encoding': 'gzip, br' } });
      expect(res.status(), m).toBe(200);
      expect(res.headers()['cache-control'], m).toMatch(/immutable/);
      expect(res.headers()['content-encoding'], `${m} content-encoding`).toMatch(/br|gzip|zstd/);
    }
  });

  test('[PERF] cdn.id.life sends cache-control', { tag: '@target', annotation: finding('EVIDENCE.md: cdn.id.life is S3 + CloudFront with no cache-control') }, async ({ request }) => {
    const res = await request.head(CDN_SAMPLE, { failOnStatusCode: false });
    test.skip(res.status() === 404, 'sample asset no longer exists: pick a new one from a cover image');
    const cc = res.headers()['cache-control'];
    expect(cc ?? '', measured(cc ? `"${cc}"` : 'no cache-control', 'a cache-control with max-age')).toMatch(/max-age=\d+/);
  });

  test('[PERF] resources.id.life sends cache-control', { tag: '@target', annotation: finding('EVIDENCE.md: resources.id.life (Alibaba CDN) no cache-control') }, async ({ request }) => {
    const res = await request.head(RESOURCES_SAMPLE, { failOnStatusCode: false });
    const cc = res.headers()['cache-control'];
    expect(cc ?? '', measured(cc ? `"${cc}"` : `no cache-control (HTTP ${res.status()})`, 'a cache-control with max-age')).toMatch(/max-age=\d+/);
  });

  test('[PERF] the music-player list is served compressed', { tag: '@target', annotation: finding('EVIDENCE.md: id-platform.id.life serves the 1.35 MB /music-player/list uncompressed') }, async ({ request }) => {
    // GET, not HEAD: id-platform's compression middleware never encodes a HEAD response (it answers with the plain length).
    const res = await request.get(MUSIC_LIST, { headers: { 'accept-encoding': 'gzip, br' }, failOnStatusCode: false });
    const enc = res.headers()['content-encoding'];
    const len = res.headers()['content-length'];
    expect(enc ?? '', measured(enc ? `content-encoding ${enc}` : `uncompressed, content-length ${len}`, 'gzip or br')).toMatch(/gzip|br|zstd/);
  });

  test('[PERF] HTML documents are served compressed', { tag: '@guard', annotation: finding('live headers of /: content-encoding br') }, async ({ request }) => {
    test.skip(!IS_PROD, 'edge compression comes from Vercel; next start is not expected to match');
    const res = await request.head(`${SITE}/podcast`, { headers: { 'accept-encoding': 'gzip, br' } });
    expect(res.headers()['content-encoding']).toMatch(/br|gzip|zstd/);
  });
  test('[ENG] no Document-Policy: js-profiling header', { tag: '@target', annotation: [...finding('analytics-code#14, perf-bundle#7: Sentry profiling enabled through Document-Policy on every page'), ...plan('ENG-08')] }, async ({ request }) => {
    const { headers } = await getPage(request, '/');
    const dp = headers['document-policy'] ?? '';
    expect(/js-profiling/.test(dp), measured(dp ? `document-policy: ${dp}` : 'no document-policy header', 'no js-profiling')).toBe(false);
  });

  test('[ENG] Cross-Origin-Opener-Policy is set', { tag: '@target', annotation: [...finding('quality-hygiene-a11y#12: no cross-origin isolation headers'), ...plan('ENG-11')] }, async ({ request }) => {
    const { headers } = await getPage(request, '/');
    const coop = headers['cross-origin-opener-policy'] ?? '';
    expect(coop, measured(coop || 'no COOP header', 'same-origin (or same-origin-allow-popups)')).toMatch(/same-origin/);
  });

  test('[PERF] /imgs, /svgs and /textures are cacheable for at least a day', { tag: '@target', annotation: finding('assets-images-fonts#13: public images served with max-age=0, must-revalidate') }, async ({ request }) => {
    test.skip(!IS_PROD, 'static-file cache headers come from the Vercel edge');
    const res = [];
    for (const p of ['/imgs/id-logo.png', '/svgs/twin/title-page.svg', '/imgs/particle/spectrum/01.png']) {
      const r = await request.head(`${SITE}${p}`, { failOnStatusCode: false });
      const cc = r.headers()['cache-control'] ?? ''; const age = Number(cc.match(/max-age=(\d+)/)?.[1] ?? 0);
      res.push({ p, status: r.status(), cc, age });
    }
    const bad = res.filter((x) => x.status === 200 && x.age < 86400);
    expect(bad.length, measured(res.map((x) => `${x.p}: ${x.status} "${x.cc}"`).join('; '), 'max-age >= 86400')).toBe(0);
  });

});
