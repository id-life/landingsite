#!/usr/bin/env node
// Prove that `compare` fails on a regression: temporarily invert one guard (the robots.txt guard in
// specs/http/crawl.spec.mjs), run the http project, compare (must exit 1 and name the guard), restore
// the file, run again, compare (must exit 0). Writes reports/regression-proof.log. Never run it while
// another playwright run is in progress (it edits a spec file for a minute).
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TESTS_DIR } from '../lib/site.mjs';
import { requireSite } from '../lib/production.mjs';

requireSite('prove-regression.mjs');

const spec = join(TESTS_DIR, 'specs', 'http', 'crawl.spec.mjs');
const log = join(TESTS_DIR, 'reports', 'regression-proof.log');
mkdirSync(join(TESTS_DIR, 'reports'), { recursive: true });
writeFileSync(log, `regression proof ${new Date().toISOString()}\n`);
const say = (s) => { console.log(s); appendFileSync(log, `${s}\n`); };
const original = readFileSync(spec, 'utf8');
const needle = "expect(html).toMatch(/Sitemap:\\s*https:\\/\\/www\\.id\\.life\\/sitemap\\.xml/i);";
if (!original.includes(needle)) { say('needle not found: the robots guard changed; update this script'); process.exit(2); }

const run = (label) => {
  const pw = spawnSync('npx', ['playwright', 'test', '--project=http', '--reporter=json'], { cwd: TESTS_DIR, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const out = join(TESTS_DIR, 'reports', `regression-proof-${label}.json`);
  writeFileSync(out, pw.stdout.slice(pw.stdout.indexOf('{')));
  const cmp = spawnSync(process.execPath, [join(TESTS_DIR, 'scripts', 'compare.mjs'), out], { cwd: TESTS_DIR, encoding: 'utf8' });
  say(`--- ${label}: compare exit ${cmp.status}\n${cmp.stdout.split('\n').filter((l) => /REGRESSION|!|no regressions|compare:/.test(l)).join('\n')}`);
  return cmp.status;
};

try {
  writeFileSync(spec, original.replace(needle, needle.replace('toMatch', 'not.toMatch')));
  const injected = run('injected');
  writeFileSync(spec, original);
  const restored = run('restored');
  say(`RESULT: injected exit ${injected} (want 1), restored exit ${restored} (want 0) -> ${injected === 1 && restored === 0 ? 'PROVEN' : 'NOT PROVEN'}`);
  process.exit(injected === 1 && restored === 0 ? 0 : 1);
} finally {
  writeFileSync(spec, original);
}
