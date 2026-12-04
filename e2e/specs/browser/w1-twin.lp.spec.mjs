// The Digital Twin at rest belongs to one avatar, as fixed on 2026-11-17 (staging 3cf61db: roadmap/w1-sec-b 0651b75
// and fb66870), as guards. The faults (the Digital Twin check, check-twin,
// checks 7, 10 and 11), on the build the owner had then (e87912a) and on the original alike:
// - laptop: anatomy, the five anatomy views, skin and C02, 800 or 400 ms apart, ended with clone 02's headline and
//   summary on the screen while ORG was marked and only the original figure was drawn (4 of 4): the camera move's
//   completion callback applied an old choice after a newer one;
// - phone: fast taps on the avatars and switches left the headlines of the four avatars printed over one another: title
//   moves delayed half a second and never cancelled;
// - DEMO (the YouTube link) faded to opacity 0 when a clone was chosen but still took presses at its place, over the
//   first lines of the summary.
// The fix: choices are counted and a late callback applies only while it is still the latest choice, every press stops
// the pending title moves, an invisible DEMO is out of reach (visibility hidden), and the ORG screen after returning is
// the original's (the lead's ruling: DEMO stays hidden as on the owner's site and takes no press).
// The readers are the worker's (the Twin worker's twinlib.mjs and coherence.mjs): the avatars by
// their image (avatar-model0..3 = ORG, C01, C02, C03), the marked one by its red arrow, the skin / anatomy icons
// (#switch-skin), the anatomy views (#switch-anatomy-camera), DEMO (#ytb-demo), the titles (.twin-title-item, one class
// per avatar). Seeded presses are the same on every run, so a red run can be replayed.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { arriveAt } from '../../lib/font-parity.mjs';
import { subjectShare } from '../../lib/subject.mjs';
import { SITE } from '../../lib/site.mjs';

const CHECK = 'the Digital Twin check of 2026-11-17 (check-twin)';
const NUM = { ORG: '0', C01: '1', C02: '2', C03: '3' };
const only = (info, names) => test.skip(!names.includes(info.project.name), `runs on ${names.join(', ')}`);

/** The Digital Twin's controls and what it shows (the worker's TWIN, the parts these guards read). */
const TWIN = () => {
  const rectOf = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) }; };
  const opacity = (e) => { let o = 1; for (let p = e; p && p !== document.documentElement; p = p.parentElement) { const s = getComputedStyle(p); if (s.display === 'none' || s.visibility === 'hidden') return 0; o *= parseFloat(s.opacity); } return Math.round(o * 100) / 100; };
  const onScreen = (e) => { const r = e.getBoundingClientRect(); const cx = r.x + r.width / 2; const cy = r.y + r.height / 2; return r.width > 1 && r.height > 1 && cx >= 0 && cy >= 0 && cx <= innerWidth && cy <= innerHeight; };
  const hit = (e) => { if (!onScreen(e)) return false; const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return Boolean(h) && (h === e || e.contains(h)); };
  const red = (c) => { const m = String(c).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/); return Boolean(m) && +m[1] > 120 && +m[2] < 90 && +m[3] < 90; };
  const ctl = (e, extra = {}) => ({ ...rectOf(e), on: onScreen(e), hit: hit(e), op: opacity(e), ...extra });
  const pickers = {};
  for (const [name, n] of [['ORG', 0], ['C01', 1], ['C02', 2], ['C03', 3]]) {
    const img = [...document.querySelectorAll(`img[src*="avatar-model${n}"]`)].find(onScreen) || document.querySelector(`img[src*="avatar-model${n}"]`);
    if (!img) continue;
    const el = img.closest('.cursor-pointer') || img.parentElement;
    pickers[name] = ctl(el, { selected: Boolean(el.querySelector('svg[class*="animate-move-right"]')) });
  }
  const fillOf = (e) => getComputedStyle(e.tagName.toLowerCase() === 'svg' ? e : (e.querySelector('svg') || e)).fill;
  const sk = [...document.querySelectorAll('#switch-skin .cursor-pointer')];
  const skin = sk[0] ? ctl(sk[0], { active: red(fillOf(sk[0])) }) : null;
  const anatomy = sk[1] ? ctl(sk[1], { active: red(fillOf(sk[1])) }) : null;
  const views = [...document.querySelectorAll('#switch-anatomy-camera .cursor-pointer')].filter((e) => !(e.parentElement && e.parentElement.closest('#switch-anatomy-camera .cursor-pointer'))).map((e) => ctl(e, { active: red(fillOf(e)) }));
  const demoA = document.querySelector('#ytb-demo a') || document.querySelector('#ytb-demo .group') || document.querySelector('#ytb-demo');
  const demo = demoA ? ctl(demoA) : null;
  const titles = [...document.querySelectorAll('.twin-title-item')].map((e) => { const r = e.getBoundingClientRect(); return { cls: (String(e.className).match(/twin-title-M\d/) || [''])[0], on: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.width > 1, op: opacity(e) }; });
  const media = [...document.querySelectorAll('video, img[src*="/twin/model/"], img[src*="%2Ftwin%2Fmodel%2F"]')].filter(onScreen).map((m) => (m.currentSrc || m.getAttribute('src') || '').replace(/^.*\/(twin\/|model%2F|model\/)/, ''));
  const headline = (() => { const h = document.querySelector('h2.twin-title'); if (!h) return null; return { op: opacity(h) }; })();
  return {
    pickers, skin, anatomy, views, demo, titles, media, headline,
    selected: Object.entries(pickers).filter(([, v]) => v.selected).map(([k]) => k).join('+') || null,
    type: skin && anatomy ? (anatomy.active ? 'anatomy' : skin.active ? 'skin' : 'none') : null,
    loading: document.querySelectorAll('.loading-text').length > 0,
  };
};
const twin = (page) => page.evaluate(TWIN);
/** A named control in a state: ORG, C01..C03, skin, anatomy, view1..view5. */
const find = (s, name) => s.pickers[name] ?? (name === 'skin' ? s.skin : name === 'anatomy' ? s.anatomy : (name.match(/^view(\d)$/) ? s.views[+name.slice(4) - 1] : null)) ?? null;
const press = (page, info, c) => (info.project.name === 'phone' ? page.touchscreen.tap(c.x, c.y) : page.mouse.click(c.x, c.y));

/** Until nothing loads (three quiet reads half a second apart, at most 60 s), then 5 s more. */
async function rest(page) {
  for (let quiet = 0, t0 = Date.now(); quiet < 3 && Date.now() - t0 < 60_000;) { const busy = await page.evaluate(() => document.querySelectorAll('.loading-text').length > 0); quiet = busy ? 0 : quiet + 1; await page.waitForTimeout(500); }
  await page.waitForTimeout(5000);
}

/** Does the section at rest belong to one avatar? The worker's judge: the marked avatar, its titles, the headline, the figure, DEMO. */
async function judge(page, info, s) {
  const problems = [];
  const sel = s.selected;
  if (!sel || sel.includes('+')) problems.push(`marked avatar: ${sel ?? 'none'}`);
  const shown = [...new Set(s.titles.filter((t) => t.on && t.op > 0.05).map((t) => t.cls))];
  const want = sel ? `twin-title-M${NUM[sel]}` : null;
  const foreign = shown.filter((c) => c !== want);
  if (foreign.length) problems.push(`titles of another avatar on the screen: ${foreign.join(', ')} (${sel} marked)`);
  if (sel && sel !== 'ORG' && !shown.includes(want)) problems.push(`no title of the marked ${sel}`);
  if (sel && sel !== 'ORG' && s.headline && s.headline.op > 0.05) problems.push(`the page headline shows (opacity ${s.headline.op}) with ${sel} marked`);
  if (info.project.name === 'laptop') {
    if (s.type === 'skin' && sel && !sel.includes('+')) {
      const f = await subjectShare(page, [0, 0, 1, 1], { hide: '#model-canvas canvas' });
      const net = Math.max(0, f.share - f.noise); const count = net > 0.11 ? 2 : net > 0.04 ? 1 : 0; const expect = sel === 'ORG' ? 1 : 2;
      if (count !== expect) problems.push(`${count} figures drawn (${Math.round(net * 1000) / 10} % of the window), ${expect} for ${sel}`);
    }
  } else if (sel && !sel.includes('+') && s.media.length) {
    const orgMedia = /M0(?![0-9])|(^|\/|%2F)body(\/|%2F)/;
    const mine = (x) => (sel === 'ORG' ? orgMedia.test(x) : new RegExp(`M${NUM[sel]}(?![0-9])`).test(x));
    if (!s.media.every((x) => mine(x) || (sel !== 'ORG' && orgMedia.test(x))) || !s.media.some(mine)) problems.push(`the media on the screen (${s.media.join(' | ').slice(0, 80)}) are not ${sel}'s`);
  }
  if (s.demo && s.demo.op < 0.05 && s.demo.hit) problems.push(`DEMO is invisible (opacity ${s.demo.op}) but a press at its centre reaches it`);
  return problems;
}

/** Seeded presses (the worker's plan): 10 to 20 presses on avatars, skin / anatomy and the views, 100 ms to 1.5 s apart. */
const mulberry32 = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function presses(seed) {
  const rnd = mulberry32(seed); const pick = (a) => a[Math.floor(rnd() * a.length)];
  const n = 10 + Math.floor(rnd() * 11); const steps = [];
  for (let i = 0; i < n; i += 1) {
    const r = rnd();
    steps.push({ name: r < 0.5 ? pick(['ORG', 'C01', 'C02', 'C03']) : r < 0.75 ? pick(['skin', 'anatomy']) : `view${1 + Math.floor(rnd() * 5)}`, gap: pick([100, 100, 200, 400, 800, 800, 1500]) });
  }
  return steps;
}
async function run(page, info, steps) {
  const done = [];
  for (const st of steps) {
    const c = find(await twin(page), st.name);
    if (!c || !c.on || !c.hit) { done.push(`${st.name}(-)`); continue; }
    await press(page, info, c); done.push(st.name);
    await page.waitForTimeout(st.gap);
  }
  return done;
}
async function twinContext(browser, info, name) {
  const g = await guardedContext(browser, { ...info.project.use, __projectName: info.project.name }, info.workerIndex, name);
  const host = new URL(SITE).host;
  // DEMO opens YouTube in a new tab: every page of another site is answered locally, and new pages are counted.
  await g.context.route((u) => u.host !== host && !/(^|\.)id\.life$/.test(u.hostname), (r) => (r.request().isNavigationRequest() ? r.fulfill({ contentType: 'text/html', body: '<title>another site</title>' }) : r.fallback()));
  const page = await g.context.newPage();
  await arriveAt(page, '/digitaltwin');
  await page.waitForTimeout(3000);
  return { g, page };
}

test.describe('Digital Twin coherence (fixed 2026-11-17)', () => {
  test('[NAV] laptop: anatomy, its five views, skin and C02, 800 or 400 ms apart, end on C02: marked, its titles alone on the screen, two figures', {
    tag: '@guard', annotation: [...finding(`${CHECK} check 10: clone 02's headline and summary stayed on the screen while ORG was marked and one figure drawn (4 of 4 on staging 8d568f3 and on the original); cause a late camera callback applying an old choice`), ...plan('ENG-02', 'MOT-09')],
  }, async ({ browser }, info) => {
    only(info, ['laptop']);
    test.setTimeout(300_000);
    const rows = [];
    for (const gap of [800, 400]) {
      const { g, page } = await twinContext(browser, info, `twin sequence ${gap}`);
      try {
        // With the models loaded: anatomy and back first, then the checker's sequence.
        await run(page, info, [{ name: 'anatomy', gap: 3000 }, { name: 'skin', gap: 3000 }]);
        const done = await run(page, info, [...['anatomy', 'view1', 'view2', 'view3', 'view4', 'view5', 'skin'].map((name) => ({ name, gap })), { name: 'C02', gap: 7000 }]);
        await rest(page);
        const s = await twin(page);
        const problems = await judge(page, info, s);
        if (s.selected !== 'C02') problems.unshift(`marked ${s.selected ?? 'none'} after pressing C02 last`);
        if (problems.length) rows.push(`${gap} ms apart (${done.join(' ')}): ${problems.join('; ')}`);
      } finally { await g.close(); }
    }
    expect(rows, measured(rows.join(' | ') || 'C02 marked, its titles alone, two figures, after both sequences', 'the section at rest belongs to C02, the last avatar pressed')).toEqual([]);
  });

  test('[NAV] after seeded presses at any speed (100 ms to 1.5 s apart, six runs), the section at rest belongs to one avatar: one marked, its titles alone, the headline hidden for a clone, its figure or media, an invisible DEMO out of reach', {
    tag: '@guard', annotation: [...finding(`${CHECK} checks 7, 10 and 11: fast presses left another avatar's text beside the marked one (laptop) or the four headlines printed over one another (phone), and an invisible DEMO took presses; the worker's 24-run proof: the original phone 10 of 24 incoherent`), ...plan('ENG-02', 'MOT-09')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(600_000);
    const rows = [];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { g, page } = await twinContext(browser, info, `twin seed ${seed}`);
      try {
        const done = await run(page, info, presses(seed));
        await rest(page);
        const problems = await judge(page, info, await twin(page));
        if (problems.length) rows.push(`seed ${seed} (${done.join(' ')}): ${problems.join('; ')}`);
      } finally { await g.close(); }
    }
    expect(rows, measured(rows.length ? `${rows.length} of 6 runs not coherent at rest: ${rows.slice(0, 3).join(' | ')}` : '6 of 6 runs coherent at rest', 'every run at rest belongs to one avatar')).toEqual([]);
  });

  test('[NAV] DEMO: once a clone is chosen it is out of reach, and a press at its old place opens no page; after ORG again the screen is the original\'s ORG screen (ORG marked, its title alone, DEMO hidden and out of reach)', {
    tag: '@guard', annotation: [...finding(`${CHECK} check 7: on the laptop DEMO faded to invisible when an avatar was chosen and still took presses at its place, over the summary (staging 8d568f3 and the original); the lead's ruling for the ORG screen: DEMO stays hidden as on the owner's site and takes no press (fb66870)`), ...plan('ENG-02', 'NAV-05')],
  }, async ({ browser }, info) => {
    only(info, ['laptop', 'phone']);
    test.setTimeout(240_000);
    const rows = [];
    const { g, page } = await twinContext(browser, info, 'twin demo');
    try {
      let pages = 0; g.context.on('page', () => { pages += 1; });
      const s0 = await twin(page);
      const demoAt = s0.demo && s0.demo.on ? { x: s0.demo.x, y: s0.demo.y } : null;
      await run(page, info, [{ name: 'C01', gap: 3500 }]);
      const s1 = await twin(page);
      if (s1.demo && s1.demo.op < 0.05 && s1.demo.hit) rows.push('with C01 chosen DEMO is invisible but a press at its centre reaches it');
      if (demoAt) {
        pages = 0;
        await press(page, info, demoAt); await page.waitForTimeout(1200);
        if (pages) rows.push(`with C01 chosen a press at DEMO's first place opened ${pages} page(s)`);
      }
      await run(page, info, [{ name: 'ORG', gap: 3500 }]);
      const s2 = await twin(page);
      const shown = [...new Set(s2.titles.filter((t) => t.on && t.op > 0.05).map((t) => t.cls))];
      if (s2.selected !== 'ORG') rows.push(`after ORG again the marked avatar is ${s2.selected ?? 'none'}`);
      if (shown.join() !== 'twin-title-M0') rows.push(`after ORG again the titles on the screen are ${shown.join(', ') || 'none'} (ORG's alone expected)`);
      if (s2.demo && s2.demo.op >= 0.05) rows.push(`after ORG again DEMO shows (opacity ${s2.demo.op}); on the owner's site it stays hidden`);
      if (s2.demo && s2.demo.op < 0.05 && s2.demo.hit) rows.push('after ORG again DEMO is invisible but a press at its centre reaches it');
    } finally { await g.close(); }
    expect(rows, measured(rows.join('; ') || 'DEMO out of reach once a clone is chosen, no page from its old place; ORG again: ORG marked, its title alone, DEMO hidden', 'DEMO never pressable while unseen; the ORG screen as the owner\'s')).toEqual([]);
  });
});

// ---- The marked view is the view drawn (round l, 2026-11-17) ----
// An independent checker (check B of the lead's no045 pre-UAT check, also_noticed[1]; its 51-twin-view script): C01, the
// anatomy control about 0.27 s later and the third view icon 0.14 s after that leave the third icon marked while the
// picture stays the first view (muscles, whole body). Staging 3cf61db 6 of 6, the build before 4 of 4, the original 2 of 2;
// pressed slowly every view shows its own picture. The fix is the Presence and Digital Twin worker's (roadmap/w1-sec-b
// 200be96); the guard waited for it until the candidate merge/w1-b3 aa44969 held it, and passes there (the lead's
// waiting run of 2026-11-18), so it is in the gate.
// The picture is told by the figure's grid (lib/subject.mjs subjectShare, the canvas hidden and shown) against C01's
// three first anatomy views pressed slowly in the same run.
const gridDistance = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
const figureGrid = async (page) => (await subjectShare(page, [0, 0, 1, 1], { hide: '#model-canvas canvas' })).grid;
/** One control by name (C01, anatomy, view1..5), read alone so that it can be pressed the moment it is there: its centre, and whether a press there reaches it. */
const CONTROL = (name) => {
  let e = null;
  if (/^C0\d|ORG$/.test(name)) { const img = document.querySelector(`img[src*="avatar-model${name === 'ORG' ? 0 : name.slice(2)}"]`); e = img && (img.closest('.cursor-pointer') || img.parentElement); }
  else if (name === 'skin' || name === 'anatomy') e = document.querySelectorAll('#switch-skin .cursor-pointer')[name === 'skin' ? 0 : 1];
  else { const v = name.match(/^view(\d)$/); if (v) e = [...document.querySelectorAll('#switch-anatomy-camera .cursor-pointer')].filter((x) => !(x.parentElement && x.parentElement.closest('#switch-anatomy-camera .cursor-pointer')))[+v[1] - 1]; }
  if (!e) return null;
  const r = e.getBoundingClientRect(); const x = r.x + r.width / 2; const y = r.y + r.height / 2;
  const on = r.width > 1 && r.height > 1 && x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight;
  const h = on ? document.elementFromPoint(x, y) : null;
  return { x, y, on, hit: Boolean(h) && (h === e || e.contains(h)) };
};

test.describe('the Digital Twin\'s anatomy views (roadmap/w1-sec-b)', () => {
  test('[NAV] laptop: after fast presses (C01, anatomy 0.27 s later, the third view 0.14 s after that) the marked view icon is the view drawn', {
    tag: '@guard',
    annotation: [...finding('check B of 2026-11-17 (the lead\'s no045 pre-UAT check, also_noticed[1], its 51-twin-view script): the third view icon marked while the picture stayed the first view, staging 3cf61db 6 of 6, the build before 4 of 4, the original 2 of 2'), ...plan('NAV-02', 'VIS-03')],
  }, async ({ browser }, info) => {
    only(info, ['laptop']);
    test.setTimeout(300_000);
    const rows = [];
    const { g, page } = await twinContext(browser, info, 'twin views');
    try {
      // The reference: the same presses made slowly, each state read at rest: C01 and anatomy (the first view), then the
      // third view straight from it. (A view's picture depends on the way it is reached: the third view reached through
      // the second is framed otherwise, 0.17 away, so the reference takes the presses' own way.) This also loads every
      // model the fast presses need.
      const ref = {};
      await run(page, info, [{ name: 'C01', gap: 0 }]); await rest(page);
      await run(page, info, [{ name: 'anatomy', gap: 0 }]); await rest(page);
      for (const v of [1, 3]) {
        if (v > 1) { await run(page, info, [{ name: `view${v}`, gap: 0 }]); await rest(page); }
        const s = await twin(page);
        if (s.views.findIndex((x) => x.active) + 1 !== v) rows.push(`pressed slowly, view ${v} is not the one marked (${s.views.findIndex((x) => x.active) + 1})`);
        ref[v] = await figureGrid(page);
      }
      // A fresh page, then the checker's presses: C01 at 0, anatomy at 271 ms, the third view at 411 ms, each pressed as
      // soon as it is on the screen and free (looked for just before it is due).
      await arriveAt(page, '/digitaltwin');
      await page.waitForTimeout(3000);
      // IDLIFE_TWIN_VIEW_GAPS=4000,4000 presses slowly instead, to show the reading green on the same build (never set in
      // a normal run).
      const [g1, g2] = (process.env.IDLIFE_TWIN_VIEW_GAPS || '271,140').split(',').map(Number);
      const t0 = Date.now() + 150; const done = [];
      for (const [name, at] of [['C01', 0], ['anatomy', g1], ['view3', g1 + g2]]) {
        const early = t0 + at - Date.now() - 60; if (early > 0) await page.waitForTimeout(early);
        let c = await page.evaluate(CONTROL, name);
        for (const w0 = Date.now(); (!c || !c.on || !c.hit) && Date.now() - w0 < 1500;) { await page.waitForTimeout(20); c = await page.evaluate(CONTROL, name); }
        if (!c || !c.on || !c.hit) { done.push(`${name}:none`); continue; }
        const wait = t0 + at - Date.now(); if (wait > 0) await page.waitForTimeout(wait);
        await press(page, info, c); done.push(`${name}@${Date.now() - t0}`);
      }
      await page.waitForTimeout(7000);
      const s = await twin(page);
      const marked = s.views.findIndex((x) => x.active) + 1;
      const grid = await figureGrid(page);
      const ranked = [1, 3].map((v) => ({ v, d: Math.round(gridDistance(grid, ref[v]) * 10000) / 10000 })).sort((a, b) => a.d - b.d);
      const drawn = ranked[0];
      const pictures = ranked.map((r) => `view ${r.v} ${r.d}`).join(', ');
      if (s.type !== 'anatomy' || s.selected !== 'C01') rows.push(`after the presses (${done.join(' ')}) the marked state is ${s.selected ?? 'none'} ${s.type ?? '?'}, not C01 anatomy`);
      else if (drawn.d > 0.03) rows.push(`after the presses (${done.join(' ')}) view ${marked} is marked and the picture is neither the first view nor the third (distances ${pictures})`);
      else if (drawn.v !== marked) rows.push(`after the presses (${done.join(' ')}) view ${marked} is marked while view ${drawn.v} is drawn (distances ${pictures})`);
      if (await page.evaluate(() => document.body.innerText.includes('WebGL loading error'))) rows.push('the site\'s WebGL loading error on the screen (this run does not count)');
      // Kept with a green result too: what was pressed when, and how far the picture stood from each view.
      test.info().annotations.push({ type: 'measured-detail', description: `presses ${done.join(' ')}; marked view ${marked}; picture distances ${pictures}` });
    } finally { await g.close(); }
    expect(rows, measured(rows.join('; ') || 'after the fast presses the marked view is the view drawn', 'the marked view icon and the picture of one view')).toEqual([]);
  });
});
