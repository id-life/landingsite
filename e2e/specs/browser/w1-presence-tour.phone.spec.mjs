// The phone's Presence tour never widens the page (round l, 2026-11-17). An independent checker (check B of the lead's
// no045 pre-UAT check, also_noticed[2]; its 61-presence-phone-layout script): at 390x844 in Chrome's phone emulation,
// while the Oxford and the Berkeley cards are open the page lays itself out 461 and 517 px wide (up to 810 px for a
// moment while cards change), so the menu button and the player, with Berkeley also SUBSCRIBE and the arrows, leave
// the screen and the title sits off-centre. On the merged build and the build before alike; the original stays 390 px
// wide. The fix is the Presence and Digital Twin worker's (roadmap/w1-sec-b 7040a41); this guard and the map guard below
// waited for it until the UAT build merge/w1-b3 62f9fde held it, and pass there (the lead's run of 2026-11-17).
// The lead (2026-11-17): the original's own 800 px document between cards counts as wrong too: the bar is ours, the
// window 390 px, every fixed control on the screen AND the document never wider than the window, since a document wider
// than its window can be panned sideways (a real defect the original also has is fixed properly).
// Here, as the Presence worker's overflow.mjs does (tightened in round m): /presence at the five phone windows of the
// brief (390x844, 375x667, 430x932, 360x740 and 844x390), every animation frame for 40 s (the tour shows every card in
// that time), the layout width of the window, the width of the document, and where the fixed controls are, per card.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { DEVICES } from '../../lib/site.mjs';

const PHONE_WINDOWS = ['390x844', '375x667', '430x932', '360x740', '844x390'];
/** In the page, every animation frame: the window's layout width and the document's against the window, and the fixed controls (menu, SUBSCRIBE, the arrows, the player) off the screen, kept per card. */
const RECORD = (W) => {
  const S = (window.__tour = { frames: 0, cards: {}, seen: {}, found: {} });
  let controls = {};
  const named = (re) => [...document.querySelectorAll('button, [role="button"]')].find((b) => re.test((b.getAttribute('aria-label') || b.textContent || '').trim()) && b.getBoundingClientRect().width > 0);
  const tick = () => {
    if (S.frames % 15 === 0) controls = { menu: named(/^menu$/i), SUBSCRIBE: named(/^subscribe$/i), next: named(/^next/i), previous: named(/^previous/i), player: named(/^(play|pause) music$/i) };
    S.frames += 1;
    const card = [...new Set([...document.querySelectorAll('[class*="world-map-dot-"][data-active="true"]')].map((e) => (String(e.className).match(/world-map-dot-(?:book-|sponsor-)?\d+/) || ['?'])[0].replace('world-map-dot-', '')))].join('+') || '-';
    S.seen[card] = 1;
    const iw = innerWidth; const sw = document.documentElement.scrollWidth; const H = innerHeight;
    const out = [];
    for (const [name, e] of Object.entries(controls)) {
      if (!e) continue;
      S.found[name] = 1;
      const r = e.getBoundingClientRect();
      if (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1) out.push(name);
    }
    if (iw > W + 1 || sw > W + 1 || out.length) {
      const f = S.cards[card] || (S.cards[card] = { frames: 0, maxWindow: 0, maxDocument: 0, out: {} });
      f.frames += 1; f.maxWindow = Math.max(f.maxWindow, iw); f.maxDocument = Math.max(f.maxDocument, sw);
      for (const o of out) f.out[o] = (f.out[o] || 0) + 1;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

test('[RWD] phone windows (390x844, 375x667, 430x932, 360x740, 844x390): in every frame of the Presence tour the page is never laid out wider than the window and no fixed control leaves the screen', {
  tag: '@guard',
  annotation: [
    ...finding('check B of 2026-11-17 (the lead\'s no045 pre-UAT check, also_noticed[2], its 61-presence-phone-layout script): with the Oxford and the Berkeley cards open the page was laid out 461 and 517 px wide in a 390 px window, the menu button and the player off the screen (staging 3cf61db 3 of 3 runs, the build before 1 of 1); the original keeps its window at 390 px but lays its document out 800 px wide between cards, which counts as wrong too (the lead)'),
    ...plan('RWD-01', 'RWD-02'),
  ],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone', 'the phone deck');
  test.setTimeout(420_000);
  const rows = []; const seen = [];
  for (const size of PHONE_WINDOWS) {
    const [width, height] = size.split('x').map(Number);
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width, height }, __projectName: info.project.name }, info.workerIndex, `presence tour ${size}`);
    try {
      const page = await g.context.newPage();
      await arriveAt(page, '/presence');
      await page.evaluate(RECORD, width);
      await page.waitForTimeout(40_000);
      const S = await page.evaluate(() => window.__tour);
      seen.push(`${size} ${S.frames} frames, ${Object.keys(S.seen).filter((c) => c !== '-').length} cards, controls ${Object.keys(S.found).join('/') || 'none'}`);
      for (const [card, f] of Object.entries(S.cards)) rows.push(`${size}, ${card === '-' ? 'between cards' : `card ${card}`}: laid out ${f.maxWindow} px (document ${f.maxDocument} px) in a ${width} px window${Object.keys(f.out).length ? `, ${Object.keys(f.out).join(', ')} off the screen` : ''} (${f.frames} of ${S.frames} frames)`);
      if (await page.evaluate(() => document.body.innerText.includes('WebGL loading error'))) rows.push(`${size}: the site's WebGL loading error on the screen (this run does not count)`);
    } finally { await g.close(); }
  }
  expect(rows, measured(rows.join('; ') || `never wider than the window, every control found always on the screen (${seen.join('; ')})`, 'in every frame of the tour the window\'s layout width and the document no wider than the window; every fixed control on the screen')).toEqual([]);
});

// ---- Every map point can be tapped where it is drawn (round m, 2026-11-17) ----
// The Presence worker's report (roadmap/w1-sec-b, its taps.mjs and cards.mjs): the 44 px tap area added for RWD-06 lay
// on the whole dot with its label, so one dot's band covered other dots' points (Berkeley's point under Lifespan
// Research Institute's band in 24 of 31 reads, Oxford's in 67 of 79) and a tap opened the wrong card or none. Fixed on
// roadmap/w1-sec-b c63150e (each point gets a 44 px square centred on the drawn point, in a layer beneath every dot).
// Here, at 390x844, each dot of the map in turn (a fresh load each): its drawn point (its circle's centre) is brought
// into the strip's view and tapped where it is drawn, and its own card must open within a second. What lies on a point
// is read first: another dot's band (that dot's own element over this point) is the fault and is tapped all the same;
// an open card's picture or video, or a neighbour's drawn icon or label, covers points on the original as well, so the
// tap waits up to 10 s for the tour to uncover the point. Only a point named in COVERED, with what covers it on the
// original too, may then be skipped, by name; any other point still covered, off the screen or with its own card held
// open after 10 s is a fault, so a new cover can never pass as an accepted one (the lead: skip by name, never loosen
// the rule). Points closer than 44 px share the empty map between them: the taps are on the points, never in the gaps.
/** Points the original covers too for longer than the 10 s wait, by id, with what covers them. None so far: on
 * roadmap/w1-sec-b 200be96, merge/w1-next d537cfc and the UAT build merge/w1-b3 62f9fde every point came clear within
 * the wait (2026-11-17). */
const COVERED = {};
/**
 * One dot: its drawn point and radius, what the hit test finds there and how that is classed, the strip's scroll,
 * whether its card is open. With { id, at: [x, y] } the hit test is made at that point instead (where a tap went).
 */
const MAP_POINT = (arg) => {
  const id = typeof arg === 'string' ? arg : arg.id;
  const at = typeof arg === 'string' ? null : arg.at ?? null;
  const isDot = (e) => e && /world-map-dot-(?:sponsor-|book-)?\d+(\s|$)/.test(String(e.className));
  const dots = [...document.querySelectorAll('[class*="world-map-dot-"]')].filter(isDot);
  const idOf = (e) => (String(e.className).match(/world-map-dot-((?:sponsor-|book-)?\d+)(\s|$)/) || [])[1];
  const d = dots.find((e) => idOf(e) === id);
  const sc = document.querySelector('.world-map-container');
  if (!d) return null;
  const c = d.querySelector('svg circle');
  if (!c) return { drawn: false };
  const r = c.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2;
  const onScreen = x >= 4 && x <= innerWidth - 4 && y >= 4 && y <= innerHeight - 4;
  const h = at ? document.elementFromPoint(at[0], at[1]) : onScreen ? document.elementFromPoint(x, y) : null;
  const name = (e) => (e ? `${e.tagName.toLowerCase()}.${String(e.getAttribute('class') || '').split(/\s+/).slice(0, 3).join('.')}` : 'nothing');
  // A card's picture, video or text: anything inside one of the cards' content boxes (world-map-dot-content-N,
  // world-map-dot-sponsor-content-N and the like).
  const inCard = (e) => { for (let q = e; q && q !== document.body; q = q.parentElement) if (/world-map-dot-(?:[a-z]+-)*content/.test(String(q.className))) return true; return false; };
  let what = 'own';
  if (!h) what = onScreen ? 'nothing' : 'off-screen';
  else if (!d.contains(h)) {
    const other = dots.find((e) => e !== d && (e === h || e.contains(h)));
    // Another dot's own element over this point is its band, the fault: checked before anything else.
    if (other && h === other) what = `band of ${idOf(other)}: ${name(h)}`;
    else if (inCard(h)) what = `card: ${name(h)}`;
    else if (other) what = `icon of ${idOf(other)}: ${name(h)}`;
    else what = `other: ${name(h)}`;
  }
  return { drawn: true, x, y, radius: r.width / 2, onScreen, what, left: parseFloat(d.style.left) || 0, open: d.getAttribute('data-active') === 'true', active: dots.filter((e) => e.getAttribute('data-active') === 'true').map(idOf) };
};
const MAP_DOTS = () => [...document.querySelectorAll('[class*="world-map-dot-"]')].map((e) => (String(e.className).match(/world-map-dot-((?:sponsor-|book-)?\d+)(\s|$)/) || [])[1]).filter(Boolean);

/** Every point of the Presence map tapped where it is drawn, on `page` (each attempt in a fresh tab of its context). */
async function everyPoint(page) {
  await arriveAt(page, '/presence');
  const ids = [...new Set(await page.evaluate(MAP_DOTS))];
  const rows = []; const skipped = []; const opened = []; const taps = []; const repeats = [];
  // One attempt on a fresh arrival: wait for the point as before, tap it, then read what lies at the tapped place right
  // after the tap (own, a card, a neighbour by name) and how far the point moved between the read before the tap and
  // that one (the lead, 2026-11-18: so a red row says at once whether the tap met a neighbour, a card or a moving strip).
  // Each attempt in a FRESH TAB (the Presence worker, 2026-11-19, from its traces of ec4e8af): a second load of one
  // address in one tab keeps history.state, and the card a visitor kept (NAV-02, written 120 ms after a tap) reopens on
  // every later arrival, stops the tour and covers its neighbours (Oxford's card over Abu Dhabi, 10 s).
  let tab = null;
  const attempt = async (id) => {
    if (tab) await tab.close().catch(() => {});
    tab = await page.context().newPage();
    const page2 = tab;
    await arriveAt(page2, '/presence');
    await page2.waitForTimeout(1500);
    let p = null; let lastFree = null;
    for (const t0 = Date.now(); Date.now() - t0 < 10_000;) {
      p = await page2.evaluate(MAP_POINT, id);
      if (!p || !p.drawn) break;
      if (!p.onScreen) { await page2.evaluate((left) => { const sc = document.querySelector('.world-map-container'); if (sc) sc.scrollLeft = Math.max(0, left - sc.clientWidth / 2); }, p.left); await page2.waitForTimeout(400); lastFree = null; continue; }
      // Tap when the point holds still (the tour scrolls the strip), nothing the original draws there lies on it, and
      // the tour has not opened this dot's card itself (a tap on an open card's dot closes it). Still means TWO
      // consecutive free reads 150 ms apart at the same place (the Presence worker's traces: a read under a closing card
      // paired with the next free one let the tap fall in the frame the tour's pan began).
      const free = !p.open && !/^(card|icon of)/.test(p.what);
      if (free && lastFree && Math.abs(lastFree.x - p.x) < 1 && Math.abs(lastFree.y - p.y) < 1) break;
      lastFree = free ? p : null; await page2.waitForTimeout(150);
    }
    if (!p || !p.drawn) return { kind: 'fault', row: `${id}: no drawn point (a circle) found` };
    const blocked = !p.onScreen ? 'off the screen' : p.open ? 'its own card held open by the tour' : /^(card|icon of)/.test(p.what) ? `under ${p.what}` : null;
    if (blocked) {
      if (COVERED[id]) return { kind: 'skipped', row: `${id} (${blocked}; covered on the original too: ${COVERED[id]})` };
      return { kind: 'fault', row: `${id}: not tappable for 10 s (${blocked}), and not named as a point the original covers too` };
    }
    await page2.touchscreen.tap(p.x, p.y);
    const after = await page2.evaluate(MAP_POINT, { id, at: [p.x, p.y] });
    const moved = after?.drawn ? Math.round(Math.hypot(after.x - p.x, after.y - p.y) * 10) / 10 : Infinity;
    let open = Boolean(after?.open); let active = after?.active ?? [];
    for (let i = 0; i < 20 && !open; i += 1) { await page2.waitForTimeout(50); const q = await page2.evaluate(MAP_POINT, id); open = Boolean(q?.open); active = q?.active ?? []; }
    const tap = `${id}: before ${p.what}, after ${after?.what ?? 'nothing read'}, moved ${moved} px (radius ${Math.round(p.radius * 10) / 10})`;
    return { kind: open ? 'opened' : 'failed', tap, moved, radius: p.radius, row: `${id}: tapped at its drawn point (${Math.round(p.x)}, ${Math.round(p.y)}; on top there: ${p.what}, right after the tap: ${after?.what ?? 'nothing read'}; the point moved ${moved} px), its card did not open (open: ${active.join('+') || 'none'})` };
  };
  for (const id of ids) {
    let a = await attempt(id);
    if (a.tap) taps.push(a.tap);
    // A tap on a strip that moved more than the circle's radius between the two reads was not "tapped where it is
    // drawn": that point is tried once more on a fresh arrival, and a point that fails twice is red.
    if (a.kind === 'failed' && a.moved > a.radius) {
      repeats.push(id);
      a = await attempt(id);
      if (a.tap) taps.push(`${a.tap} (repeat)`);
      if (a.kind === 'failed') a.row = `${a.row}, twice (the first tap met a moving strip)`;
    }
    if (a.kind === 'opened') opened.push(id);
    else if (a.kind === 'skipped') skipped.push(a.row);
    else rows.push(a.row);
  }
  if (await (tab ?? page).evaluate(() => document.body.innerText.includes('WebGL loading error'))) rows.push('the site\'s WebGL loading error on the screen (this run does not count)');
  return { ids, rows, skipped, opened, taps, repeats };
}

test('[RWD] phone 390x844: every point of the Presence map, tapped where it is drawn, opens its own card', {
  tag: '@guard',
  annotation: [
    ...finding('the Presence worker, 2026-11-17 (roadmap/w1-sec-b, its taps.mjs and cards.mjs): the 44 px tap area of RWD-06 lay on the whole dot with its label, so Berkeley\'s point was under Lifespan Research Institute\'s band in 24 of 31 reads and Oxford\'s in 67 of 79, and a tap opened the wrong card or none (merge/w1-next d537cfc and staging 3cf61db)'),
    ...plan('RWD-06', 'NAV-06'),
  ],
}, async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the phone deck at 390x844');
  test.setTimeout(420_000);
  const { ids, rows, skipped, opened, taps, repeats } = await everyPoint(page);
  const note = skipped.length ? `; skipped by name: ${skipped.join(', ')}` : '';
  // Kept with a green result too: which points opened and which were skipped, by name, and every tap read before and
  // after, with the repeats.
  test.info().annotations.push({ type: 'measured-detail', description: `opened ${opened.join(', ') || 'none'}${note}; ${repeats.length} repeated after a moving strip${repeats.length ? ` (${repeats.join(', ')})` : ''}; taps: ${taps.join('; ')}` });
  expect(rows, measured(`${rows.length ? `${rows.length} of ${ids.length} points did not open their card: ${rows.join('; ')}` : `${opened.length} of ${ids.length} points opened their own card`}${note}`, 'every point tapped where it is drawn opens its own card (only a point named as covered on the original too may be skipped, by name)')).toEqual([]);
});
// The phone version scaled on an upright tablet (the lead, 2026-11-19: the phone map on upright tablets was unguarded;
// w1-map-cards, w1-map-grow and this guard ran at phone sizes only): every point at 744x1133, 768x1024, 820x1180 and
// 1024x1366 in the iPad profile (5 touch points), each attempt in a fresh tab as above, waiting until a build shows it
// green, or red for a reason.
test('[RWD] upright tablet (744x1133, 768x1024, 820x1180, 1024x1366; the phone version scaled, iPad): every point of the Presence map, tapped where it is drawn, opens its own card', {
  tag: ['@guard'],
  annotation: [
    { type: 'waited', description: 'the phone map on upright tablets, never judged before; until the next build of merge/w1-b4 shows it green or red for a reason' },
    ...finding('the lead, 2026-11-19: w1-map-cards, w1-map-grow and w1-presence-tour ran at phone sizes only'),
    ...plan('RWD-02', 'RWD-06', 'NAV-06'),
  ],
}, async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone', 'the phone version scaled, once, from the phone project');
  test.setTimeout(1_500_000);
  const profile = DEVICES['tablet-upright'];
  const rows = []; const details = [];
  for (const [w, h] of [[744, 1133], [768, 1024], [820, 1180], [1024, 1366]]) {
    const size = `${w}x${h}`;
    const g = await guardedContext(browser, { ...info.project.use, viewport: { width: w, height: h }, deviceScaleFactor: profile.dpr, isMobile: profile.mobile, hasTouch: profile.touch, userAgent: profile.ua, __projectName: info.project.name }, info.workerIndex, `presence tour ${size}`);
    try {
      const page = await g.context.newPage();
      const r = await everyPoint(page);
      const note = r.skipped.length ? `; skipped by name: ${r.skipped.join(', ')}` : '';
      for (const row of r.rows) rows.push(`${size} ${row}`);
      details.push(`${size}: ${r.opened.length} of ${r.ids.length} opened${note}; ${r.repeats.length} repeated; taps: ${r.taps.join('; ')}`);
    } finally { await g.close(); }
  }
  test.info().annotations.push({ type: 'measured-detail', description: details.join(' | ') });
  expect(rows, measured(rows.length ? `${rows.length} points did not open their card: ${rows.join('; ')}` : `every point opened its own card at the four upright sizes (${details.map((d) => d.split(';')[0]).join(', ')})`, 'every point tapped where it is drawn opens its own card at every upright size (only a point named as covered on the original too may be skipped, by name)')).toEqual([]);
});
