// The owner's decisions (lib/owner-decisions.mjs) against the site source (SITE_REPO, read-only). No network.
// One so far. The owner asked for the three most cited papers on Spectrum, the others in order of citations (his
// words, 2026-11-17). The page shows no count, so the browser guard (specs/browser/owner-spectrum.all.spec.mjs) holds
// the page to the order recorded with the decision. This check holds that record and the site's own record together:
// the site writes each paper's count into its content file and sorts by it, and the two must say the same thing. When
// the counts are read again and a paper overtakes another, this goes red first and says which record to bring up to
// date. The original has no such file (its six papers are listed in a component, uncounted), so it is red there.
//
// The second and third tests judge the record itself, not a build (so they are green whatever the site is, like the
// safety fixture's self-tests): every decision carries the owner's words, and the guards that consult the record are
// still as narrow as the record says. They run on made-up readings, no page.
import { test, expect } from '@playwright/test';
import { finding, measured } from '../../lib/annotate.mjs';
import { pairRuns } from '../../lib/font-parity.mjs';
import { headerGuard } from '../../lib/layout-walk.mjs';
import { exists, read } from '../../lib/source.mjs';
import { cite, decidedPlace, decidedRenames, decidedText, decision, DECISIONS } from '../../lib/owner-decisions.mjs';

const PAPERS = decision('spectrum-three-papers');
const C = PAPERS.contract;
const FILE = 'src/content/initiatives.ts';

/** The papers of the site's content file in the order it lists them: [{ title, citations (null when not recorded) }]. */
function sitePapers() {
  if (!exists(FILE)) return null;
  const src = read(FILE);
  const from = src.search(/export const PAPERS\b/);
  if (from < 0) return [];
  const block = src.slice(from, src.indexOf('];', from));
  return [...block.matchAll(/\{[^{}]*\}/g)].map((m) => {
    const title = m[0].match(/\btitle:\s*(['"`])((?:\\.|(?!\1).)*)\1/)?.[2]?.replace(/\\(.)/g, '$1');
    const citations = m[0].match(/\bcitations:\s*(\d+)/)?.[1];
    return title ? { title, citations: citations === undefined ? null : Number(citations) } : null;
  }).filter(Boolean);
}

test('[CON] the site\'s recorded citation counts are the ones the owner\'s decision was taken on, and put the same papers first', {
  tag: '@guard', annotation: finding(`${cite(PAPERS, 'it can simply be ordered by citation count')}; Crossref counts read on ${C.citationsRead}`),
}, async () => {
  const site = sitePapers();
  const want = C.papers.map((p) => `${p.citations} ${p.title.slice(0, 28)}`);
  // Most cited first; papers with the same count stay in the order the file lists them (a stable sort, as the site's).
  const sorted = site ? [...site].sort((a, b) => (b.citations ?? 0) - (a.citations ?? 0)) : [];
  const got = sorted.map((p) => `${p.citations ?? 'no count'} ${p.title.slice(0, 28)}`);
  const said = site === null ? `${FILE} does not exist: the site records no citation counts` : !site.length ? `no papers found in ${FILE}` : `${FILE}, most cited first: ${got.join(' | ')}`;
  expect(got, measured(said, `the record of the decision, read at Crossref on ${C.citationsRead}: ${want.join(' | ')}. If the site's counts are newer, update the papers of "${PAPERS.id}" in lib/owner-decisions.mjs (order, counts, date); if the record is newer, update ${FILE}`)).toEqual(want);
});

// ---------------- the record itself ----------------
const RECORD = finding('lib/owner-decisions.mjs is the one place where the owner\'s own changes to his original are recorded; an entry without his words is not a decision');
const DEVICES = ['laptop', 'phone', 'tablet'];

test('[ENG] every recorded decision carries the owner\'s words, its date and its commit, and covers named strings only', { tag: '@guard', annotation: RECORD }, async () => {
  const bad = [];
  const ids = DECISIONS.map((d) => d.id);
  if (new Set(ids).size !== ids.length) bad.push('two decisions share an id');
  for (const d of DECISIONS) {
    const say = (what) => bad.push(`${d.id ?? '(no id)'}: ${what}`);
    if (!/^[a-z0-9-]+$/.test(d.id ?? '')) say('no id');
    // His words may be short ("要改和桌面一致"); a short answer comes with the question it answers.
    if (typeof d.words !== 'string' || d.words.trim().length < 4) say('no words of the owner');
    if (typeof d.words === 'string' && d.words.trim().length < 12 && !(typeof d.asked === 'string' && d.asked.trim())) say('a short answer without the question it answers');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '')) say('no date');
    if (!/^[0-9a-f]{7,40}$/.test(d.built ?? '')) say('no site commit');
    if (typeof d.change !== 'string' || !d.change.trim()) say('does not say what changes');
    if (!(d.text ?? []).length && !(d.place ?? []).length && !d.contract) say('covers nothing');
    for (const x of d.text ?? []) {
      if (typeof x.text !== 'string' || !x.text.trim()) say('a text entry without a string (a pattern is not a string)');
      if (!/^\/[^*]*$/.test(x.route ?? '')) say(`text "${x.text}": the page must be one route, not "${x.route}"`);
      if (!Array.isArray(x.devices) || !x.devices.length || x.devices.some((v) => !DEVICES.includes(v))) say(`text "${x.text}": devices must be some of ${DEVICES.join(', ')}`);
      if (x.state !== 'rest') say(`text "${x.text}": state "${x.state}" (the text guards read the page at rest only)`);
      if (!x.why) say(`text "${x.text}": no reason`);
    }
    for (const x of d.place ?? []) {
      if (!x.project || !/^\/[^*]*$/.test(x.section ?? '') || !Array.isArray(x.texts) || !x.texts.length) say('a place entry must name one window (project), one section and its strings');
      if (!(x.higherBy > 2 && x.higherBy <= 40)) say(`place in ${x.section}: at most ${x.higherBy} px higher (a bound between 2 and 40 px is asked for)`);
      if (!x.why) say(`place in ${x.section}: no reason`);
    }
  }
  expect(bad, measured(bad.length ? bad.join('; ') : `${DECISIONS.length} decisions: ${DECISIONS.map((d) => `${d.id} (${d.date}, ${d.built}; ${(d.text ?? []).length} strings, ${(d.place ?? []).length} places)`).join(', ')}`, 'every decision has an id, the owner\'s words, a date, the site commit, what changes, and covers whole strings on one page, device and state (and places with a bound)')).toEqual([]);
});

test('[ENG] the guards that consult the decisions stay narrow: another string, page, device, window or a larger move still fails', { tag: '@guard', annotation: RECORD }, async () => {
  const wrong = [];
  const want = (what, got, expected) => { if (JSON.stringify(got) !== JSON.stringify(expected)) wrong.push(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(expected)}`); };
  // The text guards: only the whole string, on its page, on its devices, at rest. Answers are compared by decision id.
  const who = (...a) => decidedText(...a)?.id ?? null;
  for (const d of DECISIONS) for (const x of d.text ?? []) {
    for (const device of x.devices) want(`"${x.text}" on ${x.route} (${device})`, who(x.route, device, `  ${x.text} `), d.id);
    for (const device of DEVICES.filter((v) => !x.devices.includes(v))) want(`"${x.text}" on ${x.route} (${device}, not named)`, who(x.route, device, x.text), null);
    want(`"${x.text}" on another page`, who('/no-such-page', x.devices[0], x.text), null);
    want(`"${x.text}" after an action`, who(x.route, x.devices[0], x.text, 'after a press'), null);
    want(`a longer string holding "${x.text}"`, who(x.route, x.devices[0], `${x.text} and one word`), null);
    // Only a string with letters that have case has another case (Chinese and figures do not: fund-facts-12's 16项).
    if (x.text.toUpperCase() !== x.text.toLowerCase()) want(`"${x.text}" in another case`, who(x.route, x.devices[0], x.text === x.text.toUpperCase() ? x.text.toLowerCase() : x.text.toUpperCase()), null);
  }
  // The header guard: a decided text passes up to its bound, fails beyond it, and fails at another window; a text
  // that is not named fails as before. Made-up readings: the original's place 140 px, the header's bottom 91 px.
  for (const d of DECISIONS) for (const x of d.place ?? []) {
    const [text] = x.texts;
    const reference = { sections: { [x.section]: { [text]: 140, 'A made-up heading': 140 } } };
    const walk = (tops) => ({ deck: 'desktop', rests: [{ name: x.section, headerShown: true, headerBottom: 91, headerH: 91, tops }] });
    want(`"${text}" ${x.higherBy} px higher at ${x.project}`, headerGuard(walk({ [text]: 140 - x.higherBy }), reference, x.project).bad, 0);
    want(`"${text}" ${x.higherBy + 3} px higher at ${x.project}`, headerGuard(walk({ [text]: 140 - x.higherBy - 3 }), reference, x.project).bad, 1);
    want(`"${text}" ${x.higherBy} px higher at another window`, headerGuard(walk({ [text]: 140 - x.higherBy }), reference, 'laptop').bad, 1);
    want(`a heading not named, 10 px higher at ${x.project}`, headerGuard(walk({ 'A made-up heading': 130 }), reference, x.project).bad, 1);
    want(`decidedPlace for "${text}" in another section`, decidedPlace(x.project, '/no-such-section', text)?.decision.id ?? null, null);
  }
  // The font-size guard: a renamed string is paired with the one it replaced, and judged.
  for (const d of DECISIONS) for (const x of (d.text ?? []).filter((y) => y.replaces)) {
    const renames = decidedRenames(x.route);
    const pairs = pairRuns([{ text: x.replaces, size: 20, region: 'main', fx: 0.1, fy: 0.5 }], [{ text: x.text, size: 26, region: 'main', fx: 0.1, fy: 0.5 }], renames);
    want(`"${x.text}" paired with "${x.replaces}" (a made-up 26 px against 20 px)`, pairs.map((p) => [p.text, p.original, p.build, p.diff]), [[x.text, 20, 26, 6]]);
    want(`"${x.text}" on another page is not paired with "${x.replaces}"`, pairRuns([{ text: x.replaces, size: 20, region: 'main' }], [{ text: x.text, size: 26, region: 'main' }], decidedRenames('/no-such-page')).length, 0);
  }
  expect(wrong, measured(wrong.length ? wrong.join('; ') : 'every consultation answered as recorded, and nothing beside it', 'a decision covers exactly its strings, pages, devices, windows and bounds')).toEqual([]);
});
