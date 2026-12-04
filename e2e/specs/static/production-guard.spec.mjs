// The production guard's first layer, the address (lib/production.mjs), proven red by execution: the config and the
// scripts that start the suite are started with AUDIT_SITE unset, set to the live site in two spellings, and set to a
// local build, and only the last one starts. The second layer, the wire, is proven from a real page in
// specs/browser/safety.laptop.spec.mjs. No network and no browser here: every child process either refuses before it
// starts anything or only loads the config, and every script is started with `--list`, so a guard that failed open
// would list tests and run none. Green whatever the build is, like the safety fixture's self-tests.
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect } from '@playwright/test';
import { finding, measured } from '../../lib/annotate.mjs';
import { TESTS_DIR } from '../../lib/site.mjs';
import { isProductionHost, isProductionUrl, productionAllowed, siteRefusal } from '../../lib/production.mjs';
import { classify } from '../../lib/safety.mjs';

const WHY = finding('the lead, 2026-11-18: a run with AUDIT_SITE unset reached https://www.id.life for three minutes; the suite fails closed on the address and on the wire');
const UNSET = undefined;
/** The environment of a child: this process's, without the two variables under test, plus `vars`. */
const envWith = (vars) => {
  const env = { ...process.env };
  delete env.AUDIT_SITE; delete env.AUDIT_ALLOW_PRODUCTION;
  for (const [k, v] of Object.entries(vars)) if (v !== UNSET) env[k] = v;
  return env;
};
const run = (cmd, args, vars) => {
  const r = spawnSync(cmd, args, { cwd: TESTS_DIR, env: envWith(vars), encoding: 'utf8', timeout: 60_000 });
  return { code: r.status, out: `${r.stdout}\n${r.stderr}` };
};
const CASES = [
  { site: UNSET, starts: false },
  { site: 'https://www.id.life', starts: false },
  { site: 'HTTPS://WWW.ID.LIFE./', starts: false },
  { site: 'http://127.0.0.1:4578', starts: true },
];
const name = (site) => (site === UNSET ? 'AUDIT_SITE unset' : `AUDIT_SITE=${site}`);

test('[ENG] the production hosts are told from every other host: any case, port or trailing dot; resources and cdn pass', { tag: '@guard', annotation: WHY }, async () => {
  const rows = [];
  for (const h of ['id.life', 'www.id.life', 'WWW.ID.LIFE', 'www.id.life.', 'Id.Life:443', 'www.id.life:8080']) if (!isProductionHost(h)) rows.push(`${h} not refused`);
  for (const h of ['resources.id.life', 'cdn.id.life', 'api.id.life', 'id.life.example.com', 'notid.life', '127.0.0.1:4578']) if (isProductionHost(h)) rows.push(`${h} refused`);
  for (const u of ['https://www.id.life/', 'HTTPS://ID.LIFE./podcast', 'http://www.id.life:443/x', 'ws://www.id.life/']) {
    if (!isProductionUrl(u)) rows.push(`${u} not judged production`);
    if (classify(u, 'GET', 'document').action !== 'blocked-host') rows.push(`${u}: classify says ${classify(u, 'GET', 'document').action}`);
  }
  for (const u of ['https://resources.id.life/a.json', 'https://cdn.id.life/x.png']) if (classify(u, 'GET', 'fetch').action === 'blocked-host') rows.push(`${u} blocked`);
  if (productionAllowed({ AUDIT_ALLOW_PRODUCTION: 'yes' }) || productionAllowed({ AUDIT_ALLOW_PRODUCTION: 'OWNER-SAID-YES' }) || !productionAllowed({ AUDIT_ALLOW_PRODUCTION: 'owner-said-yes' })) rows.push('the override is not exactly owner-said-yes');
  if (siteRefusal({ AUDIT_SITE: 'https://www.id.life', AUDIT_ALLOW_PRODUCTION: 'owner-said-yes' })) rows.push('the override does not open the address');
  if (!siteRefusal({ AUDIT_SITE: 'www.id.life' })) rows.push('an address without a scheme starts');
  expect(rows, measured(rows.join('; ') || 'every host told right', 'only id.life and www.id.life refused, in any spelling; the override exactly owner-said-yes')).toEqual([]);
});

test('[ENG] a page of another host than the site is answered locally, never fetched: a new tab, a navigation or a frame of a third party; the site, loopback and the build\'s resources pass', {
  tag: '@guard', annotation: finding('the lead, 2026-11-18: a tap on a Presence card opened mp.weixin.qq.com in a new tab during a test, and that page\'s own error failed the crash guard; no test may load an external site'),
}, async () => {
  const SITEH = '127.0.0.1:4583'; const rows = [];
  for (const u of ['https://mp.weixin.qq.com/s/x', 'https://www.timepielongevityforum.com/', 'https://www.youtube.com/embed/abc', 'https://bioacc.life/zh/']) if (classify(u, 'GET', 'document', SITEH).action !== 'external-page') rows.push(`${u}: ${classify(u, 'GET', 'document', SITEH).action}`);
  for (const u of ['http://127.0.0.1:4583/news', 'http://127.0.0.1:53522/redirect', 'http://localhost:4547/']) if (classify(u, 'GET', 'document', SITEH).action !== 'allow') rows.push(`${u}: ${classify(u, 'GET', 'document', SITEH).action}`);
  for (const [u, t] of [['https://resources.id.life/a.json', 'fetch'], ['https://fonts.gstatic.com/a.woff2', 'font'], ['https://cdn.id.life/x.png', 'image']]) if (classify(u, 'GET', t, SITEH).action === 'external-page') rows.push(`${u} (${t}) answered as a page`);
  if (classify('https://www.id.life/', 'GET', 'document', SITEH).action !== 'blocked-host') rows.push('the live site is no longer blocked first');
  expect(rows, measured(rows.join('; ') || 'third-party pages answered locally; the site, loopback and resources untouched; the live site blocked first', 'every document of a third-party host answered locally')).toEqual([]);
});

test('[ENG] playwright.config.mjs refuses to start without AUDIT_SITE and on the live site; a local build starts', { tag: '@guard', annotation: WHY }, async () => {
  const config = pathToFileURL(join(TESTS_DIR, 'playwright.config.mjs')).href;
  const rows = []; const seen = [];
  for (const c of CASES) {
    const r = run(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(config)})`], { AUDIT_SITE: c.site });
    const refused = r.code !== 0 && /refusing to start/.test(r.out);
    seen.push(`${name(c.site)}: ${refused ? 'refused' : r.code === 0 ? 'starts' : `exit ${r.code}`}`);
    if (c.starts ? r.code !== 0 : !refused) rows.push(`${name(c.site)}: exit ${r.code} (${r.out.trim().split('\n').slice(-1)[0]?.slice(0, 160)})`);
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'refused, refused, refused, starts')).toEqual([]);
});

test('[ENG] npm run check, a listing and guard-run.sh cannot reach a browser run without AUDIT_SITE or on the live site', { tag: '@guard', annotation: WHY }, async () => {
  test.setTimeout(240_000);
  const rows = []; const seen = [];
  for (const c of CASES.filter((x) => !x.starts)) {
    // `--list` goes through to playwright: should the guard ever fail open, this test lists tests and runs none.
    const check = run(process.execPath, [join(TESTS_DIR, 'scripts', 'check.mjs'), '--list'], { AUDIT_SITE: c.site });
    seen.push(`check, ${name(c.site)}: exit ${check.code}`);
    if (check.code !== 2 || !/npm run check: refusing to start/.test(check.out) || /lint-tests:/.test(check.out)) rows.push(`check with ${name(c.site)}: exit ${check.code} (${check.out.trim().split('\n')[0]?.slice(0, 160)})`);
    const list = run('npx', ['playwright', 'test', '--project=static', '--list'], { AUDIT_SITE: c.site });
    seen.push(`listing, ${name(c.site)}: exit ${list.code}`);
    if (list.code === 0 || !/refusing to start/.test(list.out)) rows.push(`playwright --list with ${name(c.site)}: exit ${list.code}`);
  }
  const out = mkdtempSync(join(tmpdir(), 'idlife-guard-run-'));
  for (const site of ['https://www.id.life', 'HTTPS://WWW.ID.LIFE./']) {
    const g = run('bash', [join(TESTS_DIR, 'scripts', 'guard-run.sh'), site, TESTS_DIR, out, '--list'], {});
    seen.push(`guard-run.sh ${site}: exit ${g.code}`);
    if (g.code !== 2 || !/guard-run.sh: refusing to start/.test(g.out) || /\[guard-run\]/.test(g.out)) rows.push(`guard-run.sh ${site}: exit ${g.code}`);
  }
  expect(rows, measured(rows.join('; ') || seen.join('; '), 'each refuses (exit 2 for the scripts) before the lint, a listing or a browser starts')).toEqual([]);
});
