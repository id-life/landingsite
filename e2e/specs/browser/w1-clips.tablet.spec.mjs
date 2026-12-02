// The transparent clips (the Digital Twin's avatar and the Presence map's cards) with the owner's re-encoded clips switched
// on (merge/w1-b4 d289c8a: ALPHA_CLIPS_BASE = 'https://resources.id.life/v2', a constant). The site picks a format by
// what the browser actually draws (src/lib/alpha-clips.ts detectAlphaClipFormat: a tiny clip of each kind, transparent
// on the left, is drawn into a canvas): VP9 with alpha (<base>/<path>.vp9a.webm) where it draws, else HEVC with alpha
// (<path>.hevca.mp4, Safari), else the still image. Chromium is held here, as an Android tablet (800x1280 upright: the
// phone version with the avatar; 1280x800 on its side) and on the laptop (1440x900); WebKit as an iPad and an iPhone is
// held in w1-clips.webkit.spec.mjs.
// Real media only where the choice depends on it (the performance worker's runs, recorded comparison): the site's two capability clips (/media/alpha-probe.webm and .mp4, 633 B and 1.2 KB)
// and the re-encoded clips under resources.id.life/v2; every other media request still gets the silent stub, so an
// original clip (resources.id.life/<path>.webm, 19 to 21 MB) is never downloaded, and no other host is reached.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { tree } from '../../lib/experience.mjs';
import { DEVICES } from '../../lib/site.mjs';
import { CLIP_MEDIA, ORIGINAL_CLIP as ORIGINAL, V2_CLIP as V2 } from '../../lib/clips.mjs';

// A Samsung Galaxy Tab S9 in Chrome: Chrome on an Android tablet sends no "Mobile" token.
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ANDROID = { dpr: 2, mobile: true, touch: true, ua: ANDROID_UA };
const LAPTOP = DEVICES.laptop;
const WAITING = { type: 'waited', description: 'merge/w1-b4 d289c8a (ALPHA_CLIPS_BASE set, the clips uploaded), not built yet' };
const WHY = finding('the lead, 2026-11-20: the re-encoded clips switched on (d289c8a); WebKit takes .hevca.mp4, Chromium .vp9a.webm, a browser that draws neither the still; no clip before it is needed');
const only = (info) => test.skip(info.project.name !== 'tablet-side', 'one run: the row opens its own profiles and windows');
const use = (info, d, size) => { const [width, height] = size.split('x').map(Number); return { ...info.project.use, viewport: { width, height }, deviceScaleFactor: d.dpr, isMobile: d.mobile, hasTouch: d.touch, userAgent: d.ua ?? undefined, __projectName: info.project.name }; };
/** A browser that draws neither format: it says it cannot play either (the site then never tries). */
const NEITHER = () => { HTMLMediaElement.prototype.canPlayType = () => ''; };

/** Every clip request with the time since the page opened, and the file size the answer states. */
function clipLog(ctx) {
  const t0 = Date.now(); const log = [];
  ctx.on('response', async (r) => {
    const url = r.url(); if (!V2.test(url) && !ORIGINAL.test(url)) return;
    const h = r.headers(); const range = h['content-range']?.match(/\/(\d+)$/)?.[1];
    log.push({ url, t: Date.now() - t0, v2: V2.test(url), size: range ? Number(range) : Number(h['content-length'] ?? NaN), status: r.status() });
  });
  return { log, since: (t) => log.filter((x) => x.t >= t), now: () => Date.now() - t0, at: (epochMs) => epochMs - t0 };
}
const name = (url) => (url.match(V2)?.slice(1).join('.') ?? url.split('/').slice(-2).join('/'));

/** The Twin (its avatar's clip or still) and the Presence map (its cards' clips and when they were fetched) on one profile. */
async function read(browser, info, d, size, { neither = false } = {}) {
  const g = await guardedContext(browser, use(info, d, size), info.workerIndex, `clips ${size}`, {}, { media: CLIP_MEDIA });
  try {
    if (neither) await g.context.addInitScript(NEITHER);
    const L = clipLog(g.context);
    const page = await g.context.newPage();
    await arriveAt(page, '/digitaltwin');
    for (let quiet = 0, t0 = Date.now(); quiet < 3 && Date.now() - t0 < 60_000;) { const busy = await page.evaluate(() => document.querySelectorAll('.loading-text').length > 0); quiet = busy ? 0 : quiet + 1; await page.waitForTimeout(500); }
    await page.waitForTimeout(3000);
    const twin = { deck: await tree(page), ...(await page.evaluate(() => ({ videos: [...document.querySelectorAll('video')].map((v) => v.currentSrc || v.getAttribute('src') || '').filter(Boolean), stills: [...document.querySelectorAll('img')].filter((i) => /\/twin\/model\//.test(decodeURIComponent(i.getAttribute('src') || ''))).length }))) };
    await page.close();
    // Presence: before any card opens, then each card as it opens (the phone version's tour opens them by itself; the
    // laptop version's map waits for a click, so the first point in the window is clicked or tapped).
    // When a card opens is stamped in the page, as it happens (a dot gaining data-active="true"), on the clock the request
    // log uses: read by polling after the arrival, the phone version's first card (its tour starts during the arrival)
    // looked 965 ms late on 417b90d although its clip came 5 ms after it opened (the probe of 2026-11-20).
    await g.context.addInitScript(() => {
      window.__cardsOpened = [];
      new MutationObserver((ms) => { for (const m of ms) if (m.target.getAttribute?.('data-active') === 'true' && /world-map-dot/.test(m.target.getAttribute('class') ?? '')) window.__cardsOpened.push(Date.now()); })
        .observe(document, { subtree: true, attributes: true, attributeFilter: ['data-active'] });
    });
    const p2 = await g.context.newPage(); const tArrive = L.now();
    await arriveAt(p2, '/presence');
    const opens = async () => (await p2.evaluate(() => window.__cardsOpened ?? [])).map((t) => L.at(t));
    const cardClips = () => L.log.filter((x) => x.t >= tArrive && /engagement\//.test(x.url));
    for (const t0 = Date.now(); Date.now() - t0 < 20_000 && !(await opens()).length;) await p2.waitForTimeout(100);
    if (!(await opens()).length) {
      // The laptop version's map waits for a visitor. Only some cards hold a clip (the sponsors', the research projects'
      // and the books'; pressing the first point, which holds none, read as "no card clip" on 417b90d), so the points in
      // the window are pressed in turn, 3 s each, until a card clip has come.
      const pts = await p2.evaluate(() => [...document.querySelectorAll('[class*="world-map-dot-"] svg circle')].map((x) => x.getBoundingClientRect()).filter((r) => r.width > 0 && r.left > 4 && r.top > 4 && r.right < innerWidth - 4 && r.bottom < innerHeight - 4).map((r) => [r.left + r.width / 2, r.top + r.height / 2]));
      for (const pt of pts) {
        if (d.touch) await p2.touchscreen.tap(...pt); else await p2.mouse.click(...pt);
        await p2.waitForTimeout(3000);
        if (cardClips().length) break;
      }
    }
    await p2.waitForTimeout(15_000);
    const opened = await opens();
    const tFirst = opened.length ? Math.min(...opened) : null;
    // The cards' clips by the request log (a card's <video> goes when its card closes): which were fetched, and how long
    // before the first card opened any of them was.
    const engagement = cardClips();
    const early = tFirst === null ? engagement : engagement.filter((x) => x.t < tFirst).map((x) => ({ ...x, ahead: tFirst - x.t }));
    return { twin, cards: engagement.map((x) => x.url), early, tFirst, log: L.log, opened: opened.length };
  } finally { await g.close(); }
}

test('[CON] the re-encoded clips in Chromium (an Android tablet upright and on its side, the laptop): .vp9a.webm from resources.id.life/v2, the still where neither format draws, and no clip before it is needed', {
  tag: ['@guard'], annotation: [WAITING, ...WHY, ...plan('RWD-08', 'PERF-01')],
}, async ({ browser }, info) => {
  only(info);
  test.setTimeout(600_000);
  const rows = []; const seen = [];
  for (const [label, d, size] of [['Android upright', ANDROID, '800x1280'], ['Android on its side', ANDROID, '1280x800'], ['laptop', LAPTOP, '1440x900']]) {
    const r = await read(browser, info, d, size);
    const where = `${label} ${size} (${r.twin.deck} deck)`;
    const twinClip = r.twin.videos.find((v) => V2.test(v));
    if (r.twin.deck === 'phone' && !(twinClip && /\.vp9a\.webm/.test(twinClip))) rows.push(`${where}: the Twin's avatar is ${twinClip ? name(twinClip) : `not a v2 clip (videos ${r.twin.videos.map(name).join(', ') || 'none'}, ${r.twin.stills} stills)`}`);
    // A card's clip is fetched as its card opens: more than half a second before the first card opened (or was pressed)
    // is before it is needed; how far ahead each came is reported either way.
    const tooEarly = r.early.filter((x) => (x.ahead ?? Infinity) > 500);
    if (tooEarly.length) rows.push(`${where}: ${tooEarly.length} card clip(s) fetched before any card opened (${tooEarly.map((x) => `${name(x.url)} ${x.ahead ?? '?'} ms ahead`).join(', ')})`);
    const cards = r.cards.filter((v) => V2.test(v));
    if (!cards.length) rows.push(`${where}: no card clip fetched from v2 (${r.opened} card(s) open)`);
    else if (!cards.every((v) => /\.vp9a\.webm/.test(v))) rows.push(`${where}: a card clip in another format: ${cards.map(name).join(', ')}`);
    const originals = r.log.filter((x) => !x.v2);
    if (originals.length) rows.push(`${where}: an original clip requested: ${originals.map((x) => name(x.url)).join(', ')}`);
    seen.push(`${where}: Twin ${twinClip ? name(twinClip) : `${r.twin.stills} stills`}; cards ${[...new Set(cards.map(name))].join(', ') || 'none'} (${r.opened} open); ahead of the first card: ${r.early.map((x) => `${name(x.url)} ${x.ahead ?? '?'} ms`).join(', ') || 'none'}`);
  }
  // A browser that draws neither format: the stills, and no clip fetched at all.
  const n = await read(browser, info, ANDROID, '800x1280', { neither: true });
  if (n.twin.videos.some((v) => V2.test(v)) || !n.twin.stills) rows.push(`neither format: the Twin's avatar ${n.twin.videos.map(name).join(', ') || `${n.twin.stills} stills`}, not the still`);
  if (n.log.length) rows.push(`neither format: ${n.log.length} clip(s) fetched (${n.log.map((x) => name(x.url)).join(', ')})`);
  seen.push(`neither format: ${n.twin.stills} Twin stills, ${n.log.length} clips fetched`);
  test.info().annotations.push({ type: 'measured-detail', description: seen.join('; ') });
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'Chromium plays .vp9a.webm from resources.id.life/v2 (the avatar on the phone version, each card as it opens, none before), a browser that draws neither shows the stills and fetches no clip, no original clip is ever requested')).toEqual([]);
});

// The weight a visitor carries: each clip fetched is the re-encoded file, not the original (19 to 21 MB). The file
// size is the one the answer states (Content-Range's total, or Content-Length of a whole answer); the performance
// worker's figures for the Twin's first clip: 2,394,610 bytes as .vp9a.webm, 3,005,523 as .hevca.mp4 (the WebKit file).
test('[PERF] each clip Chromium fetches is the re-encoded file (the Twin\'s first 2,394,610 bytes as .vp9a.webm), never an original of 19 to 21 MB', {
  tag: ['@guard'], annotation: [WAITING, ...finding('the lead, 2026-11-20: bytes are a real effect on visitors; per clip the v2 file, not the original'), ...plan('PERF-01')],
}, async ({ browser }, info) => {
  only(info);
  test.setTimeout(300_000);
  const r = await read(browser, info, ANDROID, '800x1280');
  const rows = []; const sizes = {};
  for (const x of r.log) if (Number.isFinite(x.size)) sizes[name(x.url)] = x.size;
  const m0 = sizes['twin/M0-1.vp9a.webm'];
  if (m0 === undefined) rows.push(`the Twin's first clip (twin/M0-1.vp9a.webm) not fetched or its size not stated (fetched: ${Object.keys(sizes).join(', ') || 'none'})`);
  else if (m0 !== 2394610) rows.push(`twin/M0-1.vp9a.webm is ${m0} bytes, not 2,394,610`);
  for (const [k, v] of Object.entries(sizes)) if (v > 6e6) rows.push(`${k} is ${v} bytes (over 6 MB: an original's size)`);
  const originals = r.log.filter((x) => !x.v2);
  if (originals.length) rows.push(`an original clip requested: ${originals.map((x) => name(x.url)).join(', ')}`);
  const say = Object.entries(sizes).map(([k, v]) => `${k} ${v.toLocaleString('en-US')} B`).join(', ') || 'no clip fetched';
  expect(rows, measured(rows.join('; ') || say, 'every clip fetched is its v2 file (twin/M0-1.vp9a.webm 2,394,610 bytes), none over 6 MB, no original requested')).toEqual([]);
});
