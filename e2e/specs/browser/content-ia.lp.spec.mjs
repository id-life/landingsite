// Content a visitor can READ with JavaScript on, and navigation between the page families
// (laptop and phone). visibleText() excludes hidden SEO layers, sr-only and aria-hidden text.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, openExperience, tree, visibleText, waitScrollIdle } from '../../lib/experience.mjs';
import { waitStable } from '../../lib/phone.mjs';
import { SECTIONS, SITE } from '../../lib/site.mjs';


test.describe('content visible with JavaScript on', () => {
  // Retired 2026-11-16, overruled by the owner: '[CON] the fund key facts are visible somewhere in the home experience'
  // asked for facts the original keeps off the page (llms.txt, the hidden profile). "do not add new text that I never
  // present before" (STATUS.md, round i).

  // Not counted for CON-05 since 2026-11-20: overruled by the owner, 2026-11-16, on the sentence added to the hero: "Remove it too"; the owner, 2026-11-16: "do not add new text that I never present before and do not move text across pages" (CON-05 A1 and A2, overruled whole). Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[CON] the hero shows exactly one visible HTML h1 naming the fund', { tag: '@target', annotation: [...finding('content-ia#9: the Mission section has no mission; the only fixed line is a WebGL texture', 'gsap-scroll#27')] }, async ({ page }) => {
    await openExperience(page, '/');
    const h1s = await page.evaluate(() => { const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing'); return [...document.querySelectorAll('h1')].filter((h) => {
      const r = h.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || hidden(h)) return false;
      let q = h; while (q) { const c = getComputedStyle(q); if (+c.opacity < 0.5 || c.visibility === 'hidden') return false; q = q.parentElement; }
      return true;
    }).map((h) => h.textContent.trim().slice(0, 60)); });
    const ok = h1s.length === 1 && /immortal dragons|longevity|fund|不朽真龙/i.test(h1s[0]);
    expect(ok, measured(`${h1s.length} visible h1 on the hero (${h1s.join(' | ') || 'none'})`, 'exactly 1, naming the fund')).toBe(true);
  });

  test('[CON] Connect shows the four value statements and the investment criteria', { tag: '@target', annotation: finding('content-ia#8: values and criteria never render on Connect') }, async ({ page }) => {
    await openExperience(page, '/connect');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('connect_page');
    if ((await tree(page)) === 'desktop') await waitScrollIdle(page, { quietMs: 1500 }); else await waitStable(page, { quietMs: 1000 });
    const text = await visibleText(page);
    const want = { 'A New Dawn': /A New Dawn/i, 'As an Evangelist': /As an Evangelist/i, 'A Moral Endeavor': /A Moral Endeavou?r/i, 'A Virtuous Cycle': /A Virtuous Cycle/i, 'Pre-Seed to Series-A': /Pre-?Seed to Series-?A/i, '$100m': /\$\s?100\s?m/i };
    const missing = Object.entries(want).filter(([, re]) => !re.test(text)).map(([k]) => k);
    expect(missing, measured(`missing on Connect: ${missing.join(', ') || 'none'}`, 'all six visible')).toEqual([]);
  });

  test('[CON] Connect shows the contact email as a mailto link', { tag: '@target', annotation: finding('content-ia#8: the email is not a link') }, async ({ page }) => {
    await openExperience(page, '/connect');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('connect_page');
    if ((await tree(page)) === 'desktop') await waitScrollIdle(page, { quietMs: 1500 }); else await waitStable(page, { quietMs: 1000 });
    const n = await page.evaluate(() => { const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing'); return [...document.querySelectorAll('a[href^="mailto:"]')].filter((a) => { const r = a.getBoundingClientRect(); if (hidden(a)) return false; let q = a; while (q) { const c = getComputedStyle(q); if (+c.opacity < 0.1 || c.visibility === 'hidden') return false; q = q.parentElement; } return r.width > 4 && r.height > 4 && r.top >= 0 && r.bottom <= innerHeight; }).length; });
    expect(n, measured(`${n} visible mailto links on Connect`, '>= 1')).toBeGreaterThanOrEqual(1);
  });

  test('[SEO] the Digital Twin headline exists as text or as an accessible name', { tag: '@target', annotation: finding('content-ia#16, assets-images-fonts#26: the headline is an image with alt=""') }, async ({ page }) => {
    await openExperience(page, '/digitaltwin');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('twin_page');
    const r = await page.evaluate(() => {
      // The HEADLINE, not any mention: a visible heading element, or the title image/svg named for it.
      // (Body copy mentions "digital twin" on the desktop tree, which says nothing about the headline.)
      const root = document.getElementById('twin_page') ?? document.body;
      const shown = (e) => { const b = e.getBoundingClientRect(); return b.width > 2 && b.bottom > 0 && b.top < innerHeight; };
      const text = [...root.querySelectorAll('h1, h2, [role="heading"]')].some((h) => shown(h) && /digital\s*twin|数字孪生/i.test(h.innerText));
      // The phone deck's headline is /svgs/twin/mobile/title-page.svg, which "twin/title" alone missed.
      const titles = [...root.querySelectorAll('img[src*="twin/title"], img[src*="twin/mobile/title"], svg[class*="title" i], [role="img"]')].filter(shown);
      const named = titles.some((e) => /digital\s*twin|数字孪生/i.test(`${e.getAttribute('alt') ?? ''} ${e.getAttribute('aria-label') ?? ''} ${e.querySelector?.('title')?.textContent ?? ''}`));
      return { text, named, titles: titles.length };
    });
    expect(r.text || r.named, measured(`headline as a visible heading: ${r.text}, as an accessible name: ${r.named} (${r.titles} title images on screen)`, 'either')).toBe(true);
  });

  test('[NAV] every portfolio tile is a real link', { tag: '@target', annotation: finding('content-ia#6: three tiles are dead clicks; tiles are divs', 'quality-hygiene-a11y#4') }, async ({ page }) => {
    await openExperience(page, '/portfolio');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('portfolio_page');
    const r = await page.evaluate(() => {
      const titles = [...document.querySelectorAll('.fund-title, #portfolio_page h4')].filter((t) => t.getBoundingClientRect().width > 0);
      return { total: titles.length, linked: titles.filter((t) => t.closest('a[href]')).length };
    });
    expect(r.total, 'portfolio tiles on screen').toBeGreaterThan(0);
    expect(r.linked, measured(`${r.linked}/${r.total} visible portfolio tiles sit inside an <a href>`, `all ${r.total}`)).toBe(r.total);
  });
});

const FAMILIES = ['/', '/news', '/podcast', '/podcast/56', '/news/immortal-dragons-news-and-updates', '/spectrum/disease-management', '/spectrum/influence-network'];

test.describe('navigation between page families', () => {
  test('[NAV] the header logo links to / in the same tab on every page family', { tag: '@target', annotation: [...finding('content-ia#5, routing-nav-state#6: four unrelated headers; the logo is not a link everywhere'), ...plan('NAV-04')] }, async ({ page }) => {
    const bad = [];
    // The home page left this test on 2026-11-18 (round q): the owner, answer 5b, "5b swap logo" (there a click on the
    // logo swaps his two logos: specs/browser/owner-1a-alternation.lp.spec.mjs). The content page families keep it.
    for (const p of FAMILIES.slice(1)) {
      if (p === '/') await openExperience(page, '/');
      else { await page.goto(`${SITE}${p}`); await page.waitForLoadState('load'); }
      const ok = await page.evaluate(() => [...document.querySelectorAll('a[href]')].some((a) => {
        const u = new URL(a.href, location.href);
        const r = a.getBoundingClientRect();
        return u.origin === location.origin && u.pathname === '/' && r.top < 120 && r.width > 8 && r.height > 8 && a.target !== '_blank' && a.querySelector('svg, img');
      }));
      if (!ok) bad.push(p);
    }
    const n = FAMILIES.length - 1;
    expect(bad.length, measured(`${n - bad.length}/${n} content page families have a same-tab logo link to / (missing: ${bad.join(', ')})`, `${n}/${n}`)).toBe(0);
  });

  // Rewritten 2026-11-20 (the lead). It asked for the six section links on every content page; his News and Podcast
  // pages carry none (NAV-04 A1, overruled whole: the owner, 2026-11-16, "I need all my original menu items to be on
  // top"). His Spectrum tool pages draw none either, but serve them in a hidden nav (`<nav class="sr-only"
  // aria-label="Main">`, his server-rendered summary), and their ID.LIFE opens / in a new tab (his SpectrumHeader:
  // window.open('/', '_blank')). Both sites read by the layout worker: the recorded comparison
  // The build is having his hidden nav put back by origin. "Served" is the HTML the server sends; "drawn" is on screen.
  test('[NAV] the Spectrum tool pages serve his hidden nav: his six section links in the served HTML, none drawn, and ID.LIFE opens one new tab at /', { tag: '@target', annotation: [...finding('the lead, 2026-11-20: his tool pages serve a hidden nav with the six section links and open / in a new tab from ID.LIFE; 417b90d serves no nav there'), ...plan('NAV-04')] }, async ({ page, context, request }) => {
    const SIX = SECTIONS.filter((s) => s.href !== '/').map((s) => s.href);
    // The subscribe popup opens by itself (5c) and would take the ID.LIFE press on the second page.
    await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', String(Date.now())); } catch {} });
    const res = [];
    for (const p of ['/spectrum/disease-management', '/spectrum/influence-network']) {
      const html = await (await request.get(`${SITE}${p}`)).text();
      const navs = [...html.matchAll(/<nav\b[^>]*>([\s\S]*?)<\/nav>/g)].map((m) => [...m[1].matchAll(/href="([^"]+)"/g)].map((h) => h[1].replace(/^https?:\/\/[^/]+/, '')));
      const served = Math.max(0, ...navs.map((hs) => SIX.filter((h) => hs.includes(h)).length));
      await page.goto(`${SITE}${p}`, { waitUntil: 'load' });
      await page.waitForTimeout(1500);
      const drawn = await page.evaluate((six) => { const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing'); return [...document.querySelectorAll('a[href]')].filter((a) => six.includes(new URL(a.href).pathname)).filter((a) => { const r = a.getBoundingClientRect(); if (r.width <= 2 || r.height <= 2 || hidden(a)) return false; for (let q = a; q && q !== document.documentElement; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false; } return true; }).length; }, SIX);
      const opened = [];
      const onPage = (pg) => opened.push(pg);
      context.on('page', onPage);
      await page.getByText('ID.LIFE', { exact: true }).filter({ visible: true }).first().click({ timeout: 10_000 }).catch(() => {});
      await page.waitForTimeout(2000);
      context.off('page', onPage);
      const tabs = await Promise.all(opened.map(async (pg) => { await pg.waitForLoadState('domcontentloaded').catch(() => {}); const u = new URL(pg.url()); return `${u.host === new URL(SITE).host ? '' : u.host}${u.pathname}`; }));
      for (const pg of opened) await pg.close().catch(() => {});
      res.push({ p, served, drawn, tabs, stayed: new URL(page.url()).pathname === p });
    }
    const bad = res.filter((r) => r.served < 6 || r.drawn > 0 || r.tabs.length !== 1 || r.tabs[0] !== '/' || !r.stayed);
    expect(bad.length, measured(res.map((r) => `${r.p}: served nav with ${r.served}/6 section links, ${r.drawn} drawn; ID.LIFE opened ${r.tabs.length} tab(s) [${r.tabs.join(', ')}], page stayed ${r.stayed}`).join('; '), 'served: a nav with his six section links; drawn: none; ID.LIFE opens one new tab at /, the page stays')).toBe(0);
  });

  test('[NAV] Insights section cards are real anchors', { tag: '@target', annotation: finding('content-ia#7, seo-geo-code#5, quality-hygiene-a11y#5: cards use onClick + window.open') }, async ({ page }) => {
    await openExperience(page, '/insights');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('insights_page');
    const r = await page.evaluate(() => {
      const hs = [...document.querySelectorAll('#insights_page h3, .page-container-mobile:not(.hidden) h3')].filter((h) => h.getBoundingClientRect().width > 0 && h.textContent.trim().length > 8);
      return { total: hs.length, linked: hs.filter((h) => h.closest('a[href]')).length };
    });
    expect(r.total, 'Insights cards on screen').toBeGreaterThan(0);
    expect(r.linked, measured(`${r.linked}/${r.total} card headings inside an <a href>`, `all ${r.total}`)).toBe(r.total);
  });

  test('[NAV] internal navigation never opens a new tab (Insights VIEW ALL)', { tag: '@target', annotation: finding('quality-hygiene-a11y#5, routing-nav-state#6: window.open for internal pages') }, async ({ page, context }, info) => {
    test.skip(info.project.name === 'phone', 'the phone Insights section has no VIEW ALL control (observed 2026-11-15)');
    await openExperience(page, '/insights');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('insights_page');
    const pagesBefore = context.pages().length;
    const btn = page.getByText(/^view all$/i).filter({ visible: true }).first();
    await expect(btn).toBeVisible({ timeout: 10_000 });
    const popup = context.waitForEvent('page', { timeout: 4000 }).catch(() => null);
    await btn.click();
    const opened = await popup;
    const newTabs = context.pages().length - pagesBefore;
    if (opened) await opened.close();
    expect(newTabs, measured(`${newTabs} new tab(s) after VIEW ALL (${opened ? new URL(opened.url()).pathname : 'none'}); this tab at ${new URL(page.url()).pathname}`, '0 new tabs')).toBe(0);
  });
});
