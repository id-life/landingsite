#!/usr/bin/env node
// Merge runs of specs/browser/wave1-clamp.all.spec.mjs in reference mode (IDLIFE_CLAMP_REFERENCE=<dir>, on the
// original) into specs/browser/clamp-reference.json: per device and route, every text the original cut at rest.
//   node scripts/clamp-reference.mjs <dir> --commit 6a90671
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(`--${k}`); return i < 0 ? null : argv[i + 1]; };
const runs = readdirSync(argv[0]).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(argv[0], f), 'utf8')));
const out = { about: 'Text the original cuts at rest (line clamp, ellipsis, overflow hidden, a trailing ellipsis), per device and route ({ text, how }), made by scripts/clamp-reference.mjs from runs of specs/browser/wave1-clamp.all.spec.mjs on the original.', site: runs[0]?.site, commit: opt('commit') ?? 'unknown', date: new Date().toISOString().slice(0, 10), cut: {} };
for (const r of runs) { const d = (out.cut[r.device] ??= {}); const m = new Map((d[r.route] ?? []).map((x) => [x.text, x])); for (const x of r.cut) m.set(x.text, { text: x.text, how: x.how.replace(/, \d+ px.*$/, '') }); d[r.route] = [...m.values()].sort((a, b) => a.text.localeCompare(b.text)); }
writeFileSync(new URL('../specs/browser/clamp-reference.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
for (const r of runs.sort((a, b) => `${a.device}${a.route}`.localeCompare(`${b.device}${b.route}`))) if (r.cut.length) console.log(`${r.device} ${r.route}: ${r.cut.map((x) => `"${x.text.slice(0, 50)}" (${x.how})`).join('; ')}`);
