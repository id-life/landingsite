// Image delivery per defect (laptop and phone): sizes come from HEAD requests of the URLs the page asked
// for (cdn.id.life images are replaced by a placeholder in the browser; their real size is probed).
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, kb, measured, plan } from '../../lib/annotate.mjs';
import { weigh } from '../../lib/weight.mjs';

test.describe('images', () => {
  test('[PERF] /news covers are served resized (150 KB or less each)', { tag: '@target', annotation: [...finding('assets-images-fonts#1, perf-bundle#4: CMS covers are raw originals, no resize'), ...plan('PERF-01')] }, async ({ visit }) => {
    const v = await visit('/news');
    // A cover is the CMS image itself or a resizing proxy of it (/_next/image?url=<encoded cdn URL>, as a fix
    // would serve it); the proxy URL is weighed as requested, so a resized cover counts at its delivered size.
    const covers = v.requests.filter((r) => { let u = r.url; try { u = decodeURIComponent(u); } catch { /* keep */ } return /cdn\.id\.life\/.*\.(png|jpe?g|webp|gif|avif)/i.test(u); });
    expect(covers.length, '/news requests cover images').toBeGreaterThan(0);
    const w = await weigh(covers);
    const big = w.rows.filter((r) => (r.bytes ?? 0) > 150e3);
    expect(big.length, measured(`${big.length}/${w.count} covers over 150 KB; largest ${kb(w.largest[0]?.bytes ?? 0)} KB`, '0 over 150 KB')).toBe(0);
  });

  test('[PERF] the first visit to / requests no image the visitor cannot see yet beyond 300 KB in total', { tag: '@target', annotation: finding('assets-images-fonts#9, assets-images-fonts#10, assets-images-fonts#13: particle stencils, twin stills and sponsor PNGs on load') }, async ({ visit }) => {
    const v = await visit('/');
    const local = v.requests.filter((r) => /\/imgs\/(particle|twin|investments)\//.test(r.url));
    const w = await weigh(local);
    expect(w.total, measured(`${kb(w.total)} KB over ${w.count} /imgs/particle|twin|investments files`, '<= 300 KB')).toBeLessThanOrEqual(300e3);
  });
});
