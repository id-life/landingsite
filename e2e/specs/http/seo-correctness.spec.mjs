// SEO/GEO correctness over HTTP (no browser): entity facts agree across copies, JSON-LD correctness,
// description length, article dates, podcast data, sitemap completeness, og:image format, retired URLs,
// and analytics leftovers in the server HTML.
import { httpTest as test, expect } from '../../lib/fixtures.mjs';
import { finding, kb, measured, plan } from '../../lib/annotate.mjs';
import { getPage } from '../../lib/http-cache.mjs';
import { anchors, bodyText, count, jsonLd, linkRel, meta, stripHidden } from '../../lib/html.mjs';
import { ANALYTICS_BUILD, ANALYTICS_SKIP, ROUTES, SITE } from '../../lib/site.mjs';
import { DECIDED_HEAD } from '../../lib/head-decided.mjs';

const parseLd = (html) => jsonLd(html).flatMap((b) => { try { const j = JSON.parse(b); return Array.isArray(j) ? j : [j]; } catch { return []; } });
const walkLd = (node, fn) => { if (!node || typeof node !== 'object') return; fn(node); for (const v of Object.values(node)) { if (Array.isArray(v)) v.forEach((x) => walkLd(x, fn)); else if (typeof v === 'object') walkLd(v, fn); } };

test.describe('SEO correctness', () => {
  test('[SEO] the portfolio list agrees across /portfolio JSON-LD, llms.txt and the milestones article', { tag: '@target', annotation: finding('seo-geo-code#7, content-ia#10: entity facts live in 10+ places and contradict each other') }, async ({ request }) => {
    const llms = (await getPage(request, '/llms.txt')).html;
    const section = (llms.split(/^## Portfolio\s*$/m)[1] ?? '').split(/^## /m)[0];
    const fromLlms = [...section.matchAll(/^- (?:\[([^\]]+)\]\([^)]*\)|([^:\n]+)):/gm)].map((m) => (m[1] ?? m[2]).trim());
    const ld = parseLd((await getPage(request, '/portfolio')).html);
    const fromLd = []; let stated = null;
    for (const n of ld) walkLd(n, (x) => { if (x['@type'] === 'ItemList' && x.numberOfItems) stated = x.numberOfItems; if (x['@type'] === 'Organization' && x.name && !/immortal dragons/i.test(x.name)) fromLd.push(x.name.trim()); });
    const article = bodyText((await getPage(request, '/news/immortal-dragons-milestones-and-portfolio')).html).toLowerCase();
    const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ');
    const a = new Set(fromLlms.map(norm)); const b = new Set(fromLd.map(norm));
    const onlyLlms = [...a].filter((x) => !b.has(x)); const onlyLd = [...b].filter((x) => !a.has(x));
    const notInArticle = [...a].filter((x) => !article.includes(x));
    const ok = a.size > 0 && onlyLlms.length === 0 && onlyLd.length === 0 && notInArticle.length === 0 && (stated === null || stated === b.size);
    expect(ok, measured(`llms.txt ${a.size}, JSON-LD ${b.size} (numberOfItems ${stated}); only in llms: ${onlyLlms.join(', ') || '-'}; only in JSON-LD: ${onlyLd.join(', ') || '-'}; missing from the article: ${notInArticle.join(', ') || '-'}`, 'the same set everywhere')).toBe(true);
  });

  test('[SEO] JSON-LD uses https://www.id.life URLs only', { tag: '@target', annotation: finding('seo-geo-code#12: JSON-LD points to https://id.life (a redirect) instead of the canonical host') }, async ({ request }) => {
    const bad = [];
    for (const r of ROUTES) {
      for (const n of parseLd((await getPage(request, r.path)).html)) walkLd(n, (x) => { for (const v of Object.values(x)) if (typeof v === 'string' && /^https?:\/\/(id\.life|www\.id\.life)\b/.test(v) && !v.startsWith('https://www.id.life')) bad.push(`${r.path}: ${v.slice(0, 50)}`); });
    }
    const uniq = [...new Set(bad)];
    expect(uniq.length, measured(`${uniq.length} non-canonical id.life URLs in JSON-LD (${uniq.slice(0, 3).join('; ')})`, '0')).toBe(0);
  });

  test('[SEO] no press item in JSON-LD names AP or Yahoo as its publisher', { tag: '@target', annotation: finding('seo-geo-code#12: syndicated press releases typed as published by AP / Yahoo') }, async ({ request }) => {
    const bad = [];
    for (const r of ROUTES) for (const n of parseLd((await getPage(request, r.path)).html)) walkLd(n, (x) => { const p = x.publisher?.name ?? (typeof x.publisher === 'string' ? x.publisher : ''); if (/associated press|\bAP\b|yahoo/i.test(p)) bad.push(`${r.path}: ${p}`); });
    const uniq = [...new Set(bad)];
    expect(uniq.length, measured(`${uniq.length} (${uniq.slice(0, 3).join('; ')})`, '0')).toBe(0);
  });

  // Not counted for SEO-06 since 2026-11-20: overruled by the lead's ruling "by origin" of 2026-11-18, resting on the owner, 2026-11-18 (waves/owner-qa.md, his full answers), 12b: "2023.Dec. It is correct but if I never put it in the website, then you shouldn't put it in.": his keywords meta stays and his own page descriptions stay word for word. It supersedes the lead's earlier reading of Q11 A for page descriptions (Q11 A is kept for picture descriptions). when it was told to him is the lead's record, not stated to the suite writer.. Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[SEO] the meta description is 50 to 160 characters on every route', { tag: '@target', annotation: [...finding('seo-geo-code#14: one 400+ character description reused everywhere')] }, async ({ request }) => {
    const res = [];
    for (const r of ROUTES) res.push({ p: r.path, n: (meta((await getPage(request, r.path)).html, 'name', 'description') ?? '').length });
    const bad = res.filter((x) => x.n < 50 || x.n > 160);
    expect(bad.length, measured(`${bad.length}/${res.length} routes outside 50-160 (${bad.slice(0, 4).map((x) => `${x.p}=${x.n}`).join(', ')})`, '0')).toBe(0);
  });

  test('[SEO] articles carry datePublished in JSON-LD and a visible date', { tag: '@target', annotation: finding('seo-geo-code#15: GEO articles have no publication date') }, async ({ request }) => {
    const res = [];
    for (const p of ['/news/immortal-dragons-news-and-updates', '/news/immortal-dragons-milestones-and-portfolio']) {
      const { html } = await getPage(request, p);
      let date = false; for (const n of parseLd(html)) walkLd(n, (x) => { if (x.datePublished) date = true; });
      const visible = /\b(20\d\d[-./]\d{1,2}[-./]\d{1,2}|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2},? 20\d\d)\b/i.test(bodyText(html).slice(0, 4000));
      res.push({ p, date, visible });
    }
    const bad = res.filter((r) => !r.date || !r.visible);
    expect(bad.length, measured(res.map((r) => `${r.p}: datePublished ${r.date}, visible date ${r.visible}`).join('; '), 'both on every article')).toBe(0);
  });

  test('[SEO] podcast episodes use duration, not timeRequired', { tag: '@target', annotation: finding('seo-geo-code#18: PodcastEpisode JSON-LD uses timeRequired') }, async ({ request }) => {
    let duration = false; let timeRequired = false;
    for (const n of parseLd((await getPage(request, '/podcast/56')).html)) walkLd(n, (x) => { if (x.duration) duration = true; if (x.timeRequired) timeRequired = true; });
    expect({ duration, timeRequired }, measured(`duration ${duration}, timeRequired ${timeRequired}`, 'duration, no timeRequired')).toEqual({ duration: true, timeRequired: false });
  });

  test('[SEO] every episode linked from /podcast is in sitemap.xml', { tag: '@guard', annotation: finding('seo-geo-code#10: sitemap completeness (observed complete on 2026-11-15)') }, async ({ request }) => {
    const linked = [...new Set(anchors((await getPage(request, '/podcast')).html).map((a) => a.href).filter((h) => /^\/podcast\/\d+$/.test(h ?? '')))];
    const sm = (await getPage(request, '/sitemap.xml')).html;
    const missing = linked.filter((h) => !sm.includes(`${new URL(SITE).host}${h}<`) && !sm.includes(`${h}</loc>`));
    expect(linked.length, 'episodes linked from /podcast').toBeGreaterThan(0);
    expect(missing.length, measured(`${missing.length}/${linked.length} linked episodes missing from the sitemap (${missing.slice(0, 4).join(', ')})`, '0')).toBe(0);
  });

  test('[SEO] og:image is a JPEG or PNG of 300 KB or less', { tag: '@target', annotation: finding('assets-images-fonts#16, seo-geo-code#19: og:image is WebP, which several link previewers do not render') }, async ({ request }) => {
    const urls = new Set();
    for (const r of ROUTES) { const u = meta((await getPage(request, r.path)).html, 'property', 'og:image'); if (u) urls.add(new URL(u, SITE).href); }
    const bad = [];
    for (const u of urls) {
      const res = await request.head(u, { failOnStatusCode: false });
      const type = res.headers()['content-type'] ?? ''; const len = Number(res.headers()['content-length'] ?? 0);
      if (!/image\/(jpeg|png)/.test(type) || len > 300e3) bad.push(`${u.split('/').pop()} ${type} ${kb(len)} KB`);
    }
    expect(bad.length, measured(`${bad.length}/${urls.size} og:images fail (${bad.join('; ')})`, 'JPEG or PNG, <= 300 KB')).toBe(0);
  });

  // /about left this test on 2026-11-18 (round q): the owner, answer 2A, "2A" (/about is removed); it answers 404 as on
  // his site, held by specs/http/owner-answers.spec.mjs.
  test('[SEO] retired URLs redirect permanently (/vision, /mission, /value)', { tag: '@target', annotation: [...finding('routing-nav-state#13: retired URLs have no redirect'), ...plan('ENG-07')] }, async ({ request }) => {
    const res = [];
    const bad = [];
    for (const p of ['/vision', '/mission', '/value']) {
      const r = await request.get(`${SITE}${p}`, { maxRedirects: 0, failOnStatusCode: false });
      const permanent = [301, 308].includes(r.status());
      res.push(`${p} ${r.status()}${r.headers().location ? ` -> ${r.headers().location}` : ''}`);
      if (!permanent) bad.push(p);
    }
    expect(bad, measured(res.join(', '), '301/308 for /vision, /mission and /value')).toEqual([]);
  });

  test('[DATA] no visit_id is baked into the server HTML', { tag: '@target', annotation: finding('analytics-code#12, perf-bundle#20, routing-nav-state#20, quality-hygiene-a11y#10: visit_id generated at build time, one value for every visitor') }, async ({ request }) => {
    const hits = [];
    for (const r of ROUTES) if (/visit_id/.test((await getPage(request, r.path)).html)) hits.push(r.path);
    expect(hits.length, measured(`${hits.length}/${ROUTES.length} routes carry visit_id in the HTML (${hits.slice(0, 3).join(', ')})`, '0')).toBe(0);
  });

  test('[PERF] no route preloads the Google tag scripts', { tag: '@target', annotation: [...finding('analytics-code#8, perf-bundle#17: both Google libraries preloaded at high priority'), ...plan('DATA-08')] }, async ({ request }) => {
    // Local and preview builds compile the Google tags out (no googletagmanager reference in the HTML at all,
    // checked 2026-11-15 on 127.0.0.1:4540), so the absence of a preload there says nothing about the defect.
    test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
    const hits = [];
    for (const r of ROUTES) if (linkRel((await getPage(request, r.path)).html, 'preload').some((l) => /googletagmanager/.test(l.href ?? ''))) hits.push(r.path);
    expect(hits.length, measured(`${hits.length}/${ROUTES.length} routes preload googletagmanager scripts`, '0')).toBe(0);
  });

  // The Draco half is retired by a decided difference (lib/head-decided.mjs dracoPrefetch, the lead 2026-11-21): the
  // build no longer uses the decoder (Meshopt models) and his home's two Draco prefetch tags are gone since 965ee5c, so
  // the bar is now that nothing fetches it early: no Draco preload or prefetch.
  test('[PERF] the home HTML preconnects to the API host and fetches no Draco decoder early (the decoder is no longer used)', { tag: '@target', annotation: finding('gl-3d#15, perf-bundle#19: no preconnect to id-platform.id.life, no Draco preload', DECIDED_HEAD.dracoPrefetch.why) }, async ({ request }) => {
    const { html } = await getPage(request, '/');
    const pre = [...linkRel(html, 'preconnect'), ...linkRel(html, 'dns-prefetch')].some((l) => /id-platform\.id\.life/.test(l.href ?? ''));
    const draco = [...linkRel(html, 'preload'), ...linkRel(html, 'prefetch')].some((l) => /draco/i.test(l.href ?? ''));
    expect({ pre, draco }, measured(`preconnect id-platform: ${pre}, an early Draco fetch: ${draco}`, 'a preconnect to id-platform.id.life; no Draco preload or prefetch')).toEqual({ pre: true, draco: false });
  });
});
