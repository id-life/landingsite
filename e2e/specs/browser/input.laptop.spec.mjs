// The desktop input model on the laptop: the input lock during a section jump, where sections come to
// rest, keyboard arrival at Connect, and hash deep links.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, expectSectionInView, measureScroll, navItems, openExperience, state, waitScrollIdle, wheelFlick } from '../../lib/experience.mjs';
import { SECTIONS, SITE } from '../../lib/site.mjs';

/** In-page: the pose of the Portfolio contact block (opacity and transform). */
const CONTACT_POSE = () => {
  const el = document.querySelector('.page2-contact');
  if (!el) return null;
  const c = getComputedStyle(el);
  let op = 1; let q = el; while (q) { op *= +getComputedStyle(q).opacity; q = q.parentElement; }
  return { opacity: +op.toFixed(3), transform: c.transform };
};
const isIdentity = (t) => t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)';

test.describe('desktop input model (laptop)', () => {
  test('[NAV] a reverse wheel flick during a section transition is honoured', { tag: '@target', annotation: [...finding('gsap-scroll#1, routing-nav-state#5: one wheel tick starts an uninterruptible 2-3 s scroll and locks input'), ...plan('MOT-01')] }, async ({ page }) => {
    await openExperience(page, '/');
    await waitScrollIdle(page);
    const r = await measureScroll(page, async () => {
      await wheelFlick(page, 300);
      await new Promise((res) => setTimeout(res, 300)); // the reverse flick lands mid-transition on purpose
      await wheelFlick(page, -300);
    }, { quietMs: 1200 });
    const sec = await activeSection(page);
    const ok = sec === 'vision_page' && r.settleMs <= 1800;
    expect(ok, measured(`after down then up 300 ms later: section ${sec}, settled ${r.settleMs} ms after the first flick (scrollY ${r.from} -> ${r.to})`, 'back on vision_page within 1.8 s of the first flick')).toBe(true);
  });

  test('[VIS] the Portfolio contact block rests fully revealed whatever the arrival path', { tag: '@target', annotation: [...finding('gsap-scroll#5, gsap-scroll#11: three landing points (0.95 / 0.96 / 0.965) leave Contact at 84-92 % of its entrance'), ...plan('MOT-01')] }, async ({ page }) => {
    const poses = {};
    // 1. Wheel from Vision.
    await openExperience(page, '/');
    await waitScrollIdle(page);
    await measureScroll(page, () => wheelFlick(page, 300), { quietMs: 1500 });
    await expectSectionInView(page, 'portfolio_page');
    poses.wheelDown = await page.evaluate(CONTACT_POSE);
    // 2. Wheel up from Insights.
    await openExperience(page, '/insights');
    await expectSectionInView(page, 'insights_page', 20_000);
    await waitScrollIdle(page);
    await measureScroll(page, () => wheelFlick(page, -300), { quietMs: 1500 });
    await expectSectionInView(page, 'portfolio_page');
    poses.wheelUp = await page.evaluate(CONTACT_POSE);
    // 3. Nav click.
    await openExperience(page, '/');
    await navItems(page).filter({ hasText: SECTIONS[1].label }).first().click();
    await expectSectionInView(page, 'portfolio_page');
    await waitScrollIdle(page, { quietMs: 1500 });
    poses.navClick = await page.evaluate(CONTACT_POSE);
    expect(Object.values(poses).every(Boolean), 'the .page2-contact block exists').toBe(true);
    const bad = Object.entries(poses).filter(([, p]) => p.opacity < 0.99 || !isIdentity(p.transform));
    expect(bad.length, measured(Object.entries(poses).map(([k, p]) => `${k}: opacity ${p.opacity}, ${p.transform}`).join('; '), 'opacity >= 0.99 and no transform on all 3 paths')).toBe(0);
  });

  test('[NAV] reaching Connect with the End key does not start a forced auto-scroll', { tag: '@target', annotation: finding('gsap-scroll#21, gsap-scroll#28: a forced 3 s auto-scroll on arrival at Connect') }, async ({ page }) => {
    await openExperience(page, '/');
    await waitScrollIdle(page);
    const r = await measureScroll(page, () => page.keyboard.press('End'), { quietMs: 1500, maxMs: 9000 });
    const s = await state(page);
    expect(r.settleMs, measured(`End: scrollY ${r.from} -> ${r.to}, settled after ${r.settleMs} ms (${s.path}, section ${await activeSection(page)})`, '<= 1200 ms')).toBeLessThanOrEqual(1200);
  });

  test('[NAV] /presence#the-network-state lands on Presence, not another section', { tag: '@target', annotation: finding('routing-nav-state#16, content-ia#20: stale NAV_LIST hash keys send hash deep links to the wrong section') }, async ({ page }) => {
    await page.goto(`${SITE}/presence#the-network-state`, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => page.evaluate(() => Boolean(document.querySelector('#nav')) && !document.querySelector('[class*="z-[500]"]')), { timeout: 60_000 }).toBe(true);
    await waitScrollIdle(page, { quietMs: 2000 });
    const sec = await activeSection(page);
    const { path } = await state(page);
    expect(`${path}|${sec}`, measured(`landed on ${path}, section ${sec}`, '/presence with engagement_page on screen')).toBe('/presence|engagement_page');
  });
});
