// The owner's answers of 2026-11-18 that the raw HTML can show (round q). His words are in waves/owner-qa.md, top
// section; these are measured on his site (4540, 6a90671) and must pass there.
// - 5i "follow yours" (the lead's recommendation: his tab titles exactly): every route's <title> is his site's,
//   character for character.
// - 2A: /about is removed: the address answers as an unknown address, as on his site (404), and nothing links to it.
import { httpTest as test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { SITE } from '../../lib/site.mjs';

const WAITING = { type: 'waited', description: 'the content worker\'s put-backs of 2026-11-18 (roadmap/w1-content: 5i, 2A), not on the preview yet' };
/** His titles, read from his site (4540) on 2026-11-18; the nine of the lead's list are his own words too. */
const TITLES = {
  '/': 'Immortal Dragons 不朽真龙',
  '/portfolio': 'Portfolio 投资',
  '/insights': 'Insights 洞见',
  '/spectrum': 'Spectrum 谱系',
  '/presence': 'Presence 印记',
  '/digitaltwin': 'DigitalTwin 孪生',
  '/connect': 'CONNECT 联结',
  '/news': 'News 新闻 | Immortal Dragons',
  '/podcast': 'Podcast 播客 | Immortal Dragons 不朽真龙',
  '/news/immortal-dragons-news-and-updates': 'Immortal Dragons News and Updates',
  '/spectrum/influence-network': 'Influence Network | Immortal Dragons',
  '/spectrum/disease-management': 'Disease Management & Cure Status | Immortal Dragons',
};
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'");

test('[SEO] every route is titled exactly as on his site (the nine of his answer 5i, the articles and the tools)', {
  tag: ['@guard'],
  annotation: [WAITING, ...finding('the owner, 2026-11-18, answer 5i: "5i follow yours" (the lead\'s recommendation: put back his tab titles exactly); his site measured on 4540'), ...plan('SEO-06')],
}, async ({ request }) => {
  const rows = [];
  for (const [route, want] of Object.entries(TITLES)) {
    const html = await (await request.get(`${SITE}${route}`)).text();
    const got = decode((html.match(/<title[^>]*>([^<]*)<\/title>/) || [])[1] ?? '');
    if (got !== want) rows.push(`${route}: "${got}" (his: "${want}")`);
  }
  expect(rows, measured(rows.join('; ') || `${Object.keys(TITLES).length} routes titled as on his site`, 'every title his site\'s, character for character')).toEqual([]);
});

test('[CON] /about answers as an unknown address, as on his site (404)', {
  tag: ['@guard'],
  annotation: [WAITING, ...finding('the owner, 2026-11-18, answer 2A: "2A" (/about is removed); his site answers /about with 404'), ...plan('CON-01')],
}, async ({ request }) => {
  const r = await request.get(`${SITE}/about`, { maxRedirects: 0 });
  expect(r.status(), measured(`/about answers ${r.status()}`, '404, as on his site')).toBe(404);
});
