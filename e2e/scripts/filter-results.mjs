#!/usr/bin/env node
// Remove specs whose title matches a regex from a Playwright JSON report (used to keep an
// environment-specific result out of a merged baseline, e.g. a guard that fails on a local
// `next start` only because Vercel-served files are absent there).
// Usage: node scripts/filter-results.mjs in.json out.json "<regex>"
import { readFileSync, writeFileSync } from 'node:fs';

const [inFile, outFile, pattern] = process.argv.slice(2);
const re = new RegExp(pattern);
const report = JSON.parse(readFileSync(inFile, 'utf8'));
let removed = 0;
const walk = (suite) => {
  const before = (suite.specs ?? []).length;
  suite.specs = (suite.specs ?? []).filter((s) => !re.test(s.title));
  removed += before - suite.specs.length;
  for (const s of suite.suites ?? []) walk(s);
};
for (const s of report.suites ?? []) walk(s);
writeFileSync(outFile, JSON.stringify(report));
console.log(`removed ${removed} spec entries matching ${re}`);
