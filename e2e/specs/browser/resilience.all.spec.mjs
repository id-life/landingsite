// Resilience of the WebGL experience on laptop, phone and tablet: no WebGL, one failed 3D asset, a lost
// GL context, and whether a failure is ever reported.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { expectSectionInView, navItems, openExperience, phoneState, tapNext, tree, waitUsable } from '../../lib/experience.mjs';
import { DATALAYER_SPY, NO_WEBGL } from '../../lib/spies.mjs';
import { ANALYTICS_BUILD, ANALYTICS_SKIP, SITE } from '../../lib/site.mjs';
import { sentryExceptions } from '../../lib/sentry.mjs';

const RES = 'gl-3d#3, routing-nav-state#4, routing-nav-state#17, quality-hygiene-a11y#3';

test.describe('resilience', () => {
  test('[NAV] without WebGL the visitor gets navigation and content, not an endless loader', { tag: '@target', annotation: finding(RES, 'probe 2026-11-14: loader still shown at 25 s, nav opacity 0') }, async ({ page }) => {
    await page.addInitScript(NO_WEBGL);
    await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded' });
    const { usable, state } = await waitUsable(page);
    expect(usable, measured(`after 25 s without WebGL: loader ${state.loader ? 'shown' : 'gone'}, nav opacity ${state.nav}, error text ${state.errorText}`, 'loader gone and nav (or >= 3 links) visible within 25 s')).toBe(true);
  });

  test('[NAV] a 404 on one 3D asset still reveals nav and content, never the raw error text', { tag: '@target', annotation: finding(RES, 'routing-nav-state#17: a failed asset leaves "Sorry WebGL loading error!"') }, async ({ page }) => {
    let hit = '';
    // The first GLB the page asks for fails (on today's build that is a hero model).
    await page.route(/\/models\/[^/?]+\.glb(\?|$)/, (route) => {
      if (!hit) { hit = route.request().url(); return route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' }); }
      return route.fallback();
    });
    await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded' });
    const { usable, state } = await waitUsable(page);
    expect(hit, 'the page should request a GLB model (the route to fail)').not.toBe('');
    const ok = usable && !state.errorText;
    expect(ok, measured(`404 on ${hit.split('/').pop()}: loader ${state.loader ? 'shown' : 'gone'}, nav opacity ${state.nav}, error text ${state.errorText}`, 'nav visible within 25 s, no raw error text')).toBe(true);
  });

  test('[NAV] a lost WebGL context leaves the page usable', { tag: '@target', annotation: [...finding(RES, 'gl-3d#3: no webglcontextlost handling'), ...plan('ENG-02')] }, async ({ page }) => {
    await openExperience(page, '/');
    const lost = await page.evaluate(() => {
      window.__lostGl = [];
      for (const c of document.querySelectorAll('canvas')) {
        const gl = c.getContext('webgl2') || c.getContext('webgl');
        const ext = gl && gl.getExtension('WEBGL_lose_context');
        if (ext) { ext.loseContext(); window.__lostGl.push({ gl, ext }); }
      }
      return window.__lostGl.length;
    });
    expect(lost, 'at least one WebGL context to lose').toBeGreaterThan(0);
    // A simulated loss never ends by itself: the GPU's side of it is restoreContext(). It brings a context back only if
    // the page prevented the default of webglcontextlost (the page's side, what this measures), and the page then has
    // to rebuild its scene on webglcontextrestored.
    await new Promise((r) => setTimeout(r, 1000)); // the context stays lost for a second, as after a GPU reset
    await page.evaluate(() => { for (const { ext } of window.__lostGl) { try { ext.restoreContext(); } catch { /* not restorable */ } } });
    await new Promise((r) => setTimeout(r, 1500)); // observation window for the rebuild or a fallback
    const t = await tree(page);
    let moved = false;
    try {
      if (t === 'desktop') {
        await navItems(page).filter({ hasText: /^insights/i }).first().click({ timeout: 5000 });
        await expectSectionInView(page, 'insights_page', 8000);
      } else {
        const before = (await phoneState(page)).path;
        await page.getByText('START', { exact: true }).tap({ timeout: 5000 }).catch(async () => tapNext(page));
        await expect.poll(async () => (await phoneState(page)).path, { timeout: 8000 }).not.toBe(before);
      }
      moved = true;
    } catch { /* measured */ }
    const errorText = await page.evaluate(() => /Sorry WebGL loading error|Application error|Something went wrong/i.test(document.body.innerText));
    const canvasesOk = await page.evaluate(() => window.__lostGl.filter(({ gl }) => !gl.isContextLost()).length);
    expect({ moved, errorText, restored: canvasesOk >= lost }, measured(`${lost} contexts lost; navigation ${moved ? 'works' : 'broken'}; ${canvasesOk}/${lost} contexts restored; error text ${errorText}`, 'navigation works, contexts restored, no error text')).toEqual({ moved: true, errorText: false, restored: true });
  });

  test('[ENG] a WebGL failure is reported (Sentry envelope or an analytics event)', { tag: '@target', annotation: [...finding('analytics-code#3: canvas error boundaries swallow errors; no capability signal'), ...plan('DATA-06', 'ENG-02')] }, async ({ page, safety }) => {
    test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
    await page.addInitScript(NO_WEBGL);
    await page.addInitScript(DATALAYER_SPY);
    await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded' });
    // A report is an exception event tagged area=webgl in a Sentry envelope, whether it goes to Sentry's ingest host
    // or through the site's same-origin tunnel (/monitoring), read from the envelope content (lib/sentry.mjs); or an
    // analytics event about the failure in the dataLayer.
    let r = { sentry: 0, ev: 0 };
    try {
      await expect.poll(async () => {
        const sentry = sentryExceptions(safety.beacons, 'webgl').length;
        const ev = await page.evaluate(() => (window.__dl || []).filter((d) => /error|webgl|capab/i.test(JSON.stringify(d.item))).length).catch(() => 0);
        r = { sentry, ev }; return sentry + ev;
      }, { timeout: 15_000 }).toBeGreaterThan(0);
    } catch { /* measured */ }
    const via = [...new Set(sentryExceptions(safety.beacons, 'webgl').map((e) => new URL(e.url).pathname))].join(', ');
    expect(r.sentry + r.ev, measured(`within 15 s of a WebGL-less load: ${r.sentry} Sentry exceptions tagged area=webgl${via ? ` (via ${via})` : ''}, ${r.ev} analytics error events`, '>= 1')).toBeGreaterThan(0);
  });
});
