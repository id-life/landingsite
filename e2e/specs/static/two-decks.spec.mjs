// Two decks only, in the source (round o, 2026-11-18). The owner, on question 23: "NO MORE VERSIONS. it's more elegant
// just mobile and desktop". The brief (the lead's brief "two versions only" of 2026-11-18, rule 1): in the
// experience no class, query, hook or branch is specific to tablets: the medium: and expanded: arrangements, navGrid and
// the hand-written 840 to 1199 px queries are removed, not emptied. The content pages (/news, /podcast, the articles,
// the two Spectrum tool pages) keep theirs for now ("leave those pages alone"), so they are outside this guard, and so
// are the definitions those pages still use (src/styles/device-classes.ts and tailwind.config.ts); the guard reports
// what they carry. Read-only on SITE_REPO, no network.
import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { srcFiles } from '../../lib/source.mjs';
import { SITE_REPO } from '../../lib/site.mjs';

test.beforeAll(() => {
  if (!existsSync(join(SITE_REPO, 'package.json'))) throw new Error(`SITE_REPO=${SITE_REPO} has no package.json: point SITE_REPO at a checkout of id-life/landingsite`);
});

/** The content pages and what only they use: left alone for now (the brief's "done" 6). */
const CONTENT = [/^src\/app\/news\//, /^src\/app\/podcast\//, /^src\/app\/\(content\)\//, /^src\/app\/spectrum\/_components\//, /^src\/app\/about\//, /^src\/app\/content-review\//, /^src\/components\/character-relation\//, /^src\/components\/disease-management\//];
const DEFINITIONS = [/^src\/styles\/device-classes\.ts$/];
/** What is specific to tablets in source text (comments left out). */
const MARKS = [
  { what: 'a medium: or expanded: class', re: /(?:^|[\s"'`{(:])(?:medium|expanded):[\w[!-]/ },
  { what: 'navGrid', re: /\bnavGrid\b/ },
  { what: 'a hand-written 840 to 1199 px query', re: /min-width:\s*840px|max-width:\s*1199(?:\.98)?px/ },
  { what: 'a branch on the medium or expanded width class', re: /width\s*===?\s*['"](?:medium|expanded)['"]|['"](?:medium|expanded)['"]\s*===?\s*\w*width/i },
];
/** Lines of code: // comments and block-comment lines dropped, so a note about the old arrangement is not counted. */
const codeLines = (text) => text.split('\n').map((l) => l.replace(/^\s*(\/\/|\*|\/\*).*$/, '').replace(/\s\/\/\s.*$/, ''));

test('[RWD] the experience\'s source has no tablet arrangement: no medium: or expanded: class, no navGrid, no 840 to 1199 px query, no branch on those width classes', {
  tag: ['@guard'],
  annotation: [
    { type: 'waited', description: 'the two-versions clean-up (roadmap/w1-tree for the shell, the header, the fixed controls, Portfolio, Connect and Home; w1-sec-a for Insights and Spectrum; w1-sec-b for Presence and the Digital Twin); none merged yet' },
    ...finding('the owner, 2026-11-18 (question 23): "NO MORE VERSIONS. it\'s more elegant just mobile and desktop"; on aa44969 the experience carries medium: and expanded: classes in Insights, Portfolio, the Digital Twin, Connect, Spectrum and the contact band, navGrid in the header, and 840 to 1199 px queries in Home, Connect and the fixed UI'),
    ...plan('RWD-02'),
  ],
}, () => {
  const hits = []; const content = [];
  for (const file of srcFiles(/\.(tsx?|jsx?|mjs|css)$/)) {
    const rel = relative(SITE_REPO, file);
    const lines = codeLines(readFileSync(file, 'utf8'));
    const found = [];
    lines.forEach((l, i) => { for (const m of MARKS) if (m.re.test(l)) found.push({ file: rel, line: i + 1, what: m.what }); });
    if (!found.length) continue;
    if (CONTENT.some((re) => re.test(rel)) || DEFINITIONS.some((re) => re.test(rel))) content.push(...found);
    else hits.push(...found);
  }
  const files = [...new Set(hits.map((h) => h.file))];
  test.info().annotations.push({ type: 'measured-detail', description: `left alone for now (content pages and the definitions they use): ${content.length} marks in ${new Set(content.map((h) => h.file)).size} files (${[...new Set(content.map((h) => h.file))].join(', ') || 'none'})` });
  expect(hits.map((h) => `${h.file}:${h.line} ${h.what}`), measured(hits.length ? `${hits.length} marks in ${files.length} files of the experience: ${hits.slice(0, 10).map((h) => `${h.file}:${h.line} (${h.what})`).join('; ')}${hits.length > 10 ? '; ...' : ''}` : 'none in the experience', 'no class, query or branch specific to tablets in the experience')).toEqual([]);
});
