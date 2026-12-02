#!/usr/bin/env node
// What one run says, on one screen: how many tests passed, failed and were skipped, and every red test with the one
// line that says why (its measured message, or the first line of its error). Reads Playwright JSON reports (several
// are merged: the two halves of scripts/guard-run.sh), never runs anything.
//   node scripts/run-summary.mjs <results.json> [more.json ...]            counts and every red test
//   node scripts/run-summary.mjs <results.json> --all                      every test, green ones too
//   node scripts/run-summary.mjs <results.json> --grep "owner|Spectrum"    only titles or files that match
//   node scripts/run-summary.mjs <after.json> --against <before.json>      also: which tests changed state between the two
//   node scripts/run-summary.mjs <results.json> --json <out.json>          the rows as JSON (id, state, measured, error)
import { writeFileSync } from 'node:fs';
import { readResultsMerged } from '../lib/results.mjs';

const args = process.argv.slice(2);
const take = (flag) => { const i = args.indexOf(flag); if (i < 0) return null; const [, v] = args.splice(i, 2); return v; };
const takeAll = (flag) => { const out = []; for (let v = take(flag); v !== null; v = take(flag)) out.push(v); return out; };
const against = takeAll('--against');
const grep = take('--grep');
const jsonOut = take('--json');
const all = args.includes('--all');
const files = args.filter((a) => !a.startsWith('--'));
if (!files.length) { console.error('usage: node scripts/run-summary.mjs <results.json> [more.json ...] [--all] [--grep <re>] [--against <before.json>] [--json <out.json>]'); process.exit(2); }

const re = grep ? new RegExp(grep, 'i') : null;
const pick = (rows) => rows.filter((r) => r.project !== 'gpu-setup' && (!re || re.test(r.title) || re.test(r.file)));
const rows = pick(readResultsMerged(files));
/** The one line that says why: the measured message, else the first line of the error (a timeout, a crash). */
const why = (r) => (r.measured || r.errors[0] || '').replace(/\s+/g, ' ').trim();
const line = (r) => `[${r.project}] ${r.file.replace(/^specs\//, '')} :: ${r.title}`;
const count = (state) => rows.filter((r) => r.state === state).length;

console.log(`${files.join(' + ')}: ${rows.length} tests: ${count('pass')} passed, ${count('fail')} failed, ${count('flaky')} flaky, ${count('skip')} skipped`);
for (const kind of ['guard', 'target', 'other']) {
  const k = rows.filter((r) => r.kind === kind);
  if (k.length) console.log(`  ${kind}s: ${k.filter((r) => r.state === 'pass').length} passed, ${k.filter((r) => r.state === 'fail' || r.state === 'flaky').length} red, ${k.filter((r) => r.state === 'skip').length} skipped`);
}
const shown = all ? rows : rows.filter((r) => r.state === 'fail' || r.state === 'flaky');
console.log(`\n${all ? 'every test' : 'red'} (${shown.length}):`);
for (const r of shown) console.log(`  ${r.state.toUpperCase().padEnd(5)} ${line(r)}${r.timedOut ? ' (timed out)' : ''}\n        ${why(r).slice(0, 900) || '(no message)'}`);

if (against.length) {
  const before = new Map(pick(readResultsMerged(against)).map((r) => [r.id, r]));
  const changed = rows.filter((r) => before.has(r.id) && before.get(r.id).state !== r.state);
  const added = rows.filter((r) => !before.has(r.id));
  const gone = [...before.values()].filter((b) => !rows.some((r) => r.id === b.id));
  console.log(`\nagainst ${against.join(' + ')}: ${changed.length} changed state, ${added.length} new, ${gone.length} gone`);
  for (const r of changed) console.log(`  ${before.get(r.id).state} -> ${r.state}  ${line(r)}`);
  for (const r of added) console.log(`  new: ${r.state}  ${line(r)}`);
  for (const r of gone) console.log(`  gone (was ${r.state})  ${line(r)}`);
}
if (jsonOut) writeFileSync(jsonOut, `${JSON.stringify(rows.map((r) => ({ id: r.id, kind: r.kind, state: r.state, timedOut: r.timedOut, measured: r.measured, error: r.errors[0] ?? '' })), null, 1)}\n`);
