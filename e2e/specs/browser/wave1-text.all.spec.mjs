// The owner's rule on text, as guards (round i). The owner, 2026-11-16: "when it comes to text you can move things
// around, You can change the font size, font color, Style it however you want, but do not add new text that I never
// present before and do not move text across pages".
// - [CON] <route>: the page shows no text the original does not show there. What a visitor sees at rest (no click, no
//   hover, no keyboard: the owner's rule is about what is presented) is checked against what the original shows AT REST
//   on that page on the same device (specs/browser/text-reference.json "rest": the production build 6a90671 on 4540,
//   every screen sampled for 40 s by the CON text inventory). At rest, not in any state: the original shows each
//   Portfolio company's one-line description only while the pointer is on it, and a build that shows all sixteen at
//   rest presents text the original does not (round i, the lead). A failing string the original shows on the page in
//   some other state is reported as such. Text the original keeps hidden in its HTML fails like new text. The same words in another case or
//   punctuation pass (styling). CMS text passes when it is a current value of a CMS field the original shows on that
//   page, or for a long string a piece of one (a new podcast episode or an edited transcript is not new copy): the
//   guard fetches the same endpoints the original's page read, client-side or on its server.
//   What the owner himself changed is recorded once, in lib/owner-decisions.mjs, each entry with his words and the
//   strings it covers: a string passes when a decision names exactly it for this page and device at rest
//   (decidedText), and the test's message lists every string that passed that way. (Until 2026-11-17 an empty
//   specs/browser/text-allowlist.json stood for this; it is gone, so there is one place.)
// - [CON] no text from one page of the original appears on another page: a string of 16 characters or more (or 6 CJK
//   characters) shown here that the original shows only on other pages. Shorter strings are left out because the
//   original itself repeats short UI words (SUBSCRIBE, CONTACT, YOUTUBE) on many pages, and at 16 characters two pages'
//   unrelated copy does not coincide.
// The visible-text rules are lib/visible-text.mjs and the matching rules lib/text-match.mjs, the very ones the
// inventory used. Laptop, tablet and phone.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { activeSection, openExperience, phoneState, tree } from '../../lib/experience.mjs';
import { waitStable } from '../../lib/phone.mjs';
import { decidedText } from '../../lib/owner-decisions.mjs';
import { corpus, loose, looseIn, norm, shownIn } from '../../lib/text-match.mjs';
import { VISIBLE_BLOCKS } from '../../lib/visible-text.mjs';
import { referenceDevice, SECTIONS, SITE, TESTS_DIR } from '../../lib/site.mjs';

const REF = JSON.parse(readFileSync(join(TESTS_DIR, 'specs', 'browser', 'text-reference.json'), 'utf8'));
const EXP = ['/', '/portfolio', '/insights', '/spectrum', '/presence', '/digitaltwin', '/connect'];
const API = 'https://id-platform.id.life';
const MOVED_MIN = 16; const MOVED_MIN_CJK = 6;
const RULE = 'the owner, 2026-11-16: "do not add new text that I never present before and do not move text across pages"';

/** For a message: every string that passed because a decision of the owner names it, with that decision; or nothing. */
const decidedNote = (list) => (list.length ? `; shown by the owner's own decision (lib/owner-decisions.mjs): ${list.map(({ text, d }) => `"${text}" (${d.id}, ${d.date})`).join(', ')}` : '');

/** The visible blocks of the route at rest: the experience after its loader, sampled at 0, 4 and 8 s; a content page read whole at 5 and 10 s. */
async function atRest(page, route) {
  await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
  const blocks = new Map();
  const take = async (mode) => { for (const b of (await page.evaluate(VISIBLE_BLOCKS, mode)).visible) { const t = norm(b.text); if (t && !blocks.has(t)) blocks.set(t, { text: t, parts: b.parts.map(norm).filter(Boolean) }); } };
  // Which deck this window gets is the site's rule: read it from the page (the deck drawn at the route), never the width.
  const phone = EXP.includes(route) ? (await openExperience(page, route), (await tree(page)) === 'phone') : false;
  if (phone && route !== '/') {
    // The phone, as the inventory read the original: START, then the deck's next arrow until the section is on the
    // screen (after a deep link the original's phone Presence opens on another event card than after the deck).
    await openExperience(page, '/');
    const s0 = await phoneState(page);
    if (s0.start) await page.touchscreen.tap(s0.start.x, s0.start.y);
    for (let i = 0; i < 24 && (await page.evaluate(() => location.pathname)) !== route; i += 1) {
      await waitStable(page, { quietMs: 800, maxMs: 6000 });
      const st = await phoneState(page); const down = st.arrows.find((a) => !a.up);
      if (!down) break;
      await page.touchscreen.tap(down.x, down.y);
    }
    await expect.poll(() => page.evaluate(() => location.pathname), { timeout: 20_000, message: `${route} should be the section on the screen` }).toBe(route);
    await waitStable(page, { quietMs: 800, maxMs: 6000 });
    for (let i = 0; i < 3; i += 1) { if (i) await page.waitForTimeout(4000); await take('viewport'); }
  } else if (EXP.includes(route)) {
    // Opened above. The original jumps to a deep-linked section a few seconds after its loader; sample once the
    // section is the one on the screen (desktop: it holds the viewport centre; phone: the URL is the route).
    const id = SECTIONS.find((x) => x.href === route).id;
    await expect.poll(async () => (phone ? page.evaluate(() => location.pathname) : activeSection(page)), { timeout: 20_000, message: `${route} should be the section on the screen` }).toBe(phone ? route : id);
    await page.waitForTimeout(1500);
    for (let i = 0; i < 3; i += 1) { if (i) await page.waitForTimeout(4000); await take('viewport'); }
  } else {
    await page.goto(`${SITE}${route}`, { waitUntil: 'load' });
    // As the inventory read it: once the page has settled (a form that opens by itself after 3 s is open), then again.
    await page.waitForTimeout(5000); await take('document');
    await page.waitForTimeout(5000); await take('document');
  }
  return [...blocks.values()];
}

/** Current values of the given CMS fields ([{ endpoint, field }]), fetched in the page (GET, through the safety route). */
async function cmsValues(page, fields) {
  const byEndpoint = new Map(); for (const f of fields) { if (!byEndpoint.has(f.endpoint)) byEndpoint.set(f.endpoint, []); byEndpoint.get(f.endpoint).push(f.field); }
  const values = new Set();
  for (const [endpoint, paths] of byEndpoint) {
    const body = await page.evaluate(async (u) => { try { const r = await window.fetch(u, { credentials: "omit" }); return r.ok ? await r.json() : null; } catch { return null; } }, `${API}${endpoint}`);
    if (!body) continue;
    // A record's date as the pages print it: publishDate "2026-11-14T00:00:00.000Z" reads "Nov 14, 2026" on /news and
    // /insights (the lead's ruling B, 2026-11-20: the items newer than the text reference are his feed, shown on his site
    // the same day). Only the date fields of the endpoints the original's page reads.
    const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
    const walk = (v, path) => {
      if (Array.isArray(v)) { for (const x of v) walk(x, `${path}[]`); return; }
      if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k); return; }
      if (typeof v === 'string' && paths.includes(path)) values.add(loose(v));
      if (typeof v === 'string' && /(^|\.)publishDate$/.test(path) && DATE.test(v)) values.add(loose(new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })));
    };
    walk(body, '');
  }
  return values;
}

const ROUTES = Object.keys(REF.pages);
const pageCorpus = (route) => corpus([...REF.pages[route], ...(EXP.includes(route) ? REF.frame : [])]);

for (const route of ROUTES) {
  test(`[CON] ${route}: the page shows no text the original does not show there`, {
    tag: '@guard',
    annotation: [...finding(`round i: ${RULE}; inventory probes/CON/inventory/`), ...plan('CON-01', 'CON-11', 'CON-16')],
  }, async ({ page }, info) => {
    test.setTimeout(150_000);
    const blocks = await atRest(page, route);
    // The original's reference of the deck this project gets: an upright tablet the phone's, a tablet on its side the laptop's.
    const device = referenceDevice(info);
    // At rest on this device, plus the frame at rest (header, slogan carousel, player), which runs on its own clock.
    // Where the original's rest runs on its own clock (timedRest: the phone Presence map), all it shows on the page counts.
    const timed = REF.timedRest?.[route]?.devices?.includes(device);
    const c = timed ? corpus([...REF.pages[route], ...(REF.rest?.[device]?.[route] ?? []), ...(EXP.includes(route) ? REF.restFrame ?? [] : [])]) : corpus([...(REF.rest?.[device]?.[route] ?? []), ...(EXP.includes(route) ? REF.restFrame ?? [] : [])]);
    const anyState = pageCorpus(route);
    const cms = await cmsValues(page, REF.cms[route] ?? []);
    // The experience's player shows one track as "<title> - <artist>" (cmsFrame): both halves current values.
    const frameCms = EXP.includes(route) ? await cmsValues(page, (REF.cmsFrame ?? []).flatMap((x) => x.fields.map((field) => ({ endpoint: x.endpoint, field })))) : new Set();
    // A current value of such a field, whole; or, for a long string, a piece of one (a transcript, an article body).
    const cmsLong = [...cms].filter((v) => v.length >= 24);
    // Whole values of three characters and more; a whole value in Chinese from two (a publisher such as 亿欧 is a word).
    const isCmsStr = (x) => { const l = loose(x); if ((l.length >= 3 || (l.length === 2 && /^[㐀-鿿]{2}$/.test(l))) && cms.has(l)) return true; if (l.length >= 12 && cmsLong.some((v) => v.includes(l))) return true; const h = x.split(' - '); return h.length === 2 && h.every((y) => frameCms.has(loose(y))); };
    const isCms = (b) => isCmsStr(b.text) || (b.parts.length > 1 && b.parts.every((x) => !loose(x) || isCmsStr(x) || shownIn(x, [], c)));
    // Not the original's at rest here: fails, unless the owner's own decision names exactly this string for this page
    // and device (lib/owner-decisions.mjs).
    const notOriginal = blocks.filter((b) => !shownIn(b.text, b.parts, c) && !looseIn(b.text, b.parts, c) && !isCms(b));
    const decided = notOriginal.map((b) => ({ text: b.text, d: decidedText(route, device, b.text) })).filter((x) => x.d);
    // A 404 route draws the site's header above his framework's two lines (the lead's ruling of 2026-11-20, 633ddb2:
    // "404" and "This page could not be found." under the site's header): the header's own words, which his site shows
    // in the header of every other page, are that decision, not new text. Only the 404 routes, only those words.
    const HEADER_ON_404 = { '/about': ['SUBSCRIBE'] };
    const extra = notOriginal.filter((b) => !decidedText(route, device, b.text) && !(HEADER_ON_404[route] ?? []).includes(b.text.trim()));
    const elsewhere = (b) => shownIn(b.text, b.parts, anyState) || looseIn(b.text, b.parts, anyState);
    const list = extra.map((b) => `"${b.text.length > 90 ? `${b.text.slice(0, 87)}...` : b.text}"${elsewhere(b) ? ' (the original shows it here only after an action, or on another device)' : ''}`);
    expect(list, measured(`${extra.length} of ${blocks.length} strings at rest are not shown by the original on ${route} (${REF.measured.label}, ${REF.measured.date})${list.length ? `: ${list.slice(0, 12).join(', ')}${list.length > 12 ? ', ...' : ''}` : ''}${decidedNote(decided)}`, 'none: every string at rest is one the original shows at rest on this page and device (any case or punctuation), a current value of a CMS field it shows here, or a string the owner\'s own decision names for this page and device')).toEqual([]);
  });
}

test('[CON] no text from one page of the original appears on another page', {
  tag: '@guard',
  annotation: [...finding(`round i: ${RULE}`), ...plan('CON-01', 'CON-11', 'CON-16')],
}, async ({ page }, info) => {
  test.setTimeout(600_000);
  const others = Object.fromEntries(ROUTES.map((r) => [r, corpus(REF.pages[r])]));
  const moved = [];
  for (const route of ROUTES) {
    const blocks = await atRest(page, route);
    const here = pageCorpus(route);
    for (const b of blocks) {
      const long = b.text.length >= MOVED_MIN || (b.text.match(/[㐀-鿿]/g) ?? []).length >= MOVED_MIN_CJK;
      if (!long || shownIn(b.text, b.parts, here) || looseIn(b.text, b.parts, here) || decidedText(route, referenceDevice(info), b.text)) continue;
      const from = ROUTES.filter((r) => r !== route && (shownIn(b.text, b.parts, others[r]) || looseIn(b.text, b.parts, others[r])));
      if (from.length) moved.push(`${route}: "${b.text.length > 70 ? `${b.text.slice(0, 67)}...` : b.text}" (the original shows it on ${from.slice(0, 2).join(', ')})`);
    }
  }
  expect(moved, measured(`${moved.length} strings shown on a page the original does not show them on, but on another: ${moved.slice(0, 10).join('; ')}${moved.length > 10 ? '; ...' : ''}`, `none (strings of ${MOVED_MIN} characters or ${MOVED_MIN_CJK} CJK characters and more)`)).toEqual([]);
});
