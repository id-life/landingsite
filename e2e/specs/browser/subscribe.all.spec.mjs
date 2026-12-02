// Subscribe popup and every routed subscribe form, on laptop, phone and tablet.
// Mailchimp is ONLY ever answered by route.fulfill mocks here (the safety fixture aborts any real
// list-manage request anyway); each test asserts its mock was hit.
// Forms (src/): Footer.tsx (desktop popup on /, /news, /podcast), FooterContact.tsx (desktop, Connect),
// NewsFooter.tsx (inline on /news), MobileFooter.tsx (phone popup on /, /news, /podcast),
// FooterContactContent.tsx (phone, Connect). AboutFooter.tsx lives in the unrouted _about folder.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { activeSection, openExperience, openSubscribePopup, POPUP_OPEN, waitScrollIdle } from '../../lib/experience.mjs';
import { deckOf, ORIGINAL, ORIGINAL_IS_LOCAL, SITE } from '../../lib/site.mjs';
import { mockNewsletter, newsletterHits } from '../../lib/newsletter.mjs';
import { dismissConsentIfShown } from '../../lib/consent.mjs';

const FORMS = 'content-ia#19, routing-nav-state#11, quality-hygiene-a11y#6, analytics-code#4';

// Both subscribe paths are mocked (lib/newsletter.mjs): Mailchimp's JSONP before ENG-09, POST /api/subscribe after.
const mockMailchimp = mockNewsletter;
const hitCount = newsletterHits;

// How to reach each form, per tree. Returns a locator for the <form>.
// The popup on / is opened through the header SUBSCRIBE control. /news and /podcast have no such
// control today, so there the auto-popup is allowed for this test (the dismissal flag is removed) and,
// if it does not appear, the page is scrolled to 70 % depth (where a fixed build may show it).
const POPUP_FORM = (page) => page.locator('.page-footer:has(h3:text-is("SUBSCRIBE")) form').first();
/** Visible forms that are not the popup (the popup is the .page-footer with the SUBSCRIBE heading). */
const inlineForms = (page) => page.locator('form[data-idlife-inline="1"]');
/** Mark the visible forms that are not inside the popup, so a plain CSS locator can address them. */
const markInline = (page) => page.evaluate(() => {
  let n = 0;
  for (const f of document.querySelectorAll('form')) {
    const pop = f.closest('.page-footer');
    const isPopup = pop && [...pop.querySelectorAll('h2,h3')].some((h) => /^\s*subscribe\s*$/i.test(h.textContent));
    const r = f.getBoundingClientRect();
    // Shown means a box under no transparent or hidden ancestor (it may be scrolled out of view).
    let shown = r.width > 10 && r.height > 10;
    for (let q = f; shown && q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.1) shown = false; }
    const on = !isPopup && shown;
    f.dataset.idlifeInline = on ? '1' : '0';
    if (on) n += 1;
  }
  return n;
});
const REACH = {
  popup: async (page, path) => {
    if (path === '/') {
      await openExperience(page, '/');
      await openSubscribePopup(page);
    } else {
      await page.addInitScript(() => { try { localStorage.removeItem('subscribe_popup_dismissed_v2'); } catch {} });
      await page.goto(`${SITE}${path}`);
      await page.waitForLoadState('load');
      // Since wave 0 (NAV-08) the prompt opens only on request: use a visible Subscribe button when the route
      // has one; before that, the popup opened by itself (or on scroll) once the dismissal key was cleared.
      const ask = page.getByRole('button', { name: /^\s*subscribe\s*$/i }).filter({ visible: true }).first();
      if (await ask.count()) await ask.click().catch(() => {});
      try { await expect.poll(() => page.evaluate(POPUP_OPEN), { timeout: 8000 }).toBe(true); } catch {
        await page.evaluate(() => window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * 0.7));
        await expect.poll(() => page.evaluate(POPUP_OPEN), { timeout: 12_000, message: 'the popup should be reachable on this route' }).toBe(true);
      }
    }
    return POPUP_FORM(page);
  },
  connectDesktop: async (page) => {
    await openExperience(page, '/connect');
    await expect.poll(() => activeSection(page), { timeout: 20_000 }).toBe('connect_page');
    await waitScrollIdle(page, { quietMs: 1500 });
    const form = page.locator('.page-footer-contact form').first();
    await expect(form).toBeInViewport({ timeout: 15_000 });
    return form;
  },
  // Phone Connect panel (MobileFooterContact > FooterContactContent): a form that is not the popup's.
  connectPhone: async (page) => {
    await openExperience(page, '/connect');
    // Answer a consent bar first. That tap lands outside the Connect panel, which closes it (a 250 ms exit animation
    // during which its form is still in the page): let the close finish before looking for the form.
    if (await dismissConsentIfShown(page, 6000)) await page.waitForTimeout(1000);
    const form = inlineForms(page);
    // From w1-data on, the phone Connect panel (with the form) reopens through a "Connect" chip; before, the block
    // was on screen at once.
    const onScreen = async () => {
      await markInline(page);
      return (await form.count()) > 0 && form.first().locator('input[name="EMAIL"], input[type="email"]').first().evaluate((i) => { const r = i.getBoundingClientRect(); return r.height > 4 && r.top >= 0 && r.bottom <= innerHeight; }).catch(() => false);
    };
    await expect.poll(onScreen, { timeout: 4000 }).toBe(true).catch(async () => {
      const chip = page.getByText(/^\s*connect\s*$/i).filter({ visible: true }).last();
      if (await chip.count()) { await chip.tap().catch(() => {}); await page.waitForTimeout(800); }
    });
    await expect.poll(async () => { await markInline(page); return form.count(); }, { timeout: 20_000, message: 'the Connect form should be visible' }).toBeGreaterThan(0);
    return form.first();
  },
  // /news inline form: NewsFooter on desktop; on phones NewsFooter renders FooterContactContent instead.
  newsInline: async (page) => {
    await page.goto(`${SITE}/news`);
    await page.waitForLoadState('load');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const form = inlineForms(page);
    await expect.poll(async () => { await markInline(page); return form.count(); }, { timeout: 15_000, message: 'the /news inline form should be visible' }).toBeGreaterThan(0);
    const f = form.last();
    await f.scrollIntoViewIfNeeded();
    return f;
  },
};

const CASES = {
  laptop: [['Footer popup on /', 'popup', '/'], ['Footer popup on /news', 'popup', '/news'], ['Footer popup on /podcast', 'popup', '/podcast'], ['FooterContact on Connect', 'connectDesktop'], ['NewsFooter inline form on /news', 'newsInline']],
  'tablet-side': [['Footer popup on /', 'popup', '/'], ['FooterContact on Connect', 'connectDesktop'], ['NewsFooter inline form on /news', 'newsInline']],
  // Phone /news and /podcast: the MobileFooter popup has no opener today (no header control, no auto-open).
  phone: [['MobileFooter popup on /', 'popup', '/'], ['FooterContactContent on Connect', 'connectPhone'], ['NewsFooter inline form on /news', 'newsInline']],
};
// An upright tablet gets the phone deck (lib/site.mjs DECK_OF): its forms are the phone's.
CASES['tablet-upright'] = CASES.phone;
const ALL = [...new Map(Object.values(CASES).flat().map((c) => [c[0], c])).values()];

async function submitAndJudge(page, hits, form, variant) {
  // On a build with a consent bar (DATA-01) the bar sits over the footer forms until the visitor answers it. The
  // phone Connect path answers it before opening its panel; this catches every other path.
  if (await dismissConsentIfShown(page, 500)) {
    // Answering it is a tap outside the phone Connect panel, which closes it: reopen it through its chip.
    const input = form.locator('input[name="EMAIL"], input[type="email"]').first();
    if (!(await input.isVisible().catch(() => false))) {
      const chip = page.getByText(/^\s*connect\s*$/i).filter({ visible: true }).last();
      if (await chip.count()) { await chip.tap().catch(() => {}); await page.waitForTimeout(800); await markInline(page); }
    }
    await form.scrollIntoViewIfNeeded().catch(() => {});
  }
  await form.locator('input[name="EMAIL"], input[type="email"]').first().fill('test-not-real@example.invalid');
  await form.locator('input[type="submit"], button[type="submit"]').first().click();
  await expect.poll(() => hitCount(hits), { timeout: 10_000, message: 'a mocked subscribe endpoint (Mailchimp JSONP or /api/subscribe) must be hit' }).toBeGreaterThan(0);
  // Success = the word Success, or the check-mark overlay MobileFooter shows instead of the word.
  const success = form.getByText('Success').or(form.locator('.footer-submit-clip > div:has(svg):not(:has(.animate-spin))'));
  const feedback = form.locator('xpath=..').getByText(/valid email|error|invalid|try again|went wrong|失败|错误/i);
  const spinner = form.locator('.animate-spin');
  // Window for the UI to settle: the JSONP path gives up after 3-6 s and the /api/subscribe client after 6 s, so 10 s
  // covers the timeout case on either path.
  await expect.poll(async () => (await success.first().isVisible()) || (await feedback.first().isVisible().catch(() => false)), { timeout: 10_000 }).toBe(true).catch(() => {});
  return { success: await success.first().isVisible(), error: await feedback.first().isVisible().catch(() => false), spinner: await spinner.first().isVisible().catch(() => false) };
}

test.describe('subscribe forms (Mailchimp mocked)', () => {
  for (const [label, how, path] of ALL) {
    for (const variant of ['error', 'timeout']) {
      test(`[NAV] ${label}: a Mailchimp ${variant === 'error' ? 'error answer' : 'timeout'} shows an error, not Success, and the spinner clears`, { tag: '@target', annotation: finding(FORMS, `src forms: ${label}`) }, async ({ page, safety }, info) => {
        test.skip(!CASES[info.project.name]?.some((c) => c[0] === label), `${label} is not rendered on ${info.project.name}`);
        const hits = await mockMailchimp(page, variant);
        const form = await REACH[how](page, path);
        const r = await submitAndJudge(page, hits, form, variant);
        expect(r, measured(`success ${r.success}, error shown ${r.error}, spinner ${r.spinner}`, 'error shown, no Success, no spinner')).toEqual({ success: false, error: true, spinner: false });
      });
    }
  }

  test('[DATA] the subscribe request uses the field names id and f_id, not amp;id', { tag: '@target', annotation: finding('quality-hygiene-a11y#6: hand-copied forms register "amp;id" / "amp;f_id"') }, async ({ page, safety }, info) => {
    test.skip(info.project.name !== 'laptop', 'one device is enough: the request is the same everywhere');
    const hits = await mockMailchimp(page, 'error');
    const form = await REACH.popup(page, '/');
    await submitAndJudge(page, hits, form, 'error');
    // Builds that subscribe through their own route never build this query in the browser (ENG-09); the field names
    // are then a server concern, covered by the site's unit test of src/lib/newsletter/mailchimp.ts.
    test.skip(hits.jsonp.length === 0 && hits.post.length > 0, 'this build posts to /api/subscribe: the browser sends no Mailchimp query (the field names are covered server side by a w1-data unit test)');
    const keys = hits.jsonp[0] ? [...hits.jsonp[0].searchParams.keys()] : [];
    const ok = keys.includes('id') && keys.includes('f_id') && !keys.some((k) => k.startsWith('amp;'));
    expect(ok, measured(`query keys: ${keys.join(', ')}`, 'id and f_id, no amp;*')).toBe(true);
  });
});

test.describe('popup on a first visit', () => {
  test.use({ popup: true });
  // Retired 2026-11-18 (round q): "the SUBSCRIBE popup does not open by itself within 20 s on /, /news, /podcast",
  // overruled by the owner, answer 5c: "5c opens by itself)." Held to his site by specs/browser/owner-5c-popup.lp.spec.mjs.

  // Rewritten 2026-11-20 (the lead). It asked that the auto-opened popup never cover START. His popup opens by itself
  // (the owner's answer 5c, "5c opens by itself).") and covers START on his phone version too: read 5 times each way
  // on 2026-11-20, his phone 5 of 5 and 4 of 5 covered, the build (600160b) 4 of 5 and 4 of 5 (recorded comparison), the odd reading taken while the popup was still growing open. So the row holds
  // the build to his page: read once the popup has stopped growing, START is covered by the popup on the
  // build exactly when it is on his site at the same window. On an upright tablet the build draws the phone version
  // scaled (Q23) where his draws his desktop version without START, so there the build is held to his phone page.
  test('[NAV] phone: the auto-opened popup covers START exactly when his does (his 5c), read once it has opened', { tag: '@target', annotation: finding('content-ia#8, content-ia#19: the first-visit popup covers the controls; the owner 2026-11-18, 5c: it opens by itself as on his site') }, async ({ browser }, info) => {
    test.skip(deckOf(info) !== 'phone', 'phone tree only');
    test.skip(!ORIGINAL_IS_LOCAL, 'his site is read only from a local build (IDLIFE_ORIGINAL_SITE)');
    test.setTimeout(180_000);
    const read = async (base, use) => {
      const g = await guardedContext(browser, use, info.workerIndex, `popup start ${base}`);
      try {
        const page = await g.context.newPage();
        await openExperience(page, '/');
        await expect.poll(() => page.evaluate(POPUP_OPEN), { timeout: 20_000 }).toBe(true).catch(() => {});
        // The popup opens with a growing animation (its form 2x0 -> 300x41 -> 322x44 in about half a second on both
        // sites, 2026-11-20); read once its box has stopped changing, or the reading depends on the frame it lands on.
        let last = ''; let same = 0;
        for (const t0 = Date.now(); Date.now() - t0 < 10_000 && same < 2;) { const b = await page.evaluate(() => { const f = document.querySelector('.page-footer form'); if (!f) return ''; const r = f.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(','); }); same = b && b === last ? same + 1 : 0; last = b; await page.waitForTimeout(300); }
        return await page.evaluate(COVERED);
      } finally { await g.close(); }
    };
    const phoneUse = info.project.name === 'phone' ? info.project.use : (await import('../../playwright.config.mjs')).default.projects.find((p) => p.name === 'phone').use;
    const his = await read(ORIGINAL, { ...phoneUse, __projectName: 'phone' });
    const ours = await read(SITE, { ...info.project.use, __projectName: info.project.name });
    expect(ours, measured(`the build: ${ours}; his site (${info.project.name === 'phone' ? 'the same window' : 'his phone page, the version an upright tablet scales'}): ${his}`, 'the same as his')).toBe(his);
  });
});

/** In the page: is START reachable at its centre, or what covers it. */
const COVERED = () => {
      const s = [...document.querySelectorAll('p')].find((p) => p.textContent.trim() === 'START');
      if (!s) return 'no START';
      const r = s.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (hit && (hit === s || s.contains(hit) || hit.contains(s))) return 'reachable';
      if (hit?.closest('.page-footer')) return 'covered by the popup';
      const box = hit?.closest('[role="dialog"], [data-consent-banner], section, aside, nav, footer');
      const label = (hit?.getAttribute('aria-label') || hit?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
      return `covered by ${hit?.tagName ?? 'nothing'}${label ? ` "${label}"` : ''}${box?.hasAttribute('data-consent-banner') ? ' in the consent bar' : box ? ` in ${box.tagName.toLowerCase()}${box.getAttribute('role') ? `[role=${box.getAttribute('role')}]` : ''}` : ''}`;
};
