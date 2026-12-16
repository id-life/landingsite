#!/usr/bin/env node
// Merge runs of specs/browser/wave1-font.all.spec.mjs in reference mode (IDLIFE_FONT_REFERENCE=<dir>, on the original)
// into specs/browser/font-reference.json: per window and route, every visible text run of the first screen with its
// computed size, in document order.
//   IDLIFE_FONT_REFERENCE=<dir> AUDIT_SITE=http://127.0.0.1:4540 npx playwright test specs/browser/wave1-font.all.spec.mjs \
//     --project=laptop --project=phone -g "are the original's"
//   node scripts/font-reference.mjs <dir> --commit 6a90671
// --add keeps what the file holds and adds (or replaces) the windows of <dir>. The tablet on its side is read this way
// (the owner's rule of 2026-11-18: a tablet on its side gets the laptop deck, scaled as the original scales it):
//   IDLIFE_FONT_REFERENCE=<dir> AUDIT_SITE=http://127.0.0.1:4540 npx playwright test specs/browser/wave1-font.all.spec.mjs \
//     --project=tablet-side -g "on a tablet on its side"
//   node scripts/font-reference.mjs <dir> --add --commit 6a90671
// The guard on a tablet on its side holds each text to these runs of the original in the same window, text by text
// (his Spectrum text is fixed in px, his header and Portfolio scale: no one factor holds for a page). For every window
// of lib/font-parity.mjs SCALED_FROM that the file holds, "scales" records, for information only, the original's median
// factor there over the window it scales from (0.8192 at 1180x820 over 1440x900, 2026-11-18).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { median, pairRuns, SCALED_FROM } from '../lib/font-parity.mjs';

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(`--${k}`); return i < 0 ? null : argv[i + 1]; };
const FILE = new URL('../specs/browser/font-reference.json', import.meta.url);
const add = argv.includes('--add');
const runs = readdirSync(argv[0]).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(argv[0], f), 'utf8')));
const measuredNow = { date: new Date().toISOString().slice(0, 10), site: runs[0]?.site, commit: opt('commit') ?? 'unknown' };
const before = add && existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : null;
const out = { about: 'The original\'s font sizes (specs/browser/wave1-font.all.spec.mjs checks a build against them), made by scripts/font-reference.mjs: per window and route, every visible text run on the first screen ({ text, size, tag, input, region }), in document order; region is where the run sits (header, footer, fixed, main: lib/visible-text.mjs), so the same words in the header and in the page are not paired with each other (lib/font-parity.mjs pairRuns). "scales": the original\'s own factor in a window it scales from another (lib/font-parity.mjs SCALED_FROM), the median of its paired runs\' sizes there over the other window\'s.', measured: before?.measured ?? measuredNow, ...(before?.added ? { added: before.added } : {}), windows: before?.windows ?? {} };
for (const r of runs.sort((a, b) => `${a.size}${a.route}`.localeCompare(`${b.size}${b.route}`))) {
  (out.windows[r.size] ??= {})[r.route] = r.runs;
  if (add) (out.added ??= {})[r.size] = measuredNow;
}
for (const [win, from] of Object.entries(SCALED_FROM)) {
  if (!out.windows[win] || !out.windows[from]) continue;
  const ratios = Object.entries(out.windows[win]).flatMap(([route, rs]) => (out.windows[from][route] ? pairRuns(out.windows[from][route], rs).filter((p) => !p.input && p.original > 0).map((p) => p.build / p.original) : []));
  if (ratios.length) { (out.scales ??= {})[win] = Math.round(median(ratios) * 10000) / 10000; console.log(`${win}: the original's own factor over ${from}, from ${ratios.length} paired runs: ${out.scales[win]}`); }
}
writeFileSync(FILE, `${JSON.stringify(out, null, 1)}\n`);
for (const [size, routes] of Object.entries(out.windows)) {
  const all = Object.values(routes).flat();
  const chars = all.reduce((n, x) => n + x.text.length, 0);
  const sorted = [...all].sort((a, b) => a.size - b.size);
  let acc = 0; let med = 0; for (const x of sorted) { acc += x.text.length; if (acc >= chars / 2) { med = x.size; break; } }
  console.log(`${size}: ${Object.keys(routes).length} routes, ${all.length} runs, smallest ${sorted[0]?.size} px, median ${med} px (by characters)${out.scales?.[size] ? `; the original's own factor here: ${out.scales[size]} of ${SCALED_FROM[size]}` : ''}`);
}
