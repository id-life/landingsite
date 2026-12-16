// Wave-1 roadmap items checked over HTTP (GET/HEAD only): headers, crawl files, new pages and raw HTML. Each test
// encodes an acceptance line of the item named in its plan() annotation, against the outcome, not one build.
import { httpTest as test, expect } from '../../lib/fixtures.mjs';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { getPage } from '../../lib/http-cache.mjs';
import { anchors, attr, bodyText, count, decode, meta, stripHidden, tags, title, visibleBodyText } from '../../lib/html.mjs';
import { IS_PROD, NOT_FOUND_PATH, ROUTES, SITE, SITE_REPO } from '../../lib/site.mjs';

const FAMILIES = ['/', '/news', '/podcast/56', NOT_FOUND_PATH];
const CJK = /[㐀-鿿]/;

/** The '## Pages' list of llms.txt: [{ text, path, line }] for every '- [text](url): line' entry. */
const llmsPages = (txt) => [...((txt ?? '').split(/^## Pages\s*$/m)[1] ?? '').split(/^## /m)[0].matchAll(/^- \[([^\]]+)\]\(([^)\s]+)\):\s*(.*)$/gm)]
  .map((m) => { let path; try { path = new URL(m[2], 'https://www.id.life').pathname.replace(/(.)\/$/, '$1'); } catch { path = m[2]; } return { text: m[1], path, line: m[3] }; });

test.describe('wave 1 over HTTP', () => {
  // ---------------- ENG-11: headers and disclosure ----------------
  test('[ENG] an enforced Content-Security-Policy on every page family, including the 404', { tag: '@target', annotation: [...finding('ENG-11: no CSP; Observatory B (75), its only failed test'), ...plan('ENG-11')] }, async ({ request }) => {
    const rows = [];
    for (const p of FAMILIES) {
      const { headers } = await getPage(request, p);
      const csp = headers['content-security-policy'] ?? '';
      rows.push({ p, enforced: /default-src|script-src/.test(csp), objectNone: /object-src\s+'none'/.test(csp), frameAncestors: /frame-ancestors/.test(csp) });
    }
    const bad = rows.filter((r) => !r.enforced || !r.objectNone || !r.frameAncestors).map((r) => `${r.p}${r.enforced ? '' : ' no enforced CSP'}${r.objectNone ? '' : " no object-src 'none'"}${r.frameAncestors ? '' : ' no frame-ancestors'}`);
    expect(bad, measured(bad.join('; ') || 'all enforced', "an enforced CSP with object-src 'none' and frame-ancestors on /, /news, /podcast/56 and a 404 (Report-Only does not count)")).toEqual([]);
  });

  test('[ENG] HSTS with includeSubDomains, COOP, CORP and no X-Powered-By on every page family', { tag: '@target', annotation: [...finding('ENG-11: HSTS without includeSubDomains, no COOP or CORP, x-powered-by: Next.js on /news, /podcast, /podcast/56'), ...plan('ENG-11')] }, async ({ request }) => {
    const bad = [];
    for (const p of FAMILIES) {
      const { headers: h } = await getPage(request, p);
      const miss = [];
      if (!/max-age=\d+.*includeSubDomains/i.test(h['strict-transport-security'] ?? '')) miss.push('HSTS includeSubDomains');
      if (!h['cross-origin-opener-policy']) miss.push('COOP');
      if (!h['cross-origin-resource-policy']) miss.push('CORP');
      if (h['x-powered-by']) miss.push(`x-powered-by: ${h['x-powered-by']}`);
      if (miss.length) bad.push(`${p}: ${miss.join(', ')}`);
    }
    expect(bad, measured(bad.join('; ') || 'all present', 'HSTS includeSubDomains (preload is the owner\'s call), COOP, CORP, no X-Powered-By')).toEqual([]);
  });

  // Not counted for ENG-11 since 2026-11-20: overruled by the lead's reading, 2026-11-20, of the owner, 2026-11-18 (waves/owner-qa.md, his full answers), 12b: "2023.Dec. It is correct but if I never put it in the website, then you shouldn't put it in.": a security.txt with a published contact is content he never put on the site. The lead tells him; it is added on his word, and this entry is then removed.. Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[ENG] /.well-known/security.txt is RFC 9116 valid: text/plain, one Contact or more, exactly one Expires within a year', { tag: '@target', annotation: [...finding('ENG-11: /.well-known/security.txt returns 404; no sanctioned reporting channel')] }, async ({ request }) => {
    const { status, headers, html } = await getPage(request, '/.well-known/security.txt');
    const contacts = (html.match(/^Contact:\s*\S+/gim) ?? []).length;
    const expires = [...html.matchAll(/^Expires:\s*(\S+)/gim)].map((m) => Date.parse(m[1]));
    const days = expires.length === 1 ? (expires[0] - Date.now()) / 864e5 : NaN;
    const ok = status === 200 && /text\/plain/.test(headers['content-type'] ?? '') && contacts >= 1 && expires.length === 1 && days > 0 && days < 366;
    expect(ok, measured(`HTTP ${status} ${headers['content-type'] ?? ''}; ${contacts} Contact, ${expires.length} Expires${Number.isFinite(days) ? ` (${Math.round(days)} days ahead)` : ''}`, '200 text/plain, >= 1 Contact, exactly one Expires 1-365 days ahead')).toBe(true);
  });

  // ---------------- DATA-01: GPC ----------------
  test('[DATA] /.well-known/gpc.json declares Global Privacy Control support', { tag: '@target', annotation: [...finding('DATA-01: /.well-known/gpc.json returns 404; GPC is not honoured'), ...plan('DATA-01')] }, async ({ request }) => {
    const { status, headers, html } = await getPage(request, '/.well-known/gpc.json');
    let gpc = null; try { gpc = JSON.parse(html).gpc; } catch { /* not JSON */ }
    expect({ status, json: /json/.test(headers['content-type'] ?? ''), gpc }, measured(`HTTP ${status} ${headers['content-type'] ?? ''} gpc=${gpc}`, '200 application/json {"gpc": true}')).toEqual({ status: 200, json: true, gpc: true });
  });

  // ---------------- CON-01: retired 2026-11-16 (round i, part 2), overruled by the owner ----------------
  // '[CON] /about is a server-rendered page with one visible h1 and a key-facts list (legal name, Singapore, Fund I size
  // with an as-of date)', '[CON] every key fact and investment theme of /llms.txt is visible text on /about', '[CON] the
  // home page links to /about in its raw HTML and /about is in the sitemap' and '[CON] /about: one h1, a dl containing
  // Singapore and the fund size, a <time datetime>, and linked from / in raw HTML' asked for a page of text the original
  // never showed. The owner: "do not add new text that I never present before". The UAT links to /about nowhere
  // (wave1-restored.all.spec.mjs guards that no page does); whether /about stays is the owner's call (the inventory's
  // owner page lists it).

  // Narrowed 2026-11-16 (round i, part 2): it was '[CON] founder, Fund I size and portfolio count agree across /about,
  // the Organization JSON-LD and /llms.txt'. /about is out (see above); what it still protects, unobjected, is that the
  // two crawler-facing copies of the facts agree.
  test('[CON] the founder agrees between the Organization JSON-LD and /llms.txt', { tag: '@target', annotation: [...finding('CON-16: facts are copied by hand into llms.txt, JSON-LD and pages with "keep in sync" comments; the copies drift'), ...plan('CON-16')] }, async ({ request }) => {
    const llms = (await getPage(request, '/llms.txt')).html;
    const founder = (llms.match(/^-\s*Founder:\s*(.+)$/mi)?.[1]?.trim() ?? '').split(/[,(]/)[0].trim();
    const ld = [];
    for (const m of (await getPage(request, '/')).html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
      try { const j = JSON.parse(m[1]); ld.push(...(Array.isArray(j) ? j : j['@graph'] ?? [j])); } catch { /* reported by the JSON-LD guard */ }
    }
    const org = ld.find((o) => /Organization/.test(JSON.stringify(o['@type'] ?? '')));
    const ldFounder = [org?.founder].flat().map((p) => p?.name).filter(Boolean);
    expect(Boolean(founder) && ldFounder.includes(founder), measured(`llms.txt founder "${founder}"; JSON-LD founder [${ldFounder.join(', ')}]`, 'the same founder in both')).toBe(true);
  });

  // Guards since 2026-11-15 (green 3x on UAT 3be6cc3). Together with the hidden-text budget below they replaced
  // '[SEO] the home page HTML carries the fund description in text', whose bar (once > 2,000 characters) protected
  // the hidden layer itself; CON-01's acceptance names this one as its replacement. STATUS.md records the retirement.
  // Narrowed 2026-11-16, overruled by the owner: it was '[CON] / shows the definitional h1 and a visible <a href="/about">'.
  // The statement and the link were added to the hero; the owner: "Remove it too", "do not add new text that I never
  // present before". What it still protects: / keeps one h1 that names the fund in its server HTML, as the original
  // did (visually hidden there; hidden text is held to its budget by the guard below).
  test('[SEO] the server HTML of / has exactly one h1, and it names the fund', { tag: '@guard', annotation: [...finding('CON-01, SEO-02: one h1 that names the fund on /; the owner rules out showing added text'), ...plan('SEO-02')] }, async ({ request }) => {
    const { html } = await getPage(request, '/');
    const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => decode(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim());
    expect({ h1: h1s.length, names: h1s.some((t) => /Immortal Dragons|不朽真龙/.test(t)) }, measured(`h1 in the server HTML: ${JSON.stringify(h1s.slice(0, 3))}`, 'exactly one, naming the fund')).toEqual({ h1: 1, names: true });
  });

  // The ceiling that keeps hidden text from coming back now that the old home guard is retired: what stays hidden
  // after CON-01 is only the PageSEOContent / PortfolioSEO summaries (CON-01 acceptance; baseline 10,362 / 3,046 /
  // 5,974 by probes/SEO/classify-ssr.mjs, which hides by the same techniques as lib/html.mjs hidesContent). 3be6cc3
  // measures 750 / 904 / 930: / sits exactly on its budget, so any added hidden text on / turns this red.
  test('[CON] hidden text in the raw HTML stays within the CON-01 budgets (/ 750, /portfolio 1,100, /presence 1,050 characters)', { tag: '@guard', annotation: [...finding('CON-01: the seven experience routes ship 2,864 words and 3,425 CJK characters only in sr-only or zero-height wrappers'), ...plan('CON-01')] }, async ({ request }) => {
    const budget = { '/': 750, '/portfolio': 1100, '/presence': 1050 };
    const rows = [];
    for (const [p, max] of Object.entries(budget)) {
      const { html } = await getPage(request, p);
      const hidden = Math.max(0, bodyText(html).length - visibleBodyText(html).length);
      rows.push({ p, hidden, max });
    }
    const over = rows.filter((r) => r.hidden > r.max).map((r) => r.p);
    expect(over, measured(rows.map((r) => `${r.p} ${r.hidden.toLocaleString('en-US')}`).join(', '), '/ <= 750, /portfolio <= 1,100, /presence <= 1,050 hidden characters')).toEqual([]);
  });

  // ---------------- CON-05: retired 2026-11-16, overruled by the owner ----------------
  // '[CON] the raw HTML of / shows a visible h1 with the brand and a sentence calling it a longevity fund': the hero
  // statement it asked for was removed at the owner's word ("Remove it too"; STATUS.md, round i).

  // ---------------- SEO-06: titles and descriptions ----------------
  // Retired 2026-11-18 (round q), overruled by the owner, answer 5i: "5i follow yours" (his tab titles exactly, bilingual labels included). Held by
  // specs/http/owner-answers.spec.mjs.

  // Not counted for SEO-06 since 2026-11-20: overruled by the lead's ruling "by origin" of 2026-11-18, resting on the owner, 2026-11-18 (waves/owner-qa.md, his full answers), 12b: "2023.Dec. It is correct but if I never put it in the website, then you shouldn't put it in.": his keywords meta stays and his own page descriptions stay word for word. It supersedes the lead's earlier reading of Q11 A for page descriptions (Q11 A is kept for picture descriptions). when it was told to him is the lead's record, not stated to the suite writer.. Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[SEO] no keywords meta, and every description is 70-170 characters (Chinese 35-90)', { tag: '@target', annotation: [...finding('SEO-06: a 470-character home description, one keywords array pasted into 11 files')] }, async ({ request }) => {
    const bad = [];
    for (const r of ROUTES) {
      const { html } = await getPage(request, r.path);
      const kw = meta(html, 'name', 'keywords');
      const d = meta(html, 'name', 'description') ?? '';
      const [lo, hi] = CJK.test(d) && (d.match(/[㐀-鿿]/g)?.length ?? 0) > d.length / 3 ? [35, 90] : [70, 170];
      if (kw !== null) bad.push(`${r.path} keywords`);
      if (d.length < lo || d.length > hi) bad.push(`${r.path} description ${d.length}`);
    }
    expect(bad, measured(`${bad.length} problems (${bad.slice(0, 5).join('; ')})`, 'no keywords meta; descriptions 70-170 characters (35-90 for Chinese)')).toEqual([]);
  });

  // ---------------- llms.txt Pages list (one content source, CON-16 / CON-01) ----------------
  // The Pages list of /llms.txt and each page's meta description are both generated from src/content: a page whose
  // description says something else is a second, hand-kept copy. Markdown links in a line compare as their text.
  // Moved from CON-16 to SEO-11 on 2026-11-20: CON-16 (the typed content layer) does not promise it; SEO-11 (wave 3, "llms.txt generated from the fact source") does. His site reads the same (2 of 13 lines differ, / and /podcast, on 4540 and on 417b90d). Moved at the lead's word, 2026-11-20. (scripts/plan-moves-2026-11-20e.mjs)
  test('[SEO] every page in the /llms.txt Pages list carries that line as its meta description', { tag: '@target', annotation: [...finding('CON-16: llms.txt, JSON-LD and page metadata are separate hand-kept copies'), ...plan('SEO-11')] }, async ({ request }) => {
    const pages = llmsPages((await getPage(request, '/llms.txt')).html);
    const norm = (s) => decode(s ?? '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
    const diff = [];
    for (const p of pages) {
      const { status, html } = await getPage(request, p.path);
      const d = status === 200 ? meta(html, 'name', 'description') : null;
      const a = norm(p.line); const b = norm(d);
      if (a !== b) {
        let i = 0; while (i < a.length && a[i] === b[i]) i += 1;
        const at = Math.max(0, i - 15);
        diff.push(`${p.path} from char ${i}: llms "...${a.slice(at, i + 35)}" vs meta "...${b.slice(at, i + 35)}"`);
      }
    }
    expect({ pages: pages.length > 0, diff }, measured(`${pages.length} pages listed; ${diff.length} differ (${diff.slice(0, 3).join('; ')})`, 'every listed page has that line as its meta description')).toEqual({ pages: true, diff: [] });
  });

  // Not counted for CON-01 since 2026-11-20: overruled by the owner, 2026-11-18 (waves/owner-qa.md, his full answers): "2A" (/about is removed). Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[CON] /llms.txt lists /about in its Pages list', { tag: '@target', annotation: [...finding('CON-01: /about is the fund profile, yet the llms.txt page list an assistant reads first does not name it')] }, async ({ request }) => {
    const pages = llmsPages((await getPage(request, '/llms.txt')).html);
    const about = pages.find((p) => p.path === '/about');
    expect(Boolean(about), measured(`Pages list: ${pages.map((p) => p.path).join(', ') || 'none'}`, 'an entry for /about')).toBe(true);
  });

  // ---------------- SEO-09: the second show gets a path ----------------
  test('[SEO] /podcast?c=lt moves permanently to /podcast/long-talk, which answers 200 with a self-referencing canonical', { tag: '@target', annotation: [...finding('SEO-09: Long Talk lives on a query string (/podcast?c=lt) listed in the sitemap as canonical'), ...plan('SEO-09')] }, async ({ request }) => {
    const res = await request.get(`${SITE}/podcast?c=lt`, { maxRedirects: 0, failOnStatusCode: false });
    const loc = res.headers().location ?? '';
    const to = loc ? new URL(loc, SITE) : null;
    let target = { status: 0, canonical: '' };
    if (to) { const g = await request.get(`${SITE}${to.pathname}${to.search}`, { maxRedirects: 0, failOnStatusCode: false }); const html = await g.text(); target = { status: g.status(), canonical: tags(html, 'link').map((t) => (/rel=["']canonical["']/i.test(t) ? attr(t, 'href') : null)).find(Boolean) ?? '' }; }
    // 308 exactly (permanentRedirect), compared by path: next start writes localhost into Location on 127.0.0.1.
    const ok = res.status() === 308 && to?.pathname === '/podcast/long-talk' && !to.search && target.status === 200 && /\/podcast\/long-talk$/.test(target.canonical);
    expect(ok, measured(`/podcast?c=lt -> ${res.status()} ${loc || '(no location)'}; target ${target.status}, canonical ${target.canonical || 'none'}`, '308 to /podcast/long-talk (no query), which answers 200 with canonical /podcast/long-talk')).toBe(true);
  });

  // ---------------- SEO-04: IndexNow ----------------
  test('[SEO] an IndexNow key file is served at the site root', { tag: '@target', annotation: [...finding('SEO-04: nothing pushes new episodes to IndexNow or Baidu'), ...plan('SEO-04')] }, async ({ request }) => {
    const pub = join(SITE_REPO, 'public');
    const keys = existsSync(pub) ? readdirSync(pub).filter((n) => /^[a-zA-Z0-9-]{8,128}\.txt$/.test(n) && readFileSync(join(pub, n), 'utf8').trim() === n.replace(/\.txt$/, '')) : [];
    let served = false;
    if (keys[0]) { const { status, html } = await getPage(request, `/${keys[0]}`); served = status === 200 && html.trim() === keys[0].replace(/\.txt$/, ''); }
    expect({ keyFile: keys.length > 0, served }, measured(keys[0] ? `key file ${keys[0]} served: ${served}` : 'no IndexNow key file in public/ (a <key>.txt whose content is its name)', 'a key file, served with its key')).toEqual({ keyFile: true, served: true });
  });

  // The key the w1-pages branch commits (public/ab6643c5854d53f045ecab30cb563b8a.txt). Production and local builds
  // are checked apart: the production file is what IndexNow fetches; a local build proves the file ships.
  const INDEXNOW_KEY = 'ab6643c5854d53f045ecab30cb563b8a';
  test('[SEO] production serves the IndexNow key file with exactly its key', { tag: '@target', annotation: [...finding('SEO-04: nothing pushes new episodes to IndexNow; the key file must be live on www.id.life'), ...plan('SEO-04')] }, async ({ request }) => {
    test.skip(!IS_PROD, 'production only: the key file IndexNow fetches is the one on https://www.id.life');
    const res = await request.get(`${SITE}/${INDEXNOW_KEY}.txt`, { maxRedirects: 0, failOnStatusCode: false });
    const body = (await res.text()).trim();
    expect({ status: res.status(), exact: body === INDEXNOW_KEY }, measured(`HTTP ${res.status()}, body ${body === INDEXNOW_KEY ? 'is the key' : `"${body.slice(0, 40)}"`}`, '200 and exactly the key')).toEqual({ status: 200, exact: true });
  });

  test('[SEO] this build serves the IndexNow key file with exactly its key', { tag: '@target', annotation: [...finding('SEO-04: the IndexNow key file must ship with the site (public/<key>.txt)'), ...plan('SEO-04')] }, async ({ request }) => {
    test.skip(IS_PROD, 'production is checked by the production-only test above');
    const res = await request.get(`${SITE}/${INDEXNOW_KEY}.txt`, { maxRedirects: 0, failOnStatusCode: false });
    const body = (await res.text()).trim();
    expect({ status: res.status(), exact: body === INDEXNOW_KEY }, measured(`HTTP ${res.status()}, body ${body === INDEXNOW_KEY ? 'is the key' : `"${body.slice(0, 40)}"`}`, '200 and exactly the key')).toEqual({ status: 200, exact: true });
  });

  // ---------------- PERF-10 / PERF-16: caching and compression ----------------
  test('[PERF] /podcast and /news are cacheable at the edge (no private or no-store)', { tag: '@target', annotation: [...finding("PERF-10: /podcast reads searchParams and renders per request: 'private, no-cache, no-store'"), ...plan('PERF-10')] }, async ({ request }) => {
    const rows = [];
    for (const p of ['/podcast', '/news']) { const { headers } = await getPage(request, p); rows.push(`${p}: ${headers['cache-control'] ?? 'none'}`); }
    const bad = rows.filter((r) => /private|no-store/.test(r));
    expect(bad, measured(rows.join('; '), 'public, s-maxage or ISR (no private, no no-store)')).toEqual([]);
  });

  test('[PERF] API JSON, the twin environment HDR and the world map SVG are served compressed', { tag: '@target', annotation: [...finding('PERF-16: the HDR and all API JSON travel uncompressed'), ...plan('PERF-16')] }, async ({ request }) => {
    const urls = ['https://id-platform.id.life/podcast/list', 'https://resources.id.life/env/neutral.hdr', `${SITE}/svgs/engagement/world-map.svg`];
    const rows = [];
    for (const u of urls) {
      // GET for the small JSON and SVG (next start compresses GET but not HEAD); HEAD for the 755 KB HDR.
      const r = await (/\.hdr$/.test(u) ? request.head(u, { headers: { 'accept-encoding': 'gzip, br' }, failOnStatusCode: false }) : request.get(u, { headers: { 'accept-encoding': 'gzip, br' }, failOnStatusCode: false }));
      rows.push({ u: u.replace(/^https?:\/\//, ''), status: r.status(), enc: r.headers()['content-encoding'] ?? '' });
    }
    const bad = rows.filter((r) => r.status !== 404 && !/gzip|br|zstd/.test(r.enc));
    expect(bad.map((r) => `${r.u} ${r.status} ${r.enc || 'uncompressed'}`), measured(rows.map((r) => `${r.u}: ${r.enc || 'none'}`).join('; '), 'gzip or br on all three')).toEqual([]);
  });
});
