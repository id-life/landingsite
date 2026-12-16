// Wave-0 items checked over HTTP (no browser). The wave gate links items to these titles and plan ids.
import { httpTest as test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { SITE } from '../../lib/site.mjs';

test.describe('wave 0 over HTTP', () => {
  test('[SEO] malformed podcast ids return 404', { tag: '@target', annotation: [...finding('ENG-07: unknown or malformed /podcast/<id> throws instead of a 404', 'routing-nav-state#13'), ...plan('ENG-07')] }, async ({ request }) => {
    // ENG-07 A5: /podcast/rss and /podcast/feed "return 308 to the hosted feed (SEO-feeds) or 404 until that ships"; the
    // three malformed ids return 404. For /podcast/rss, the lead's reading of 2026-11-21 (not the owner's words; the
    // plan's acceptance_read, tests/scripts/plan-reading-2026-11-21.mjs): A5's "308" is a redirect to the hosted feed,
    // temporary by design, so only a 307 passes there (a podcast app subscribed through his address keeps it and follows
    // a later change of host), as the guard in owner-head.spec.mjs holds. /podcast/feed keeps A5's own words.
    const res = [];
    for (const id of ['abc', '56abc', '1.5', 'rss', 'feed']) {
      const r = await request.get(`${SITE}/podcast/${id}`, { maxRedirects: 0, failOnStatusCode: false });
      res.push({ id, status: r.status(), location: r.headers().location ?? '' });
    }
    const hosted = (r) => /^https:\/\//.test(r.location) && !/(^|\.)id\.life\//.test(r.location.replace(/^https:\/\//, ''));
    const ok = (r) => (r.id === 'rss' ? r.status === 307 && hosted(r) : r.status === 404 || (r.id === 'feed' && r.status === 308 && hosted(r)));
    const bad = res.filter((r) => !ok(r));
    expect(bad.length, measured(res.map((r) => `/podcast/${r.id} ${r.status}${r.location ? ` -> ${r.location}` : ''}`).join(', '), '404 for the three malformed ids; a 307 to the hosted feed for rss; 404 or a 308 to the hosted feed for feed')).toBe(0);
  });
});
