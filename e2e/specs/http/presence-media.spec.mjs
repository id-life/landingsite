// Every media address the Presence map uses answers (round j, 2026-11-17). Two videos of the Brain Resilience project
// had an address without the slash between folder and file name (engagement/sponsorsponsor-... for
// engagement/sponsor/sponsor-...), so both answered 404 and the map showed only their covers, on the build the owner had
// then (e87912a) and on his production site alike; fixed in 81c2b11 (src/constants/engagement.tsx), after which all 63
// media addresses of the map answer 200.
// The addresses are read from the map's data in the checkout the server was built from (SITE_REPO,
// src/constants/engagement.tsx): every whole address of a picture or a video, absolute (the resources host) or of the
// site itself (/imgs/..., /videos/...). Each is asked for once with GET, the first byte only (Range), so no video is
// downloaded: 200 or 206 is an answer. GET only; nothing of the production site's own host is asked for.
import { httpTest as test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { exists, read } from '../../lib/source.mjs';
import { SITE } from '../../lib/site.mjs';

const FILE = 'src/constants/engagement.tsx';
const MEDIA = /\.(webp|webm|mp4|mov|jpe?g|png|avif|gif|svg)$/i;

test('[CON] every picture and video address of the Presence map answers 200', {
  tag: '@guard', annotation: [...finding('81c2b11: two Brain Resilience videos answered 404 (engagement/sponsorsponsor-...), on e87912a and on production; all 63 media addresses answer 200 after it'), ...plan('CON-01', 'PERF-02')],
}, async ({ request }) => {
  test.setTimeout(240_000);
  expect(exists(FILE), `the map's data, ${FILE}, in the site checkout (SITE_REPO)`).toBe(true);
  const source = read(FILE);
  const quoted = [...source.matchAll(/['"`]((?:https?:\/\/[^'"`\s]+)|(?:\/(?:imgs|videos|svgs|images|media)\/[^'"`\s]+))['"`]/g)].map((m) => m[1]).filter((u) => MEDIA.test(u.split('?')[0]));
  const urls = [...new Set(quoted)].filter((u) => !/^https?:\/\/(www\.)?id\.life(\/|$)/.test(u));
  expect(urls.length, `media addresses found in ${FILE}`).toBeGreaterThan(20);
  const bad = [];
  for (const u of urls) {
    const abs = u.startsWith('/') ? `${SITE}${u}` : u;
    let status = 0;
    try {
      const res = await request.get(abs, { headers: { range: 'bytes=0-0' }, timeout: 20_000, maxRedirects: 3, failOnStatusCode: false });
      status = res.status();
      await res.dispose();
    } catch (e) { status = `no answer (${String(e.message).slice(0, 40)})`; }
    if (status !== 200 && status !== 206) bad.push(`${u} answered ${status}`);
  }
  expect(bad, measured(bad.length ? `${bad.length} of ${urls.length} addresses do not answer: ${bad.slice(0, 6).join('; ')}` : `all ${urls.length} addresses answer`, 'every media address of the map answers 200 (206 for the first byte)')).toEqual([]);
});
