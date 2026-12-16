// The music player as a visitor meets it, for the guards of "the control did what it says" (round j, 2026-11-17).
// Ported from the independent player check (the player check's lib.mjs), whose two rules hold here:
// 1. The page is read WITHOUT a user gesture (CDP Runtime.evaluate with userGesture: false). Playwright's own
//    page.evaluate gives the page a user activation, which would let a build start its music at load as no visitor's
//    browser allows; so nothing here uses page.evaluate before the test's first real press, and the guards open pages
//    with page.goto and wait through these readers.
// 2. The player's audio elements are not in the DOM: an init script remembers every media element the page touches
//    (HTMLMediaElement play/pause/load/src, window.Audio), without changing what the page's own calls return.
// Presses are real clicks or taps at a control's centre, and a control something else lies over is not pressed.
// The player and the playlist are found by what they hold: the fixed rounded bar with the play or pause icon and the
// playlist icon, and the dialog with the TRACKS / PODCAST tabs (the icons' path data are the site's own drawings).

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Init script: every media element the page touches, in window.__media. */
export const MEDIA_HOOK = () => {
  if (window.__mediaHooked) return; window.__mediaHooked = true;
  const set = (window.__media = new Set());
  const P = HTMLMediaElement.prototype;
  for (const m of ['play', 'pause', 'load']) { const orig = P[m]; P[m] = function hooked(...a) { set.add(this); return orig.apply(this, a); }; }
  const d = Object.getOwnPropertyDescriptor(P, 'src');
  Object.defineProperty(P, 'src', { ...d, set(v) { set.add(this); return d.set.call(this, v); } });
  const A = window.Audio;
  window.Audio = new Proxy(A, { construct(t, args, nt) { const el = Reflect.construct(t, args, nt); set.add(el); return el; } });
};

/** What the readers need in the page (plain function source, composed into every expression). */
const PAGE_LIB = () => {
  const cn = (e) => String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className || '');
  const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const PLAY = 'path[d^="M12.5 8"]'; const PAUSE = 'path[d^="M6.5 11.5"]'; const LIST = 'path[d^="M6.5 3.5h7v1h-7z"]';
  const pill = () => [...document.querySelectorAll('div')].find((e) => {
    if (!/rounded-full/.test(cn(e)) || !e.querySelector(LIST) || !e.querySelector(`${PLAY}, ${PAUSE}`)) return false;
    const r = e.getBoundingClientRect();
    return vis(e) && r.width < 420 && r.height < 80 && [...e.children].some((ch) => ch.querySelector && ch.querySelector(`${PLAY}, ${PAUSE}`));
  });
  const dlg = () => [...document.querySelectorAll('[role=dialog]')].find((d) => d.querySelector('.audio-tab-item') && vis(d) && d.getBoundingClientRect().width > 50 && +getComputedStyle(d).opacity > 0.5 && d.getAttribute('data-state') !== 'closed');
  const rowsT = (d) => [...d.querySelectorAll('.flex-1.cursor-pointer.truncate')].filter(vis);
  const rowsP = (d) => [...d.querySelectorAll('.w-full.cursor-pointer.truncate')].filter(vis);
  const header = (d) => d.querySelector('.audio-tab-item')?.parentElement?.nextElementSibling;
  return { cn, vis, PLAY, PAUSE, LIST, pill, dlg, rowsT, rowsP, header };
};

/** A player context: { page, context, device, cdp }. */
export const playerPage = (page, device) => ({ page, context: page.context(), device, session: null, pressed: false });

/** Run fn(arg, L) in the page without a user gesture (L: the readers of PAGE_LIB). */
export async function ev(c, fn, arg) {
  if (!c.session) c.session = await c.context.newCDPSession(c.page);
  const expression = `(${fn.toString()})(${arg === undefined ? 'undefined' : JSON.stringify(arg)}, (${PAGE_LIB.toString()})())`;
  for (let i = 0; ; i += 1) {
    try {
      const r = await c.session.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: false });
      if (r.exceptionDetails) throw new Error(`page: ${(r.exceptionDetails.exception?.description || r.exceptionDetails.text).split('\n')[0]}`);
      return r.result.value;
    } catch (e) {
      if (i >= 20 || !/context|navigat|Target closed|detached/i.test(String(e.message))) throw e;
      if (/Target closed|detached/i.test(String(e.message))) { c.session = await c.context.newCDPSession(c.page).catch(() => null); if (!c.session) throw e; }
      await sleep(150);
    }
  }
}

/** Where to press a named control: play, list, track n, podcast n, tab n, dplay; null when it is not on screen. */
export function locate(c, which, arg) {
  return ev(c, ({ which: w, arg: a }, L) => {
    const p = L.pill(); const d = L.dlg();
    let el = null; let scroll = false;
    if (w === 'play') el = p && p.querySelector(`${L.PLAY}, ${L.PAUSE}`)?.closest('svg');
    if (w === 'list') el = p && p.querySelector(L.LIST)?.closest('svg');
    if (d) {
      const h = L.header(d);
      if (w === 'tab') el = d.querySelectorAll('.audio-tab-item')[a];
      if (w === 'dplay') el = h && h.querySelector(`${L.PLAY}, ${L.PAUSE}`)?.closest('svg');
      if (w === 'track') { el = L.rowsT(d)[a]; scroll = true; }
      if (w === 'podcast') { el = L.rowsP(d)[a]; scroll = true; }
    }
    if (!el || !L.vis(el)) return null;
    if (scroll) el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    let x = r.x + r.width / 2; const y = r.y + r.height / 2;
    if ((w === 'track' || w === 'podcast') && r.width > 60) x = r.x + 30; // on the text, not the empty end of a row
    const top = document.elementFromPoint(x, y);
    return { x, y, hit: Boolean(top) && (el === top || el.contains(top) || top.contains(el)), text: (el.innerText || '').trim().slice(0, 60) };
  }, { which, arg });
}
export async function pressAt(c, x, y) { c.pressed = true; if (c.device === 'phone') await c.page.touchscreen.tap(x, y); else await c.page.mouse.click(x, y); }
/** Press a named control at its centre; throws when it is not on screen or something lies over it. */
export async function press(c, which, arg) {
  const t = await locate(c, which, arg);
  if (!t) throw new Error(`the player's ${which}${arg !== undefined ? ` ${arg}` : ''} is not on screen`);
  if (!t.hit) throw new Error(`the player's ${which} is covered: not pressed`);
  await pressAt(c, t.x, t.y);
  return t;
}

/** The player's state: its icon and text, the playlist, every audio element the page holds, the address. */
export function state(c) {
  return ev(c, (_, L) => {
    const p = L.pill(); const d = L.dlg();
    const name = (a) => { try { return decodeURIComponent((a.currentSrc || a.src || '').split('/').pop()); } catch { return '?'; } };
    // An element the player discarded (its src attribute emptied) still reports its last address: left out, as the
    // player check does.
    const media = [...new Set([...(window.__media || []), ...document.querySelectorAll('audio')])].filter((a) => a.tagName === 'AUDIO' && (a.currentSrc || a.src) && !(a.getAttribute('src') === '' && !a.querySelector('source'))).map((a) => ({ src: name(a), paused: a.paused, muted: a.muted, t: Math.round(a.currentTime * 100) / 100, err: a.error ? a.error.code : null }));
    let list = null;
    if (d) {
      const h = L.header(d);
      list = { tracks: L.rowsT(d).length, episodes: L.rowsP(d).length, marked: [...L.rowsT(d), ...L.rowsP(d)].filter((x) => /(^|\s)text-(accent|red-800)(\s|$)/.test(L.cn(x))).map((x) => x.innerText.trim().slice(0, 40)).join(' || '), icon: h ? (h.querySelector(L.PAUSE) ? 'PAUSE' : h.querySelector(L.PLAY) ? 'PLAY' : '?') : '?' };
    }
    return {
      url: location.pathname,
      pill: p ? { icon: p.querySelector(L.PAUSE) ? 'PAUSE' : p.querySelector(L.PLAY) ? 'PLAY' : '?', text: p.innerText.replace(/\s+/g, ' ').trim().slice(0, 60), labels: [...p.querySelectorAll('[aria-label]')].map((b) => b.getAttribute('aria-label')).join(' | ') } : null,
      list, media, playing: media.filter((m) => !m.paused && !m.muted).map((m) => `${m.src}@${m.t}`),
    };
  });
}
/** Until the play control is on screen and nothing lies over it (no user gesture given while waiting). */
export async function waitReady(c, timeoutMs = 90_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) { const t = await locate(c, 'play').catch(() => null); if (t && t.hit) return Date.now() - t0; await sleep(250); }
  return -1;
}

/** An element on screen whose text matches, inside `selector`: its centre and whether a press there reaches it. */
export function locateText(c, selector, reSrc) {
  return ev(c, ({ selector: s, reSrc: src }) => {
    const re = new RegExp(src, 'i');
    const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05; };
    const e = [...document.querySelectorAll(s)].filter(vis).find((x) => re.test((x.innerText || '').replace(/\s+/g, ' ').trim()) && (x.innerText || '').length < 60);
    if (!e) return null;
    const r = e.getBoundingClientRect(); const x = r.x + r.width / 2; const y = r.y + r.height / 2; const top = document.elementFromPoint(x, y);
    return { x, y, hit: Boolean(top) && (e === top || e.contains(top) || top.contains(e)) };
  }, { selector, reSrc });
}
/** To a section through the site's own menu, as a visitor goes (the phone's menu button first). */
export async function menuTo(c, name) {
  if (c.device === 'phone') {
    const b = await ev(c, () => { const e = document.querySelector('button[aria-label="Menu"], button[aria-controls="mobile-nav-menu"]'); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; });
    if (!b) throw new Error('no menu button');
    await pressAt(c, b.x, b.y);
    let t = null; let prev = null; const t0 = Date.now();
    while (Date.now() - t0 < 5000) { await sleep(160); const cur = await locateText(c, 'a, .mobile-nav-item', `^${name}`); if (cur && prev && cur.hit && Math.abs(cur.y - prev.y) < 0.6) { t = cur; break; } prev = cur; }
    if (!t) throw new Error(`menu item ${name} not on screen`);
    await pressAt(c, t.x, t.y);
    return;
  }
  const t = await locateText(c, 'a.nav-item, nav a, header a', `^${name}`);
  if (!t) throw new Error(`menu item ${name} not on screen`);
  await pressAt(c, t.x, t.y);
}
/** Press a link in view to another page of the site whose address matches hrefRe (VIEW ALL to /news, an episode card). */
export async function leaveBy(c, hrefRe) {
  const t = await ev(c, (src) => {
    const re = new RegExp(src);
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; };
    for (const a of [...document.querySelectorAll('a[href]')].filter((x) => re.test(x.getAttribute('href')) && vis(x))) { const r = a.getBoundingClientRect(); const x = r.x + r.width / 2; const y = r.y + r.height / 2; const top = document.elementFromPoint(x, y); if (top && (a === top || a.contains(top))) return { x, y }; }
    return null;
  }, hrefRe);
  if (!t) throw new Error(`no link in view to ${hrefRe}`);
  await pressAt(c, t.x, t.y);
}
