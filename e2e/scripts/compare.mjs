#!/usr/bin/env node
// Compare a run (reports/results.json) with baseline/expected.json.
// Exit 1 on any REGRESSION:
//   - a test expected 'pass' that did not pass (a guard broke, or a promoted target fell back);
//   - a test expected 'pass' that is missing from the run while its project ran (deleted/renamed);
//   - a flaky result for a test expected 'pass'.
// Prints NEWLY GREEN targets (expected 'fail', now 'pass'): promote them (see README "Promotion").
// Usage: node scripts/compare.mjs [results.json] [expected.json]
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readResults } from '../lib/results.mjs';
import { IS_PROD, TESTS_DIR } from '../lib/site.mjs';

const resultsFile = process.argv[2] ?? join(TESTS_DIR, 'reports', 'results.json');
const expectedFile = process.argv[3] ?? join(TESTS_DIR, 'baseline', 'expected.json');
if (!existsSync(resultsFile)) { console.error(`no results at ${resultsFile}`); process.exit(2); }
if (!existsSync(expectedFile)) { console.error(`no baseline at ${expectedFile}: run npm run baseline after a reviewed run`); process.exit(2); }

const expected = JSON.parse(readFileSync(expectedFile, 'utf8')).tests;
const rows = readResults(resultsFile);
const byId = new Map(rows.map((r) => [r.id, r]));
// A project counts as fully run (so a missing test is a regression, e.g. a deleted or renamed guard) when at least
// 80 % of its baseline tests are in the report; a filtered run (-g, one file, one shard) only compares what ran.
// Skipped tests count as present: the report lists every test the run selected, skipped or not, while a deleted or
// renamed guard is absent from it altogether. (Counting only tests that ran hid a deleted guard on CI, where the CI
// profile and a preview skip most of a project: 55 of the tablet's 128 ran in round e.)
const ranByProject = {}; const expByProject = {};
for (const r of rows) ranByProject[r.project] = (ranByProject[r.project] ?? 0) + 1;
for (const id of Object.keys(expected)) { const p = id.split(' :: ')[0]; expByProject[p] = (expByProject[p] ?? 0) + 1; }
const projectsRun = new Set(Object.keys(ranByProject).filter((p) => (ranByProject[p] ?? 0) >= 0.8 * (expByProject[p] ?? 0)));

const regressions = []; const newlyGreen = []; const newTests = []; const stillRed = []; const flakyTargets = [];
for (const [id, exp] of Object.entries(expected)) {
  const row = byId.get(id);
  if (!row || row.state === 'skip') {
    if (exp.state === 'pass' && projectsRun.has(id.split(' :: ')[0]) && !row) regressions.push({ id, why: 'expected pass, test missing from run' });
    // Against production a skipped guard has stopped judging: a regression. Against a preview or local
    // build, skips of production-only checks are by design.
    else if (exp.state === 'pass' && row && IS_PROD) regressions.push({ id, why: 'expected pass, got skipped (run against production)' });
    continue;
  }
  if (exp.state === 'pass' && row.state !== 'pass') regressions.push({ id, why: `expected pass, got ${row.state}`, error: row.errors[0] ?? '' });
  else if (exp.state === 'fail' && row.state === 'pass') newlyGreen.push({ id, measured: row.measured });
  else if (exp.state === 'fail' && row.state === 'flaky') flakyTargets.push({ id });
  else if (exp.state === 'fail') stillRed.push(id);
}
for (const row of rows) if (!(row.id in expected) && row.state !== 'skip' && row.project !== 'gpu-setup') newTests.push({ id: row.id, state: row.state, kind: row.kind });

const line = (s) => console.log(s);
line(`compare: ${rows.filter((r) => r.state !== 'skip').length} tests ran; baseline has ${Object.keys(expected).length}`);
line(`  still red targets: ${stillRed.length}`);
if (newlyGreen.length) { line(`\nNEWLY GREEN targets (${newlyGreen.length}) - verify, then promote to @guard:`); for (const g of newlyGreen) line(`  + ${g.id}${g.measured ? `  (${g.measured})` : ''}`); }
if (flakyTargets.length) { line(`\nTargets that passed only some repeats (${flakyTargets.length}) - not yet fixed reliably:`); for (const f of flakyTargets) line(`  ~ ${f.id}`); }
if (newTests.length) { line(`\nTests not in the baseline (${newTests.length}) - add with npm run baseline after review:`); for (const t of newTests.slice(0, 40)) line(`  ? [${t.kind} ${t.state}] ${t.id}`); }
if (regressions.length) {
  line(`\nREGRESSIONS (${regressions.length}):`);
  for (const r of regressions) line(`  ! ${r.id}\n      ${r.why}${r.error ? `: ${r.error.slice(0, 240)}` : ''}`);
  process.exit(1);
}
line('\nno regressions');
