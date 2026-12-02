// Self-tests of the safety fixture: each rule is proven by trying to break it from a real page.
// They load /podcast (a light page) once each.
import { createServer } from 'node:http';
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding } from '../../lib/annotate.mjs';
import { BYPASS_COOKIE_HEADER, BYPASS_HEADER, withBypassHeaders } from '../../lib/preview-bypass.mjs';
import { SITE } from '../../lib/site.mjs';

const SUITE = finding('suite safety rule (README "Safety fixture")');

test.describe('safety fixture', () => {
  // The probes inject scripts and requests the site itself never makes. A site with an enforced CSP (ENG-11) blocks
  // them in the browser before the safety route is reached, which would prove nothing about the fixture: these
  // self-tests run with the page's CSP bypassed so the safety route is what stops them.
  test.use({ bypassCSP: true });

  test('[ENG] a POST from the page is aborted before it reaches the network', { tag: '@guard', annotation: SUITE }, async ({ page, safety }) => {
    await page.goto(`${SITE}/podcast`, { waitUntil: 'domcontentloaded' });
    const result = await page.evaluate(async () => { try { await fetch('/__idlife_safety_probe', { method: 'POST', body: 'probe' }); return 'reached'; } catch { return 'blocked'; } });
    expect(result).toBe('blocked');
    expect(safety.writesBlocked.some((w) => w.url.endsWith('/__idlife_safety_probe') && w.method === 'POST')).toBe(true);
  });

  test('[ENG] the newsletter host is aborted even for GET (JSONP writes)', { tag: '@guard', annotation: SUITE }, async ({ page, safety }) => {
    await page.goto(`${SITE}/podcast`, { waitUntil: 'domcontentloaded' });
    const loaded = await page.evaluate(() => new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = 'https://life.us11.list-manage.com/subscribe/post-json?u=probe&c=__probe';
      s.onload = () => resolve('loaded'); s.onerror = () => resolve('blocked');
      document.body.appendChild(s);
    }));
    expect(loaded).toBe('blocked');
    expect(safety.hostsBlocked).toBeGreaterThanOrEqual(1);
  });

  test('[ENG] analytics beacons are recorded and not sent', { tag: '@guard', annotation: SUITE }, async ({ page, safety }) => {
    await page.goto(`${SITE}/podcast`, { waitUntil: 'domcontentloaded' });
    const queued = await page.evaluate(() => navigator.sendBeacon('https://www.google-analytics.com/g/collect?v=2&tid=G-PROBE&en=idlife_probe', 'x'));
    expect(queued).toBe(true);
    await expect.poll(() => safety.beacons.some((b) => b.url.includes('en=idlife_probe'))).toBe(true);
  });

  // The production guard's second layer (lib/production.mjs; the first, the address, is proven in
  // specs/static/production-guard.spec.mjs): whatever a spec, the page or a server's redirect asks for, the owner's live
  // site is not reached. A redirect's follow-up never meets a Playwright route, so a local server that answers 302 to
  // the live site shows the resolver layer: Chrome cannot resolve the host, and the Node-side reads refuse the hop.
  test('[ENG] the live site is aborted on the wire: a fetch in any spelling, a redirect to it, a navigation and the request fixture', { tag: '@guard', annotation: SUITE }, async ({ page, safety, request }) => {
    const redirector = createServer((req, res) => { res.writeHead(302, { location: 'https://www.id.life/', 'access-control-allow-origin': '*', 'cache-control': 'no-store' }); res.end(); });
    await new Promise((r) => redirector.listen(0, '127.0.0.1', r));
    const away = `http://127.0.0.1:${redirector.address().port}/to-the-live-site`;
    try {
      const failures = [];
      page.on('requestfailed', (r) => { if (/\/\/(www\.)?id\.life\.?(:\d+)?\//i.test(r.url())) failures.push(`${r.url()} ${r.failure()?.errorText ?? ''}`); });
      await page.goto(`${SITE}/podcast`, { waitUntil: 'domcontentloaded' });
      const fetched = await page.evaluate(async (urls) => {
        const out = {};
        for (const u of urls) { try { await fetch(u, { mode: 'no-cors', cache: 'no-store' }); out[u] = 'reached'; } catch { out[u] = 'blocked'; } }
        return out;
      }, ['https://www.id.life/', 'HTTPS://ID.LIFE./podcast', 'https://www.id.life:443/robots.txt', away]);
      const go = (u) => page.goto(u, { timeout: 15_000 }).then(() => 'reached', (e) => `blocked (${String(e.message).split('\n')[0].slice(0, 60)})`);
      const navigated = await go('https://www.id.life/');
      // A document is not cached, so the server's 302 reaches the browser, whose follow-up meets no route: the resolver.
      const navigatedAway = await go(away);
      const refused = (p) => p.then(() => 'reached', (e) => (/live site/.test(e.message) ? 'refused' : `error ${e.message.slice(0, 60)}`));
      const fixture = await refused(request.get('https://www.id.life/'));
      const fixtureRedirect = await refused(request.get(away));
      const routed = safety.writesBlocked.filter((w) => /^production host/.test(w.reason)).map((w) => w.url);
      const row = `fetches ${JSON.stringify(fetched)}; navigation ${navigated}; navigation through a server's redirect ${navigatedAway}; request fixture ${fixture}, through a redirect ${fixtureRedirect}; aborted by the safety route ${routed.length} (${routed.join(', ')}); failed in the browser: ${failures.join(', ')}`;
      test.info().annotations.push({ type: 'measured-detail', description: row });
      expect(Object.values(fetched).every((v) => v === 'blocked') && navigated.startsWith('blocked') && navigatedAway.startsWith('blocked') && fixture === 'refused' && fixtureRedirect === 'refused' && routed.length >= 4 && failures.some((f) => /NAME_NOT_RESOLVED/.test(f)), row).toBe(true);
    } finally { redirector.close(); }
  });

  test('[ENG] a test route cannot continue a write to the network', { tag: '@guard', annotation: SUITE }, async ({ page, safety }) => {
    await page.route('**/__idlife_continue_probe', (route) => route.continue());
    await page.goto(`${SITE}/podcast`, { waitUntil: 'domcontentloaded' });
    const result = await page.evaluate(async () => { try { await fetch('/__idlife_continue_probe', { method: 'PUT', body: 'x' }); return 'reached'; } catch { return 'blocked'; } });
    expect(result).toBe('blocked');
    expect(safety.writesBlocked.some((w) => w.url.endsWith('/__idlife_continue_probe'))).toBe(true);
  });

  test('[ENG] a mocked write is answered locally and recorded as a mock', { tag: '@guard', annotation: SUITE }, async ({ page, safety }) => {
    await page.route('**/__idlife_mock_probe', (route) => route.fulfill({ status: 200, body: 'mocked' }));
    await page.goto(`${SITE}/podcast`, { waitUntil: 'domcontentloaded' });
    const body = await page.evaluate(async () => (await fetch('/__idlife_mock_probe', { method: 'POST', body: 'x' })).text());
    expect(body).toBe('mocked');
    expect(safety.mocks.some((m) => m.url.endsWith('/__idlife_mock_probe') && m.method === 'POST')).toBe(true);
  });

  test('[ENG] cdn.id.life images are replaced by a placeholder and audio by a silent stub', { tag: '@guard', annotation: SUITE }, async ({ page, safety }) => {
    await page.goto(`${SITE}/podcast`, { waitUntil: 'domcontentloaded' });
    const r = await page.evaluate(async () => {
      // An 11.6 MB cover image and the 5.6 MB background track: both must come back tiny.
      const img = await fetch('https://cdn.id.life/id-platform-io/node_cover/e3dfb7bd-200c-4fa2-bcd7-5d56088c5729.png').then((x) => x.arrayBuffer()).then((b) => b.byteLength).catch(() => -1);
      const audio = await fetch('https://cdn.id.life/audio/music/heartbeat.mp3').then((x) => x.arrayBuffer()).then((b) => b.byteLength).catch(() => -1);
      return { img, audio };
    });
    expect(r.img).toBeGreaterThan(0);
    expect(r.img).toBeLessThan(500);
    expect(r.audio).toBeGreaterThan(0);
    expect(r.audio).toBeLessThan(10_000);
    expect(safety.placeholders).toBeGreaterThanOrEqual(1);
    expect(safety.audioAborted).toBeGreaterThanOrEqual(1);
  });
});

// The preview's Vercel bypass secret (CI) must reach the preview host and no other host. Proven on the wire: two
// local servers record every request header they receive. One plays the preview (its host is the one the secret is
// scoped to), the other a third party that the preview's page loads an image, a script and a fetch from. The safety
// route adds the secret; nothing else does. Cookies must still reach the preview (route.continue with headers must
// not drop them: the consent tests set idl_region as a cookie).
test.describe('safety fixture: preview bypass secret', () => {
  const SECRET = 'idlife-selftest-not-a-real-secret';
  const recorder = async () => {
    const seen = [];
    const server = createServer((req, res) => {
      seen.push({ path: req.url, headers: req.headers });
      if (req.url === '/' || req.url.startsWith('/page')) {
        res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' });
        res.end(`<!doctype html><title>bypass probe</title><script src="/app.js"></script><img src="http://${server.third}/pixel.gif"><script src="http://${server.third}/lib.js"></script><script>fetch('http://${server.third}/data.json').catch(()=>{}); fetch('/api.json').catch(()=>{});</script>`);
        return;
      }
      const type = req.url.endsWith('.js') ? 'text/javascript' : req.url.endsWith('.json') ? 'application/json' : req.url.endsWith('.gif') ? 'image/gif' : 'text/plain';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
      res.end(type === 'application/json' ? '{}' : type === 'image/gif' ? Buffer.from('R0lGODlhAQABAAAAACw=', 'base64') : '');
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    server.host = `127.0.0.1:${server.address().port}`;
    return { server, seen };
  };

  test('[ENG] the preview bypass secret is sent to the preview host and to no other host', { tag: '@guard', annotation: SUITE }, async ({ browser }, info) => {
    const preview = await recorder();
    const third = await recorder();
    preview.server.third = third.server.host;
    const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, 'bypass self-test', {}, { bypass: { secret: SECRET, host: preview.server.host } });
    try {
      await g.context.addCookies([{ name: 'idl_region', value: 'DE', url: `http://${preview.server.host}` }]);
      const page = await g.context.newPage();
      await page.goto(`http://${preview.server.host}/page`, { waitUntil: 'load' });
      await expect.poll(() => third.seen.length + preview.seen.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(6);
      const has = (r) => r.headers[BYPASS_HEADER] === SECRET;
      const previewOk = preview.seen.length >= 3 && preview.seen.every(has) && preview.seen.every((r) => r.headers[BYPASS_COOKIE_HEADER] === 'true');
      const cookieKept = preview.seen.some((r) => /idl_region=DE/.test(r.headers.cookie ?? ''));
      const leaked = third.seen.filter((r) => Object.keys(r.headers).some((k) => k === BYPASS_HEADER || k === BYPASS_COOKIE_HEADER) || JSON.stringify(r.headers).includes(SECRET)).map((r) => r.path);
      expect({ previewOk, cookieKept, thirdSeen: third.seen.length >= 3, leaked }, `preview saw ${preview.seen.map((r) => `${r.path}${has(r) ? '+' : '-'}`).join(' ')}; third party saw ${third.seen.map((r) => r.path).join(' ')}`).toEqual({ previewOk: true, cookieKept: true, thirdSeen: true, leaked: [] });
    } finally {
      await g.close().catch(() => {});
      preview.server.close(); third.server.close();
    }
  });

  test('[ENG] a bypass header set by anything else is stripped from third-party requests', { tag: '@guard', annotation: SUITE }, async () => {
    const opts = { secret: SECRET, host: 'preview.example' };
    // Added for the preview host, in any case, replacing a stale value.
    expect(withBypassHeaders('https://preview.example/a', { 'X-Vercel-Protection-Bypass': 'stale', accept: '*/*' }, opts)).toEqual({ accept: '*/*', [BYPASS_HEADER]: SECRET, [BYPASS_COOKIE_HEADER]: 'true' });
    // Removed for every other host, whatever its case.
    expect(withBypassHeaders('https://cdn.id.life/x.png', { 'X-Vercel-Protection-Bypass': SECRET, 'X-Vercel-Set-Bypass-Cookie': 'true', accept: '*/*' }, opts)).toEqual({ accept: '*/*' });
    // A subdomain or another port is another host.
    expect(withBypassHeaders('https://evil.preview.example/', {}, opts)).toEqual({});
    expect(withBypassHeaders('https://preview.example:8443/', {}, opts)).toEqual({});
    // No secret, no header.
    expect(withBypassHeaders('https://preview.example/', {}, { secret: '', host: 'preview.example' })).toEqual({});
  });
});
