// The owner's decisions (lib/owner-decisions.mjs) as a crawler reads them: what the server sends before any script
// runs. One so far: the papers group of Spectrum is named "Papers & Reviews", and "Peer Reviews" is written nowhere in
// the HTML of the Spectrum pages (his words, 2026-11-17: "Change it to Papers & Reviews 论文与综述"). The original sends
// "Peer Reviews" five times on each of these pages (a heading kept for crawlers, and the page's data), so this guard is
// red on the original by design. GET only.
import { httpTest as test, expect } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { getPage } from '../../lib/http-cache.mjs';
import { decode } from '../../lib/html.mjs';
import { cite, decision } from '../../lib/owner-decisions.mjs';

const HEADING = decision('spectrum-heading');
const C = HEADING.contract;
const times = (text, word) => text.split(word).length - 1;

test(`[CON] the HTML the server sends for the Spectrum pages says "${C.heading}" and never "${C.retired}"`, {
  tag: '@guard', annotation: finding(cite(HEADING)),
}, async ({ request }) => {
  const rows = [];
  for (const path of C.retiredOn) {
    const { status, html } = await getPage(request, path);
    // The whole response, scripts and structured data included, with entities decoded; any case, any white space.
    const text = decode(html).replace(/\s+/g, ' ').toLowerCase();
    rows.push({ path, status, retired: times(text, C.retired.toLowerCase()), named: times(text, C.heading.toLowerCase()) });
  }
  const bad = rows.filter((r) => r.status !== 200 || r.retired > 0 || (r.path === C.route && r.named === 0));
  expect(bad.map((r) => r.path), measured(rows.map((r) => `${r.path} (${r.status}): "${C.retired}" ${r.retired} times, "${C.heading}" ${r.named} times`).join('; '), `"${C.retired}" in none of ${C.retiredOn.join(', ')}, and "${C.heading}" in the HTML of ${C.route}`)).toEqual([]);
});
