// Read a Playwright JSON report into one row per test id.
// Test id = "<project> :: <file> :: <describe > title>". With --repeat-each, a test's state is
// 'pass' only if every repeat passed, 'fail' if every repeat failed, else 'flaky'.
import { readFileSync } from 'node:fs';

/** Several reports, later ones replacing earlier rows with the same id (e.g. a targeted rerun). */
export function readResultsMerged(files) {
  const byId = new Map();
  // A later skip replaces an earlier result only when it is a quarantine (a production-only skip on a
  // local build must not erase the production result).
  const quarantined = (r) => r.state === 'skip' && r.annotations.some((a) => a.type === 'skip' && /quarantin/i.test(a.description ?? ''));
  for (const f of files) for (const r of readResults(f)) if (r.state !== 'skip' || !byId.has(r.id) || quarantined(r)) byId.set(r.id, r);
  return [...byId.values()];
}

/** Rows of a slim evidence copy (baseline/results-<date>*.json: { source, rows }). */
function fromSlim(report) {
  return report.rows.map((s) => {
    const [project, file, ...rest] = s.id.split(' :: ');
    const title = rest.join(' :: ');
    const annotations = [...(s.findings ?? []).map((d) => ({ type: 'finding', description: d })), ...(s.measured ? [{ type: 'measured', description: s.measured }] : [])];
    return {
      id: s.id, project, file, title, tags: [`@${s.kind}`], annotations, statuses: s.statuses ?? [], errors: s.errors ?? [],
      state: s.state, kind: s.kind, pillar: title.match(/\[(VIS|MOT|NAV|CON|PERF|SEO|DATA|ENG|RWD)\]/)?.[1] ?? '',
      measured: s.measured ?? '', findings: s.findings ?? [], plan: s.plan ?? [], timedOut: (s.statuses ?? []).includes('timedOut'),
    };
  });
}

export function readResults(file) {
  const report = JSON.parse(readFileSync(file, 'utf8'));
  if (Array.isArray(report.rows)) return fromSlim(report);
  const rows = new Map();
  const walk = (suite, path) => {
    const here = suite.title && !suite.title.endsWith('.mjs') ? [...path, suite.title] : path;
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        const id = `${t.projectName} :: ${spec.file} :: ${[...here, spec.title].join(' > ')}`;
        const statuses = (t.results ?? []).map((r) => r.status);
        const row = rows.get(id) ?? { id, project: t.projectName, file: spec.file, title: [...here, spec.title].join(' > '), tags: (spec.tags ?? []).map((t) => (t.startsWith('@') ? t : `@${t}`)), annotations: [], statuses: [], errors: [] };
        row.statuses.push(...statuses);
        for (const a of [...(t.annotations ?? []), ...(t.results ?? []).flatMap((r) => r.annotations ?? [])]) {
          if (!row.annotations.some((b) => b.type === a.type && b.description === a.description)) row.annotations.push(a);
        }
        for (const r of t.results ?? []) if (r.error?.message) row.errors.push(r.error.message.split('\n').slice(0, 3).join(' ').slice(0, 400));
        rows.set(id, row);
      }
    }
    for (const s of suite.suites ?? []) walk(s, here);
  };
  for (const s of report.suites ?? []) walk(s, []);
  for (const row of rows.values()) {
    const ran = row.statuses.filter((s) => s !== 'skipped');
    if (ran.length === 0) row.state = 'skip';
    else if (ran.every((s) => s === 'passed')) row.state = 'pass';
    else if (ran.every((s) => s === 'failed' || s === 'timedOut')) row.state = 'fail';
    else row.state = 'flaky';
    row.kind = row.tags.includes('@guard') ? 'guard' : row.tags.includes('@target') ? 'target' : 'other';
    row.pillar = row.title.match(/\[(VIS|MOT|NAV|CON|PERF|SEO|DATA|ENG|RWD)\]/)?.[1] ?? '';
    row.measured = row.annotations.filter((a) => a.type === 'measured').map((a) => a.description).pop() ?? '';
    row.findings = row.annotations.filter((a) => a.type === 'finding').map((a) => a.description);
    row.plan = row.annotations.filter((a) => a.type === 'plan').map((a) => a.description);
    row.timedOut = row.statuses.includes('timedOut');
  }
  return [...rows.values()];
}
