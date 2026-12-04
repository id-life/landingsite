#!/usr/bin/env node
// Enforce the suite's conventions on every test (no browser, uses `playwright test --list`):
//   - title starts with a pillar code in brackets; exactly one of @guard / @target;
//   - at least one 'finding' (or 'plan') annotation;
//   - no spec file bypasses the safety fixture (imports test from @playwright/test in specs/browser,
//     calls browser.newContext directly, or uses request.post/put/patch/delete).
// Exit 1 with a list of offenders.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { TESTS_DIR } from '../lib/site.mjs';
import { parseWaiting } from '../lib/waiting.mjs';

// Listing only (`--list` never starts a browser): an address that cannot resolve (RFC 2606 .invalid), so the config's
// production guard (lib/production.mjs) lets the listing through without any real site named.
const out = execFileSync('npx', ['playwright', 'test', '--list', '--reporter=json'], { cwd: TESTS_DIR, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, IDLIFE_DISCOVERY: '', AUDIT_SITE: 'http://listing-only.invalid' } });
const report = JSON.parse(out.slice(out.indexOf('{')));
const problems = [];
const walk = (suite, path) => {
  for (const spec of suite.specs ?? []) {
    if (/setup\//.test(spec.file)) continue;
    const title = [...path, spec.title].join(' > ');
    const tags = (spec.tags ?? []).map((t) => (t.startsWith('@') ? t : `@${t}`));
    const kinds = tags.filter((t) => t === '@guard' || t === '@target');
    if (!/^\[(VIS|MOT|NAV|CON|PERF|SEO|DATA|ENG|RWD)\] /.test(spec.title)) problems.push(`no pillar code: ${spec.file} :: ${title}`);
    // @guard with @target is a guard that is also the proof of the items it names (waves/wave-gate.mjs alsoTarget).
    if (kinds.length !== 1 && kinds.join(',') !== '@guard,@target') problems.push(`needs exactly one of @guard/@target, or both for a guard that proves items (has ${kinds.join(',') || 'none'}): ${spec.file} :: ${title}`);
    const ann = spec.tests?.[0]?.annotations ?? [];
    // A test that waits says for what in the form the gate checks (lib/annotate.mjs waitingFor / waitingOn): a site
    // commit, or an ask. The gate counts any other @waiting as not waiting.
    if (tags.includes('@waiting')) {
      const w = ann.filter((a) => a.type === 'waiting');
      if (w.length !== 1 || !parseWaiting(w[0].description)) problems.push(`@waiting needs one waiting annotation made by waitingFor(commit, why) or waitingOn(ask): ${spec.file} :: ${title}`);
    } else if (ann.some((a) => a.type === 'waiting')) problems.push(`a waiting annotation without the @waiting tag: ${spec.file} :: ${title}`);
    if (!ann.some((a) => a.type === 'finding' || a.type === 'plan')) problems.push(`no finding/plan annotation: ${spec.file} :: ${title}`);
  }
  for (const s of suite.suites ?? []) walk(s, s.title && !s.title.endsWith('.mjs') ? [...path, s.title] : path);
};
for (const s of report.suites ?? []) walk(s, []);

const files = [];
const scan = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) scan(p); else if (n.endsWith('.spec.mjs')) files.push(p); } };
scan(join(TESTS_DIR, 'specs'));
for (const f of files) {
  const src = readFileSync(f, 'utf8'); const rel = relative(TESTS_DIR, f);
  if (rel.startsWith('specs/browser/') && /from '@playwright\/test'/.test(src)) problems.push(`${rel}: browser specs must import test from lib/fixtures.mjs`);
  if (/browser\.newContext\(/.test(src)) problems.push(`${rel}: use guardedContext() from lib/fixtures.mjs, not browser.newContext`);
  if (/request\.(post|put|patch|delete)\(/.test(src)) problems.push(`${rel}: http tests may only GET/HEAD`);
  // A non-GET method may appear only in the safety self-test, whose page probes the fixture must abort.
  if (/method:\s*['"`](POST|PUT|PATCH|DELETE)['"`]/i.test(src) && !rel.endsWith('safety.laptop.spec.mjs')) problems.push(`${rel}: a non-GET method appears outside the safety self-test`);
  if (/browser\.newPage\(|\bunrouteAll\(|routeFromHAR\(|Fetch\.enable|playwright\.request|request\.newContext\(/.test(src)) problems.push(`${rel}: bypasses the safety fixture (newPage/unrouteAll/routeFromHAR/CDP Fetch/new request context)`);
  if (/\b(page|context)\.request\./.test(src)) problems.push(`${rel}: use the request fixture, not page.request/context.request`);
  // Node-side reads of the site must carry the preview bypass on CI (and only to the preview host): siteFetch does.
  if (/\(await fetch\(|=\s*await fetch\(/.test(src) && !rel.endsWith('safety.laptop.spec.mjs')) problems.push(`${rel}: a Node-side fetch(); use siteFetch from lib/preview-bypass.mjs`);
}
const n = JSON.stringify(report).match(/"specs"/g)?.length ?? 0;
if (problems.length) { console.error(`lint-tests: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`); process.exit(1); }
console.log(`lint-tests: all tests follow the conventions (${files.length} spec files)`);
void n;
