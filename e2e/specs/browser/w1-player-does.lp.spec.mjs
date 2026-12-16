// The music player does what it says (round j, 2026-11-17): four faults the player check found (check-player,
// the lead's check no041), fixed on roadmap/w1-audio 756fa82. Written before that commit reached the staging branch,
// they were tagged @waiting until the UAT build merge/w1-b3 62f9fde held it; they pass there on both decks (the lead's
// run of 2026-11-17), so they are in the gate. Nothing crashes in any of
// them, so the press-everything sweep cannot see them. The steps and bars are the audio worker's
// (the audio worker's guards-for-suite-writer.md); the readers are the player check's (lib/player.mjs:
// the page is read without a user gesture, every audio element the page touches is remembered, presses are real).
// 1. Back on the home page the player is where the visitor left it and never starts by itself (staging: the first
//    track started playing by itself after Back). Under the owner's 5a the visitor's first click anywhere starts the
//    music, as on his site (measured on 4540 and on 4573, 2026-11-18: the menu press to Insights is the page's first
//    gesture and heartbeat.mp3 plays from it); so the variant whose first press is the menu link (once "never pressed")
//    holds that nothing plays before that press, that it starts the music, and that after Back the music plays on where
//    it was (the round-2 rule), never from the start.
// 2. Pressing the current row while it is silent plays it (staging and the original: nothing played, the button out
//    of step).
// 3. The play control shows play when the music file cannot load (staging: pause after play and after a row).
// 4. When the player list fails, the control returns to play and the next press asks for the list again (staging:
//    toggling with no track, never asking again).
// Real audio is let through for these tests (the safety fixture's media: 'real'; reads only), since where a track is
// and whether it plays are the observables.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { ev, leaveBy, MEDIA_HOOK, menuTo, playerPage, press, sleep, state, waitReady } from '../../lib/player.mjs';
import { SITE } from '../../lib/site.mjs';

const CHECK = 'the player check of 2026-11-17 (check-player; the guards-for-suite-writer.md of the audio worker)';
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);

/** A fresh context with real audio and the media hook, the home page opened and the player ready (no gesture given). */
async function home(browser, info, name, routes = async () => {}) {
  const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, name, {}, { media: 'real' });
  await g.context.addInitScript(MEDIA_HOOK);
  await g.context.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
  await routes(g.context);
  const page = await g.context.newPage();
  const c = playerPage(page, info.project.name);
  await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  c.readyMs = await waitReady(c);
  await sleep(1500);
  return { g, c };
}
const url = (c) => ev(c, () => location.pathname);
async function waitPath(c, path, ms = 10_000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((await url(c).catch(() => '')) === path) return true; await sleep(250); } return false; }
const held = (s, src) => s.media.find((m) => m.src === src && !m.muted);
const fmt = (s) => `${s.url}: button ${s.pill?.icon ?? 'not drawn'}${s.pill?.text ? ` "${s.pill.text.slice(0, 24)}"` : ''}; ${s.playing.length ? `playing ${s.playing.join(', ')}` : 'nothing playing'}; holds ${s.media.filter((m) => !m.muted).map((m) => `${m.src} ${m.paused ? 'paused' : 'playing'}@${m.t}`).join(', ') || 'no element'}`;

test.describe('the player does what it says (roadmap/w1-audio, waiting)', () => {
  test('[NAV] back on the home page by Back the player is where the visitor left it and never starts by itself (paused on the third track, playing it, first press on the menu)', {
    tag: '@guard', annotation: [...finding(`${CHECK}: after Insights, VIEW ALL to /news and Back, the first track started playing by itself (staging 18d3b7c)`), ...plan('NAV-11')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(420_000);
    const rows = [];
    for (const variant of ['paused on the third track', 'playing the third track', 'first press on the menu']) {
      const { g, c } = await home(browser, info, `player back ${variant}`);
      try {
        let track = null; let T = 0;
        if (variant !== 'first press on the menu') {
          await press(c, 'play'); await sleep(1500);
          await press(c, 'list'); await sleep(900);
          await press(c, 'track', 2); await sleep(2500);
          await c.page.keyboard.press('Escape'); await sleep(700);
          track = (await state(c)).playing[0]?.split('@')[0] ?? null;
          if (variant === 'paused on the third track') { await press(c, 'play'); await sleep(900); T = held(await state(c), track)?.t ?? 0; }
        }
        if (variant === 'first press on the menu') {
          // Nothing before the first press; the menu press is the page's first gesture and, under 5a, starts the music.
          const before = await state(c);
          if (before.playing.length) rows.push(`${variant}: before any press ${fmt(before)} (nothing may play by itself)`);
          if (await ev(c, () => navigator.userActivation?.hasBeenActive)) rows.push(`${variant}: harness: the page was already activated before the menu press`);
        }
        await menuTo(c, 'insights'); await sleep(3200);
        if (variant === 'first press on the menu') {
          const s = await state(c);
          track = s.playing[0]?.split('@')[0] ?? null; T = track ? held(s, track)?.t ?? 0 : 0;
          if (!track) rows.push(`${variant}: the menu press, the first click, did not start the music (5a): ${fmt(s)}`);
        }
        await leaveBy(c, '^/news$');
        if (!(await waitPath(c, '/news'))) { rows.push(`${variant}: VIEW ALL did not reach /news`); continue; }
        await sleep(1500);
        await c.page.goBack({ waitUntil: 'commit', timeout: 8000 }).catch(() => {});
        const seen = [];
        for (const at of [1, 3, 6]) { await sleep(at === 1 ? 1000 : at === 3 ? 2000 : 3000); seen.push({ at, s: await state(c) }); }
        const last = seen.at(-1).s;
        if (variant === 'first press on the menu') {
          const h = track && held(last, track);
          if (!track) { /* reported above */ } else if (!last.playing.some((p) => p.startsWith(`${track}@`))) rows.push(`${variant}: after Back ${fmt(last)} (expected ${track}, started by the menu press, playing on)`);
          else if (!h || h.t < T) rows.push(`${variant}: ${track} playing from ${h?.t ?? '?'} s after Back, not on from ${T} s`);
        } else if (variant === 'playing the third track') {
          const h = track && held(last, track);
          if (!last.playing.some((p) => p.startsWith(`${track}@`))) rows.push(`${variant}: after Back ${fmt(last)} (expected ${track} playing on)`);
          else if (!h || h.t < 2) rows.push(`${variant}: ${track} playing from ${h?.t ?? '?'} s, not where it was`);
        } else {
          for (const { at, s } of seen) if (s.playing.length) rows.push(`${variant}: ${at} s after Back ${fmt(s)} (nothing should play by itself)`);
          if (last.pill?.icon !== 'PLAY') rows.push(`${variant}: after Back the button shows ${last.pill?.icon ?? 'nothing'}, not play`);
          if (variant === 'paused on the third track') {
            const h = held(last, track);
            if (!h) rows.push(`${variant}: after Back the player no longer holds ${track} (${last.media.map((m) => m.src).join(', ') || 'no element'})`);
            else if (Math.abs(h.t - T) > 0.2) rows.push(`${variant}: ${track} held at ${h.t} s, left at ${T} s`);
            await press(c, 'play'); await sleep(2500);
            const p = await state(c);
            const hp = held(p, track);
            if (!p.playing.some((x) => x.startsWith(`${track}@`)) || !hp || hp.t < T - 0.2) rows.push(`${variant}: one press on play after Back gives ${fmt(p)} (expected ${track} from ${T} s)`);
          }
        }
      } catch (e) { rows.push(`${variant}: ${String(e.message).split('\n')[0]}`); } finally { await g.close(); }
    }
    expect(rows, measured(rows.join(' | ') || 'every variant: the player where it was left, nothing starting by itself', 'nothing plays by itself after Back; the track and place kept; a playing track plays on')).toEqual([]);
  });

  test('[NAV] pressing the current row of the playlist while it is silent plays it, and a second press does not restart it', {
    tag: '@guard', annotation: [...finding(`${CHECK}: a press on the current row while silent did nothing and the button went out of step (staging 18d3b7c and the original, 0 of 3 per deck)`), ...plan('NAV-11')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(300_000);
    const rows = [];
    // A: before anything plays, the first row (the current one).
    {
      const { g, c } = await home(browser, info, 'player current row A');
      try {
        await press(c, 'list'); await sleep(900);
        await press(c, 'track', 0); await sleep(3000);
        const s1 = await state(c); await sleep(1000); const s2 = await state(c);
        const p1 = s1.playing[0]; const src = p1?.split('@')[0];
        const t1 = held(s1, src)?.t ?? 0; const t2 = held(s2, src)?.t ?? 0;
        if (!p1) rows.push(`A, the first row pressed while silent: ${fmt(s2)}`);
        else if (!(t2 > t1)) rows.push(`A: ${src} not advancing (${t1} then ${t2} s)`);
        const icon = s2.list?.icon ?? s2.pill?.icon;
        if (p1 && icon !== 'PAUSE') rows.push(`A: playing, but the control shows ${icon}`);
        if (p1) {
          await press(c, 'track', 0); await sleep(1500);
          const s3 = await state(c); const t3 = held(s3, src)?.t ?? 0;
          if (!s3.playing.some((x) => x.startsWith(`${src}@`)) || !(t3 > t2)) rows.push(`A, the same row again: ${fmt(s3)} at ${t3} s (expected ${src} playing on past ${t2} s)`);
        }
      } catch (e) { rows.push(`A: ${String(e.message).split('\n')[0]}`); } finally { await g.close(); }
    }
    // B: play, choose the third row, pause on the player, then press the third row.
    {
      const { g, c } = await home(browser, info, 'player current row B');
      try {
        await press(c, 'play'); await sleep(1500);
        await press(c, 'list'); await sleep(900);
        await press(c, 'track', 2); await sleep(2500);
        const track = (await state(c)).playing[0]?.split('@')[0];
        await c.page.keyboard.press('Escape'); await sleep(700);
        await press(c, 'play'); await sleep(900);
        await press(c, 'list'); await sleep(900);
        await press(c, 'track', 2); await sleep(3000);
        const s = await state(c);
        const icon = s.list?.icon ?? s.pill?.icon;
        if (!track) rows.push(`B: the third row did not play when chosen (${fmt(s)})`);
        else if (!s.playing.some((x) => x.startsWith(`${track}@`))) rows.push(`B, the paused current row pressed: ${fmt(s)} (expected ${track} playing)`);
        else if (icon !== 'PAUSE') rows.push(`B: ${track} playing, but the control shows ${icon}`);
      } catch (e) { rows.push(`B: ${String(e.message).split('\n')[0]}`); } finally { await g.close(); }
    }
    expect(rows, measured(rows.join(' | ') || 'the current row played when pressed while silent, both ways, and was not restarted by a second press', 'the pressed row plays, the control shows pause')).toEqual([]);
  });

  test('[NAV] when the music file cannot load the play control keeps showing play (after play, a row, the playlist\'s own control, an episode), and plays once the file loads', {
    tag: '@guard', annotation: [...finding(`${CHECK}: with the audio unreachable the control showed pause after play and after a row (staging 18d3b7c); the original keeps play`), ...plan('NAV-11')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(240_000);
    const rows = [];
    let failing = true;
    const { g, c } = await home(browser, info, 'player audio fails', async (ctx) => {
      await ctx.route(/\.mp3(\?|$)/i, (r) => (failing ? r.abort('failed') : r.fallback()));
    });
    try {
      const check = async (step) => { await sleep(2500); const s = await state(c); const icon = s.list?.icon ?? s.pill?.icon; if (icon !== 'PLAY' || s.media.some((m) => !m.paused)) rows.push(`${step}: the control shows ${icon}, ${s.media.filter((m) => !m.paused).map((m) => m.src).join(', ') || 'no element'} unpaused`); };
      await press(c, 'play'); await check('play pressed');
      await press(c, 'list'); await sleep(900);
      await press(c, 'track', 1); await check('the second row pressed');
      await press(c, 'dplay'); await check('the playlist\'s own play control pressed');
      await press(c, 'tab', 1); await sleep(800);
      await press(c, 'podcast', 0); await check('the first episode pressed');
      failing = false;
      await press(c, 'dplay'); await sleep(3000);
      const s = await state(c);
      if (!s.playing.length) rows.push(`with the audio reachable again, play gives ${fmt(s)}`);
    } catch (e) { rows.push(String(e.message).split('\n')[0]); } finally { await g.close(); }
    expect(rows, measured(rows.join(' | ') || 'play shown at every step while the audio failed; playing once it loads', 'the control shows play whenever nothing can play')).toEqual([]);
  });

  test('[NAV] when the player list fails the control returns to play within 35 s and stays there, and the next press asks for the list again and plays', {
    tag: '@guard', annotation: [...finding(`${CHECK}: with the list request failing the control kept toggling with no track and never asked again (staging 18d3b7c); the original never asks again either`), ...plan('NAV-11')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(240_000);
    const rows = [];
    let asked = 0;
    const { g, c } = await home(browser, info, 'player list fails', async (ctx) => {
      // The first two list requests are held 16 s and then fail (the site gives up at 15 s and tries once more); later ones go through.
      await ctx.route(/music-player\/list/, async (r) => { asked += 1; if (asked <= 2) { await sleep(16_000); return r.abort('failed').catch(() => {}); } return r.fallback(); });
    });
    try {
      const t0 = Date.now();
      await press(c, 'play'); await sleep(800);
      const early = await state(c);
      if (early.pill?.icon !== 'PAUSE') rows.push(`right after play, while the list is on its way, the control shows ${early.pill?.icon}`);
      let back = null;
      while (Date.now() - t0 < 35_000) { const s = await state(c); if (s.pill?.icon === 'PLAY' && !s.playing.length) { back = s; break; } await sleep(500); }
      if (!back) rows.push(`35 s after play with the list failing: ${fmt(await state(c))} (play expected)`);
      else {
        await sleep(3000);
        const still = await state(c);
        if (still.pill?.icon !== 'PLAY' || still.playing.length) rows.push(`untouched after returning to play: ${fmt(still)}`);
        const before = asked;
        await press(c, 'play'); await sleep(4000);
        const s = await state(c);
        if (asked <= Math.min(before, 2) && asked < 3) rows.push(`the press after the failure asked for no new list (${asked} list requests in all)`);
        if (!s.playing.length || s.pill?.icon !== 'PAUSE') rows.push(`4 s after that press: ${fmt(s)} (the first track playing expected)`);
        await press(c, 'list'); await sleep(1200);
        const l = await state(c);
        if ((l.list?.tracks ?? 0) < 5) rows.push(`the playlist opens with ${l.list?.tracks ?? 0} tracks`);
      }
    } catch (e) { rows.push(String(e.message).split('\n')[0]); } finally { await g.close(); }
    expect(rows, measured(rows.join(' | ') || `back to play within 35 s, then a new list request and the first track playing (${asked} list requests)`, 'play when nothing can play; the next press asks again and plays')).toEqual([]);
  });
});


