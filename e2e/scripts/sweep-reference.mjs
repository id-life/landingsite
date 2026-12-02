#!/usr/bin/env node
// Merge runs of specs/browser/wave1-sweep.lp.spec.mjs in reference mode (IDLIFE_SWEEP_REFERENCE=<dir>, on the original)
// into specs/browser/sweep-reference.json: per device and route, the console errors the original produces while every
// control is pressed once (normalised: addresses, numbers and quoted values blanked).
//   node scripts/sweep-reference.mjs <dir> --commit 6a90671
// The file's "extra" (console lines the original wrote in a later run of the sweep, each with where it was seen) is
// kept as it is: add to it by hand, with the run, when the original is caught writing a line the reference run missed.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(`--${k}`); return i < 0 ? null : argv[i + 1]; };
const target = new URL('../specs/browser/sweep-reference.json', import.meta.url);
const previous = existsSync(target) ? JSON.parse(readFileSync(target, 'utf8')) : {};
const runs = readdirSync(argv[0]).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(argv[0], f), 'utf8')));
const out = { about: 'Console errors the original produces while every control of a page is pressed once (specs/browser/wave1-sweep.lp.spec.mjs), per device and route, normalised (first line; addresses, numbers and quoted values blanked); a build may produce these, on any page, and no others. extra: lines the original wrote in later runs, with where they were seen.', measured: { date: new Date().toISOString().slice(0, 10), site: runs[0]?.site, commit: opt('commit') ?? 'unknown' }, pressed: {}, console: {}, extra: previous.extra ?? [] };
for (const r of runs.sort((a, b) => `${a.device}${a.route}`.localeCompare(`${b.device}${b.route}`))) {
  (out.console[r.device] ??= {})[r.route] = r.console;
  (out.pressed[r.device] ??= {})[r.route] = r.pressed;
  console.log(`${r.device} ${r.route}: pressed ${r.pressed}, ${r.console.length} distinct console errors`);
}
writeFileSync(target, `${JSON.stringify(out, null, 1)}\n`);
