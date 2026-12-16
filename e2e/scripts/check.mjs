#!/usr/bin/env node
// npm run check: run the whole default suite, then compare with the baseline.
// Extra arguments go to `playwright test` (e.g. npm run check -- --project=http).
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { TESTS_DIR } from '../lib/site.mjs';
import { requireSite } from '../lib/production.mjs';

// Before the lint, so a forgotten AUDIT_SITE stops here (lib/production.mjs): no default address, never the live site.
requireSite('npm run check');

const args = process.argv.slice(2);
const lint = spawnSync(process.execPath, [join(TESTS_DIR, 'scripts', 'lint-tests.mjs')], { cwd: TESTS_DIR, stdio: 'inherit' });
if (lint.status !== 0) process.exit(lint.status ?? 1);
const run = spawnSync('npx', ['playwright', 'test', ...args], { cwd: TESTS_DIR, stdio: 'inherit', env: process.env });
console.log(`\nplaywright exited ${run.status} (failures are expected: red targets). Comparing with baseline...\n`);
const cmp = spawnSync(process.execPath, [join(TESTS_DIR, 'scripts', 'compare.mjs')], { cwd: TESTS_DIR, stdio: 'inherit' });
process.exit(cmp.status ?? 1);
