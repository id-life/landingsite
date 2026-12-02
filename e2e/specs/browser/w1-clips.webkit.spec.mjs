// The re-encoded clips in WebKit, as an iPad and as an iPhone (the lead, 2026-11-20; merge/w1-b4 d289c8a). WebKit draws
// HEVC with alpha, so the site gives it <base>/<path>.hevca.mp4 (src/lib/alpha-clips.ts), and the clip is drawn with its
// transparency: the page behind shows through. Read on the Digital Twin's avatar (the phone version: Playwright's iPad
// Pro 11 is upright, 834x1194, and gets it), with the same alpha probe the site uses (its 1.2 KB /media/alpha-probe.mp4,
// left half transparent: the left pixel must come out transparent, the right opaque) and nothing opaque behind the clip.
// Real media only for the two capability clips and the clips under resources.id.life/v2 (w1-clips.tablet.spec.mjs
// CLIP_MEDIA); every other media request still gets the silent stub. Whether this Mac's WebKit build draws HEVC alpha
// is part of what the row says: a false probe is reported as such, with the format the browser can play.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { CLIP_MEDIA, V2_CLIP as V2 } from '../../lib/clips.mjs';

test.describe('webkit clips', () => {
  test('[CON] WebKit as an iPad and as an iPhone: the Twin\'s avatar is twin/M0-1.hevca.mp4 from resources.id.life/v2 (3,005,523 bytes), drawn with its transparency @webkit', {
    tag: ['@guard'],
    annotation: [{ type: 'waited', description: 'merge/w1-b4 d289c8a (ALPHA_CLIPS_BASE set, the clips uploaded), not built yet' }, ...finding('the lead, 2026-11-20: WebKit as an iPad and as an iPhone takes the .hevca.mp4 files and draws them with transparency'), ...plan('RWD-08', 'PERF-01')],
  }, async ({ browser }, info) => {
    test.setTimeout(240_000);
    const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, 'webkit clips', {}, { media: CLIP_MEDIA });
    try {
      const sizes = {};
      g.context.on('response', (r) => { const m = r.url().match(V2); if (!m) return; const h = r.headers(); const total = h['content-range']?.match(/\/(\d+)$/)?.[1] ?? h['content-length']; if (total) sizes[`${m[1]}.${m[2]}`] = Number(total); });
      const page = await g.context.newPage();
      await arriveAt(page, '/digitaltwin');
      for (let quiet = 0, t0 = Date.now(); quiet < 3 && Date.now() - t0 < 60_000;) { const busy = await page.evaluate(() => document.querySelectorAll('.loading-text').length > 0); quiet = busy ? 0 : quiet + 1; await page.waitForTimeout(500); }
      await page.waitForTimeout(3000);
      const r = await page.evaluate(async () => {
        const v = [...document.querySelectorAll('video')].find((x) => /resources\.id\.life\/v2\//.test(x.currentSrc || x.getAttribute('src') || ''));
        const any = [...document.querySelectorAll('video')].map((x) => (x.currentSrc || x.getAttribute('src') || '').split('/').slice(-2).join('/'));
        const plays = { hevc: document.createElement('video').canPlayType('video/mp4; codecs="hvc1"'), vp9: document.createElement('video').canPlayType('video/webm; codecs="vp9"') };
        const probe = await new Promise((resolve) => {
          const vd = document.createElement('video'); if (!vd.canPlayType('video/mp4; codecs="hvc1"')) { resolve('cannot play HEVC'); return; }
          let done = false; const fin = (x) => { if (!done) { done = true; resolve(x); } }; setTimeout(() => fin('no frame in 3 s'), 3000);
          const check = () => { try { const W = vd.videoWidth; const H = vd.videoHeight; if (!W || !H) return; const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(vd, 0, 0, W, H); const y = Math.floor(H / 2); fin(cx.getImageData(Math.floor(W / 8), y, 1, 1).data[3] < 64 && cx.getImageData(Math.floor((W * 7) / 8), y, 1, 1).data[3] > 192 ? 'transparent' : 'opaque'); } catch (e) { fin(`error ${e.name}`); } };
          vd.muted = true; vd.playsInline = true; vd.addEventListener('loadeddata', check); vd.addEventListener('playing', check); vd.addEventListener('error', () => fin('error')); vd.src = '/media/alpha-probe.mp4'; vd.play().catch(() => {});
        });
        let opaque = null; if (v) for (let q = v.parentElement; q && q !== document.body; q = q.parentElement) { const c = getComputedStyle(q).backgroundColor; const m = c.match(/rgba?\(([^)]+)\)/); const a = m ? (m[1].split(',')[3] ?? '1').trim() : '0'; if (+a > 0.05) { opaque = `${q.tagName.toLowerCase()} ${c}`; break; } }
        return { src: v ? (v.currentSrc || v.getAttribute('src')).split('/v2/')[1] : null, any, plays, probe, opaque };
      });
      const rows = [];
      const where = `${info.project.name}`;
      if (!r.src) rows.push(`${where}: no v2 clip for the Twin's avatar (videos ${r.any.join(', ') || 'none'}; plays HEVC "${r.plays.hevc}", VP9 "${r.plays.vp9}"; the alpha probe: ${r.probe})`);
      else {
        if (r.src !== 'twin/M0-1.hevca.mp4') rows.push(`${where}: the avatar is ${r.src}, not twin/M0-1.hevca.mp4`);
        if (r.probe !== 'transparent') rows.push(`${where}: the alpha probe says ${r.probe}`);
        if (r.opaque) rows.push(`${where}: opaque behind the clip: ${r.opaque}`);
        if (sizes['twin/M0-1.hevca.mp4'] !== undefined && sizes['twin/M0-1.hevca.mp4'] !== 3005523) rows.push(`${where}: twin/M0-1.hevca.mp4 is ${sizes['twin/M0-1.hevca.mp4']} bytes, not 3,005,523`);
      }
      const say = `${where}: avatar ${r.src ?? 'none'}, probe ${r.probe}, sizes ${Object.entries(sizes).map(([k, v]) => `${k} ${v}`).join(', ') || 'none stated'}`;
      expect(rows, measured(rows.join('; ') || say, 'the Twin\'s avatar is twin/M0-1.hevca.mp4 from v2 (3,005,523 bytes), the alpha probe transparent, nothing opaque behind it')).toEqual([]);
    } finally { await g.close(); }
  });
});
