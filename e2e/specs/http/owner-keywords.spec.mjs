// The keywords meta of every page is his (the lead, 2026-11-19, from the answers checker of a95e876: the build drops
// the keywords meta his site serves on all 55 pages; his rule on text: what he served stays, nothing he never served).
// His site's keywords per page are taken in reference mode (IDLIFE_KEYWORDS_REFERENCE=<file>, on his site) into
// specs/http/keywords-reference.json, for every address of his sitemap. A build is held to it for every address of its
// own sitemap: the same keywords, character for character, and none where he has none.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { SITE, TESTS_DIR } from '../../lib/site.mjs';

const WAITING = { type: 'waited', description: 'the keywords meta put back (merged in merge/w1-b4 f0d9a03, not built on 4583 a95e876)' };
const REF_FILE = join(TESTS_DIR, 'specs', 'http', 'keywords-reference.json');
const REF = existsSync(REF_FILE) ? JSON.parse(readFileSync(REF_FILE, 'utf8')) : { pages: {} };
const REF_OUT = process.env.IDLIFE_KEYWORDS_REFERENCE;
const decode = (s) => (s ?? '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'");
const keywordsOf = (html) => { const tag = (html.match(/<meta[^>]+name="keywords"[^>]*>/i) || [])[0]; return tag ? decode((tag.match(/content="([^"]*)"/) || [])[1]) : null; };
/** The paths of a site's sitemap (its <loc> addresses, by path and query). */
async function sitemapPaths(request) {
  const r = await request.get(`${SITE}/sitemap.xml`, { failOnStatusCode: false });
  const xml = r.status() === 200 ? await r.text() : '';
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => { try { const u = new URL(decode(m[1])); return `${u.pathname}${u.search}`; } catch { return null; } }).filter(Boolean);
}
async function keywords(request, path) {
  const r = await request.get(`${SITE}${path}`, { failOnStatusCode: false });
  return { status: r.status(), keywords: r.status() < 400 ? keywordsOf(await r.text()) : null };
}

test('[SEO] reference: his site\'s keywords meta for every address of his sitemap (written only in reference mode)', { tag: '@guard', annotation: [...finding('reference mode for specs/http/keywords-reference.json')] }, async ({ request }) => {
  test.skip(!REF_OUT, 'reference mode only (IDLIFE_KEYWORDS_REFERENCE=<file>, on his site)');
  const pages = {};
  for (const p of await sitemapPaths(request)) pages[p] = await keywords(request, p);
  writeFileSync(REF_OUT, `${JSON.stringify({ about: 'His site\'s keywords meta per address of his sitemap (specs/http/owner-keywords.spec.mjs holds a build to them), taken in reference mode (IDLIFE_KEYWORDS_REFERENCE=<file>) on the original.', measured: { date: new Date().toLocaleDateString('en-CA'), site: SITE }, pages }, null, 1)}\n`);
});

/** A build address that serves one of his under its new name (SEO-09: Long Talk at /podcast/long-talk; his sitemap lists
 *  /podcast?c=lt, which the build sends there with a permanent redirect, and his /podcast/long-talk answers 500). */
const HIS_ADDRESS = { '/podcast/long-talk': '/podcast?c=lt' };

test('[SEO] every address of the sitemap carries his keywords meta, character for character (none where he has none)', {
  tag: ['@guard'], annotation: [WAITING, ...finding('the answers checker of a95e876, 2026-11-19 (C8, item b): the keywords meta his site serves on all 55 pages is missing on the build'), ...plan('SEO-06')],
}, async ({ request }) => {
  test.skip(Boolean(REF_OUT), 'reference mode');
  const paths = await sitemapPaths(request);
  const rows = []; let same = 0;
  if (!paths.length) rows.push('no sitemap addresses');
  for (const p of paths) {
    const want = REF.pages[p] ?? REF.pages[HIS_ADDRESS[p]];
    if (!want) { rows.push(`${p}: not in his sitemap (no reference)`); continue; }
    const got = await keywords(request, p);
    if (got.keywords !== want.keywords) rows.push(`${p}: ${got.keywords === null ? 'no keywords meta' : `"${got.keywords.slice(0, 60)}"`} (his: ${want.keywords === null ? 'none' : `"${want.keywords.slice(0, 60)}"`})`);
    else same += 1;
  }
  expect(rows, measured(rows.length ? `${rows.length} of ${paths.length} addresses: ${rows.slice(0, 6).join('; ')}${rows.length > 6 ? '; ...' : ''}` : `${same} addresses, every keywords meta his`, 'every sitemap address with his keywords meta, character for character')).toEqual([]);
});
