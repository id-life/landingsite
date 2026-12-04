// Accessibility with axe-core on every route, laptop and phone. One axe run per route per worker,
// shared by the target (zero serious/critical) and the ratchet guard (no rule may get worse).
import AxeBuilder from '@axe-core/playwright';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test as base, expect, guardedContext } from '../../lib/fixtures.mjs';
import { finding, measured } from '../../lib/annotate.mjs';
import { runMemo } from '../../lib/runmemo.mjs';
import { openExperience, waitNetworkQuiet, waitVisuallySettled } from '../../lib/experience.mjs';
import { EXPERIENCE, ROUTES, SITE, TESTS_DIR } from '../../lib/site.mjs';

// The two /spectrum tools flip between 0 and 1 serious violation (color-contrast on an animated node)
// from run to run on both devices, so their "zero serious" check is quarantined (quarantine/README.md);
// their per-rule ratchet guards still run.
const QUARANTINED = new Set(['/spectrum/disease-management', '/spectrum/influence-network']);

// Routes whose content depends on a state the page reaches by itself only some of the time are scanned in that state,
// set up the same way every run, so a ratchet compares like with like. /presence: the phone map shows one dot's
// card at a time on an auto-cycle, so a scan used to see a sponsor card (logo plus caption) only when the cycle had
// reached one (image-redundant-alt 1 in one guard run of 3be6cc3, 0 in three reruns). Every scan now opens the
// first sponsor card itself, as a visitor does by tapping or clicking its dot, and waits for its logo to show.
const STATE = {
  '/presence': async (page) => {
    const dot = page.locator('.world-map-dot-sponsor').filter({ visible: true }).first();
    if (!(await dot.count())) return 'no sponsor dot';
    await dot.click({ force: true });
    const logo = page.locator('[class*="world-map-dot-sponsor-content"] img').filter({ visible: true }).first();
    try { await logo.waitFor({ state: 'visible', timeout: 8000 }); return 'sponsor card open'; } catch { return 'sponsor card did not open'; }
  },
};

const RATCHET_FILE = join(TESTS_DIR, 'baseline', 'axe-ratchets.json');
const ratchets = existsSync(RATCHET_FILE) ? JSON.parse(readFileSync(RATCHET_FILE, 'utf8')) : {};

const test = base.extend({
  // Memoised per run, project, path and repeat (lib/runmemo.mjs): the target and the ratchet guard
  // of a route share one axe run even though failing targets restart the worker.
  axe: async ({ browser }, use, workerInfo) => {
    await use((path) => runMemo(`axe|${workerInfo.project.name}|${path}|r${workerInfo.repeatEachIndex}`, async () => {
        {
          const g = await guardedContext(browser, { ...workerInfo.project.use, __projectName: workerInfo.project.name }, workerInfo.workerIndex, `axe ${path}`);
          const page = await g.context.newPage();
          await page.addInitScript(() => { try { localStorage.setItem('subscribe_popup_dismissed_v2', 'true'); } catch {} });
          if (EXPERIENCE.some((r) => r.path === path)) await openExperience(page, path);
          else { await page.goto(`${SITE}${path}`, { waitUntil: 'load' }); await waitNetworkQuiet(g.rec, { quietMs: 1500, maxMs: 12_000 }); }
          const state = STATE[path] ? await STATE[path](page) : null;
          // Scan the settled page, not a reveal in progress (half-faded text fails colour-contrast).
          await waitVisuallySettled(page);
          const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
          const dom = await page.evaluate(() => ({
            mains: document.querySelectorAll('main, [role="main"]').length,
            noAlt: [...document.querySelectorAll('img')].filter((i) => !i.hasAttribute('alt') && i.getAttribute('role') !== 'presentation').length,
          }));
          await page.close();
          await g.close();
          const byRule = {};
          // Keep each rule's first nodes (target and HTML), so a red guard names the offending element in the log.
          for (const v of res.violations) byRule[v.id] = { impact: v.impact, nodes: v.nodes.length, sample: v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} :: ${n.html.replace(/\s+/g, ' ').slice(0, 200)}`) };
          return { byRule, dom, state };
        }
    }));
  },
});

test.describe('accessibility (axe)', () => {
  for (const r of ROUTES) {
    test(`[NAV] ${r.path}: zero serious or critical axe violations`, { tag: '@target', annotation: finding('RUN/lighthouse/summary.json a11y 83-94; failing meta-viewport, button-name, aria-allowed-attr', 'analysis quality-hygiene-a11y#4') }, async ({ axe }) => {
      test.skip(QUARANTINED.has(r.path), 'quarantined: nondeterministic (quarantine/README.md)');
      const { byRule } = await axe(r.path);
      test.info().annotations.push({ type: 'axe', description: JSON.stringify(Object.fromEntries(Object.entries(byRule).map(([k, v]) => [k, v.nodes]))) });
      const bad = Object.entries(byRule).filter(([, v]) => v.impact === 'serious' || v.impact === 'critical');
      expect(bad.length, measured(`${bad.length} serious/critical rules (${bad.map(([k, v]) => `${k}x${v.nodes}`).join(', ')})`, '0')).toBe(0);
    });

    test(`[NAV] ${r.path}: axe violations per rule do not exceed the baseline`, { tag: '@guard', annotation: finding('baseline/axe-ratchets.json (scripts/make-axe-ratchets.mjs from a real run)') }, async ({ axe }) => {
      const project = test.info().project.name;
      const { byRule, state } = await axe(r.path);
      test.info().annotations.push({ type: 'axe', description: JSON.stringify(Object.fromEntries(Object.entries(byRule).map(([k, v]) => [k, v.nodes]))) });
      const base0 = ratchets[project]?.[r.path];
      expect(base0, `no ratchet for ${project} ${r.path}: run node scripts/make-axe-ratchets.mjs after a reviewed run`).toBeDefined();
      const over = Object.entries(byRule).filter(([k, v]) => v.nodes > (base0[k] ?? 0));
      const worse = over.map(([k, v]) => `${k}: ${v.nodes} > ${base0[k] ?? 0}`);
      const nodes = over.map(([k, v]) => `${k} (${v.impact}): ${v.sample.join(' | ')}`).join('\n  ');
      expect(worse, `axe nodes over the ratchet${state ? ` (scanned with ${state})` : ''}:\n  ${nodes}`).toEqual([]);
    });
  }

  test('[NAV] every route has exactly one main landmark', { tag: '@target', annotation: finding('analysis quality-hygiene-a11y#4: no landmarks') }, async ({ axe }) => {
    const res = [];
    for (const r of ROUTES) res.push({ path: r.path, n: (await axe(r.path)).dom.mains });
    const bad = res.filter((x) => x.n !== 1);
    expect(bad.length, measured(`${bad.length}/${res.length} routes (${bad.slice(0, 4).map((x) => `${x.path}=${x.n}`).join(', ')})`, '0 routes without exactly one main')).toBe(0);
  });

  // Observed 2026-11-14: every <img> already has an alt attribute (the audit brief expected a defect).
  test('[NAV] no image without alt on any route', { tag: '@guard', annotation: finding('RUN/pages/*/data.json fold.dom.images; observed 0 images without alt on 2026-11-14') }, async ({ axe }) => {
    const res = [];
    for (const r of ROUTES) res.push({ path: r.path, n: (await axe(r.path)).dom.noAlt });
    expect(res.filter((x) => x.n).map((x) => `${x.path}=${x.n}`)).toEqual([]);
  });
});
