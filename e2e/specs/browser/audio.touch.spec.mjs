// Audio on touch devices (phone and tablet): the twin of audio.laptop.spec.mjs. Same rules: silent
// MP3 stub, Chrome's first-visit autoplay policy, observation only through rawEval (no user gesture)
// and tracing off, because Playwright's evaluate and its tracing both grant user activation.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { openExperienceNoGesture, rawEval } from '../../lib/experience.mjs';
import { AUDIBLE, AUDIO_SPY } from '../../lib/spies.mjs';

test.use({ trace: 'off' });

const WAITING = { type: 'waited', description: 'roadmap/w1-audio cc453c6 (the first click starts the music) and its second commit (the attempt at load); not on the preview yet' };

test.describe('audio (touch)', () => {
  const settle = () => new Promise((r) => setTimeout(r, 3000)); // fixed observation window after ready

  test('[NAV] touch: nothing plays audio at load without a gesture', { tag: '@guard', annotation: finding('assets-images-fonts#3 (load half)', 'RUN/summary.json audioPlaying=false at load') }, async ({ page }) => {
    await page.addInitScript(AUDIO_SPY);
    await openExperienceNoGesture(page, '/');
    await settle();
    expect(await rawEval(page, () => navigator.userActivation.hasBeenActive), 'harness: the page was already activated before any press (navigator.userActivation.hasBeenActive); this row does not judge the site').toBe(false);
    expect(await rawEval(page, AUDIBLE)).toEqual([]);
  });

  // Inverted 2026-11-18 (round q): this was the target "touch: a tap on an empty page area does not start music", overruled by the owner,
  // answer 5a: "5a starts on the first click anywhere". The bar is the audio worker's
  // (the audio worker's run of 2026-11-18 (guards-for-suite-writer.md), item 1): within 2 s of the first tap, exactly one
  // track playing (heartbeat.mp3, the first of the list), volume 0.3, the player showing its pause icon (the site's own
  // drawing, lib/player.mjs: his site's control has no "Pause music" name, the preview's has). His site passes.
  test('[NAV] touch: the first tap on empty page starts the music, as on the original (owner 5a)', { tag: ['@guard'], annotation: [WAITING, ...finding('the owner, 2026-11-18, answer 5a: "5a starts on the first click anywhere" (waves/owner-qa.md, top section)', 'the audio worker\'s cases of 2026-11-18, row 2: Heartbeat within 0.4 s, volume 0.3, pause icon (his site and the preview after cc453c6)'), ...plan('NAV-11')] }, async ({ page }) => {
    await page.addInitScript(AUDIO_SPY);
    await openExperienceNoGesture(page, '/');
    await settle();
    const pt = await rawEval(page, () => {
      for (let y = Math.round(innerHeight * 0.45); y < innerHeight - 160; y += 30) for (let x = 40; x < innerWidth - 40; x += 40) {
        const el = document.elementFromPoint(x, y);
        if (!el) continue;
        if (el.closest('a,button,input,textarea,select,label,[role="button"],[onclick]')) continue;
        if (getComputedStyle(el).cursor === 'pointer') continue;
        return { x, y, tag: el.tagName };
      }
      return null;
    });
    expect(pt, 'an empty, non-interactive point on the hero').not.toBeNull();
    expect(await rawEval(page, () => navigator.userActivation.hasBeenActive), 'harness: the page was already activated before the first press (navigator.userActivation.hasBeenActive); this row does not judge the site').toBe(false);
    expect((await rawEval(page, AUDIBLE)).length, 'nothing audible before the tap').toBe(0);
    await page.touchscreen.tap(pt.x, pt.y);
    // Read until the track plays and the player shows pause, or 2 s pass (the icon follows the sound by a frame or two).
    const read = async () => { const now = await rawEval(page, AUDIBLE); const extra = await rawEval(page, () => ({ volumes: (window.__audioEls || []).filter((m) => !m.paused && !m.muted).map((m) => Math.round(m.volume * 100) / 100), pause: [...document.querySelectorAll('path[d^="M6.5 11.5"]')].some((e) => e.getBoundingClientRect().width > 0) })); return { now, extra, ok: now.length === 1 && /heartbeat\.mp3$/.test(now[0].src) && extra.volumes.includes(0.3) && extra.pause }; };
    const t0 = Date.now(); let got = await read();
    while (!got.ok && Date.now() - t0 < 2000) { await new Promise((r) => setTimeout(r, 100)); got = await read(); }
    const ms = Date.now() - t0; const { now, extra, ok } = got;
    expect(ok, measured(`${now.length} audible track(s) ${ms} ms after the tap on empty ${pt.tag} at ${pt.x},${pt.y} (${now.map((m) => m.src).join(', ')}); volumes ${extra.volumes.join(', ') || 'none'}; the player's pause icon ${extra.pause ? 'shown' : 'not shown'}`, 'exactly one track, heartbeat.mp3, volume 0.3, the player showing its pause icon, within 2 s')).toBe(true);
  });
});
