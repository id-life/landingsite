// Weight and health of the content hubs on a cold visit (laptop and phone). Shared visit per worker; HEAD sizes.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, mb, measured, plan } from '../../lib/annotate.mjs';
import { weigh } from '../../lib/weight.mjs';
import { envOnly } from '../../lib/site.mjs';

test.describe('content hubs (loading)', () => {
  test('[PERF] first-visit requested weight of /news is under 2 MB', { tag: '@target', annotation: finding('EVIDENCE.md: /news alone transfers 50 MB', 'RUN/lighthouse/summary.json /news 51.6 MB') }, async ({ visit }) => {
    const v = await visit('/news');
    const w = await weigh(v.requests);
    expect(w.total, measured(`${mb(w.total)} MB over ${w.count} URLs (${w.unknown} unknown size)`, '2 MB')).toBeLessThan(2e6);
  });

  for (const path of ['/news', '/podcast', '/podcast/56']) {
    test(`[ENG] ${path} loads with no uncaught error and no failed subresource`, { tag: '@guard', annotation: finding('RUN/pages/desktop/*/data.json network.failed') }, async ({ visit }) => {
      const v = await visit(path);
      expect(v.ready, v.readyError).toBe(true);
      expect(v.errors).toEqual([]);
      expect(v.failed.filter((x) => !envOnly(x.url)).map((f) => `${f.err} ${f.url.slice(0, 90)}`)).toEqual([]);
      expect(v.bad.filter((b) => b.type !== 'document' && !envOnly(b.url)).map((b) => `${b.status} ${b.url.slice(0, 90)}`)).toEqual([]);
    });
  }

  test('[PERF] /podcast first-visit weight stays under 5 MB', { tag: '@guard', annotation: [...finding('RUN/lighthouse/summary.json: /podcast 1.5 MB transfer; 3.06 MB (production) and 4.06 MB (local next start, less compression) by HEAD + compressed-GET sizes (ratchet bar 5 MB)'), ...plan('PERF-10')] }, async ({ visit }) => {
    const v = await visit('/podcast');
    const w = await weigh(v.requests);
    test.info().annotations.push({ type: 'measured', description: `measured: ${mb(w.total)} MB, bar: < 5 MB` });
    expect(w.total).toBeLessThan(5e6);
  });
});
