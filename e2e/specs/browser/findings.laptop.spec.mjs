// Targets for critical/high code-audit findings (RUN/analysis/INDEX.md) not covered elsewhere,
// measured from outside on the laptop profile.
import { test, expect } from '../../lib/fixtures.mjs';
import { siteFetch } from '../../lib/preview-bypass.mjs';
import { finding, kb, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, measureScroll, openExperience, waitScrollIdle } from '../../lib/experience.mjs';
import { weigh } from '../../lib/weight.mjs';
import { belowFold } from '../../lib/models.mjs';
import { ANALYTICS_BUILD, ANALYTICS_SKIP, SECTIONS, SITE } from '../../lib/site.mjs';

test.describe('findings (laptop)', () => {
  test('[PERF] the first visit does not fetch below-the-fold 3D models (Digital Twin, jellyfish)', { tag: '@target', annotation: finding('analysis assets-images-fonts#2, gl-3d#1, perf-bundle#2: the loader waits for every Three.js asset') }, async ({ visit }) => {
    const v = await visit('/');
    const models = v.requests.filter((r) => belowFold(r.url));
    const w = await weigh(models);
    expect(models.length, measured(`${models.length} model/HDR requests, ${kb(w.total)} KB (${models.map((m) => m.url.split('/').pop()).join(', ')})`, '0 before the visitor reaches those sections')).toBe(0);
  });

  test('[PERF] the experience is interactive (nav shown) within 3 s of navigation', { tag: ['@target', '@timing'], annotation: finding('analysis perf-bundle#2: global loader + ~2 s scripted delay', 'RUN/summary.json load times') }, async ({ visitCold }) => {
    const v = await visitCold('/');
    expect(v.ready, v.readyError).toBe(true);
    expect(v.readyMs, measured(`${v.readyMs} ms to loader gone + nav visible (cold assets; cdn images and audio stubbed; fibre, M4)`, '<= 3000 ms')).toBeLessThanOrEqual(3000);
  });

  test('[NAV] a horizontal trackpad swipe (deltaX only) does not jump a section', { tag: '@target', annotation: finding('analysis gsap-scroll#4: 0.01 threshold on deltaY, no axis check') }, async ({ page }) => {
    await openExperience(page, '/');
    await waitScrollIdle(page);
    const r = await measureScroll(page, async () => { await page.mouse.move(720, 450); await page.mouse.wheel(240, 2); }, { quietMs: 1200 });
    const sec = await activeSection(page);
    expect(sec, measured(`deltaX 240 / deltaY 2: scrollY ${r.from} -> ${r.to}, section ${sec}`, 'vision_page (no jump)')).toBe('vision_page');
  });

  test('[NAV] ctrl+wheel (pinch zoom) does not jump a section', { tag: '@target', annotation: finding('analysis gsap-scroll#4: no ctrlKey check') }, async ({ page }) => {
    await openExperience(page, '/');
    await waitScrollIdle(page);
    const r = await measureScroll(page, async () => {
      await page.mouse.move(720, 450);
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, 120);
      await page.keyboard.up('Control');
    }, { quietMs: 1200 });
    const sec = await activeSection(page);
    expect(sec, measured(`ctrl+wheel: scrollY ${r.from} -> ${r.to}, section ${sec}`, 'vision_page (no jump)')).toBe('vision_page');
  });

  // Replaces '[NAV] the primary nav links to News and Podcast', overruled by the owner on 2026-11-16 ("I need all my
  // original menu items to be on top"): the original's seven items, in one row at the top, and nothing added to it.
  test('[NAV] from 1240 px wide the header shows the original seven menu items in one row at the top, and no others', { tag: '@target', annotation: [...finding('the owner, 2026-11-16: "I need all my original menu items to be on top"'), ...plan('NAV-04')] }, async ({ page }) => {
    await openExperience(page, '/');
    const rows = [];
    for (const width of [1240, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(800);
      rows.push({ width, ...(await page.evaluate(() => {
        // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
        const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
        const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || hidden(e)) return false; for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.1) return false; } return true; };
        const nav = document.querySelector('#nav') ?? document.querySelector('header nav');
        const items = nav ? [...nav.querySelectorAll('a[href]')].filter(vis).filter((a) => !a.querySelector('svg') || a.textContent.trim()) : [];
        const labels = items.map((a) => a.textContent.trim().replace(/\s+/g, ' '));
        const tops = items.map((a) => Math.round(a.getBoundingClientRect().top));
        return { labels, oneRow: tops.length > 0 && Math.max(...tops) - Math.min(...tops) <= 4, top: tops.length ? Math.min(...tops) : null };
      })) });
    }
    const SEVEN = [/^mission/i, /^portfolio/i, /^insights/i, /^spectrum/i, /^presence/i, /^digital twin/i, /^connect/i];
    const ok = (r) => r.labels.length === 7 && SEVEN.every((re, i) => re.test(r.labels[i])) && r.oneRow && r.top !== null && r.top < 120;
    expect(rows.filter((r) => !ok(r)).map((r) => r.width), measured(rows.map((r) => `${r.width}: ${r.labels.length} items [${r.labels.join(' | ')}]${r.oneRow ? '' : ', not one row'}, top ${r.top}`).join('; '), 'exactly the seven original items, in order, one row, near the top, at every width')).toEqual([]);
  });

  test('[DATA] one Google tag pathway, not GTM and gtag side by side', { tag: '@target', annotation: [...finding('analysis analytics-code#6: GTM container + direct gtag share one dataLayer'), ...plan('DATA-08')] }, async ({ visit }) => {
    test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
    const v = await visit('/');
    const gtm = v.requests.some((r) => /googletagmanager\.com\/gtm\.js/.test(r.url));
    const gtag = v.requests.some((r) => /googletagmanager\.com\/gtag\/js/.test(r.url));
    expect(gtm && gtag, measured(`gtm.js loaded: ${gtm}, gtag/js loaded: ${gtag}`, 'only one of them')).toBe(false);
  });

  test('[NAV] the /spectrum tool header is not covered by an invisible desktop nav', { tag: '@target', annotation: finding('analysis routing-nav-state#10: invisible desktop nav overlays the /spectrum/* header') }, async ({ page }) => {
    await page.goto(`${SITE}/spectrum/disease-management`);
    await page.waitForLoadState('load');
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('table').length), { timeout: 20_000 }).toBeGreaterThan(0);
    const covered = await page.evaluate(() => {
      let n = 0; let total = 0;
      for (let y = 20; y <= 90; y += 35) for (let x = 40; x < innerWidth; x += 120) {
        total += 1;
        const el = document.elementFromPoint(x, y); if (!el) continue;
        let q = el; while (q) { if (+getComputedStyle(q).opacity < 0.1) { n += 1; break; } q = q.parentElement; }
      }
      return { n, total };
    });
    expect(covered.n, measured(`${covered.n}/${covered.total} header points hit an invisible element`, '0')).toBe(0);
  });

  test('[SEO] the home page holds no zero-height block of hidden text after hydration', { tag: '@target', annotation: finding('analysis seo-geo-code#2: zero-height block filled by JS with a 1,047-word stale article') }, async ({ page }) => {
    await openExperience(page, '/');
    // A zero-height block hides its text only when it clips it (overflow hidden or clip on either axis, as the
    // finding's wrapper did). A zero-height container with overflow visible, such as the experience's <main>, shows
    // its children: walk into it instead of counting it.
    const blocks = await page.evaluate(() => {
      const out = [];
      const clips = (cs) => /hidden|clip/.test(`${cs.overflowX} ${cs.overflowY}`);
      const walk = (el) => { for (const c of el.children) { const r = c.getBoundingClientRect(); const cs = getComputedStyle(c); const len = (c.textContent || '').trim().length; if (len > 1000 && r.height <= 1 && cs.display !== 'none' && clips(cs)) { out.push(`${c.tagName.toLowerCase()}${c.id ? `#${c.id}` : ''} ${len}`); continue; } walk(c); } };
      walk(document.body);
      return out;
    });
    const chars = blocks.reduce((a, b) => a + Number(b.split(' ')[1]), 0);
    expect(blocks.length, measured(`${blocks.length} zero-height clipping blocks, ${chars} chars${blocks.length ? ` (${blocks.slice(0, 3).join(', ')})` : ''}`, '0')).toBe(0);
  });

  test('[SEO] /news links to the GEO articles listed in the sitemap', { tag: '@target', annotation: finding('analysis seo-geo-code#4: GEO articles at /news/[id] are orphaned, reachable only via sitemap and llms.txt') }, async ({ page }) => {
    await page.goto(`${SITE}/news`);
    await page.waitForLoadState('load');
    await expect.poll(() => page.locator('h3').count(), { timeout: 15_000 }).toBeGreaterThan(3);
    const slugs = ['/news/immortal-dragons-news-and-updates', '/news/immortal-dragons-milestones-and-portfolio'];
    const linked = await page.evaluate((s) => s.filter((p) => [...document.querySelectorAll('a[href]')].some((a) => new URL(a.href).pathname === p)), slugs);
    expect(linked.length, measured(`${linked.length}/${slugs.length} GEO articles linked from /news`, `${slugs.length}/${slugs.length}`)).toBe(slugs.length);
  });

  test('[PERF] /podcast ships under 250 KB of JavaScript', { tag: '@target', annotation: finding('analysis perf-bundle#8, #10: article and podcast pages load 478-602 kB gzip of JS') }, async ({ visit }) => {
    const v = await visit('/podcast');
    const w = await weigh(v.requests, { filter: (r) => r.type === 'script' });
    expect(w.total, measured(`${kb(w.total)} KB of script over ${w.count} files`, '250 KB')).toBeLessThan(250e3);
  });
  test('[PERF] p5 ships once', { tag: '@target', annotation: [...finding('perf-bundle#3: two full copies of p5 (2.0 MB minified) load on the home page'), ...plan('PERF-05')] }, async ({ visit }) => {
    const v = await visit('/');
    const scripts = [...new Set(v.requests.filter((r) => r.type === 'script' && r.url.startsWith(SITE)).map((r) => r.url))];
    // A p5 build mentions p5.Vector dozens of times; each chunk that does is one copy of the library.
    const where = new Set();
    for (const u of scripts) {
      // Reads only: GET of the site's own JS chunks (small, served from the browser run's cache anyway).
      const body = await (await siteFetch(u)).text();
      if ((body.match(/p5\.Vector/g) ?? []).length >= 10) where.add(u.split('/').pop().split('?')[0]);
    }
    const copies = where.size;
    expect(copies, measured(`${copies} p5 copies (${[...where].join(', ')})`, '<= 1')).toBeLessThanOrEqual(1);
  });

  test('[PERF] the Presence map has at most 200 SVG circles and does not grow on hover', { tag: '@target', annotation: finding('perf-bundle#9: a 3,085-circle world map compiled into JSX and re-rendered on every mousemove') }, async ({ page }) => {
    await openExperience(page, '/presence');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('engagement_page');
    const count = () => page.evaluate(() => document.querySelectorAll('#engagement_page svg circle, svg circle').length);
    const before = await count();
    await page.mouse.move(720, 450); await page.mouse.move(760, 480); await page.mouse.move(800, 420);
    const after = await count();
    expect({ few: before <= 200, stable: after <= before }, measured(`${before} circles before hover, ${after} after`, '<= 200 and no growth')).toEqual({ few: true, stable: true });
  });

});
