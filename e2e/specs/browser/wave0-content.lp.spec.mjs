// Wave-0 content-group items on laptop and phone: stale hidden text (SEO-02, CON-11), the Spectrum tool pages
// (NAV-10), real links for navigation (NAV-13) and the designed 404 page (ENG-07). Each test names its item.
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, openExperience, waitVisuallySettled } from '../../lib/experience.mjs';
import { SITE } from '../../lib/site.mjs';

const TOOLS = ['/spectrum/disease-management', '/spectrum/influence-network'];

test.describe('wave 0: hidden and stale content', () => {
  test('[SEO] the hydrated home page contains no "Boyang and RK"', { tag: '@target', annotation: [...finding('SEO-02, CON-11: a zero-height block fills with a stale 1,047-word article after hydration', 'seo-geo-code#2'), ...plan('SEO-02', 'CON-11')] }, async ({ page }) => {
    await openExperience(page, '/');
    await page.waitForTimeout(3000);
    const n = await page.evaluate(() => (document.documentElement.innerHTML.match(/Boyang and RK/gi) ?? []).length);
    expect(n, measured(`${n} occurrences of "Boyang and RK" in the hydrated DOM`, '0')).toBe(0);
  });
});

test.describe('wave 0: Spectrum tool pages', () => {
  test('[NAV] on each Spectrum tool page ID.LIFE opens / in a new tab, as on his, and no Tab stop is invisible', { tag: '@target', annotation: [...finding('NAV-10: the tool pages inherit the experience layout; an invisible desktop nav overlays their header', 'routing-nav-state#10'), ...plan('NAV-10')] }, async ({ page, context }, info) => {
    test.skip(info.project.name !== 'laptop', 'desktop keyboard and header');
    test.setTimeout(180_000);
    const bad = [];
    for (const path of TOOLS) {
      await page.goto(`${SITE}${path}`, { waitUntil: 'load' });
      await page.waitForTimeout(2500);
      // Keyboard: walk 40 Tab stops; a focused element whose effective opacity is under 0.1 is invisible.
      await page.locator('body').click({ position: { x: 5, y: 300 } }).catch(() => {});
      const hidden = new Set();
      for (let i = 0; i < 40; i += 1) {
        await page.keyboard.press('Tab');
        const h = await page.evaluate(() => {
          const e = document.activeElement;
          if (!e || e === document.body) return null;
          let o = 1; for (let q = e; q; q = q.parentElement) o *= +getComputedStyle(q).opacity;
          return o < 0.1 ? `${e.tagName.toLowerCase()} "${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 20)}"` : null;
        });
        if (h) hidden.add(h);
      }
      if (hidden.size) bad.push(`${path}: ${hidden.size} invisible Tab stops (${[...hidden].slice(0, 3).join(', ')})`);
      // The ID.LIFE exit: the top-right <a href="/"> named ID.LIFE (the page's only way back). It must be
      // visible and win the hit test at its centre (the experience nav's invisible Subscribe box covered it).
      const exit = page.getByRole('link', { name: /^\s*id\.?life\s*$/i }).first();
      if (!(await exit.count())) { bad.push(`${path}: no link named ID.LIFE`); continue; }
      const covered = await exit.evaluate((el) => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return hit && !el.contains(hit) ? `${hit.tagName}.${String(hit.className).slice(0, 30)}` : null; });
      if (covered) bad.push(`${path}: the ID.LIFE link is covered by ${covered}`);
      const tabs0 = context.pages().length;
      const popup = context.waitForEvent('page', { timeout: 3000 }).catch(() => null);
      await exit.click({ force: true }).catch((e) => bad.push(`${path}: click failed (${e.message.slice(0, 60)})`));
      const opened = await popup;
      await page.waitForTimeout(2500);
      const where = new URL(page.url()).pathname;
      // Since 2026-11-20 ID.LIFE opens / in a new tab, as on his tool pages (his SpectrumHeader: window.open('/',
      // '_blank')), put back by origin at the lead's word (c043aa8); NAV-10 A2's "the same tab" is recorded as overruled.
      if (!opened) bad.push(`${path}: ID.LIFE opened no new tab (this tab is at ${where})`);
      else { const at = new URL(opened.url()).pathname; if (at !== '/') bad.push(`${path}: ID.LIFE opened a tab at ${at}, not /`); await opened.close(); }
      if (where !== path) bad.push(`${path}: after the ID.LIFE press this tab left the page (${where})`);
    }
    expect(bad.length, measured(`${bad.length} problems (${bad.join('; ')})`, '0')).toBe(0);
  });
});

test.describe('wave 0: navigation uses real links', () => {
  test('[NAV] Cmd-click and middle-click on each nav item open a new tab and keep this URL', { tag: '@target', annotation: [...finding('NAV-13: nav items are click handlers; modifier and middle clicks are swallowed'), ...plan('NAV-13')] }, async ({ page, context }, info) => {
    test.skip(info.project.name !== 'laptop', 'desktop nav');
    test.setTimeout(180_000);
    await openExperience(page, '/');
    const items = page.locator('#nav a.nav-item');
    const n = await items.count();
    expect(n, 'nav items').toBeGreaterThan(3);
    const bad = [];
    for (let i = 0; i < n; i += 1) {
      const label = (await items.nth(i).innerText()).trim().split(/\s+/)[0];
      for (const how of ['cmd', 'middle']) {
        const url0 = page.url();
        const popup = context.waitForEvent('page', { timeout: 3000 }).catch(() => null);
        if (how === 'cmd') await items.nth(i).click({ modifiers: ['Meta'] }); else await items.nth(i).click({ button: 'middle' });
        const opened = await popup;
        await page.waitForTimeout(800);
        if (!opened) bad.push(`${label} ${how}: no new tab`);
        else await opened.close();
        if (page.url() !== url0) { bad.push(`${label} ${how}: this tab moved to ${new URL(page.url()).pathname}`); await openExperience(page, '/'); }
      }
    }
    expect(bad.length, measured(`${bad.length}/${n * 2} clicks wrong (${bad.slice(0, 4).join('; ')})`, '0')).toBe(0);
  });

  test('[NAV] every Insights VIEW ALL is a real link', { tag: '@target', annotation: [...finding('NAV-13: VIEW ALL is a div with an onClick'), ...plan('NAV-13')] }, async ({ page }, info) => {
    await openExperience(page, '/insights');
    if (info.project.name === 'laptop') await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('insights_page');
    await page.waitForTimeout(2500);
    const r = await page.evaluate(() => {
      const views = [...document.querySelectorAll('body *')].filter((e) => /^view all$/i.test(e.textContent.trim()) && e.getBoundingClientRect().width > 0 && ![...e.children].some((c) => /^view all$/i.test(c.textContent.trim())));
      return views.map((v) => { const a = v.closest('a[href]'); return a ? new URL(a.href, location.href).pathname : null; });
    });
    expect(r.length, 'VIEW ALL controls on /insights').toBeGreaterThan(0);
    const missing = r.filter((x) => !x).length;
    expect(missing, measured(`${missing}/${r.length} VIEW ALL controls are not inside an <a href> (links: ${r.filter(Boolean).join(', ') || 'none'})`, '0')).toBe(0);
  });
});

test.describe('wave 0: the 404 page', () => {
  test('[VIS] the 404 page passes axe color-contrast in light and dark mode', { tag: '@guard', annotation: [...finding('ENG-07: one designed not-found frame for every error (guard: the baseline 404 already passes, 2026-11-15)'), ...plan('ENG-07')] }, async ({ page }) => {
    const out = [];
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      const res = await page.goto(`${SITE}/this-page-does-not-exist-404-check`, { waitUntil: 'load' });
      await page.waitForTimeout(1500);
      await waitVisuallySettled(page);
      const ax = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      const nodes = ax.violations.reduce((a, v) => a + v.nodes.length, 0);
      out.push({ scheme, status: res?.status(), nodes, sample: ax.violations[0]?.nodes[0]?.target?.join(' ') ?? '' });
    }
    const bad = out.filter((o) => o.nodes > 0 || o.status !== 404);
    expect(bad.length, measured(out.map((o) => `${o.scheme}: HTTP ${o.status}, ${o.nodes} contrast failures${o.sample ? ` (${o.sample})` : ''}`).join('; '), 'HTTP 404 and 0 failures in both')).toBe(0);
  });
});
