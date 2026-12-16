// The owner's answer 5a (2026-11-18): "5a starts on the first click anywhere". His site's music, measured by the audio
// worker beside the preview (the audio worker's run of 2026-11-18 (CASES.md), 22 rows; its guards-for-suite-writer.md) and
// the lead's addition of the same day: his site also tries to start the music at load, and where the browser allows
// sound without a click it starts about 1.5 s after load; the preview does the same. So two browser profiles:
// - default (a first-time visitor's Chrome, playwright.config.mjs): the attempt at load is refused, the first click or
//   tap anywhere starts the music;
// - sound allowed (--autoplay-policy=no-user-gesture-required, what Chrome does for a site the visitor has played media
//   on): the music starts by itself shortly after load.
// Held bars in both (the lead, 2026-11-18): never over another sound, never twice, nothing while the tab is hidden
// (5f, his answer "Music pauses while the browser tab is hidden. -> OK", keeps the preview's pause).
// The readers are the player check's (lib/player.mjs): the page is read without a user gesture, every audio element the
// page touches is remembered, presses are real. Real audio is let through (media: 'real'; reads only). His site (4540)
// must pass every parity guard here; the bars his site fails are named in each test (they are his answers' or the
// lead's held bars, not parity).
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { ev, MEDIA_HOOK, playerPage, pressAt, sleep, state, waitReady } from '../../lib/player.mjs';
import { SITE } from '../../lib/site.mjs';

const ANSWER = 'the owner, 2026-11-18, answer 5a: "5a starts on the first click anywhere" (waves/owner-qa.md, top section)';
const CASES = 'the audio worker\'s cases of 2026-11-18 (its CASES.md), his site beside the preview';
const WAITING = { type: 'waited', description: 'roadmap/w1-audio cc453c6 (the first click starts the music) and its second commit (the attempt at load); not on the preview yet' };
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);

// The harness state is part of every row here (the audio worker's finding of 2026-11-18): with Playwright's tracing on,
// a reloaded page is marked as already touched by the visitor before any press (navigator.userActivation.hasBeenActive
// true), the try at load is then allowed and the music starts, on his site as on the preview. So tracing is off for
// this file, and every row reads navigator.userActivation (without a gesture) where it assumes "no gesture yet": a page
// already activated fails as the harness's fault, never as the site's.
test.use({ trace: 'off' });
/** Throws when the page has had a gesture already: the row's precondition, not the site, failed. */
async function untouched(c, where) {
  const a = await ev(c, () => ({ active: navigator.userActivation.isActive, been: navigator.userActivation.hasBeenActive }));
  if (a.been || a.active) throw new Error(`harness: the page was already activated (navigator.userActivation.hasBeenActive ${a.been}, isActive ${a.active}) ${where}, before any press; this row does not judge the site`);
}
const OTHER = 'https://cdn.id.life/audio/podcast/id_ep01.mp3';
/** The player's music: any track the page plays that is not the test's own other sound or an episode. */
const music = (s) => s.media.filter((m) => !m.paused && !m.muted && !/^id_ep/i.test(m.src));
const fmt = (s) => `${music(s).length ? `music playing ${music(s).map((m) => `${m.src}@${m.t}`).join(', ')}` : 'music silent'}; button ${s.pill?.icon ?? 'not drawn'}; ${s.url}`;

/** A context on `browser` with real audio, the media hook and the popup dismissed; `init` runs before the site's code. */
async function open(browser, info, name, { path = '/', init = null, reducedMotion = undefined } = {}) {
  const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name, ...(reducedMotion ? { reducedMotion } : {}) }, info.workerIndex, name, {}, { media: 'real' });
  await g.context.addInitScript(MEDIA_HOOK);
  await g.context.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
  if (init) await g.context.addInitScript(init);
  const page = await g.context.newPage();
  const c = playerPage(page, info.project.name);
  await page.goto(`${SITE}${path}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  if (path === '/') c.readyMs = await waitReady(c);
  await untouched(c, `on ${path} after it loaded`);
  return { g, c };
}
/** A point of the page with nothing to press under it (no link, button, field or pointer cursor). */
const emptyPoint = (c) => ev(c, () => {
  for (let y = Math.round(innerHeight * 0.45); y < innerHeight - 160; y += 30) for (let x = 40; x < innerWidth - 40; x += 40) {
    const el = document.elementFromPoint(x, y);
    if (!el || el.closest('a,button,input,textarea,select,label,[role="button"],[role="dialog"],[onclick]') || getComputedStyle(el).cursor === 'pointer') continue;
    return { x, y, tag: el.tagName };
  }
  return null;
});
/** A browser of its own that lets sound start without a gesture; the project's launch options otherwise. */
async function soundAllowed(playwright, info) {
  const use = info.project.use;
  const args = (use.launchOptions?.args ?? []).map((a) => (a.startsWith('--autoplay-policy=') ? '--autoplay-policy=no-user-gesture-required' : a));
  return playwright.chromium.launch({ ...(use.channel ? { channel: use.channel } : {}), headless: use.headless ?? true, ...(use.launchOptions ?? {}), args });
}
/** Init script: the tab reads hidden until window.__show() (document.hidden and visibilityState, and the event). */
const HIDDEN_AT_LOAD = () => {
  let vis = 'hidden';
  Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get: () => vis });
  Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => vis === 'hidden' });
  window.__setVisibility = (v) => { vis = v; document.dispatchEvent(new Event('visibilitychange')); };
};
const SET_VISIBILITY = () => {
  if (window.__setVisibility) return;
  let vis = document.visibilityState;
  Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get: () => vis });
  Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => vis === 'hidden' });
  window.__setVisibility = (v) => { vis = v; document.dispatchEvent(new Event('visibilitychange')); };
};
const setVisibility = (c, v) => ev(c, (x) => window.__setVisibility(x), v);
/** Another sound in the page: an audio element of its own playing an episode file with its sound on. */
const ANOTHER_SOUND = (src) => {
  const start = () => { if (document.getElementById('test-sound')) return; const a = document.createElement('audio'); a.crossOrigin = 'anonymous'; a.src = src; a.loop = true; a.id = 'test-sound'; document.documentElement.appendChild(a); a.play().catch(() => {}); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
};
const other = (s) => s.media.some((m) => /^id_ep01/.test(m.src) && !m.paused && !m.muted);

test.describe('the owner\'s answer 5a: the first click starts the music (default profile)', () => {
  // The first click itself (one track, volume 0.3, the pause control) is held by audio.laptop and audio.touch, inverted
  // the same day.
  test('[NAV] the music starts once: a second click changes nothing, a quick double click starts one track, and a pause by the visitor is kept through two more clicks', {
    tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, `${CASES}, rows 8, 9 and 10 (both builds)`, 'the lead, 2026-11-18: the held bar "never twice"'), ...plan('NAV-11')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(240_000);
    const rows = []; const seen = [];
    {
      const { g, c } = await open(browser, info, '5a once');
      try {
        await sleep(2500); const p = await emptyPoint(c);
        await pressAt(c, p.x, p.y); await sleep(2000);
        const a = await state(c); const src = music(a)[0]?.src; const t = music(a)[0]?.t ?? 0;
        await pressAt(c, p.x, p.y); await sleep(1500);
        const b = await state(c);
        seen.push(`second click: ${fmt(b)}`);
        if (music(b).length !== 1 || music(b)[0].src !== src || music(b)[0].t < t) rows.push(`a second click changed the music: before ${fmt(a)}, after ${fmt(b)}`);
        const play = await ev(c, (_, L) => { const e = L.pill()?.querySelector(`${L.PLAY}, ${L.PAUSE}`)?.closest('svg'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
        if (!play) rows.push('the player\'s control is not on screen'); else {
          await pressAt(c, play.x, play.y); await sleep(1000);
          await pressAt(c, p.x, p.y); await sleep(800); await pressAt(c, p.x, p.y); await sleep(1500);
          const d = await state(c);
          seen.push(`paused, then two clicks: ${fmt(d)}`);
          if (music(d).length || d.pill?.icon !== 'PLAY') rows.push(`paused by the visitor, two clicks on empty page: ${fmt(d)}`);
        }
      } finally { await g.close(); }
    }
    {
      const { g, c } = await open(browser, info, '5a double click');
      try {
        await sleep(2500); const p = await emptyPoint(c);
        if (c.device === 'phone') { await c.page.touchscreen.tap(p.x, p.y); await c.page.touchscreen.tap(p.x, p.y); } else await c.page.mouse.dblclick(p.x, p.y);
        c.pressed = true; await sleep(2500);
        const s = await state(c);
        seen.push(`first press a double: ${fmt(s)}`);
        if (music(s).length !== 1) rows.push(`a quick double first press: ${fmt(s)}`);
      } finally { await g.close(); }
    }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'one track after a second press or a double press; a pause by the visitor kept')).toEqual([]);
  });

  test('[NAV] keys, the wheel and a swipe do not start the music; Enter on a link that keeps the visitor on the page does', {
    tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, `${CASES}, rows 6 and 7`), ...plan('NAV-11')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(240_000);
    const rows = []; const seen = [];
    const { g, c } = await open(browser, info, '5a keys');
    try {
      await sleep(2500);
      const vw = c.page.viewportSize();
      await c.page.keyboard.press('ArrowDown'); await sleep(1500);
      await c.page.keyboard.press('Space'); await sleep(1500);
      if (c.device === 'phone') {
        const cdp = await c.context.newCDPSession(c.page);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: vw.width / 2, y: vw.height * 0.7 }] });
        for (let i = 1; i <= 8; i += 1) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: vw.width / 2, y: vw.height * (0.7 - i * 0.05) }] }); await sleep(16); }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else { await c.page.mouse.move(vw.width / 2, vw.height / 2); await c.page.mouse.wheel(0, 300); }
      await sleep(2500);
      const quiet = await state(c);
      seen.push(`after ArrowDown, Space and ${c.device === 'phone' ? 'a swipe' : 'the wheel'}: ${fmt(quiet)}`);
      if (music(quiet).length) rows.push(`keys or ${c.device === 'phone' ? 'a swipe' : 'the wheel'} started the music: ${fmt(quiet)}`);
      // Tab to the first link that keeps the visitor on the home page (his phone deck's first link leaves for /podcast).
      let link = null;
      for (let i = 0; i < 12 && !link; i += 1) {
        await c.page.keyboard.press('Tab'); await sleep(200);
        link = await ev(c, () => { const a = document.activeElement; if (!a || a.tagName !== 'A') return null; const u = new URL(a.href, location.href); if (u.origin !== location.origin) return null; const stays = u.hash || ['/', '/portfolio', '/insights', '/spectrum', '/presence', '/digitaltwin', '/connect'].includes(u.pathname); return stays ? { text: (a.innerText || a.getAttribute('aria-label') || '').trim().slice(0, 30), href: a.getAttribute('href') } : null; });
      }
      // His phone deck's first links leave the page (the first is "Podcast", to /podcast: the audio worker's case 7), so
      // on the phone a deck without such a link within 12 Tab presses is not judged here.
      if (!link && c.device === 'phone') seen.push('Enter: no link that keeps the visitor on the page within 12 Tab presses (not judged on the phone)');
      else if (!link) rows.push('no link that keeps the visitor on the page within 12 Tab presses');
      else {
        await c.page.keyboard.press('Enter'); c.pressed = true; await sleep(2500);
        const s = await state(c);
        seen.push(`Enter on "${link.text}" (${link.href}): ${fmt(s)}`);
        if (music(s).length !== 1) rows.push(`Enter on the link "${link.text}" (${link.href}): ${fmt(s)}`);
      }
    } finally { await g.close(); }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'silent after keys and the wheel or a swipe; one track after Enter on a link')).toEqual([]);
  });

  test('[NAV] a reload needs a new first click: silent for 4 s untouched, then the click starts it', {
    tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, `${CASES}, row 11 (both builds)`), ...plan('NAV-11')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(240_000);
    const rows = []; const seen = [];
    const { g, c } = await open(browser, info, '5a reload');
    try {
      await sleep(2500); let p = await emptyPoint(c);
      await pressAt(c, p.x, p.y); await sleep(2000);
      const a = await state(c);
      if (music(a).length !== 1) rows.push(`the first click: ${fmt(a)}`);
      await c.page.reload({ waitUntil: 'domcontentloaded' }); c.session = null; await waitReady(c);
      await untouched(c, 'after the reload');
      await sleep(4000);
      const b = await state(c);
      seen.push(`after the reload, 4 s untouched: ${fmt(b)}`);
      if (music(b).length) rows.push(`after the reload, untouched: ${fmt(b)}`);
      p = await emptyPoint(c); await pressAt(c, p.x, p.y); await sleep(2000);
      const d = await state(c);
      seen.push(`then a click: ${fmt(d)}`);
      if (music(d).length !== 1) rows.push(`the click after the reload: ${fmt(d)}`);
    } finally { await g.close(); }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'silent after a reload until a new click, which starts one track')).toEqual([]);
  });

  test('[NAV] a press on another page of the site starts the music on arrival at the home page', {
    tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, `${CASES}, row 14: his site starts it within about 1 s of arrival, both decks`), ...plan('NAV-11')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(240_000);
    const { g, c } = await open(browser, info, '5a from /news', { path: '/news' });
    try {
      await sleep(3000);
      const p = await emptyPoint(c); const s0 = await state(c);
      if (p) await pressAt(c, p.x, p.y);
      await sleep(1500);
      // The header logo: a link to / where the build has one, else the drawing in the top-left corner (his /news logo is
      // not a link: it leads home by a click handler).
      const logo = await ev(c, () => {
        const top = (x) => { const r = x.getBoundingClientRect(); return r.width > 8 && r.top < 160 && r.bottom > 0 && r.left < 300; };
        const e = [...document.querySelectorAll('a[href="/"]')].find(top) || [...document.querySelectorAll('svg, img')].find((x) => top(x) && x.getBoundingClientRect().width > 40);
        if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
      expect(logo, 'the header logo of /news').not.toBeNull();
      await pressAt(c, logo.x, logo.y);
      const t0 = Date.now(); let s = await state(c).catch(() => s0);
      while (Date.now() - t0 < 15_000 && !(s.url === '/' && music(s).length)) { await sleep(300); s = await state(c).catch(() => s); }
      const ok = s.url === '/' && music(s).length === 1;
      expect(ok, measured(`on /news: ${fmt(s0)}; a click on empty page, then the logo: ${Math.round((Date.now() - t0) / 100) / 10} s later ${fmt(s)}`, 'on the home page, one track playing (his site: within about 1 s of arrival)')).toBe(true);
    } finally { await g.close(); }
  });

  test('[NAV] reduced motion: the first click still starts the music (sound is not motion)', {
    tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, `${CASES}, row 16 (both builds)`), ...plan('NAV-11')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(180_000);
    const { g, c } = await open(browser, info, '5a reduced motion', { reducedMotion: 'reduce' });
    try {
      await sleep(2500); const p = await emptyPoint(c);
      await pressAt(c, p.x, p.y); await sleep(2500);
      const s = await state(c);
      const rm = await ev(c, () => matchMedia('(prefers-reduced-motion: reduce)').matches);
      expect(rm && music(s).length === 1, measured(`reduced motion ${rm}; first press: ${fmt(s)}`, 'one track playing')).toBe(true);
    } finally { await g.close(); }
  });

  test('[NAV] the first click never starts the music over another sound: a sound already playing in the page, or a click that opens a talk', {
    tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, 'the lead, 2026-11-18: the held bar "never over another sound"; a defect fix, not parity', `${CASES}, rows 19 and 20: his site plays over both (3/3 each), the preview stays silent`), ...plan('NAV-11')],
  }, async ({ browser, playwright }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(300_000);
    const rows = []; const seen = [];
    // A talk: a link to a YouTube video placed on empty page (the safety route stops the visit there).
    {
      const { g, c } = await open(browser, info, '5a talk link');
      try {
        await sleep(2500); const p = await emptyPoint(c);
        await ev(c, ({ x, y }) => { const a = document.createElement('a'); a.href = 'https://www.youtube.com/watch?v=test'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'talk'; Object.assign(a.style, { position: 'fixed', left: `${x - 40}px`, top: `${y - 15}px`, width: '80px', height: '30px', zIndex: 2147483647, background: '#fff' }); document.body.appendChild(a); }, p);
        await pressAt(c, p.x, p.y); await sleep(2500);
        const s = await state(c);
        seen.push(`first click on a talk link: ${fmt(s)}`);
        if (music(s).length) rows.push(`the first click opened a talk and started the music: ${fmt(s)}`);
      } finally { await g.close(); }
    }
    // A sound already playing: possible only in a browser that lets sound start without a gesture.
    const own = await soundAllowed(playwright, info);
    try {
      const { g, c } = await open(own, info, '5a over another sound', { init: `(${ANOTHER_SOUND.toString()})(${JSON.stringify(OTHER)})` });
      try {
        await sleep(3000);
        const before = await state(c);
        const p = await emptyPoint(c);
        await pressAt(c, p.x, p.y); await sleep(2500);
        const s = await state(c);
        seen.push(`another sound playing (${other(before) ? 'yes' : 'no'}), first click: ${fmt(s)}`);
        if (!other(before)) rows.push('the other sound did not play (this case does not count)');
        else if (music(before).length || music(s).length) rows.push(`over another sound: before the click ${fmt(before)}, after it ${fmt(s)}`);
      } finally { await g.close(); }
    } finally { await own.close(); }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'the music silent over another sound and after a click that opens a talk')).toEqual([]);
  });

  test('[NAV] a hidden tab: playing music pauses and plays again when shown; music the visitor paused stays paused (5f)', {
    tag: ['@guard'], annotation: [WAITING, ...finding('the owner, 2026-11-18, answer 5f: "Music pauses while the browser tab is hidden. -> OK" (keeps the preview\'s pause; his site keeps playing while hidden)', `${CASES}, rows 17 and 18`), ...plan('NAV-11')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(240_000);
    const rows = []; const seen = [];
    const { g, c } = await open(browser, info, '5f hidden tab', { init: SET_VISIBILITY });
    try {
      await sleep(2500); const p = await emptyPoint(c);
      await pressAt(c, p.x, p.y); await sleep(2000);
      const a = await state(c);
      await setVisibility(c, 'hidden'); await sleep(1500);
      const b = await state(c);
      await setVisibility(c, 'visible'); await sleep(1500);
      const d = await state(c);
      seen.push(`playing: ${fmt(a)}; hidden: ${fmt(b)}; shown: ${fmt(d)}`);
      if (music(a).length !== 1 || music(b).length || music(d).length !== 1) rows.push(`playing, hidden, shown: ${fmt(a)} / ${fmt(b)} / ${fmt(d)}`);
      const play = await ev(c, (_, L) => { const e = L.pill()?.querySelector(`${L.PLAY}, ${L.PAUSE}`)?.closest('svg'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      if (play) {
        await pressAt(c, play.x, play.y); await sleep(1000);
        await setVisibility(c, 'hidden'); await sleep(1000); await setVisibility(c, 'visible'); await sleep(1000);
        await pressAt(c, p.x, p.y); await sleep(1500);
        const e = await state(c);
        seen.push(`paused, hidden, shown, a click: ${fmt(e)}`);
        if (music(e).length) rows.push(`paused by the visitor, hidden and shown, a click: ${fmt(e)}`);
      } else rows.push('the player\'s control is not on screen');
    } finally { await g.close(); }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'silent while hidden, playing again when shown; a pause by the visitor kept')).toEqual([]);
  });
});

test.describe('the owner\'s answer 5a: where the browser allows sound without a click', () => {
  test('[NAV] with sound allowed, the music starts by itself shortly after load, once, as on his site', {
    tag: ['@guard'], annotation: [WAITING, ...finding(ANSWER, 'the lead, 2026-11-18: his site tries to start the music at load and, where the browser allows sound without a click, starts it about 1.5 s after load; the preview does the same', `${CASES}, row 21`), ...plan('NAV-11')],
  }, async ({ playwright }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(240_000);
    const own = await soundAllowed(playwright, info);
    try {
      const { g, c } = await open(own, info, '5a sound allowed');
      try {
        const t0 = Date.now(); let s = await state(c);
        while (Date.now() - t0 < 8000 && !music(s).length) { await sleep(250); s = await state(c); }
        const at = Date.now() - t0;
        const p = await emptyPoint(c); await pressAt(c, p.x, p.y); await sleep(2000);
        const after = await state(c);
        const ok = music(s).length === 1 && music(after).length === 1 && music(after)[0].src === music(s)[0].src && music(after)[0].t >= music(s)[0].t;
        expect(ok, measured(`${music(s).length ? `started by itself ${at} ms after the player was ready` : 'not started within 8 s'}: ${fmt(s)}; then a click: ${fmt(after)}`, 'one track by itself within 8 s of the player being ready, and the click neither restarts it nor adds a second')).toBe(true);
      } finally { await g.close(); }
    } finally { await own.close(); }
  });

  test('[NAV] with sound allowed, nothing starts while the tab is hidden (it starts when first shown) or over another sound', {
    tag: ['@guard'], annotation: [WAITING, ...finding('the lead, 2026-11-18: the held bars "never over another sound" and "nothing while the tab is hidden" for the start at load; 5f "Music pauses while the browser tab is hidden. -> OK"'), ...plan('NAV-11')],
  }, async ({ playwright }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(300_000);
    const rows = []; const seen = [];
    const own = await soundAllowed(playwright, info);
    try {
      {
        const { g, c } = await open(own, info, '5a hidden at load', { init: HIDDEN_AT_LOAD });
        try {
          await sleep(6000);
          const hidden = await state(c);
          seen.push(`hidden at load, 6 s: ${fmt(hidden)}`);
          if (music(hidden).length) rows.push(`hidden at load: ${fmt(hidden)}`);
          // Shown for the first time: the start it waited for comes now (the audio worker's case 21c: within 2 s).
          await setVisibility(c, 'visible');
          let shown = await state(c); const t0 = Date.now();
          while (Date.now() - t0 < 2500 && !(music(shown).length && shown.pill?.icon === 'PAUSE')) { await sleep(250); shown = await state(c); }
          seen.push(`then shown: ${fmt(shown)}`);
          // The control says what plays: on b57bae2 the music started on being shown while the control still showed play
          // (a fault sent to the audio worker, 2026-11-18): red until its commit.
          if (music(shown).length !== 1 || shown.pill?.icon !== 'PAUSE') rows.push(`hidden at load, then shown: ${fmt(shown)}`);
        } finally { await g.close(); }
      }
      {
        const { g, c } = await open(own, info, '5a other sound at load', { init: `(${ANOTHER_SOUND.toString()})(${JSON.stringify(OTHER)})` });
        try {
          await sleep(6000);
          const s = await state(c);
          seen.push(`another sound ${other(s) ? 'playing' : 'not playing'} from load, 6 s: ${fmt(s)}`);
          if (!other(s)) rows.push('the other sound did not play (this case does not count)');
          else if (music(s).length) rows.push(`over another sound at load: ${fmt(s)}`);
        } finally { await g.close(); }
      }
    } finally { await own.close(); }
    expect(rows, measured(rows.join('; ') || seen.join('; '), 'no music while hidden at load, one track within 2.5 s of being shown with the control showing pause; none over another sound')).toEqual([]);
  });
});
