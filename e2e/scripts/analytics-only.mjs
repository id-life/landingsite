#!/usr/bin/env node
// Run, on an analytics build, exactly the tests that a UAT run skipped because analytics is compiled out there: the
// same selection the wave gate makes (files, projects and an alternation of titles; over-inclusion is harmless).
//   IDLIFE_ANALYTICS_BUILD=1 AUDIT_SITE=http://127.0.0.1:<port> SITE_REPO=<checkout> \
//     node scripts/analytics-only.mjs <uat report.json> <out report.json> [extra playwright args...]
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { TESTS_DIR } from '../lib/site.mjs';
import { requireSite } from '../lib/production.mjs';

requireSite('analytics-only.mjs');

const [uatFile, outFile, ...extra] = process.argv.slice(2);
if (!uatFile || !outFile) { console.error('usage: analytics-only.mjs <uat report.json> <out report.json> [playwright args]'); process.exit(2); }
const RE = /compiled out of (?:this build|non-production builds)/i;
const picked = [];
const walk = (s) => {
  for (const sp of s.specs ?? []) for (const t of sp.tests) {
    const r = t.results.at(-1) ?? {};
    const reason = [...(t.annotations ?? []), ...(r.annotations ?? [])].filter((a) => a.type === 'skip').map((a) => a.description).pop() ?? '';
    if (r.status === 'skipped' && RE.test(reason)) picked.push({ file: sp.file, project: t.projectName, title: sp.title });
  }
  for (const c of s.suites ?? []) walk(c);
};
for (const s of JSON.parse(readFileSync(uatFile, 'utf8')).suites ?? []) walk(s);
if (!picked.length) { console.log('no analytics-skipped tests in that report'); process.exit(0); }
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const files = [...new Set(picked.map((t) => t.file))];
const projects = [...new Set(picked.map((t) => t.project))].flatMap((p) => ['--project', p]);
const grep = [...new Set(picked.map((t) => esc(t.title)))].join('|');
console.log(`${picked.length} analytics-skipped tests in ${files.length} files, projects ${projects.filter((p) => p !== '--project').join(', ')}`);
const r = spawnSync('npx', ['playwright', 'test', ...files, ...projects, '--grep', grep, '--reporter=line,json', ...extra], {
  cwd: TESTS_DIR, stdio: 'inherit', env: { ...process.env, IDLIFE_ANALYTICS_BUILD: '1', PLAYWRIGHT_JSON_OUTPUT_FILE: outFile },
});
process.exit(r.status ?? 1);
