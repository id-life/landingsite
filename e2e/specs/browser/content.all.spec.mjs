// Content pages (podcast, news, spectrum tools) on laptop, phone and tablet: structure guards with
// floors (CMS values change), plus visual snapshots of the most stable pages with animated regions masked.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { CI_PROFILE, ORIGINAL, ORIGINAL_IS_LOCAL, SITE, SNAPSHOT_SKIP } from '../../lib/site.mjs';

const settle = async (page) => {
  await page.waitForLoadState('load');
  await page.evaluate(() => document.fonts.ready);
};

test.describe('content pages', () => {
  test('[CON] /podcast lists at least 10 episodes, each with a title and a link', { tag: '@guard', annotation: finding('RUN/pages/*/podcast/full.png; live: 19 episodes') }, async ({ page }) => {
    await page.goto(`${SITE}/podcast`);
    await settle(page);
    // Episode links only: numeric ids. The show tabs (/podcast/long-talk since SEO-09) are links under /podcast/ too.
    const eps = page.locator('a[href^="/podcast/"]').filter({ has: page.locator('h2, h3, h4, p') });
    const episodes = () => eps.evaluateAll((as) => as.filter((a) => /^\/podcast\/\d+$/.test(a.getAttribute('href'))).map((a) => ({ href: a.getAttribute('href'), title: (a.querySelector('h2,h3,h4') || a).textContent.trim() })));
    await expect.poll(async () => (await episodes()).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(10);
    const rows = await episodes();
    for (const r of rows) {
      expect(r.href).toMatch(/^\/podcast\/\d+$/);
      expect(r.title.length, r.href).toBeGreaterThan(3);
    }
  });

  test('[CON] an episode page has a title, a description and an audio control', { tag: '@guard', annotation: finding('RUN/pages/*/podcast-ep/full.png', 'landingsite/src/app/podcast/[id]/_components/PodcastPlayer.tsx') }, async ({ page }) => {
    await page.goto(`${SITE}/podcast/56`);
    await settle(page);
    await expect(page.locator('h1').first()).toBeVisible();
    expect((await page.locator('h1').first().textContent()).trim().length).toBeGreaterThan(5);
    const bodyText = await page.evaluate(() => document.body.innerText.length);
    expect(bodyText).toBeGreaterThan(400);
    // The player is an <audio> element with a source (src/app/podcast/[id]/_components/PodcastPlayer.tsx:106).
    const src = await page.evaluate(() => [...document.querySelectorAll('audio')].map((a) => a.currentSrc || a.getAttribute('src') || a.querySelector('source')?.getAttribute('src') || '').find(Boolean) ?? '');
    expect(src, 'an <audio> element with a source URL').toMatch(/^https?:\/\/|^\//);
  });

  test('[CON] /news shows at least 6 cards', { tag: '@guard', annotation: finding('RUN/pages/*/news/full.png') }, async ({ page }) => {
    await page.goto(`${SITE}/news`);
    await settle(page);
    // Card headings (65 on 2026-11-14): long headings, excluding page chrome such as "Join our longevity circle".
    const cards = () => page.evaluate(() => [...document.querySelectorAll('h2, h3')].filter((h) => h.getBoundingClientRect().height > 0 && h.textContent.trim().length > 12 && !/join our|subscribe/i.test(h.textContent)).length);
    await expect.poll(cards, { timeout: 15_000 }).toBeGreaterThanOrEqual(30);
  });

  for (const path of ['/news/immortal-dragons-news-and-updates', '/news/immortal-dragons-milestones-and-portfolio']) {
    test(`[CON] article ${path} renders headings and body text`, { tag: '@guard', annotation: finding('RUN/pages/*/news-updates/full.png') }, async ({ page }) => {
      await page.goto(`${SITE}${path}`);
      await settle(page);
      await expect(page.locator('h1').first()).toBeVisible();
      expect(await page.locator('h2').count()).toBeGreaterThanOrEqual(2);
      expect(await page.evaluate(() => document.body.innerText.length)).toBeGreaterThan(1500);
    });
  }

  test('[CON] /spectrum/disease-management renders its tables', { tag: '@guard', annotation: finding('RUN/pages/*/spectrum-dm/full.png') }, async ({ page }) => {
    await page.goto(`${SITE}/spectrum/disease-management`);
    await settle(page);
    await expect.poll(() => page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('table')].map((t) => t.rows.length))), { timeout: 20_000 }).toBeGreaterThanOrEqual(5);
  });

  test('[CON] /spectrum/influence-network renders its graph', { tag: '@guard', annotation: finding('RUN/pages/*/spectrum-in/full.png', 'relation-graph-react') }, async ({ page }) => {
    await page.goto(`${SITE}/spectrum/influence-network`);
    await settle(page);
    // relation-graph draws its nodes as positioned divs plus SVG lines.
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('.rel-node, .rel-node-peel, [class*="rel-node"]').length), { timeout: 30_000 }).toBeGreaterThanOrEqual(10);
  });
});

// Visual snapshots: pages whose first screen does not depend on new CMS items. Animated regions
// (canvas, video, iframes, the player waveform) are masked; tolerance 3 % of pixels.
// Since 2026-11-20 (the lead): a content page on the laptop, the phone and a tablet on its side is meant to be his page
// at that window, so it is compared with his site read in the same run (lib/site.mjs ORIGINAL), not with a stored
// picture of ours, which would only pin whatever we drew. Only an upright tablet keeps a stored reference: there the
// build is the phone version scaled (the owner's Q23), not his page; the scaling itself is held by the two-version
// rows (w1-two-decks), and the stored picture is retaken on the build only after the lead has seen it.
const SNAP_PAGES = [['podcast-ep', '/podcast/56'], ['news-article', '/news/immortal-dragons-news-and-updates']];
const BASE_MASK = (page) => [page.locator('canvas'), page.locator('video'), page.locator('iframe'), page.locator('img[src*="cdn.id.life"]'), page.locator('[class*="wave"]')];
// The decided differences from his page, masked on both sides, each named: the header's logo alternates English and
// Chinese every 8 s on both sites (his 1A), so two reads catch it at different moments; the article's count of
// investments is "16" by his 12f ("16") where his page says 15余 (lib/owner-decisions.mjs fund-facts-12). His widths
// restored (RWD-09, VIS-05) and the tool pages' hidden nav draw nothing different, so they need no mask.
const DECIDED_MASK = (page) => [page.locator('svg[id^="logo"]'), page.locator('[aria-label*="Immortal Dragons" i] svg'), page.locator('p', { hasText: /基金已完成/ })];
const HIS_TOLERANCE = 0.005;
/** Share of pixels that differ (any channel sum over 30) between two PNGs of one size, read in a blank page. */
async function pixelShare(page, a, b) {
  await page.goto('about:blank');
  return page.evaluate(async ([ua, ub]) => {
    const load = (s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = s; });
    const [A, B] = [await load(ua), await load(ub)];
    if (A.naturalWidth !== B.naturalWidth || A.naturalHeight !== B.naturalHeight) return { share: 1, size: `${A.naturalWidth}x${A.naturalHeight} vs ${B.naturalWidth}x${B.naturalHeight}` };
    const W = A.naturalWidth; const H = A.naturalHeight;
    const px = (img) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, W, H).data; };
    const da = px(A); const db = px(B); let n = 0;
    for (let i = 0; i < da.length; i += 4) if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 30) n += 1;
    return { share: n / (W * H), size: `${W}x${H}` };
  }, [`data:image/png;base64,${a.toString('base64')}`, `data:image/png;base64,${b.toString('base64')}`]);
}

test.describe('content pages against his', () => {
  for (const [name, path] of SNAP_PAGES) {
    test(`[VIS] ${name} first screen is his page at this window (within 0.5 % of pixels; the decided differences masked)`, { tag: '@guard', annotation: finding(`the lead, 2026-11-20: laptop, phone and tablet-on-its-side content pages compare with his page read in the same run, not a stored picture (${path})`) }, async ({ browser, page }, info) => {
      test.skip(CI_PROFILE, SNAPSHOT_SKIP);
      test.skip(info.project.name === 'tablet-upright', 'an upright tablet draws the phone version scaled (Q23): it keeps a stored reference');
      test.skip(!ORIGINAL_IS_LOCAL, 'his site is read only from a local build (IDLIFE_ORIGINAL_SITE)');
      const shot = async (p, base) => {
        await p.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', String(Date.now())); } catch {} });
        await p.goto(`${base}${path}`);
        await settle(p);
        await p.waitForLoadState('networkidle').catch(() => {});
        await p.waitForTimeout(1000);
        return p.screenshot({ animations: 'disabled', caret: 'hide', mask: [...BASE_MASK(p), ...DECIDED_MASK(p)] });
      };
      const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, 'his');
      let his;
      try { his = await shot(await g.context.newPage(), ORIGINAL); } finally { await g.close(); }
      const ours = await shot(page, SITE);
      const r = await pixelShare(page, ours, his);
      await info.attach('build.png', { body: ours, contentType: 'image/png' });
      await info.attach('his.png', { body: his, contentType: 'image/png' });
      expect(r.share, measured(`${(r.share * 100).toFixed(2)} % of ${r.size} pixels differ from his page`, `<= ${HIS_TOLERANCE * 100} %`)).toBeLessThanOrEqual(HIS_TOLERANCE);
    });
  }
});

test.describe('content page snapshots', () => {
  // spectrum-dm is deliberately not snapshotted: its first screen is a data-driven dot matrix and live counts.
  for (const [name, path] of SNAP_PAGES) {
    test(`[VIS] ${name} first screen matches its snapshot`, { tag: '@guard', annotation: finding(`snapshot baseline 2026-11-14 of ${path}`) }, async ({ page }, info) => {
      test.skip(CI_PROFILE, SNAPSHOT_SKIP);
      test.skip(info.project.name !== 'tablet-upright', 'compared with his page in the same run instead (the row above)');
      await page.goto(`${SITE}${path}`);
      await settle(page);
      await page.waitForLoadState('networkidle').catch(() => {});
      await expect(page).toHaveScreenshot(`${name}.png`, {
        animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.03, timeout: 20_000,
        mask: [page.locator('canvas'), page.locator('video'), page.locator('iframe'), page.locator('img[src*="cdn.id.life"]'), page.locator('[class*="wave"]')],
      });
    });
  }
});
