// DATA-12 A1 (wave 2), on an analytics build (IDLIFE_ANALYTICS_BUILD=1, scripts/analytics-build.sh): "playback started
// by the button, by the progress bar and by a transcript timestamp each yields exactly one podcast_play per page; 25,
// 50 and 75 fire once each; ended yields podcast_complete". The lead's row (2026-11-21): each of the three starts plays
// 30 s on the long stub (silence as long as the real file, lib/audio-stub.mjs, asked for by this context whatever
// IDLIFE_AUDIO_STUB says) before podcast_play is read, since the site counts an episode as played after 30 s of
// listening (src/lib/analytics/audio.ts PLAY_AFTER_S). Then the element is moved to just before 25, 50 and 75 % and
// to its end, and plays through each. Events are read on the wire (GA4 collect hits recorded and answered locally by
// the safety fixture, lib/ga.mjs). The controls are the analytics worker's (the recorded comparison):
// episode 56 for the button and the bar, 44 for a timestamp (56 has none).
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { gaEvents, settleGa } from '../../lib/ga.mjs';
import { acceptIfAsked } from '../../lib/consent.mjs';
import { ANALYTICS_BUILD, ANALYTICS_SKIP, POPUP_KEY, SITE } from '../../lib/site.mjs';

const PLAY_S = 30;
const START = {
  button: { path: '/podcast/56', press: async (page) => page.locator('div.size-7\\.5.cursor-pointer').filter({ visible: true }).first().click() },
  bar: { path: '/podcast/56', press: async (page) => { const b = await page.locator('div.mx-3.flex.h-4').filter({ visible: true }).first().boundingBox(); await page.mouse.click(b.x + b.width * 0.1, b.y + b.height / 2); } },
  timestamp: { path: '/podcast/44', press: async (page) => { const ts = page.locator('[data-custom-type="timeline"]').filter({ visible: true }).first(); await ts.scrollIntoViewIfNeeded(); await ts.click(); } },
};
const audio = (page) => page.evaluate(() => { const a = document.querySelector('audio'); return a ? { t: Math.round(a.currentTime * 10) / 10, paused: a.paused, d: a.duration } : null; });
const podcast = (rec) => gaEvents(rec.beacons).filter((e) => /^podcast_/.test(e.en)).map((e) => ({ en: e.en, percent: e.ep.percent }));

for (const [how, s] of Object.entries(START)) {
  test(`[DATA] an episode page started by the ${how}: after ${PLAY_S} s of listening exactly one podcast_play; 25, 50 and 75 once each; podcast_complete at the end`, {
    tag: '@target',
    annotation: [...finding('DATA-12: podcast analytics from the audio element (plays, progress, completion); the lead, 2026-11-21: each start plays 30 s on the long stub before podcast_play is read'), ...plan('DATA-12')],
  }, async ({ browser }, info) => {
    test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
    test.setTimeout(240_000);
    const g = await guardedContext(browser, info.project.use, info.workerIndex, `podcast ${how}`, {}, { longAudio: true });
    const rows = []; let seen = '';
    try {
      const page = await g.context.newPage();
      // The subscribe popup opens by itself (his answer 5c) and its dialog would take the press: dismissed beforehand,
      // as a returning visitor has it.
      await page.addInitScript(([k]) => { try { localStorage.setItem(k, 'true'); } catch {} }, [POPUP_KEY]);
      await page.goto(`${SITE}${s.path}`, { waitUntil: 'domcontentloaded' });
      await acceptIfAsked(page);
      await page.waitForFunction(() => document.querySelector('audio'), null, { timeout: 30_000 });
      await page.waitForTimeout(1500);
      await s.press(page);
      // Listening, not wall time: wait until the element has played PLAY_S seconds from where the start put it.
      await page.waitForTimeout(1000);
      const from = await audio(page);
      if (!from || from.paused) { rows.push(`the ${how} did not start playback (${JSON.stringify(from)})`); }
      else {
        const played = await page.waitForFunction(([t0, need]) => { const a = document.querySelector('audio'); return a && a.currentTime - t0 >= need; }, [from.t, PLAY_S + 1], { timeout: (PLAY_S + 30) * 1000, polling: 500 }).then(() => true, () => false);
        if (!played) rows.push(`${PLAY_S} s not played within ${PLAY_S + 30} s (the element at ${JSON.stringify(await audio(page))})`);
        const plays = (await settleGa(g.rec, { until: (ev) => ev.some((e) => e.en === 'podcast_play') })).filter((e) => e.en === 'podcast_play').length;
        if (plays !== 1) rows.push(`${plays} podcast_play after ${PLAY_S} s of listening (wanted 1)`);
        for (const f of [0.25, 0.5, 0.75]) { await page.evaluate((x) => { const a = document.querySelector('audio'); a.currentTime = a.duration * x - 2; }, f); await page.waitForTimeout(4000); }
        await page.evaluate(() => { const a = document.querySelector('audio'); a.currentTime = a.duration - 3; });
        await page.waitForFunction(() => document.querySelector('audio')?.ended, null, { timeout: 15_000, polling: 250 }).catch(() => rows.push('the episode did not reach its end'));
        await settleGa(g.rec, { until: (e) => e.some((x) => x.en === 'podcast_complete') });
        const ev = podcast(g.rec);
        const count = (en) => ev.filter((e) => e.en === en).length;
        const marks = ev.filter((e) => e.en === 'podcast_progress').map((e) => e.percent).sort((a, b) => a - b);
        if (count('podcast_play') !== 1) rows.push(`${count('podcast_play')} podcast_play on the page by its end (wanted 1)`);
        if (JSON.stringify(marks) !== '[25,50,75]') rows.push(`progress marks ${JSON.stringify(marks)} (wanted 25, 50, 75 once each)`);
        if (count('podcast_complete') !== 1) rows.push(`${count('podcast_complete')} podcast_complete (wanted 1)`);
        seen = `started at ${from.t} s of ${Math.round(from.d)} s; ${ev.map((e) => `${e.en}${e.percent ? ` ${e.percent}` : ''}`).join(', ')}`;
      }
    } finally { await g.close(); }
    expect(rows, measured(rows.join('; ') || seen, `exactly one podcast_play after ${PLAY_S} s of listening; podcast_progress 25, 50, 75 once each; one podcast_complete`)).toEqual([]);
  });
}
