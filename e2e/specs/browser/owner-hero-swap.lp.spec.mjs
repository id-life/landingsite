// The hero wordmark's language swap (1A, "1A": the Chinese and English alternation restored as on his site), put back by
// the performance worker on roadmap/w1-perf e8397e0 (port 4582) and measured beside his site (its run of 2026-11-18,
// hero-swap/). The wordmark is drawn in the WebGL canvas, so its state is read from screenshots: the share of red
// pixels in the wordmark's band (the Chinese lockup carries the red infinity mark and 不朽真龙; the English wordmark is
// dark ink). Bars, the worker's, measured on his site:
// - laptop: after the intro, a click on the wordmark shows the Chinese lockup within 1 s; a second click 1 s later
//   brings back the English; a second click within 800 ms is ignored; clicks on the tagline and on empty space change
//   nothing; nothing changes in 12 s without input; the state is kept after going down a section and back; the page's
//   title does not change with it;
// - phone: a tap on a solid letter pixel swaps it, a tap between the strokes does nothing (the tap is aimed by reading
//   the screen, not at the box's centre);
// - reduced motion: a click still swaps, at once; nothing swaps by itself. His site still fades there (red by design).
// The pages load /?hero-glass=0, as the worker's probe does, so the wordmark's band is read without the glass layer.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { SITE } from '../../lib/site.mjs';

const WAITING = { type: 'waited', description: 'roadmap/w1-perf e8397e0 (the hero wordmark swaps on a click, as on his site), not on the preview yet' };
const ANSWER = 'the owner, 2026-11-18: "1A" (waves/owner-qa.md, top section); the performance worker\'s table of his site, 2026-11-18 (hero-swap)';
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);
/** The worker's points on the rest picture of each deck: the wordmark, the tagline, empty space; the wordmark's band. */
const PTS = {
  laptop: { word: [330, 395], tag: [720, 588], empty: [150, 760], band: [0, 300, 1440, 220] },
  phone: { tag: [195, 420], empty: [195, 640], band: [0, 300, 390, 140] },
};

/** After the intro: the loader (its 106x62 mark in the z-[500] layer) gone, then 3 s. */
async function afterIntro(page) {
  RED_BAR = page.viewportSize().width >= 1000 ? 0.06 : 0.002;
  await page.goto(`${SITE}/?hero-glass=0`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => { const o = [...document.querySelectorAll('svg[viewBox="0 0 106 62"]')].some((s) => s.closest('[class*="z-[500]"]')); if (o) window.__seenLoader = true; return window.__seenLoader && !o; }, null, { timeout: 60_000, polling: 100 }).catch(() => {});
  await page.waitForTimeout(3000);
}
/** The wordmark band from a screenshot: its red share and, for the phone, a dark pixel and a light one inside the ink. */
async function band(page, [x, y, w, h]) {
  const png = await page.screenshot({ type: 'png', clip: { x, y, width: w, height: h }, animations: 'allow' });
  return page.evaluate(async ({ b64, ox, oy }) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, img.width, img.height).data; const sx = img.width / (img.width / (window.devicePixelRatio || 1));
    let red = 0; let ink = 0; let dark = null; let light = null; let n = 0;
    for (let i = 0, p = 0; i < d.length; i += 4, p += 1) {
      const r = d[i]; const g = d[i + 1]; const b = d[i + 2]; n += 1;
      if (r > 150 && g < 90 && b < 90) red += 1;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (lum < 70) { ink += 1; if (!dark && p % img.width > img.width * 0.2 && p % img.width < img.width * 0.8) dark = [(p % img.width) / sx, Math.floor(p / img.width) / sx]; }
    }
    // A light pixel between strokes: on a row that has ink, a pixel at least 3 px from any ink on that row.
    if (dark) {
      const row = Math.round(dark[1] * sx);
      for (let x0 = Math.round(dark[0] * sx); x0 < img.width - 4; x0 += 1) {
        const at = (xx) => { const j = (row * img.width + xx) * 4; return 0.2126 * d[j] + 0.7152 * d[j + 1] + 0.0722 * d[j + 2]; };
        if ([0, 1, 2, 3].every((k) => at(x0 + k) > 180) && [-3, -2, -1].every((k) => at(x0 + k) > 180)) { light = [x0 / sx, row / sx]; break; }
      }
    }
    return { red: Math.round((red / n) * 10000) / 10000, ink: Math.round((ink / n) * 10000) / 10000, dark: dark && [dark[0] + ox, dark[1] + oy], light: light && [light[0] + ox, light[1] + oy] };
  }, { b64: png.toString('base64'), ox: x, oy: y });
}
// The red share that tells the lockup: measured on his site, 2026-11-18, laptop band 0 300 1440x220: the English wordmark
// 0.024 (its own red accents), the Chinese lockup 0.105; phone band 0 300 390x140: under 0.002, and above it once swapped.
let RED_BAR = 0.002;
const CN = (b) => b.red > RED_BAR;
const press = async (page, info, [x, y]) => { if (info.project.name === 'phone') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
/** Polls the band until `want(b)` or `ms` pass; returns the time it took (null when it never did) and the last reading. */
async function until(page, area, want, ms) {
  const t0 = Date.now(); let b = await band(page, area);
  while (!want(b) && Date.now() - t0 < ms) { await page.waitForTimeout(100); b = await band(page, area); }
  return { at: want(b) ? Date.now() - t0 : null, b };
}

test('[CON] laptop: a click on the hero wordmark shows the Chinese lockup within 1 s and a second click 1 s later brings back the English; a second click within 800 ms is ignored; the tagline and empty space change nothing; nothing changes by itself; kept after a section and back', {
  tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER), ...plan('CON-12')],
}, async ({ page }, info) => {
  only(info, ['laptop']);
  test.setTimeout(180_000);
  const P = PTS.laptop; const rows = []; const seen = [];
  await afterIntro(page);
  const title0 = await page.title();
  const rest = await band(page, P.band);
  if (CN(rest)) rows.push(`at rest the band already reads as the Chinese lockup (red ${rest.red})`);
  await page.waitForTimeout(12_000);
  const idle = await band(page, P.band);
  if (CN(idle) !== CN(rest)) rows.push(`it changed by itself in 12 s (red ${rest.red} to ${idle.red})`); else seen.push('still for 12 s');
  await press(page, info, P.word);
  const one = await until(page, P.band, CN, 1000);
  if (one.at === null) rows.push(`a click on the wordmark: no Chinese lockup within 1 s (red ${one.b.red})`); else seen.push(`click 1: the lockup in ${one.at} ms`);
  await page.waitForTimeout(1000 - (one.at ?? 1000) + 200);
  await press(page, info, P.word);
  const two = await until(page, P.band, (b) => !CN(b), 1000);
  if (two.at === null) rows.push(`a second click 1 s later: the English not back within 1 s (red ${two.b.red})`); else seen.push(`click 2: the English in ${two.at} ms`);
  await page.waitForTimeout(1200);
  // A second click within 800 ms is ignored.
  await press(page, info, P.word); await page.waitForTimeout(500); await press(page, info, P.word); await page.waitForTimeout(1500);
  const quick = await band(page, P.band);
  if (!CN(quick)) rows.push(`two clicks 500 ms apart: the second was not ignored (the English shown, red ${quick.red})`); else seen.push('the second of two quick clicks ignored');
  await page.waitForTimeout(1000); await press(page, info, P.word); await page.waitForTimeout(1500);
  const back = await band(page, P.band);
  if (CN(back)) rows.push('could not return to the English to go on');
  for (const [name, pt] of [['the tagline', P.tag], ['empty space', P.empty]]) {
    const b0 = await band(page, P.band); await press(page, info, pt); await page.waitForTimeout(1500); const b1 = await band(page, P.band);
    if (CN(b1) !== CN(b0)) rows.push(`a click on ${name} swapped it`); else seen.push(`${name}: no change`);
  }
  // Kept after going down a section and back.
  await page.waitForTimeout(1000); await press(page, info, P.word); await page.waitForTimeout(1500);
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(2500); await page.keyboard.press('ArrowUp'); await page.waitForTimeout(3000);
  const kept = await band(page, P.band);
  if (!CN(kept)) rows.push(`set to Chinese, a section down and back: the English shown (red ${kept.red})`); else seen.push('kept after a section and back');
  if (await page.title() !== title0) rows.push(`the page's title changed (${title0} to ${await page.title()})`);
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'his hero wordmark swap, step for step')).toEqual([]);
});

test('[CON] phone: a tap on a solid letter of the hero wordmark swaps it to the Chinese lockup; a tap between the strokes does nothing', {
  tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, 'the worker: a tap between the strokes does nothing, on his site too; aim the tap by reading the screen'), ...plan('CON-12')],
}, async ({ page }, info) => {
  only(info, ['phone']);
  test.setTimeout(120_000);
  const P = PTS.phone; const rows = []; const seen = [];
  await afterIntro(page);
  const rest = await band(page, P.band);
  if (!rest.dark) rows.push(`no ink in the wordmark band (ink ${rest.ink})`);
  else {
    if (rest.light) {
      await press(page, info, rest.light); await page.waitForTimeout(1500);
      const b = await band(page, P.band);
      if (CN(b) !== CN(rest)) rows.push(`a tap between the strokes at ${rest.light.map(Math.round)} swapped it`); else seen.push(`between the strokes at ${rest.light.map(Math.round)}: no change`);
    } else seen.push('no gap between strokes found on the row (not judged)');
    await press(page, info, rest.dark);
    const one = await until(page, P.band, CN, 1500);
    if (one.at === null) rows.push(`a tap on a letter at ${rest.dark.map(Math.round)}: no Chinese lockup within 1.5 s (red ${one.b.red})`); else seen.push(`a tap on a letter at ${rest.dark.map(Math.round)}: the lockup in ${one.at} ms`);
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'a tap on a letter swaps it; a tap between the strokes does not')).toEqual([]);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('[MOT] reduced motion: a click on the hero wordmark still swaps it, at once, and nothing swaps by itself', {
    tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, 'the worker: his site still fades under reduced motion (red there by design)'), ...plan('MOT-02')],
  }, async ({ page }, info) => {
    only(info, ['laptop']);
    test.setTimeout(120_000);
    const P = PTS.laptop; const rows = []; const seen = [];
    await afterIntro(page);
    const rest = await band(page, P.band); await page.waitForTimeout(12_000); const idle = await band(page, P.band);
    if (CN(idle) !== CN(rest)) rows.push('it swapped by itself in 12 s'); else seen.push('still for 12 s');
    await press(page, info, P.word);
    // "At once": the lockup fully drawn within 300 ms, with no fade between (its red share at its final value at once).
    // 300 ms, not 200 (the lead, 2026-11-18): a frame is 16 ms, and 229 ms was measured under two workers on 4583 for a
    // swap that takes 168 ms alone; 300 ms still separates it from his site's 615 ms fade.
    const one = await until(page, P.band, CN, 1000);
    if (one.at === null || one.at > 300) rows.push(`a click: the lockup ${one.at === null ? 'not within 1 s' : `after ${one.at} ms`} (wanted at once)`);
    else { await page.waitForTimeout(800); const fin = await band(page, P.band); if (fin.red > one.b.red * 1.5) rows.push(`a click: drawn by ${one.at} ms at red ${one.b.red}, still fading in to ${fin.red}`); else seen.push(`a click: the lockup at once (${one.at} ms)`); }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'a click swaps at once; nothing swaps by itself')).toEqual([]);
  });
});
