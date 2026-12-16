// Loading and page weight of a cold first visit to / (laptop and phone). One shared visit per worker
// (the `visit` fixture: a first-time visitor, no activation, real audio); sizes come from HEAD requests, never from
// downloaded bodies, except audio, counted by the bytes it transferred (lib/fixtures.mjs countTransferred).
import { everyVisitorOnly, regionalOnly } from '../../lib/analytics-mode.mjs';
import { test, expect, countTransferred, guardedContext } from '../../lib/fixtures.mjs';
import { openExperienceNoGesture, rawEval } from '../../lib/experience.mjs';
import { finding, kb, mb, measured, plan } from '../../lib/annotate.mjs';
import { weigh, wireSize } from '../../lib/weight.mjs';
import { envOnly } from '../../lib/site.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ANALYTICS_BUILD, ANALYTICS_SKIP, SITE_HOST, TESTS_DIR } from '../../lib/site.mjs';

const TRACKER_HOSTS = /googletagmanager\.com|google-analytics\.com|analytics\.google\.com|clarity\.ms|sentry\.io|doubleclick\.net|bing\.com/;
const host = (u) => { try { return new URL(u).host; } catch { return ''; } };
/** The audio share of a countTransferred() read: total bytes, and the tracks with their bytes. */
const sumAudio = ({ bytes }) => { const a = Object.entries(bytes).filter(([u]) => /\/audio\/music\/|\.mp3(\?|$)/.test(u)); return { bytes: a.reduce((s, [, b]) => s + b, 0), urls: a.map(([u, b]) => `${u.split('/').pop()} ${Math.round(b / 1000)} kB`) }; };

test.describe('first visit to / (loading and weight)', () => {
  test('[PERF] the experience loads: loader clears and nav appears', { tag: '@guard', annotation: finding('RUN/summary.json load per device') }, async ({ visit }) => {
    const v = await visit('/');
    expect(v.ready, v.readyError).toBe(true);
  });

  // A first-time visitor with no input (the visit fixture: no activation, real audio; 2026-11-20, the audio worker
  // through the lead). Audio counts the bytes it transferred; the music-player list counts what it transfers on the wire
  // to a browser that accepts compression (lib/weight.mjs wireSize), stated apart: making it small is id-platform#84 and
  // compression on his API server, blocked with an ask (PERF-16), not this build's.
  test('[PERF] first-visit requested weight of / is under 2 MB', { tag: '@target', annotation: finding('EVIDENCE.md: 55.7 MB (phone) / 66.4 MB (laptop) first visit', 'analysis perf-bundle#4, assets-images-fonts#1') }, async ({ visit }) => {
    const v = await visit('/');
    const w = await weigh(v.requests, { transferred: v.transferred });
    const audio = w.rows.filter((r) => r.transferred);
    const listRow = w.rows.find((r) => /music-player\/list/.test(r.url));
    let list = null;
    if (listRow) { list = await wireSize(listRow.url); if (list.bytes !== null) { w.total += list.bytes - (listRow.bytes ?? 0); listRow.bytes = list.bytes; } }
    const largest = w.rows.filter((r) => r.bytes !== null).sort((a, b) => b.bytes - a.bytes)[0];
    const audioText = audio.length ? audio.map((r) => `${r.url.split('/').pop()} ${kb(r.bytes)} KB of ${mb(r.fullBytes ?? 0)} MB`).join(', ') : 'none';
    const listText = list ? `music-player list ${list.bytes === null ? '?' : `${mb(list.bytes)} MB on the wire (${list.encoding})`} (blocked: id-platform#84 and his API server's compression)` : 'no music-player list';
    // The bar is the weight without the list: the list's size is his server's (blocked with its ask), stated beside it.
    const ours = w.total - (listRow?.bytes ?? 0);
    expect(ours, measured(`${mb(ours)} MB without the music-player list (${mb(w.total)} MB with it) over ${w.count} URLs (${w.unknown} unknown size), no input; audio transferred: ${audioText}; ${listText}; largest ${largest?.url.slice(0, 70)} ${mb(largest?.bytes ?? 0)} MB`, '2 MB without the list')).toBeLessThan(2e6);
  });

  // The control of the row above: with one press on the page (5a: the music starts on the first click anywhere) the
  // first track plays, and its transferred bytes appear in the same count. If they did not, the weight row could not
  // see music at all.
  test('[PERF] control for the weight row: after one press on the page the first track plays and its transferred bytes are counted', { tag: '@target', annotation: [...finding('the audio worker, 2026-11-20 (the recorded comparison): with no input the new head asks for one range of the first track; after a press it plays'), ...plan('PERF-01', 'PERF-14')] }, async ({ browser }, info) => {
    test.setTimeout(120_000);
    const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, 'weight control', {}, { media: 'real' });
    try {
      const page = await g.context.newPage();
      const t = await countTransferred(page);
      // Playing is read from the media element's own 'playing' event, wherever the element lives (the site's player
      // need not attach its Audio object to the document).
      await page.addInitScript(() => { window.__playing = 0; const orig = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function (...a) { if (!this.__watched) { this.__watched = true; this.addEventListener('playing', () => { window.__playing += 1; }); } return orig.apply(this, a); }; });
      await openExperienceNoGesture(page, '/');
      await page.waitForTimeout(3000);
      const before = sumAudio(t.read());
      const box = page.viewportSize();
      if (info.project.use.hasTouch) await page.touchscreen.tap(box.width / 2, box.height * 0.6); else await page.mouse.click(box.width / 2, box.height * 0.6);
      await page.waitForTimeout(10_000);
      const after = sumAudio(t.read());
      const playing = (await rawEval(page, () => window.__playing)) > 0;
      expect({ playing, more: after.bytes > before.bytes }, measured(`audio transferred ${kb(before.bytes)} KB before the press, ${kb(after.bytes)} KB 10 s after (${after.urls.join(', ') || 'none'}); playing ${playing}`, 'the first track plays and its bytes grow after the press')).toEqual({ playing: true, more: true });
    } finally { await g.close(); }
  });

  test('[PERF] no single image over 300 KB', { tag: '@target', annotation: finding('EVIDENCE.md: full-size cover images up to 11.4 MB each, fetched eagerly') }, async ({ visit }) => {
    const v = await visit('/');
    const w = await weigh(v.requests, { filter: (r) => r.type === 'image' || /\.(png|jpe?g|webp|avif|gif)(\?|$)/i.test(r.url) });
    const big = w.rows.filter((r) => (r.bytes ?? 0) > 300e3);
    expect(big.length, measured(`${big.length} images over 300 KB; largest ${mb(w.largest[0]?.bytes ?? 0)} MB`, '0 over 300 KB')).toBe(0);
  });

  test('[PERF] request count of the first visit is under 80', { tag: '@target', annotation: finding('EVIDENCE.md: 290-350 requests on a first visit') }, async ({ visit }) => {
    const v = await visit('/');
    const n = v.requests.filter((r) => r.url.startsWith('http') && r.action !== 'beacon').length;
    expect(n, measured(`${n} requests (analytics beacons excluded)`, '< 80')).toBeLessThan(80);
  });

  test('[PERF] JS transfer under 620 KB on the experience route', { tag: '@target', annotation: finding('RUN/summary.json JS KB per route (~1.85 MB)', 'analysis perf-bundle#11') }, async ({ visit }) => {
    const v = await visit('/');
    const w = await weigh(v.requests, { filter: (r) => r.type === 'script' });
    expect(w.total, measured(`${kb(w.total)} KB of script over ${w.count} files`, '620 KB')).toBeLessThan(620e3);
  });

  test('[PERF] at most 2 font preloads, and every font is WOFF2', { tag: '@target', annotation: finding('analysis assets-images-fonts#6: about 10 font files preloaded, TTF/OTF shipped') }, async ({ visit }) => {
    const v = await visit('/');
    const fonts = [...new Set(v.requests.filter((r) => r.type === 'font').map((r) => r.url))];
    const notWoff2 = fonts.filter((u) => !/\.woff2(\?|$)/i.test(u));
    expect({ preloads: v.fontPreloads.length <= 2, woff2: notWoff2.length === 0 }, measured(`${v.fontPreloads.length} font preloads, ${notWoff2.length}/${fonts.length} fonts not WOFF2`, '<= 2 preloads, all WOFF2')).toEqual({ preloads: true, woff2: true });
  });

  test('[PERF] no audio and no music-player list request before the visitor opens the player', { tag: '@target', annotation: finding('analysis assets-images-fonts#3, perf-bundle#5: background music fetched before any interaction') }, async ({ visit }) => {
    const v = await visit('/');
    const audio = v.requests.filter((r) => r.action === 'audio' || /music-player\/list/.test(r.url));
    expect(audio.length, measured(`${audio.length} (${audio.slice(0, 2).map((r) => r.url.slice(0, 70)).join(', ')})`, '0')).toBe(0);
  });

  test('[DATA] no tracker request before a consent choice', { tag: '@target', annotation: [...finding('analysis analytics-code#1: no consent gating anywhere'), ...plan('DATA-01')] }, async ({ visit, request }) => {
    test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
    await regionalOnly(request);
    const v = await visit('/');
    const hosts = [...new Set(v.requests.map((r) => host(r.url)).filter((h) => TRACKER_HOSTS.test(h)))];
    expect(hosts.length, measured(`${hosts.length} tracker hosts contacted (${hosts.join(', ')})`, '0 before consent')).toBe(0);
  });

  test('[DATA] zero cookies set before consent', { tag: '@target', annotation: [...finding('EVIDENCE.md: GA, Clarity and Bing cookies set with no consent step (12)'), ...plan('DATA-01')] }, async ({ visit, request }) => {
    test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
    await regionalOnly(request);
    const v = await visit('/');
    // Lower bound: beacons are answered locally, so cookies a collector would set in its response
    // (the baseline capture saw 12 with beacons flowing) are not counted; script-set ones are.
    const names = v.cookies.map((c) => `${c.name}@${c.domain}`);
    expect(names.length, measured(`${names.length} cookies set by scripts (${names.slice(0, 5).join(', ')}); real visitors also get collector cookies`, '0')).toBe(0);
  });

  test('[PERF] the largest paint is a server-rendered element', { tag: '@target', annotation: finding('EVIDENCE.md / Lighthouse: LCP element on home is a client-rendered <p> tagline', 'analysis perf-bundle#1') }, async ({ visit }) => {
    const v = await visit('/');
    expect(v.lcp, 'an LCP entry was recorded').not.toBeNull();
    // Server-rendered = the node existed at DOMContentLoaded AND its text/image URL is in the raw HTML.
    const ssr = Boolean(v.lcp.ssr && v.lcp.inServerHtml);
    expect(ssr, measured(`LCP ${v.lcp.tag} "${v.lcp.text}" at ${v.lcp.t} ms; node present at DOMContentLoaded: ${v.lcp.ssr}, in server HTML: ${v.lcp.inServerHtml}`, 'a server-rendered element')).toBe(true);
  });

  test('[PERF] the first visit fetches no cover images, YouTube thumbnails, particle stencils or twin stills', { tag: '@target', annotation: finding('assets-images-fonts#1, perf-bundle#4: covers fetched eagerly', 'assets-images-fonts#9, #10: particle stencils and twin stills on load', 'assets-images-fonts#25, perf-bundle#16: YouTube thumbnails') }, async ({ visit }) => {
    const v = await visit('/');
    const by = {
      'cdn.id.life covers': v.requests.filter((r) => /cdn\.id\.life\/.*\.(png|jpe?g|webp|gif)/i.test(r.url)).length,
      'YouTube thumbnails': v.requests.filter((r) => /img\.youtube\.com|ytimg\.com/.test(r.url)).length,
      '/imgs/particle/': v.requests.filter((r) => /\/imgs\/particle\//.test(r.url)).length,
      '/imgs/twin/': v.requests.filter((r) => /\/imgs\/twin\//.test(r.url)).length,
    };
    const total = Object.values(by).reduce((a, b) => a + b, 0);
    expect(total, measured(Object.entries(by).map(([k, n]) => `${k}: ${n}`).join(', '), '0 of each before the visitor reaches those sections')).toBe(0);
  });

  test('[ENG] no GSAP warning in the console during the first visit', { tag: '@target', annotation: [...finding('gsap-scroll#12, gsap-scroll#23: targets not found / invalid properties warned at runtime'), ...plan('MOT-14')] }, async ({ visit }) => {
    const v = await visit('/');
    const gsap = [...(v.consoleErrors ?? []), ...(v.consoleWarnings ?? [])].filter((m) => /GSAP|Invalid property|target .* not found/i.test(m));
    expect(gsap.length, measured(`${gsap.length} GSAP console messages (${gsap.slice(0, 2).join(' | ')})`, '0')).toBe(0);
  });

  test('[ENG] no uncaught page errors during the first visit', { tag: '@guard', annotation: finding('RUN/pages/*/home/data.json console errors') }, async ({ visit }) => {
    const v = await visit('/');
    expect(v.errors).toEqual([]);
  });

  test('[ENG] no failed and no 4xx/5xx subresource requests', { tag: '@guard', annotation: finding('RUN/pages/*/home/data.json network.failed / status4xx5xx') }, async ({ visit }) => {
    const v = await visit('/');
    expect(v.failed.filter((x) => !envOnly(x.url)).map((f) => `${f.err} ${f.url.slice(0, 90)}`)).toEqual([]);
    expect(v.bad.filter((x) => !envOnly(x.url)).map((b) => `${b.status} ${b.url.slice(0, 90)}`)).toEqual([]);
  });

  test('[ENG] third-party hosts stay within the allowlist recorded at baseline', { tag: '@guard', annotation: finding('baseline/third-party-hosts.json (from the discovery pass)') }, async ({ visit }) => {
    const v = await visit('/');
    const allow = JSON.parse(readFileSync(join(TESTS_DIR, 'baseline', 'third-party-hosts.json'), 'utf8')).hosts;
    // The audited site's own host (production or a preview such as 127.0.0.1:4541) is first-party.
    const extra = [...new Set(v.requests.map((r) => host(r.url)))].filter((h) => h && h !== SITE_HOST && !allow.some((a) => a === h || (a.startsWith('*.') && h.endsWith(a.slice(1)))));
    expect(extra).toEqual([]);
  });
});

test.describe('phone canvas memory', () => {
  test('[PERF] canvas backing store on the phone is under 6 megapixels in total', { tag: '@target', annotation: finding('EVIDENCE.md: about 21.6 megapixels of canvas backing store on a phone', 'analysis gl-3d#5') }, async ({ visit }) => {
    test.skip(test.info().project.name !== 'phone', 'phone only');
    const v = await visit('/');
    const mp = v.canvases.reduce((a, c) => a + c.w * c.h, 0) / 1e6;
    expect(mp, measured(`${mp.toFixed(1)} MP over ${v.canvases.length} canvases (${v.canvases.map((c) => `${c.w}x${c.h}`).join(', ')})`, '< 6 MP')).toBeLessThan(6);
  });
});
