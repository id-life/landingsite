#!/usr/bin/env node
// Merge the header guard's walks in reference mode (IDLIFE_HEADER_REFERENCE=<dir>, on the original) into
// specs/browser/header-reference.json: per project (window) and section, where each section text starts (its line box
// top in px, the least over the section's rests). The header guard (lib/layout-walk.mjs headerGuard) asks that no text
// near a build's header start more than 2 px higher than the same text does here.
//   IDLIFE_HEADER_REFERENCE=<dir> AUDIT_SITE=http://127.0.0.1:4540 npx playwright test \
//     specs/browser/wave1-guards.all.spec.mjs specs/browser/tier1-layout.tier1.spec.mjs -g "near the header"
//   node scripts/header-reference.mjs <dir> --commit 6a90671
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(`--${k}`); return i < 0 ? null : argv[i + 1]; };
const sectionOf = (name) => name.split(' step ')[0];
const walks = readdirSync(argv[0]).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(argv[0], f), 'utf8')));
const out = { about: 'Where the original starts each section text, per project (window) and section: the least line-box top in px over the section\'s rests (lib/layout-walk.mjs LAYOUT tops). The header guard: no text near a build\'s header starts more than 2 px higher than here. Made by scripts/header-reference.mjs.', measured: { date: new Date().toISOString().slice(0, 10), site: walks[0]?.site, commit: opt('commit') ?? 'unknown' }, projects: {} };
for (const w of walks.sort((a, b) => a.project.localeCompare(b.project))) {
  const sections = {}; const headerBottom = {}; const unreached = [];
  for (const r of w.rests) {
    if (r.unreached) { unreached.push(r.name); continue; }
    const s = sectionOf(r.name);
    const t = (sections[s] ??= {});
    for (const [text, top] of Object.entries(r.tops)) if (!(text in t) || top < t[text]) t[text] = top;
    if (r.headerBottom !== null) headerBottom[s] = Math.max(headerBottom[s] ?? 0, r.headerBottom);
  }
  out.projects[w.project] = { viewport: w.viewport, deck: w.deck, headerBottom, sections };
  console.log(`${w.project} (${w.deck}, ${w.viewport?.width}x${w.viewport?.height}): ${w.rests.length} rests, ${Object.keys(sections).length} sections, ${Object.values(sections).reduce((n, x) => n + Object.keys(x).length, 0)} texts${unreached.length ? `; NOT REACHED: ${unreached.join(', ')}` : ''}`);
}
writeFileSync(new URL('../specs/browser/header-reference.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
