// Sum the safety fixture's per-test stats into reports/safety-summary.json and print it.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE_DIR, TESTS_DIR } from './site.mjs';

export function summarise(runId) {
  const dir = join(CACHE_DIR, 'stats', runId);
  const sum = { runId, tests: 0, pageLoads: 0, netBytes: 0, httpRequests: 0, headRequests: 0, browserRequests: 0, cacheHits: 0, beaconsBlocked: 0, writesBlocked: 0, hostsBlocked: 0, placeholders: 0, audioAborted: 0, mocks: 0, leaks: 0, fetchFailures: 0 };
  if (!existsSync(dir)) return sum;
  for (const f of readdirSync(dir)) {
    for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const r = JSON.parse(line);
      sum.tests += 1;
      for (const k of ['pageLoads', 'netBytes', 'httpRequests', 'headRequests', 'cacheHits', 'beaconsBlocked', 'writesBlocked', 'hostsBlocked', 'placeholders', 'audioAborted', 'mocks', 'leaks', 'fetchFailures']) sum[k] += r[k] || 0;
      sum.browserRequests += r.requests || 0;
      for (const k of ['externalPages', 'externalHosts']) for (const [h, n] of Object.entries(r[k] || {})) { sum[k] ??= {}; sum[k][h] = (sum[k][h] ?? 0) + n; }
    }
  }
  sum.netMB = +(sum.netBytes / 1e6).toFixed(1);
  return sum;
}

export default async function globalTeardown() {
  const runId = process.env.IDLIFE_RUN_ID;
  if (!runId) return;
  const sum = summarise(runId);
  mkdirSync(join(TESTS_DIR, 'reports'), { recursive: true });
  writeFileSync(join(TESTS_DIR, 'reports', 'safety-summary.json'), `${JSON.stringify(sum, null, 2)}\n`);
  console.log(`[idlife] safety: ${sum.pageLoads} page loads, ${sum.netMB} MB network (+ HEAD probes), ${sum.writesBlocked} writes blocked, ${sum.beaconsBlocked} beacons blocked, ${sum.placeholders} images replaced, ${sum.audioAborted} audio aborted, ${sum.leaks} leaks`);
  const pages = Object.entries(sum.externalPages ?? {}); const hosts = Object.entries(sum.externalHosts ?? {}).sort((a, b) => b[1] - a[1]);
  console.log(`[idlife] external: ${pages.reduce((n, [, c]) => n + c, 0)} external pages answered locally${pages.length ? ` (${pages.map(([h, c]) => `${h} ${c}`).join(', ')})` : ''}; ${hosts.length} other hosts reached${hosts.length ? `: ${hosts.map(([h, c]) => `${h} ${c}`).join(', ')}` : ''}`);
}
