// The content pages' text colours as his, by value (the lead, 2026-11-20). The pixel comparison of the content pages
// (content.all, 0.5 %) cannot see a token swap on small text: the breadcrumb's "> Article" went from his black/50 to
// the build's ink-muted and moved about 0.04 % of the pixels. So every drawn word of the content pages' text, his site
// (lib/site.mjs ORIGINAL) and the build read in the same run, is paired by the word itself (first occurrence on each
// side, so a run his site draws as one text node and the build as two still pairs) and compared by its drawn colour on
// white (the colour's alpha times the ancestors' opacity). The method is the layout worker's colour sweep
// (the recorded comparison).
//
// The decided differences, each named with its item (the layout worker's sweep, through the lead, 2026-11-20: they come
// from the plan's contrast items and stay as built); everything else is held to his value:
// - /news card meta (source · date): his black/40 (2.84:1), the build ink-muted rgb(110,106,96): VIS-02;
// - the news footer's "Contact" and "SUBSCRIBE" on the laptop: his #222 at 0.5, the build ink-muted: VIS-02;
// - the phone footer's promise line "Join our longevity circle...": his black/50, the build ink-muted: VIS-02;
// - /podcast list duration and date: his gray-500 rgb(123,123,125), the build tone-650 rgb(87,89,92): RWD-09's
//   contrast part.
import { test, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { ORIGINAL, ORIGINAL_IS_LOCAL, SITE } from '../../lib/site.mjs';
import { WORDS } from '../../lib/drawn-readers.mjs';

const ROUTES = ['/news', '/news/immortal-dragons-news-and-updates', '/news/immortal-dragons-milestones-and-portfolio', '/podcast', '/podcast/56'];
const INK_MUTED = 'rgb(110, 106, 96)';
/** [what, item, (deck, route, his run, build run) => true when this pair is that decided difference] */
const DECIDED = [
  ['the /news card meta', 'VIS-02', (deck, route, h, b) => route === '/news' && h.colour === 'rgba(0, 0, 0, 0.4)' && b.colour === INK_MUTED],
  ['the news footer\'s Contact and SUBSCRIBE (laptop)', 'VIS-02', (deck, route, h, b) => deck === 'laptop' && route.startsWith('/news') && /^(Contact|SUBSCRIBE)$/i.test(h.run) && h.colour === 'rgb(34, 34, 34)' && h.opacity === 0.5 && b.colour === INK_MUTED],
  ['the phone footer\'s promise line', 'VIS-02', (deck, route, h, b) => deck === 'phone' && route.startsWith('/news') && /^Join our longevity circle/i.test(h.run) && h.colour === 'rgba(0, 0, 0, 0.5)' && b.colour === INK_MUTED],
  ['the /podcast list duration and date', 'RWD-09', (deck, route, h, b) => route === '/podcast' && h.colour === 'rgb(123, 123, 125)' && b.colour === 'rgb(87, 89, 92)'],
];

/** Pairs his runs with the build's: by the run's whole text (first occurrence on each side); a run of his with no
 *  match pairs word by word, but only through words that occur once on each side (a common word such as "to" would
 *  pair unrelated runs). So his "> Article" (one text node) pairs with the build's ">" and "Article" (two). */
function pairs(his, ours) {
  const first = (runs) => { const m = new Map(); for (const r of runs) if (!m.has(r.run)) m.set(r.run, r); return m; };
  const words = (runs) => { const m = new Map(); for (const r of runs) for (const w of r.run.split(' ')) m.set(w, m.has(w) ? null : r); return m; };
  const [hr, br] = [first(his), first(ours)]; const bw = words(ours); const hw = words(his);
  const out = [];
  for (const [text, h] of hr) {
    if (br.has(text)) { out.push([text, h, br.get(text)]); continue; }
    for (const w of text.split(' ')) if (hw.get(w) === h && bw.get(w)) out.push([w, h, bw.get(w)]);
  }
  return out;
}

test('[VIS] content pages: every drawn word in his colour (computed, his site read in the same run); the four decided differences named', {
  tag: ['@guard'], annotation: [{ type: 'waited', description: 'the breadcrumb\'s "> Article" back to his black/50 (merge/w1-b4 2ebfcac), until a build holds it' }, ...finding('the lead, 2026-11-20: the breadcrumb\'s "> Article" in the build\'s ink-muted, not his black/50, moved 0.04 % of the pixels: below any pixel tolerance, so text colour is held by value'), ...plan('VIS-02')],
}, async ({ browser }, info) => {
  test.skip(!['laptop', 'phone'].includes(info.project.name), 'laptop and phone');
  test.skip(!ORIGINAL_IS_LOCAL, 'his site is read only from a local build (IDLIFE_ORIGINAL_SITE)');
  test.setTimeout(300_000);
  const deck = info.project.name;
  const read = async (base, route) => {
    const g = await guardedContext(browser, { ...info.project.use, __projectName: deck }, info.workerIndex, `colours ${route}`);
    try {
      await g.context.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', String(Date.now())); } catch {} });
      const p = await g.context.newPage();
      await p.goto(`${base}${route}`, { waitUntil: 'load', timeout: 60_000 });
      await p.waitForTimeout(3500);
      return await p.evaluate(WORDS);
    } finally { await g.close(); }
  };
  const rows = []; const decided = {}; let compared = 0;
  for (const route of ROUTES) {
    const [his, ours] = [await read(ORIGINAL, route), await read(SITE, route)];
    for (const [w, h, b] of pairs(his, ours)) {
      compared += 1;
      if (Math.max(...h.drawn.map((v, i) => Math.abs(v - b.drawn[i]))) <= 3) continue;
      const d = DECIDED.find(([, , f]) => f(deck, route, h, b));
      if (d) { decided[`${d[0]} (${d[1]})`] = (decided[`${d[0]} (${d[1]})`] ?? 0) + 1; continue; }
      rows.push(`${route} "${w.slice(0, 24)}" (in "${h.run.slice(0, 30)}"): his ${h.colour}${h.opacity !== 1 ? ` at ${h.opacity}` : ''}, the build ${b.colour}${b.opacity !== 1 ? ` at ${b.opacity}` : ''}`);
    }
  }
  const named = Object.entries(decided).map(([k, n]) => `${k}: ${n} words`).join('; ') || 'none';
  expect(rows, measured(`${compared} runs and words compared on ${ROUTES.length} pages; ${rows.length} in another colour than his${rows.length ? ` (${rows.slice(0, 6).join('; ')})` : ''}; decided differences: ${named}`, 'every word in his drawn colour (within 3 per channel), the four decided differences named')).toEqual([]);
});
