// Wave-1 targets for content pages, forms and error states, on laptop, phone and tablet (every build). Each test
// encodes an acceptance line of the item in its plan() annotation and judges what a visitor gets, not one
// implementation. Forms are only ever answered by route mocks; the content API is blocked by test routes.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { siteFetch } from '../../lib/preview-bypass.mjs';
import { finding, kb, measured, plan } from '../../lib/annotate.mjs';
import { openExperience, openSubscribePopup, POPUP_OPEN, VISIBLE_TEXT, waitScrollIdle } from '../../lib/experience.mjs';
import { gzipSync } from 'node:zlib';
import { POPUP_KEY, SITE } from '../../lib/site.mjs';
import { mockNewsletter as mockNewsletterPaths } from '../../lib/newsletter.mjs';

const only = (info, names, why) => test.skip(!names.includes(info.project.name), why ?? `${names.join(' and ')} only`);
const API = /id-platform\.id\.life/;
const POPUP_FORM = (page) => page.locator('.page-footer:has(h3:text-is("SUBSCRIBE")) form, [role="dialog"] form').filter({ visible: true }).first();
/** Answer every newsletter path with a mock (lib/newsletter.mjs): Mailchimp's JSONP and POST /api/subscribe. */
const mockNewsletter = (page, result = 'subscribed') => mockNewsletterPaths(page, result === 'subscribed' ? 'success' : 'error');
/** Visible text sizes: [{ px, chars, text }] for text runs inside the selector (default the whole page). */
const TEXT_SIZES = (sel) => {
  const root = sel ? document.querySelector(sel) : document.body;
  if (!root) return [];
  // Never drawn: the one shared rule for visually hidden boxes (lib/hidden.mjs).
  const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
  const out = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const t = w.currentNode.textContent.replace(/\s+/g, ' ').trim();
    const el = w.currentNode.parentElement;
    if (!t || !el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
    const r = el.getBoundingClientRect(); const c = getComputedStyle(el);
    if (r.width < 2 || r.height < 2 || c.visibility === 'hidden' || +c.opacity < 0.5) continue;
    const hide = hidden(el);
    if (!hide) out.push({ px: parseFloat(c.fontSize), chars: t.length, text: t.slice(0, 40) });
  }
  return out;
};

test.describe('wave 1 content pages, forms and error states', () => {
  // ---------------- ENG-08: honest error states ----------------
  test('[ENG] with the content API down, Insights shows an error state with a retry control, not an empty state', { tag: '@target', annotation: [...finding("ENG-08: with id-platform blocked Insights says 'No longevity weekly data yet.' and empty rows; nothing reaches Sentry"), ...plan('ENG-08')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    await page.route(API, (route) => route.abort('failed'));
    await openExperience(page, '/insights');
    await waitScrollIdle(page, { quietMs: 1500 });
    if (info.project.name === 'phone') await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(3000);
    const text = await page.evaluate(VISIBLE_TEXT, { all: true });
    const empty = /No longevity weekly data yet|No data|暂无/.test(text);
    const retry = await page.getByRole('button', { name: /retry|try again|reload|重试|重新加载/i }).filter({ visible: true }).count();
    expect({ empty, retry: retry > 0 }, measured(`empty-state text shown: ${empty}; visible retry controls: ${retry}`, 'no empty-state text, a retry control')).toEqual({ empty: false, retry: true });
  });

  test("[ENG] with the content API down, an episode's comments tab shows an error with a retry control, not 'No comment'", { tag: '@target', annotation: [...finding("ENG-08: /podcast/56 comments tab says 'No comment' while the request failed"), ...plan('ENG-08')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    await page.goto(`${SITE}/podcast/56`, { waitUntil: 'load' });
    // Only the comment requests fail: the episode itself must render.
    await page.route((url) => API.test(url) && /comment/i.test(url), (route) => route.abort('failed'));
    const tab = page.getByText(/^\s*(评论|comments?)\s*$/i).filter({ visible: true }).first();
    if (await tab.count()) await tab.click();
    await page.waitForTimeout(3000);
    const text = await page.evaluate(VISIBLE_TEXT, { all: true });
    const noComment = /No comment|暂无评论/.test(text);
    const retry = await page.getByRole('button', { name: /retry|try again|reload|重试|重新加载/i }).filter({ visible: true }).count();
    expect({ noComment, retry: retry > 0 }, measured(`'No comment' shown: ${noComment}; retry controls: ${retry}`, "no 'No comment', a retry control")).toEqual({ noComment: false, retry: true });
  });

  // ---------------- ENG-09: one accessible, server-side subscribe form ----------------
  // Not counted for ENG-09 since 2026-11-20: overruled by the owner, 2026-11-16: "do not add new text that I never present before and do not move text across pages". Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[ENG] every subscribe email field is found by its visible label', { tag: '@target', annotation: [...finding('ENG-09: inputs have no label, type=email or autocomplete (WCAG 1.3.1, 1.3.5, 3.3.2); placeholders only')] }, async ({ page }) => {
    await openExperience(page, '/');
    await openSubscribePopup(page);
    const form = POPUP_FORM(page);
    const labelled = form.getByLabel(/e-?mail|邮箱/i);
    const n = await labelled.count();
    let visibleLabel = false; let attrs = {};
    if (n) {
      attrs = await labelled.first().evaluate((i) => ({ type: i.type, autocomplete: i.autocomplete, required: i.required }));
      visibleLabel = await labelled.first().evaluate((i) => {
        const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
        const lab = i.labels?.[0] ?? (i.getAttribute('aria-labelledby') ? document.getElementById(i.getAttribute('aria-labelledby')) : null);
        if (!lab) return false;
        const r = lab.getBoundingClientRect(); const c = getComputedStyle(lab);
        return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && +c.opacity > 0.5 && !hidden(lab);
      });
    }
    const ok = n > 0 && visibleLabel && attrs.type === 'email' && /email/.test(attrs.autocomplete ?? '') && attrs.required === true;
    expect(ok, measured(`getByLabel(Email) matches ${n}; visible label ${visibleLabel}; ${JSON.stringify(attrs)}`, 'a visible label naming the field, type=email, autocomplete=email, required')).toBe(true);
  });

  test('[ENG] the subscribe prompt has only named buttons and its close control is at least 44 px', { tag: '@target', annotation: [...finding('ENG-09: the popup close icon is an unnamed 15 px control'), ...plan('ENG-09')] }, async ({ page }) => {
    await openExperience(page, '/');
    await openSubscribePopup(page);
    const r = await page.evaluate(async () => {
      const box = [...document.querySelectorAll('[role="dialog"], .page-footer')].find((p) => [...p.querySelectorAll('h2,h3')].some((h) => /subscribe/i.test(h.textContent)) && p.getBoundingClientRect().height > 10);
      if (!box) return { found: false };
      const name = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.querySelector('[aria-label]')?.getAttribute('aria-label') || '').trim();
      const ctrls = [...box.querySelectorAll('button, [role="button"], input[type="submit"]')].filter((b) => b.getBoundingClientRect().width > 0);
      const unnamed = ctrls.filter((b) => !(b.value || name(b))).length;
      const close = ctrls.find((b) => /close|dismiss|关闭/i.test(name(b)));
      // The prompt opens with a scale animation (0.33 to 1 on the phone), and getBoundingClientRect includes it:
      // measure once the open animation has settled, i.e. no finite animation runs in the prompt and the close
      // control's box is the same for 10 frames in a row (at most 5 s), not after a fixed sleep.
      let settledMs = null;
      if (close) {
        const t0 = performance.now(); let last = ''; let same = 0;
        while (performance.now() - t0 < 5000) {
          await new Promise((res) => requestAnimationFrame(res));
          const running = box.getAnimations({ subtree: true }).filter((a) => a.playState === 'running' && a.effect?.getTiming?.().iterations !== Infinity).length;
          const k = JSON.stringify(close.getBoundingClientRect());
          same = k === last && !running ? same + 1 : 0; last = k;
          if (same >= 10) { settledMs = Math.round(performance.now() - t0); break; }
        }
      }
      const cr = close?.getBoundingClientRect();
      return { found: true, unnamed, close: Boolean(close), w: cr ? Math.round(cr.width) : 0, h: cr ? Math.round(cr.height) : 0, settledMs };
    });
    const ok = r.found && r.unnamed === 0 && r.close && r.w >= 44 && r.h >= 44;
    expect(ok, measured(JSON.stringify(r), 'every button named; a close button of at least 44x44')).toBe(true);
  });

  test('[ENG] an invalid address marks the field aria-invalid and announces the error in role=alert', { tag: '@target', annotation: [...finding('ENG-09: no field-level validation state; errors are not announced'), ...plan('ENG-09')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    await mockNewsletter(page, 'invalid');
    await openExperience(page, '/');
    await openSubscribePopup(page);
    const form = POPUP_FORM(page);
    const input = form.locator('input[name="EMAIL"], input[type="email"], input[name="email"]').first();
    await input.fill('not-an-email');
    await form.locator('button[type="submit"], input[type="submit"]').first().click();
    await page.waitForTimeout(2500);
    const r = await page.evaluate(() => {
      const i = document.querySelector('input[name="EMAIL"], input[type="email"], input[name="email"]');
      // Only announcements that belong to the form: inside its dialog or popup, or referenced by the field.
      const box = i?.closest('[role="dialog"], .page-footer, form')?.parentElement ?? document.body;
      const alerts = [...box.querySelectorAll('[role="alert"], [aria-live="assertive"], [aria-live="polite"]')].filter((a) => a.textContent.trim().length > 3);
      const described = i?.getAttribute('aria-describedby') ? document.getElementById(i.getAttribute('aria-describedby'))?.textContent.trim() : '';
      return { invalid: i?.getAttribute('aria-invalid') === 'true', alert: alerts.length > 0 || Boolean(described), text: (alerts[0]?.textContent || described || '').trim().slice(0, 60) };
    });
    expect({ invalid: r.invalid, alert: r.alert }, measured(`aria-invalid ${r.invalid}; announced: ${r.alert} "${r.text}"`, 'aria-invalid="true" and a role=alert (or aria-describedby) message')).toEqual({ invalid: true, alert: true });
  });

  test("[ENG] subscribing goes through the site's own endpoint: the browser sends nothing to list-manage.com", { tag: '@target', annotation: [...finding('ENG-09: the address travels by JSONP GET from the browser to Mailchimp (in a script URL that replay and tracing record)'), ...plan('ENG-09')] }, async ({ page, safety }, info) => {
    only(info, ['laptop', 'phone']);
    await mockNewsletter(page, 'subscribed');
    await openExperience(page, '/');
    await openSubscribePopup(page);
    const form = POPUP_FORM(page);
    await form.locator('input[name="EMAIL"], input[type="email"], input[name="email"]').first().fill('test-not-real@example.invalid');
    await form.locator('button[type="submit"], input[type="submit"]').first().click();
    await expect.poll(() => safety.mocks.length, { timeout: 10_000, message: 'the form must call one of the mocked endpoints' }).toBeGreaterThan(0);
    // A request the test's own route answered never reaches the safety route: count mocks as well as passed-on requests.
    const lm = [...safety.all, ...safety.mocks].filter((r) => /list-manage\.com/.test(r.url)).length;
    expect(lm, measured(`${lm} browser requests to list-manage.com (mocks hit: ${safety.mocks.map((m) => new URL(m.url).host + new URL(m.url).pathname).join(', ')})`, '0')).toBe(0);
  });

  test('[ENG] phone: every subscribe email field renders at 16 px or larger', { tag: '@target', annotation: [...finding('ENG-09: phone inputs below 16 px trigger the iOS focus zoom'), ...plan('ENG-09')] }, async ({ page }, info) => {
    only(info, ['phone'], 'iOS zooms into inputs under 16 px');
    const sizes = [];
    await openExperience(page, '/');
    await openSubscribePopup(page);
    sizes.push(...(await page.evaluate(() => { const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing'); return [...document.querySelectorAll('input[type="email"], input[name="EMAIL"], input[name="email"]')].filter((i) => i.getBoundingClientRect().width > 10 && !hidden(i)).map((i) => `popup ${getComputedStyle(i).fontSize}`); })));
    await page.goto(`${SITE}/news`, { waitUntil: 'load' });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(1500);
    sizes.push(...(await page.evaluate(() => { const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing'); return [...document.querySelectorAll('input[type="email"], input[name="EMAIL"], input[name="email"]')].filter((i) => i.getBoundingClientRect().width > 10 && !hidden(i)).map((i) => `news ${getComputedStyle(i).fontSize}`); })));
    const small = sizes.filter((s) => parseFloat(s.split(' ')[1]) < 16);
    expect(sizes.length, 'email fields found').toBeGreaterThan(0);
    expect(small, measured(sizes.join(', '), 'every email field >= 16 px')).toEqual([]);
  });

  // ---------------- CON-01 and CON-20: retired 2026-11-16 (round i, part 2), overruled by the owner ----------------
  // '[CON] /about is one click from the header, two taps from the phone menu, and in every footer' and '[CON] /about is a
  // plain content page: 200 and no three.js, React Three Fiber or p5 code' asked for a page of text the original never
  // showed; the owner: "do not add new text that I never present before". The UAT links to /about nowhere, and
  // wave1-restored.all.spec.mjs now guards that no page does. '[CON] emails and addresses never render in capitals'
  // asked for lower case where the original sets the contact lines in capitals; the lead's ruling from the owner's
  // direction: capitals stay as in the original (STATUS.md, round i).

  // ---------------- CON-05: retired 2026-11-16, overruled by the owner ----------------
  // '[CON] within 3 s of the loader clearing, the first screen shows a visible h1 and a sentence calling it a longevity
  // fund' and '[CON] (with reduced motion) the hero statement hides off the hero' tested a statement added to the hero;
  // asked about it, the owner said "Remove it too" (STATUS.md, round i).

  // ---------------- The end of an episode page: the fixed player must not sit on the contact row ----------------
  // The player bar is fixed to the bottom of the viewport; when the page is scrolled to its end, the footer's last
  // row (About link, address, email) must clear it. Every link, address and control in the last screen is checked:
  // its box must not intersect a fixed overlay, and a hit test at its centre must land on it.
  test('[RWD] at the end of an episode page the fixed player covers no link, address or control', { tag: '@guard', annotation: finding('content worker, 2026-11-15: the contact row at the end of /podcast/[id] must not sit under the fixed player') }, async ({ page }) => {
    await page.goto(`${SITE}/podcast/56`, { waitUntil: 'load' });
    for (let i = 0; i < 3; i += 1) { await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(800); }
    const r = await page.evaluate(() => {
      const hidden = window.__idlifeHidden; if (!hidden) throw new Error('harness: window.__idlifeHidden is missing');
      const shown = (e) => { if (hidden(e)) return false; for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false; } return true; };
      const fixedOf = (e) => { for (let q = e; q; q = q.parentElement) if (getComputedStyle(q).position === 'fixed') return q; return null; };
      // Fixed overlays in view: the player bar and anything like it (full-screen fixed backgrounds excluded).
      const overlays = [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).position === 'fixed' && shown(e)).map((e) => ({ e, b: e.getBoundingClientRect() }))
        .filter(({ b }) => b.width > 20 && b.height > 20 && b.bottom > 0 && b.top < innerHeight && b.width * b.height < innerWidth * innerHeight * 0.5);
      const items = [...document.querySelectorAll('a, address, button, input, [role="button"]')].filter((e) => !fixedOf(e) && shown(e)).map((e) => ({ e, b: e.getBoundingClientRect() }))
        .filter(({ b }) => b.width > 4 && b.height > 4 && b.bottom > 0 && b.top < innerHeight);
      const label = (e) => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 30);
      const covered = [];
      for (const { e, b } of items) {
        const over = overlays.find(({ b: o }) => b.left < o.right && b.right > o.left && b.top < o.bottom && b.bottom > o.top);
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        if (over || !(hit && (hit === e || e.contains(hit)))) covered.push(`${e.tagName} "${label(e)}" [${Math.round(b.top)}-${Math.round(b.bottom)}]${over ? ` under ${over.e.tagName}[${Math.round(over.b.top)}-${Math.round(over.b.bottom)}]` : ` hit ${hit?.tagName}`}`);
      }
      return { atEnd: Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2, overlays: overlays.length, items: items.length, covered };
    });
    expect(r.covered, measured(`at the end: ${r.atEnd}; ${r.items} links/controls in the last screen, ${r.overlays} fixed overlays; covered: ${r.covered.join('; ') || 'none'}`, 'none covered')).toEqual([]);
  });

  // ---------------- PERF-10: server-first content pages ----------------
  test('[PERF] /news and /podcast load no GSAP, three.js, React Three Fiber or world-map code', { tag: '@target', annotation: [...finding('PERF-10: GSAP with six plugins from the root layout and a 338 kB world-map chunk leak into the content pages'), ...plan('PERF-10')] }, async ({ page, safety }, info) => {
    only(info, ['laptop']);
    const found = {};
    for (const p of ['/news', '/podcast']) {
      const n0 = safety.all.length;
      await page.goto(`${SITE}${p}`, { waitUntil: 'load' });
      await page.waitForTimeout(2500);
      const scripts = [...new Set(safety.all.slice(n0).filter((r) => r.type === 'script' && r.url.startsWith(SITE)).map((r) => r.url))];
      for (const u of scripts) {
        const body = await (await siteFetch(u)).text();
        const hits = [/GreenSock|gsap\.registerPlugin|ScrollTrigger/.test(body) && 'gsap', /WebGLRenderer|__THREE__/.test(body) && 'three', /_reactThreeFiber|@react-three/.test(body) && 'r3f', (body.match(/<circle|"circle"/g)?.length ?? 0) > 1000 && 'world-map'].filter(Boolean);
        for (const h of hits) (found[p] ??= new Set()).add(h);
      }
    }
    const r = Object.fromEntries(Object.entries(found).map(([k, v]) => [k, [...v]]));
    expect(r, measured(JSON.stringify(r), 'no gsap, three, r3f or world-map code on /news and /podcast')).toEqual({});
  });

  test('[PERF] first-party JavaScript on /news, a news article, /podcast and an episode is 180 kB gzip or less each', { tag: '@target', annotation: [...finding('PERF-10: content pages execute 346-602 kB gzip of their own JavaScript'), ...plan('PERF-10')] }, async ({ page, safety }, info) => {
    only(info, ['laptop']);
    const rows = [];
    for (const p of ['/news', '/news/immortal-dragons-news-and-updates', '/podcast', '/podcast/56']) {
      const n0 = safety.all.length;
      await page.goto(`${SITE}${p}`, { waitUntil: 'load' });
      await page.waitForTimeout(2500);
      // gzip size of every first-party script, computed here (level 6, what servers use), so the measure does not
      // depend on whether this server compresses: next start does not compress HEAD responses.
      const scripts = [...new Set(safety.all.slice(n0).filter((r) => r.type === 'script' && r.url.startsWith(SITE)).map((r) => r.url))];
      let total = 0;
      for (const u of scripts) total += gzipSync(Buffer.from(await (await siteFetch(u)).arrayBuffer()), { level: 6 }).length;
      rows.push({ p, kb: kb(total) });
    }
    const over = rows.filter((r) => r.kb > 180);
    expect(over, measured(rows.map((r) => `${r.p} ${r.kb} KB`).join(', '), '<= 180 KB gzip each')).toEqual([]);
  });

  // ---------------- RWD-09: reading sizes on content pages ----------------
  // Retired 2026-11-16 (round i), overruled by the owner, 2026-11-16: "don't fix if not broken, just for font size topic": on the phone deck every text keeps the original's size.
  // '[RWD] phone: the episode summary and transcript render at 16 px or more' asked for running text at 16 px.

  test('[RWD] tablet: no visible text under 12 px on /news and both news articles', { tag: '@target', annotation: [...finding('RWD-09: on an 820 px iPad the /news hub renders 5,097 of 5,169 visible characters at 7-11 px'), ...plan('RWD-09')] }, async ({ page }, info) => {
    only(info, ['tablet-upright']);
    const rows = [];
    for (const p of ['/news', '/news/immortal-dragons-news-and-updates', '/news/immortal-dragons-milestones-and-portfolio']) {
      await page.goto(`${SITE}${p}`, { waitUntil: 'load' });
      await page.waitForTimeout(1500);
      const runs = await page.evaluate(TEXT_SIZES, null);
      const small = runs.filter((r) => r.px < 12);
      rows.push({ p, small: small.reduce((a, r) => a + r.chars, 0), total: runs.reduce((a, r) => a + r.chars, 0), min: Math.min(...runs.map((r) => r.px)) });
    }
    const bad = rows.filter((r) => r.small > 0);
    expect(bad.map((r) => r.p), measured(rows.map((r) => `${r.p}: ${r.small}/${r.total} chars under 12 px (min ${r.min}px)`).join('; '), 'none under 12 px')).toEqual([]);
  });
});

// Guards: behaviour the wave-1 items must not break (green on the baseline and UAT builds).
test.describe('wave 1 guards', () => {
  test('[ENG] no Content-Security-Policy violation on a first visit to /, /insights, /news and /podcast/56', { tag: '@guard', annotation: [...finding('ENG-11: an enforced CSP must not block the site itself (YouTube, music, Draco decoder, API, CDNs); today there is no CSP, so 0 is the baseline'), ...plan('ENG-11')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`.slice(0, 120))); });
    const msgs = [];
    // Only CSP refusals: a MIME-type refusal (the Vercel scripts that next start answers with a 404 page) is not one.
    page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) msgs.push(m.text().slice(0, 120)); });
    const seen = [];
    for (const p of ['/', '/insights', '/news', '/podcast/56']) {
      if (['/', '/insights'].includes(p)) await openExperience(page, p); else await page.goto(`${SITE}${p}`, { waitUntil: 'load' });
      await page.waitForTimeout(2500);
      seen.push(...(await page.evaluate(() => window.__csp)).map((v) => `${p}: ${v}`));
    }
    expect([...seen, ...msgs], measured(`${seen.length} securitypolicyviolation events, ${msgs.length} CSP console messages (${[...seen, ...msgs].slice(0, 3).join(' | ')})`, '0')).toEqual([]);
  });

  test('[CON] the Portfolio section shows at least 15 companies', { tag: '@guard', annotation: [...finding('CON-16: moving Portfolio data into the content layer must not drop companies (16 tiles today)'), ...plan('CON-16')] }, async ({ page }, info) => {
    only(info, ['laptop']);
    await openExperience(page, '/portfolio');
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.fund-title, #portfolio_page h3, #portfolio_page h4')].filter((t) => t.getBoundingClientRect().width > 0 && t.textContent.trim()).length), { timeout: 20_000, message: 'portfolio company names on the Portfolio section' }).toBeGreaterThanOrEqual(15);
  });
});

// Requested by the w1-platform report (Next 16, React 19).
test.describe('wave 1 platform checks', () => {
  // A target, not a guard: the baseline (4540) fails it (3 live controls in the closed popup, Tab lands inside), wave 0
  // fixed it with inert="" (NAV-08) and React 19 reads that as false, so ENG-04 must keep it green with inert={true}.
  // Green on 4541 and on roadmap/w1-platform 463fed3; a guard candidate once the baseline moves past wave 0.
  test('[ENG] the closed subscribe popup is inert', { tag: '@target', annotation: [...finding('ENG-04: React 19 reads inert="" as false (the branch sets inert={true}); a closed popup left in the DOM must stay out of the tab order and the accessibility tree'), ...plan('ENG-04', 'NAV-08')] }, async ({ page }, info) => {
    only(info, ['laptop', 'phone']);
    await openExperience(page, '/');
    await openSubscribePopup(page);
    // Closed the way the '[NAV] the SUBSCRIBE popup can be closed' guard does (its close control), Escape as a fallback.
    const close = page.locator('.page-footer, [role="dialog"]').getByRole('button', { name: /close|dismiss|关闭/i }).filter({ visible: true }).first();
    // Before wave 0 the close icon has no name: the guard's fallback is the popup's first button.
    if (await close.count()) await close.click();
    else if (await page.locator('.page-footer button').filter({ visible: true }).count()) await page.locator('.page-footer button').filter({ visible: true }).first().click();
    else await page.keyboard.press('Escape');
    await expect.poll(() => page.evaluate(POPUP_OPEN), { timeout: 10_000, message: 'the popup closes' }).toBe(false);
    await page.waitForTimeout(800);
    // What must not happen after closing: a focusable control of the popup that is still rendered and not inert
    // (the inert attribute can sit on the dialog panel inside the popup wrapper, so each control is checked).
    const POPUPS = () => [...document.querySelectorAll('[role="dialog"], .page-footer')].filter((p) => [...p.querySelectorAll('h2,h3')].some((h) => /^\s*subscribe\s*$/i.test(h.textContent)));
    const left = await page.evaluate((src) => {
      const popups = (0, eval)(`(${src})`)();
      const ctrls = new Set(popups.flatMap((p) => [...p.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])')]));
      return [...ctrls].filter((e) => !e.closest('[inert]') && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden').length;
    }, POPUPS.toString());
    let inside = 0;
    for (let i = 0; i < 25; i += 1) {
      await page.keyboard.press('Tab');
      if (await page.evaluate((src) => (0, eval)(`(${src})`)().some((p) => p.contains(document.activeElement)), POPUPS.toString())) inside += 1;
    }
    expect({ left, inside }, measured(`${left} controls of the closed popup still rendered and not inert; Tab landed inside the popup ${inside} times in 25 presses`, '0 and 0')).toEqual({ left: 0, inside: 0 });
  });

  // Advisory: shared-machine timing. Tagged @target WITHOUT a plan() link, so the wave gate counts it for no item;
  // the 'advisory' annotation says why. Promote it (add plan('PERF-09')) once it is measured on quiet hardware.
  test('[PERF] fast 4G cold load shows the UI within 4.2 s on the laptop and 3.5 s on the phone (median of 3, advisory)', { tag: ['@target', '@timing'], annotation: [...finding('PERF-09: the budget asks for UI within 4.2 s (laptop) / 3.5 s (phone) on Fast 4G; uat/load-timeline.mjs measures the same moment'), { type: 'advisory', description: 'shared-machine timing: not linked to a roadmap item, the gate does not count it' }] }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(300_000);
    const bar = info.project.name === 'phone' ? 3500 : 4200;
    const times = [];
    for (let run = 0; run < 3; run += 1) {
      // A fresh context per run (cold HTTP cache) with the response cache OFF, so every asset crosses the throttled network.
      const g = await guardedContext(browser, info.project.use, info.workerIndex, `fast4g cold ${run}`, {}, { noCache: true });
      try {
        const page = await g.context.newPage();
        await page.addInitScript(([k]) => { try { localStorage.setItem(k, 'true'); } catch {} }, [POPUP_KEY]);
        const cdp = await g.context.newCDPSession(page);
        await cdp.send('Network.enable');
        // Chrome DevTools' Fast 4G preset, as in uat/load-timeline.mjs: 9 Mbps down, 1.5 Mbps up, 60 ms.
        await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 9e6 / 8, uploadThroughput: 1.5e6 / 8 });
        const t0 = Date.now();
        page.goto(`${SITE}/`, { waitUntil: 'commit', timeout: 90_000 }).catch(() => {});
        let at = null;
        while (Date.now() - t0 < 60_000) {
          await page.waitForTimeout(100);
          const op = await page.evaluate(() => { const n = document.querySelector('#nav') ?? document.querySelector('#mobile-nav') ?? document.querySelector('header nav'); return n ? +getComputedStyle(n).opacity : -1; }).catch(() => -1);
          if (op >= 0.99) { at = Date.now() - t0; break; }
        }
        times.push(at ?? 60_000);
        await cdp.detach().catch(() => {});
        await page.close();
      } finally { await g.close(); }
    }
    const median = times.slice().sort((a, b) => a - b)[1];
    expect(median, measured(`median ${median} ms (runs ${times.join(', ')}) to the nav at opacity 1 on Fast 4G`, `<= ${bar} ms`)).toBeLessThanOrEqual(bar);
  });
});
