// Campaign landings (laptop and tablet): attribution must survive the landing, and the experience must not push
// extra history entries while it settles.
//   - On an analytics build (ANALYTICS_BUILD): the first page_view carries the landing's UTM, and afterwards the
//     address bar is cleaned of utm_* (DATA-08: shared links carry no old campaign).
//   - On a build without analytics nothing reads the campaign, so the query string must still be in the address bar.
// Before wave 0 a pushState after load dropped the query before analytics read it and stacked history entries.
// "No history entry" is measured from the landing document's start (history.length then), not as an absolute 1:
// how many entries the tab had before the landing is the browser's business, not the site's.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { acceptIfAsked } from '../../lib/consent.mjs';
import { openExperience, waitNetworkQuiet, waitScrollIdle } from '../../lib/experience.mjs';
import { gaEvents } from '../../lib/ga.mjs';
import { ANALYTICS_BUILD } from '../../lib/site.mjs';

test('[DATA] a UTM landing reaches analytics with its campaign and adds no history entry', { tag: '@target', annotation: finding('analytics-code#13: desktop pushState after load drops UTM/gclid and stacks history entries; DATA-08: the first page_view keeps the landing URL, then the address bar is cleaned') }, async ({ page, safety }) => {
  const q = '?utm_source=test&utm_medium=audit&utm_campaign=coverage';
  await page.addInitScript(() => { if (window.top === window) window.__h0 = history.length; });
  await openExperience(page, `/portfolio${q}`);
  // The history growth at each step, so a growing history names the step that grew it.
  const grew = () => page.evaluate(() => history.length - (window.__h0 ?? history.length));
  const steps = [`loaded +${await grew()}`];
  if (ANALYTICS_BUILD && (await acceptIfAsked(page))) steps.push(`accepted +${await grew()}`);
  await waitScrollIdle(page);
  steps.push(`settled +${await grew()}`);
  if (ANALYTICS_BUILD) {
    await expect.poll(() => gaEvents(safety.beacons).some((e) => e.en === 'page_view'), { timeout: 20_000 }).toBe(true).catch(() => {});
    await waitNetworkQuiet(safety, { quietMs: 2500, maxMs: 15_000 });
  } else await page.waitForTimeout(3000);
  const r = await page.evaluate(() => ({ search: location.search, path: location.pathname, grew: history.length - (window.__h0 ?? history.length) }));
  const first = gaEvents(safety.beacons).find((e) => e.en === 'page_view');
  const ok = ANALYTICS_BUILD
    ? Boolean(first && /utm_source=test/.test(first.dl) && /utm_campaign=coverage/.test(first.dl)) && !/utm_/.test(r.search) && r.grew === 0
    : r.search.includes('utm_source=test') && r.search.includes('utm_campaign=coverage') && r.grew === 0;
  const seen = ANALYTICS_BUILD ? `first page_view ${first?.dl ?? 'none'}; then ${r.path}${r.search || ' (no query)'}` : `${r.path}${r.search || ' (no query)'}`;
  expect(ok, measured(`${seen}, history +${r.grew} (${steps.join(', ')})`, ANALYTICS_BUILD ? 'first page_view carries the UTM, then no utm_* in the address bar, no history entry added' : `${q} kept, no history entry added`)).toBe(true);
});
