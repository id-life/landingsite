// What each address says about itself in its head, held to his site (4540, 6a90671): the content worker's answers of
// 2026-11-18 (roadmap/w1-answers-content; evidence the content worker's run of 2026-11-18), as the lead listed them:
// 1. entering at each of the 23 addresses gives exactly his title, og:title and twitter:title (5i, "5i follow yours");
// 2. /about answers 404 with the title his site gives an unknown address (2A, "2A");
// 3. every description (meta, og, twitter) is his own, word for word and uncut, and no page gets one he does not have
//    (12b's rule: "if I never put it in the website, then you shouldn't put it in");
// 4. og:image and twitter:image: where his is his cover, the build's is a 1200x630 JPEG served from the build itself
//    with its true width, height and type declared; where his is a picture of its own (the two shows, the episodes
//    with one) the same picture; where he declares none, none. theme-color #f0f0f0 everywhere (Q9, "A");
// 5. /podcast/rss answers 307 to the show's feed, and the feed link is in the head of /podcast and not of Long Talk's;
// 7. structured data by origin: the JSON-LD types and their properties his site serves on an address, and nothing else.
// His site's heads are taken in reference mode (IDLIFE_HEAD_REFERENCE=<file>) into specs/http/head-reference.json.
// The title that follows the section while the visitor moves is the preview's own behaviour and is not judged here
// (only the address entered).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { httpTest as test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { SITE, SITE_HOST, TESTS_DIR } from '../../lib/site.mjs';
// The build's head differs from his in exactly these decided ways (the lead, 2026-11-21): his cover served as
// og-cover.jpg, an episode without a picture of its own given its show's, twitter:card large where there is a picture
// (not held here: no stored reference of his twitter:card), his home's two Draco prefetch tags gone since 965ee5c
// (not held here; the preload row of seo-correctness.spec.mjs names it).
import { DECIDED_HEAD, isDecidedManifest } from '../../lib/head-decided.mjs';

const WAITING = { type: 'waited', description: 'roadmap/w1-answers-content 4ed29ae and its last commit (the owner\'s answers 2A, 5i, 9, 11, 12), not on the preview yet' };
const his = (line) => `the owner, 2026-11-18 (waves/owner-qa.md, his full answers): "${line}"`;
const REF_FILE = join(TESTS_DIR, 'specs', 'http', 'head-reference.json');
const REF = existsSync(REF_FILE) ? JSON.parse(readFileSync(REF_FILE, 'utf8')) : { routes: {} };
const REF_OUT = process.env.IDLIFE_HEAD_REFERENCE;
/** The content worker's addresses (fetch-pages.mjs), the HTML ones. */
const ROUTES = ['/', '/portfolio', '/insights', '/spectrum', '/presence', '/digitaltwin', '/connect', '/news', '/news/immortal-dragons-news-and-updates', '/news/immortal-dragons-milestones-and-portfolio', '/podcast', '/podcast/long-talk', '/podcast?c=lt', '/podcast/54', '/podcast/12', '/podcast/6', '/spectrum/disease-management', '/spectrum/influence-network', '/about', '/no-such-page-xyz', '/manifest.webmanifest', '/manifest.json', '/site.webmanifest'];
const FEED = 'https://feed.xyzfm.space/6cxxmuh36xcc';
/** Properties his answers remove although his site serves them: 12b, "if I never put it in the website, then you shouldn't put it in" (the founding year). */
const BY_ANSWER = ['foundingDate'];
/** An address his site answers with a server error is no reference (his /podcast/long-talk: 500). */
const judged = (want) => want && want.status < 500;

const decode = (s) => (s ?? '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'");
const metaOf = (html, key) => { const re = new RegExp(`<meta[^>]+(?:name|property)="${key.replace(/[.:]/g, '\\$&')}"[^>]*>`, 'i'); const tag = (html.match(re) || [])[0]; return tag ? decode((tag.match(/content="([^"]*)"/) || [])[1]) : null; };
const base = (u) => (u ? u.split('?')[0].split('/').pop() : null);
/** What an address says about itself. */
async function head(request, route) {
  let r = await request.get(`${SITE}${route}`, { maxRedirects: 0, failOnStatusCode: false });
  // A permanent redirect is followed once (the build's /podcast?c=lt goes to /podcast/long-talk): the head judged is the
  // page the visitor lands on, and the redirect is recorded.
  let via = null;
  if ([301, 308].includes(r.status()) && r.headers().location) { via = r.headers().location; r = await request.get(new URL(via, `${SITE}${route}`).href, { maxRedirects: 0, failOnStatusCode: false }); }
  const html = r.status() < 300 || r.status() >= 400 ? await r.text() : '';
  const ld = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)].flatMap((m) => { try { const j = JSON.parse(m[1]); return (Array.isArray(j) ? j : j['@graph'] ?? [j]).map((x) => `${x['@type']}{${Object.keys(x).filter((k) => !k.startsWith('@') && !BY_ANSWER.includes(k)).sort().join(',')}}`); } catch { return ['unparsed']; } }).sort();
  return {
    status: r.status(), via, type: r.headers()['content-type'] ?? '',
    title: decode((html.match(/<title[^>]*>([^<]*)<\/title>/) || [])[1] ?? null),
    'og:title': metaOf(html, 'og:title'), 'twitter:title': metaOf(html, 'twitter:title'),
    description: metaOf(html, 'description'), 'og:description': metaOf(html, 'og:description'), 'twitter:description': metaOf(html, 'twitter:description'),
    'og:image': metaOf(html, 'og:image'), 'twitter:image': metaOf(html, 'twitter:image'),
    'og:image:width': metaOf(html, 'og:image:width'), 'og:image:height': metaOf(html, 'og:image:height'), 'og:image:type': metaOf(html, 'og:image:type'),
    'theme-color': metaOf(html, 'theme-color'), 'twitter:card': metaOf(html, 'twitter:card'),
    feed: (html.match(/<link[^>]+type="application\/rss\+xml"[^>]*>/) || [null])[0] ? decode((html.match(/<link[^>]+type="application\/rss\+xml"[^>]*href="([^"]*)"/) || html.match(/<link[^>]+href="([^"]*)"[^>]*type="application\/rss\+xml"/) || [])[1] ?? 'present') : null,
    ld,
  };
}
const heads = new Map();
async function all(request) { if (!heads.size) for (const r of ROUTES) heads.set(r, await head(request, r)); return heads; }
/** Width and height of a JPEG from its SOF marker. */
function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  for (let i = 2; i < buf.length - 9;) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const m = buf[i + 1]; const len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

test.describe('the heads of every address, held to his site', () => {
  test('[SEO] reference: his site\'s heads (written only in reference mode)', { tag: '@guard', annotation: [...finding('reference mode for specs/http/head-reference.json')], }, async ({ request }) => {
    test.skip(!REF_OUT, 'reference mode only (IDLIFE_HEAD_REFERENCE=<file>, on his site)');
    const routes = Object.fromEntries(await all(request));
    writeFileSync(REF_OUT, `${JSON.stringify({ about: 'His site\'s heads per address (specs/http/owner-head.spec.mjs holds a build to them), taken in reference mode (IDLIFE_HEAD_REFERENCE=<file>) on the original.', measured: { date: new Date().toLocaleDateString('en-CA'), site: SITE }, routes }, null, 1)}\n`);
  });

  test('[SEO] entering at each of the 23 addresses gives exactly his title, og:title and twitter:title, and /about his unknown-address answer (5i, 2A)', {
    tag: ['@guard'], annotation: [WAITING, ...finding(his('5i follow yours'), his('2A'), 'the content worker\'s titles-compare.txt, 2026-11-18'), ...plan('SEO-06')],
  }, async ({ request }) => {
    test.skip(Boolean(REF_OUT), 'reference mode');
    const rows = [];
    for (const [route, h] of await all(request)) {
      if (isDecidedManifest(route, h.status, h.type)) continue; // a decided difference: lib/head-decided.mjs manifest
      const want = REF.routes[route]; if (!want) { rows.push(`${route}: no reference`); continue; } if (!judged(want)) continue;
      if (h.status !== want.status) rows.push(`${route}: answers ${h.status} (his: ${want.status})`);
      for (const k of ['title', 'og:title', 'twitter:title']) if (h[k] !== want[k]) rows.push(`${route} ${k}: "${h[k]}" (his: "${want[k]}")`);
    }
    expect(rows, measured(rows.slice(0, 10).join('; ') || `${ROUTES.length} addresses titled as his`, 'every status, title, og:title and twitter:title his, character for character')).toEqual([]);
  });

  test('[SEO] every description (meta, og, twitter) is his own, word for word and uncut, and none where he has none (12b\'s rule)', {
    tag: ['@guard'], annotation: [WAITING, ...finding(his('b. Founding year 2024 (in hidden data): correct, and may it be stated? -> 2023.Dec. It is correct but if I never put it in the website, then you shouldn\'t put it in.'), 'Q11 "A": text not on the page is written only from words already on it; his site has a description everywhere'), ...plan('SEO-06')],
  }, async ({ request }) => {
    test.skip(Boolean(REF_OUT), 'reference mode');
    const rows = [];
    for (const [route, h] of await all(request)) {
      if (isDecidedManifest(route, h.status, h.type)) continue; // a decided difference: lib/head-decided.mjs manifest
      const want = REF.routes[route]; if (!judged(want)) continue;
      for (const k of ['description', 'og:description', 'twitter:description']) if (h[k] !== want[k]) rows.push(`${route} ${k}: ${h[k] === null ? 'none' : `"${h[k].slice(0, 50)}…"`} (his: ${want[k] === null ? 'none' : `"${want[k].slice(0, 50)}…"`})`);
    }
    expect(rows, measured(rows.slice(0, 8).join('; ') || 'every description his', 'his descriptions, word for word; none where he has none')).toEqual([]);
  });

  test('[SEO] share pictures: his cover as a 1200x630 JPEG served by the build and declared as such, the shows\' and episodes\' own pictures kept, none where he has none; theme-color #f0f0f0', {
    tag: ['@guard'], annotation: [WAITING, ...finding('the owner, 2026-11-18, Q9: "A" (link previews and the home-screen icon from his logo and cover, no new wording; the phone browser bar in his colour)'), ...plan('SEO-07')],
  }, async ({ request }) => {
    test.skip(Boolean(REF_OUT), 'reference mode');
    const rows = []; const checked = new Map();
    for (const [route, h] of await all(request)) {
      if (isDecidedManifest(route, h.status, h.type)) continue; // a decided difference: lib/head-decided.mjs manifest
      const want = REF.routes[route]; if (!judged(want) || h.status >= 400) continue;
      if (h['theme-color'] !== '#f0f0f0') rows.push(`${route}: theme-color ${h['theme-color']}`);
      // A picture the build serves itself as a declared 1200x630 JPEG (the cover, a show's picture).
      const servedJpeg = async (k, g) => {
        const path = new URL(g, SITE).pathname; const url = `${SITE}${path}`;
        if (!checked.has(url)) { const r = await request.get(url, { failOnStatusCode: false }); const body = r.ok() ? await r.body() : Buffer.alloc(0); checked.set(url, { status: r.status(), type: r.headers()['content-type'] ?? '', size: jpegSize(body) }); }
        const c = checked.get(url);
        if (c.status !== 200 || !/image\/jpeg/.test(c.type) || c.size?.w !== 1200 || c.size?.h !== 630) rows.push(`${route} ${k}: ${path} on the build answers ${c.status} ${c.type} ${c.size ? `${c.size.w}x${c.size.h}` : 'not a JPEG'}`);
        if (k === 'og:image' && (h['og:image:width'] !== '1200' || h['og:image:height'] !== '630' || h['og:image:type'] !== 'image/jpeg')) rows.push(`${route}: og:image declared ${h['og:image:width']}x${h['og:image:height']} ${h['og:image:type']}`);
      };
      for (const k of ['og:image', 'twitter:image']) {
        const w = want[k]; const g = h[k];
        if (!w) {
          // A decided difference (lib/head-decided.mjs showPicture): an episode he gives no picture carries its show's.
          if (g && /^\/podcast\/\d+$/.test(route) && DECIDED_HEAD.showPicture.path.test(new URL(g, SITE).pathname)) await servedJpeg(k, g);
          else if (g) rows.push(`${route} ${k}: ${g} (his: none)`);
          continue;
        }
        if (/id-life-cover/.test(base(w))) {
          if (!g) { rows.push(`${route} ${k}: none (his: his cover)`); continue; }
          // A decided difference (lib/head-decided.mjs cover): served by the build itself, under its own name.
          if (base(g) !== DECIDED_HEAD.cover.file) rows.push(`${route} ${k}: ${base(g)} (his cover is served by the build as ${DECIDED_HEAD.cover.file})`);
          await servedJpeg(k, g);
        } else if (base(g) !== base(w)) rows.push(`${route} ${k}: ${base(g)} (his: ${base(w)})`);
      }
    }
    expect([...new Set(rows)], measured([...new Set(rows)].slice(0, 8).join('; ') || 'every share picture as his, the cover a 1200x630 JPEG on the build; theme-color #f0f0f0', 'his pictures, the cover as a declared 1200x630 JPEG served by the build, none where he has none; theme-color #f0f0f0')).toEqual([]);
  });

  // His twitter:card is in the stored reference since 2026-11-21 (tests/scripts/head-reference-twitter-card-2026-11-21.mjs).
  test('[SEO] twitter:card is his on every kind of address (home, a section, /news, an article, /podcast, episodes with and without a picture), summary_large_image where the build gives a picture he does not', {
    tag: ['@guard'], annotation: [...finding('the lead, 2026-11-21: twitter:card held on every route kind; the one decided difference (lib/head-decided.mjs twitterCardLarge): large where there is a picture, as on an episode he gives none that now carries its show\'s'), ...plan('SEO-07')],
  }, async ({ request }) => {
    test.skip(Boolean(REF_OUT), 'reference mode');
    const rows = []; const seen = [];
    const KINDS = ['/', '/portfolio', '/news', '/news/immortal-dragons-news-and-updates', '/podcast', '/podcast/12', '/podcast/54'];
    const heads = await all(request);
    for (const route of KINDS) {
      const want = REF.routes[route]; const h = heads.get(route);
      if (!want || !('twitter:card' in want)) { rows.push(`${route}: no twitter:card in the stored reference`); continue; }
      if (!judged(want)) continue;
      // The decided case: the build gives a picture where he gives none, so the card is the large one.
      const decided = !want['og:image'] && h['og:image'];
      const expected = decided ? DECIDED_HEAD.twitterCardLarge.value : want['twitter:card'];
      if (h['twitter:card'] !== expected) rows.push(`${route}: twitter:card ${h['twitter:card'] ?? 'none'} (wanted ${expected ?? 'none'}${decided ? ', the build gives a picture he does not' : ', his'})`);
      else seen.push(`${route} ${h['twitter:card'] ?? 'none'}${decided ? ' (decided: a picture he does not give)' : ''}`);
    }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'his twitter:card on every kind of address; summary_large_image where the build gives a picture he does not')).toEqual([]);
  });

  test('[SEO] /podcast/rss answers 307 to the show\'s feed, and the feed link is in the head of /podcast and not of Long Talk\'s pages', {
    tag: ['@guard'], annotation: [WAITING, ...finding('the owner, 2026-11-18, Q22: "you have it from apple" (the feed found in Apple\'s directory)'), ...plan('SEO-05')],
  }, async ({ request }) => {
    test.skip(Boolean(REF_OUT), 'reference mode');
    const rows = [];
    const r = await request.get(`${SITE}/podcast/rss`, { maxRedirects: 0, failOnStatusCode: false });
    if (r.status() !== 307 || r.headers().location !== FEED) rows.push(`/podcast/rss answers ${r.status()} ${r.headers().location ?? ''} (wanted 307 to ${FEED})`);
    const h = await all(request);
    if (!h.get('/podcast').feed) rows.push('/podcast: no feed link in the head');
    for (const lt of ['/podcast/long-talk', '/podcast?c=lt']) if (h.get(lt)?.feed) rows.push(`${lt}: a feed link in the head (${h.get(lt).feed})`);
    expect(rows, measured(rows.join('; ') || `307 to the feed; the link on /podcast (${h.get('/podcast').feed}), none on Long Talk's`, '307 to the feed; the feed link on /podcast, not on Long Talk\'s pages')).toEqual([]);
  });

  test('[SEO] structured data by origin: on every address, exactly the JSON-LD types and properties his site serves there', {
    tag: ['@guard'], annotation: [WAITING, ...finding(his('b. Founding year 2024 (in hidden data): correct, and may it be stated? -> 2023.Dec. It is correct but if I never put it in the website, then you shouldn\'t put it in.'), 'the lead, 2026-11-18: what 4540 serves there stays; what it does not serve is absent'), ...plan('CON-16')],
  }, async ({ request }) => {
    test.skip(Boolean(REF_OUT), 'reference mode');
    const rows = [];
    for (const [route, h] of await all(request)) {
      if (isDecidedManifest(route, h.status, h.type)) continue; // a decided difference: lib/head-decided.mjs manifest
      const want = REF.routes[route]; if (!judged(want) || h.status >= 400) continue;
      const extra = h.ld.filter((x) => !want.ld.includes(x)); const missing = want.ld.filter((x) => !h.ld.includes(x));
      if (extra.length || missing.length) rows.push(`${route}: ${extra.length ? `not his: ${extra.join(' ').slice(0, 120)}` : ''}${missing.length ? ` missing: ${missing.join(' ').slice(0, 120)}` : ''}`);
    }
    expect(rows, measured(rows.slice(0, 8).join('; ') || 'every address\'s structured data as his', 'his JSON-LD types and properties on every address, nothing more, nothing less')).toEqual([]);
  });
});
