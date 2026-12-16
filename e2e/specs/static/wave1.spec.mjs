// Wave-1 roadmap items checked in the site source (SITE_REPO, read-only). No network. Each test encodes an
// acceptance line of the item named in its plan() annotation, written against the outcome (what the source
// must or must not contain), not against one way of building it. The wave gate links items by that annotation.
import { test, expect } from '@playwright/test';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { cite, exists, gitFiles, grep, read, repoPath, srcFiles } from '../../lib/source.mjs';
import { SITE_REPO } from '../../lib/site.mjs';
import { contentRecords } from '../../lib/content-records.mjs';

test.beforeAll(() => {
  if (!existsSync(join(SITE_REPO, 'package.json'))) throw new Error(`SITE_REPO=${SITE_REPO} has no package.json: point SITE_REPO at a checkout of id-life/landingsite`);
});

const pkg = () => JSON.parse(read('package.json'));
const semver = (v) => String(v ?? '').replace(/^[^\d]*/, '').split(/[.-]/).slice(0, 3).map((x) => Number.parseInt(x, 10) || 0);
const gte = (a, b) => { const x = semver(a); const y = semver(b); for (let i = 0; i < 3; i += 1) { if (x[i] !== y[i]) return x[i] > y[i]; } return true; };
const rel = (f) => relative(SITE_REPO, f);
/** Source lines without // comments and block-comment lines, so a commented-out call is not counted. */
const code = (text) => text.split('\n').map((l) => l.replace(/^\s*(\/\/|\*|\/\*).*$/, '')).join('\n');
const filesMatching = (re, exts) => srcFiles(exts).filter((f) => re.test(code(readFileSync(f, 'utf8')))).map(rel);
const rootConfig = () => readdirSync(SITE_REPO).filter((n) => /^(next|tailwind|postcss)\.config\.(m?js|ts|cjs)$/.test(n)).map((n) => read(n)).join('\n');
const workflows = () => (exists('.github/workflows') ? readdirSync(repoPath('.github/workflows')).filter((n) => /\.ya?ml$/.test(n)).map((n) => read('.github/workflows', n)) : []);
/** CI text: every workflow, plus the body of each package.json script a workflow runs (npm run x, npm test). */
const ciText = () => {
  const wf = workflows().join('\n---\n');
  const scripts = pkg().scripts ?? {};
  const names = new Set([...wf.matchAll(/npm (?:run(?:-script)?\s+([\w:.-]+)|(test)\b)/g)].map((m) => m[1] ?? m[2]));
  return `${wf}\n${[...names].map((n) => `[script ${n}] ${scripts[n] ?? ''}`).join('\n')}`;
};
const pullRequestCi = () => /\bpull_request\b/.test(workflows().join('\n'));

test.describe('wave 1 source checks', () => {
  // ---------------- DATA ----------------
  test('[DATA] one Google tag ships: the source does not carry a GTM container next to the GA4 id', { tag: '@target', annotation: [...finding('DATA-08: layout.tsx mounts GoogleTagManager GTM-NZKZJ38H beside GoogleAnalytics; the container is empty and a code-injection path'), ...plan('DATA-08')] }, async () => {
    const envFiles = gitFiles().filter((f) => /(^|\/)\.env(\.|$)/.test(f) && exists(f)).map((f) => read(f)).join('\n');
    const text = `${srcFiles().map((f) => code(readFileSync(f, 'utf8'))).join('\n')}\n${rootConfig()}\n${envFiles}`;
    const gtm = [...new Set(text.match(/GTM-[A-Z0-9]{5,}/g) ?? [])];
    const ga = [...new Set(text.match(/\bG-[A-Z0-9]{8,}/g) ?? [])];
    expect(gtm.length > 0 && ga.length > 0, measured(`GTM ids: ${gtm.join(', ') || 'none'}; GA4 ids: ${ga.join(', ') || 'none'}`, 'never both')).toBe(false);
  });

  test('[DATA] analytics calls go through one module', { tag: '@target', annotation: [...finding('DATA-11: 56 event constants sent through an untyped helper from many files (useGA.ts, web-vitals.tsx, page-storage-reporter.tsx, useSessionInvisibilityTracker.ts)'), ...plan('DATA-11')] }, async () => {
    // Whatever the module is called, every direct call into the tag (sendGAEvent, gtag) lives in one directory.
    const files = filesMatching(/\bsendGAEvent\s*\(|\bwindow\.gtag\s*\(|(^|[^.\w])gtag\s*\(\s*['"](event|config|set|consent)/m);
    const dirs = [...new Set(files.map((f) => dirname(f)))];
    expect(dirs.length, measured(`${files.length} files in ${dirs.length} directories call the tag directly (${files.slice(0, 5).join(', ')})`, 'one directory')).toBeLessThanOrEqual(1);
  });

  test('[DATA] no visit_id user property in the source', { tag: '@target', annotation: [...finding('DATA-11: visit_id is a per-load, high-cardinality user property (wave 0 moved it to the browser)'), ...plan('DATA-11')] }, async () => {
    const hits = grep(/visit_id/);
    expect(hits.length, measured(`${hits.length} (${cite(hits)})`, '0')).toBe(0);
  });

  test('[DATA] outbound links are real links: no window.open in the source', { tag: '@target', annotation: [...finding('DATA-03: window.open outbound handlers bypass GA4 outbound-click detection (26 sites in wave 0)'), ...plan('DATA-03')] }, async () => {
    const hits = grep(/window\.open\(/).filter((h) => !/^\s*(\/\/|\*)/.test(h.text));
    expect(hits.length, measured(`${hits.length} window.open calls (${cite(hits, 4)})`, '0')).toBe(0);
  });

  test('[DATA] the GA4 and Clarity ids are not hard-coded in the repository', { tag: '@target', annotation: [...finding('DATA-15: the analytics ids are committed (.env, then next.config defaults in wave 0) instead of Vercel environment variables'), ...plan('DATA-15')] }, async () => {
    const tracked = gitFiles().filter((f) => /\.(m?[jt]sx?|json|env.*)$|(^|\/)\.env/.test(f) && !f.startsWith('public/') && !/package-lock\.json$/.test(f));
    const hits = [];
    for (const f of tracked) {
      if (!exists(f)) continue;
      const t = read(f);
      if (/G-QZFDSGKKYC|uazy1ve9js/.test(t)) hits.push(f);
    }
    expect(hits, measured(`${hits.length} tracked files carry G-QZFDSGKKYC or the Clarity id (${hits.join(', ')})`, '0')).toEqual([]);
  });

  // ---------------- ENG ----------------
  test('[ENG] the browser never talks to Mailchimp: no list-manage.com in the source', { tag: '@target', annotation: [...finding('ENG-09: the newsletter is a JSONP GET from the browser to list-manage.com with the address in the URL'), ...plan('ENG-09')] }, async () => {
    // The bar is client code. Server-only code may call Mailchimp (w1-data's src/lib/newsletter/mailchimp.ts falls back
    // to the public signup endpoint until the owner supplies an API key): route handlers under src/app/api, any
    // route.ts, and modules that import 'server-only' or a node: builtin and carry no 'use client'.
    const serverOnly = (file) => {
      if (/^src\/app\/api\//.test(file) || /(^|\/)route\.(t|j)sx?$/.test(file)) return true;
      const src = read(file);
      return !/^\s*['"]use client['"]/m.test(src) && /from\s+['"](server-only|node:[\w/]+)['"]|require\(\s*['"](server-only|node:[\w/]+)['"]\s*\)|^\s*import\s+['"]server-only['"]/m.test(src);
    };
    const all = grep(/list-manage\.com/);
    const hits = all.filter((h) => !serverOnly(h.file));
    const server = [...new Set(all.filter((h) => serverOnly(h.file)).map((h) => h.file))];
    expect(hits.length, measured(`${hits.length} in client code (${cite(hits)})${server.length ? `; server-only, allowed: ${server.join(', ')}` : ''}`, '0 in client code')).toBe(0);
  });

  test('[ENG] no catch block only logs to the console', { tag: '@target', annotation: [...finding('ENG-08: catch blocks only console.error; src had three captureException calls'), ...plan('ENG-08')] }, async () => {
    const hits = [];
    for (const f of srcFiles()) {
      const s = readFileSync(f, 'utf8');
      for (const m of s.matchAll(/catch\s*(\([^)]*\))?\s*\{\s*console\.(error|warn)\((?:[^;{}]|\{[^{}]*\})*\);?\s*\}/g)) hits.push(`${rel(f)}:${s.slice(0, m.index).split('\n').length}`);
      for (const m of s.matchAll(/\.catch\(\s*(\([^)]*\)|\w+)\s*=>\s*(\{\s*)?console\.(error|warn)\((?:[^;{}]|\{[^{}]*\})*\);?\s*\}?\s*\)/g)) hits.push(`${rel(f)}:${s.slice(0, m.index).split('\n').length}`);
    }
    expect(hits.length, measured(`${hits.length} catch handlers whose only statement is console.error/warn (${hits.slice(0, 4).join(', ')})`, '0')).toBe(0);
  });

  test('[ENG] no "Sorry" WebGL fallback text is left in the source', { tag: '@target', annotation: [...finding('ENG-02: raw "Sorry WebGL loading error!" / "Sorry no WebGL supported!" fallbacks in the GL wrappers'), ...plan('ENG-02')] }, async () => {
    const hits = grep(/Sorry WebGL loading error|Sorry no WebGL supported/i);
    expect(hits.length, measured(`${hits.length} (${cite(hits, 4)})`, '0')).toBe(0);
  });

  test('[ENG] every source module is reachable from a route', { tag: '@target', annotation: [...finding('ENG-16: 64 of 399 modules (6,338 lines) are unreachable from any route'), ...plan('ENG-16')] }, async () => {
    // Entries are the files Next.js loads by convention (knip's Next.js plugin uses the same set); everything
    // else must be imported, directly or not, by one of them.
    const all = srcFiles(/\.(tsx?|jsx?|mjs)$/).filter((f) => !/\.d\.ts$/.test(f));
    const set = new Set(all);
    // Route files may use any extension next.config declares in pageExtensions (any branch: a preview-only page such
    // as page.preview.tsx is a route in preview builds, CON-10's review page).
    const cfg = ['next.config.mjs', 'next.config.js', 'next.config.ts'].find((n) => exists(n));
    const declared = cfg ? [...(read(cfg).match(/pageExtensions\s*:[^\n]*/)?.[0] ?? '').matchAll(/['"]([\w.]+)['"]/g)].map((m) => m[1]) : [];
    const exts = [...new Set(['tsx', 'ts', 'jsx', 'js', ...declared])].map((e) => e.replace(/\./g, '\\.'));
    const ENTRY = new RegExp(`^(page|layout|template|loading|error|global-error|not-found|route|default|sitemap|robots|manifest|opengraph-image|twitter-image|icon|apple-icon)\\.(${exts.join('|')})$`);
    // Files next.config points at (images.loaderFile and the like) are entries too.
    const fromConfig = new Set(cfg ? [...read(cfg).matchAll(/['"]\.\/(src\/[^'"]+)['"]/g)].map((m) => m[1]) : []);
    const isEntry = (f) => {
      const r = rel(f);
      // middleware.ts until Next 15, proxy.ts from Next 16 (the same convention, renamed).
      if (/^src\/(middleware|proxy|instrumentation(-client)?)\.(t|j)s$/.test(r)) return true;
      if (fromConfig.has(r)) return true;
      if (!r.startsWith('src/app/')) return false;
      if (r.split('/').some((seg) => seg.startsWith('_') && seg !== '_components')) return false; // private folders are not routes
      return ENTRY.test(f.split('/').pop());
    };
    const resolveSpec = (from, spec) => {
      let base;
      if (spec.startsWith('@/')) base = join(SITE_REPO, 'src', spec.slice(2));
      else if (spec.startsWith('.')) base = join(dirname(from), spec);
      else return null;
      for (const c of [base, ...['.ts', '.tsx', '.js', '.jsx', '.mjs'].map((e) => base + e), ...['index.ts', 'index.tsx', 'index.js'].map((i) => join(base, i))]) if (set.has(c)) return c;
      return null;
    };
    const seen = new Set();
    const queue = all.filter(isEntry);
    queue.forEach((f) => seen.add(f));
    while (queue.length) {
      const f = queue.shift();
      const s = readFileSync(f, 'utf8');
      for (const m of s.matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g)) {
        const t = resolveSpec(f, m[1] ?? m[2] ?? m[3] ?? m[4]);
        if (t && !seen.has(t)) { seen.add(t); queue.push(t); }
      }
    }
    const dead = all.filter((f) => !seen.has(f)).map(rel);
    expect(dead.length, measured(`${dead.length}/${all.length} modules unreachable from any route (${dead.slice(0, 4).join(', ')})`, '0')).toBe(0);
  });

  // ENG-01 split on 2026-11-15: typecheck and lint can be required now; the e2e suite needs the suite vendored or
  // checked out in the site's CI (and a WebGL-capable runner), so it is judged apart.
  test('[ENG] CI runs typecheck and lint on every pull request', { tag: '@target', annotation: [...finding('ENG-01: no CI workflow, no required check on main; 154 PRs merged unchecked'), ...plan('ENG-01')] }, async () => {
    const ci = ciText();
    const r = { pullRequest: pullRequestCi(), typecheck: /\btsc\b[^\n]*--noEmit/.test(ci), lint: /\beslint\b|next lint/.test(ci) };
    expect(r, measured(`${workflows().length} workflows; ${JSON.stringify(r)}`, 'a pull_request workflow running tsc --noEmit and eslint')).toEqual({ pullRequest: true, typecheck: true, lint: true });
  });

  test('[ENG] CI runs the e2e suite on every pull request', { tag: '@target', annotation: [...finding('ENG-01: the Playwright suite runs only by hand against local builds'), ...plan('ENG-01')] }, async () => {
    const ci = ciText();
    const r = { pullRequest: pullRequestCi(), e2e: /\bplaywright\s+test\b|npx playwright|@playwright\/test/.test(ci) };
    expect(r, measured(`${workflows().length} workflows; ${JSON.stringify(r)}`, 'a pull_request workflow running playwright test')).toEqual({ pullRequest: true, e2e: true });
  });

  test('[ENG] CI runs knip with no unused files or dependencies', { tag: '@target', annotation: [...finding('ENG-16: 64 unreachable modules and seven unused dependencies went unnoticed; knip in CI keeps them out'), ...plan('ENG-16')] }, async () => {
    const ci = ciText();
    const runs = pullRequestCi() && /\bknip\b/.test(ci);
    const cfgFile = readdirSync(SITE_REPO).find((n) => /^\.?knip\.(jsonc?|ts|js|mjs)$/.test(n));
    const cfg = cfgFile ? read(cfgFile) : '';
    // files and dependencies must stay errors: a rules entry that turns them to warn or off would let them through.
    const softened = [...cfg.matchAll(/"(files|dependencies|devDependencies|unlisted)"\s*:\s*"(warn|off)"/g)].map((m) => `${m[1]}=${m[2]}`);
    expect({ runs, softened }, measured(`knip in a pull_request workflow: ${runs}; config ${cfgFile ?? 'default'}; softened rules [${softened.join(', ')}]`, 'knip runs in CI with files and dependencies as errors')).toEqual({ runs: true, softened: [] });
  });

  test('[ENG] eslint-plugin-jsx-a11y is enabled with its recommended rules', { tag: '@target', annotation: [...finding('ENG-01: ESLint runs next/core-web-vitals only; a stricter config reports 564 issues'), ...plan('ENG-01')] }, async () => {
    const cfgs = readdirSync(SITE_REPO).filter((n) => /^(\.eslintrc(\.\w+)?|eslint\.config\.(m?js|cjs|ts))$/.test(n)).map((n) => read(n)).join('\n');
    const on = /plugin:jsx-a11y\/(recommended|strict)|jsxA11y\.configs\.(recommended|strict)|jsx-a11y['"]?\]?\.configs/.test(cfgs);
    expect(on, measured(on ? 'jsx-a11y recommended enabled' : 'jsx-a11y not enabled explicitly', 'jsx-a11y recommended (or strict) in the ESLint config')).toBe(true);
  });

  test('[ENG] Next.js 16.4.6 or newer with React 19 and React Three Fiber 9', { tag: '@target', annotation: [...finding('ENG-04: next 14.2.35 is unsupported; 25 advisories fixed only in 15.5.x / 16.x'), ...plan('ENG-04')] }, async () => {
    const d = pkg().dependencies;
    const lock = exists('package-lock.json') ? JSON.parse(read('package-lock.json')).packages ?? {} : {};
    const v = (name) => lock[`node_modules/${name}`]?.version ?? d[name];
    const r = { next: v('next'), react: v('react'), 'react-dom': v('react-dom'), '@react-three/fiber': v('@react-three/fiber') };
    const ok = gte(r.next, '16.4.6') && gte(r.react, '19.0.0') && gte(r['react-dom'], '19.0.0') && gte(r['@react-three/fiber'], '9.0.0');
    expect(ok, measured(JSON.stringify(r), 'next >= 16.4.6, react and react-dom >= 19, @react-three/fiber >= 9 (lockfile versions)')).toBe(true);
  });

  // ---------------- PERF ----------------
  // PERF-09 split on 2026-11-15: the budget and the per-route bundle check can ship now; Lighthouse CI against the
  // Vercel preview needs the owner's automation-bypass secret, so it is judged apart.
  test('[PERF] a performance budget is committed and CI checks bundles against it', { tag: '@target', annotation: [...finding('PERF-09: no budget, no bundle analyzer, no CI workflow'), ...plan('PERF-09')] }, async () => {
    const doc = ['docs/performance-budget.md'].find((p) => exists(p));
    const ci = ciText();
    const r = { budgetDoc: Boolean(doc), pullRequest: pullRequestCi(), bundleCheck: /perf[-:_]?budget|size-limit|bundle-?(size|check|analy)|home-union|next build[^\n]*--analy|@next\/bundle-analyzer/i.test(ci) };
    expect(r, measured(JSON.stringify(r), 'docs/performance-budget.md and a pull_request workflow that checks bundle sizes against the budget')).toEqual({ budgetDoc: true, pullRequest: true, bundleCheck: true });
  });

  test('[PERF] CI runs Lighthouse CI against the preview', { tag: '@target', annotation: [...finding('PERF-09: no Lighthouse CI; it needs the Vercel automation-bypass secret (owner ask)'), ...plan('PERF-09')] }, async () => {
    const ci = ciText();
    const r = { pullRequest: pullRequestCi(), lighthouse: /\blhci\b|@lhci\/cli|treosh\/lighthouse-ci-action|lighthouse/i.test(ci) };
    expect(r, measured(JSON.stringify(r), 'a pull_request workflow running Lighthouse CI')).toEqual({ pullRequest: true, lighthouse: true });
  });

  test('[PERF] every 3D model is within budget: 1.5 MB or less, at most one over 700 KB, no morph targets, no Draco', { tag: '@target', annotation: [...finding('PERF-14: twin 5.2 MB (1,403 unused morph targets), jellyfish 2.8 MB Draco with constant tracks'), ...plan('PERF-14')] }, async () => {
    const dir = repoPath('public/models');
    const glbs = readdirSync(dir).filter((n) => n.endsWith('.glb'));
    const rows = glbs.map((n) => {
      const buf = readFileSync(join(dir, n));
      const json = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)));
      const morphs = (json.meshes ?? []).reduce((a, m) => a + (m.primitives ?? []).reduce((b, p) => b + (p.targets?.length ?? 0), 0), 0);
      const draco = (json.extensionsUsed ?? []).includes('KHR_draco_mesh_compression');
      return { n, kb: Math.round(buf.length / 1024), morphs, draco };
    });
    const bad = rows.filter((r) => r.kb > 1536 || r.morphs > 0 || r.draco).map((r) => `${r.n} ${r.kb} KB${r.morphs ? ` ${r.morphs} morph targets` : ''}${r.draco ? ' Draco' : ''}`);
    // The jellyfish at its shipped size is allowed over 700 KB: the lead's decision of 2026-11-17 (waves/owner-qa.md,
    // "Told, not asked": "PERF-14, the jellyfish file is 757 KiB against a 700 KB budget; getting under it costs visible
    // quality. Shipped as it is."), recorded on PERF-14 A1 by scripts/plan-overruled-2026-11-20d.mjs. Allowed only up to
    // that 757 KiB, so a jellyfish that grows is red again; the twin is the one model allowed over 700 KB.
    const shippedJelly = (r) => /^jellyfish\b/.test(r.n) && r.kb <= 757;
    const over = rows.filter((r) => r.kb > 700 && !shippedJelly(r));
    const over700 = over.length;
    expect({ bad, over700: over700 <= 1 }, measured(`${bad.join('; ') || 'all within 1.5 MB'}; over 700 KB: ${rows.filter((r) => r.kb > 700).map((r) => `${r.n} ${r.kb} KB`).join(', ') || 'none'} (the jellyfish up to 757 KiB allowed, the lead 2026-11-17)`, 'none over 1.5 MB, at most one over 700 KB besides the shipped jellyfish, 0 morph targets, no Draco')).toEqual({ bad: [], over700: true });
  });

  test('[PERF] every file under public/models has a content hash in its name', { tag: '@target', annotation: [...finding('PERF-14: /models is served immutable with stable names (test-v3.glb, animal2_v2.glb)'), ...plan('PERF-14')] }, async () => {
    const files = readdirSync(repoPath('public/models')).filter((n) => !n.startsWith('.'));
    const unhashed = files.filter((n) => !/[.-][0-9a-f]{8,}\.[a-z0-9]+$/i.test(n));
    expect(unhashed, measured(`${unhashed.length}/${files.length} without a hash (${unhashed.join(', ')})`, 'every name carries an 8+ hex-digit content hash')).toEqual([]);
  });

  // ---------------- RWD / MOT / VIS ----------------
  test('[RWD] one responsive tree: no isMobile fork between Mobile* and desktop components, no react-device-detect', { tag: '@target', annotation: [...finding('RWD-02: HomeEntry mounts one of two apps from width <= 768 px; 49 Mobile* files; react-device-detect UA sniffing'), ...plan('RWD-02')] }, async () => {
    const forks = grep(/isMobile\s*\?\s*\(?\s*<\s*Mobile\w+|!\s*isMobile\s*\?\s*\(?\s*<\s*\w+[^?]*:\s*\(?\s*<\s*Mobile|isMobile\s*&&\s*<\s*Mobile\w+/)
      .filter((h) => /^src\/(app\/\(home\)|app\/page|components\/gl|app\/HomeEntry|components\/home)/.test(h.file) || /HomeEntry/.test(h.file));
    const dd = Boolean(pkg().dependencies['react-device-detect']);
    expect({ forks: forks.length, reactDeviceDetect: dd }, measured(`${forks.length} forks (${cite(forks, 4)}); react-device-detect ${dd ? 'installed' : 'absent'}`, '0 forks, no react-device-detect')).toEqual({ forks: 0, reactDeviceDetect: false });
  });

  test('[MOT] motion durations come from one token module', { tag: '@target', annotation: [...finding('MOT-08: 196 numeric duration literals with 24 distinct values in 58 files; constants/animations.ts imported by nothing'), ...plan('MOT-08')] }, async () => {
    const files = filesMatching(/\bduration\s*:\s*\d*\.?\d+\b/, /\.(tsx?|jsx?|mjs)$/);
    const dirs = [...new Set(files.map((f) => dirname(f)))];
    const ok = dirs.length <= 1 && dirs.every((d) => /motion|token/i.test(d));
    expect(ok, measured(`${files.length} files in ${dirs.length} directories hold numeric duration literals (${files.slice(0, 4).join(', ')})`, 'only the motion token module')).toBe(true);
  });

  test('[MOT] entrance rotations are at most 8 degrees', { tag: '@target', annotation: [...finding('MOT-08: entrances tilt 45 degrees on X and 15 on Y'), ...plan('MOT-08')] }, async () => {
    const hits = grep(/\b(rotateX|rotateY|rotationX|rotationY)\s*:\s*['"]?-?\d+/).filter((h) => {
      const vals = [...h.text.matchAll(/\b(?:rotateX|rotateY|rotationX|rotationY)\s*:\s*['"]?(-?\d+(?:\.\d+)?)/g)].map((m) => Math.abs(Number(m[1])));
      return vals.some((v) => v > 8);
    });
    expect(hits.length, measured(`${hits.length} rotations over 8 degrees (${cite(hits, 4)})`, '0')).toBe(0);
  });

  // Inverted 2026-11-16, overruled by the owner ("just keep the original glass effect"): it was '[VIS] the hero glass
  // preset is fixed: no Math.random in the GL configuration'. The original picks one of six glass looks per page load.
  test('[VIS] the hero glass is the original one of six looks, picked at random on each page load', { tag: '@target', annotation: [...finding('the owner, 2026-11-16: "just keep the original glass effect"'), ...plan('VIS-03')] }, async () => {
    const f = repoPath('src/components/gl/config/visionGLConfig.ts');
    const src = existsSync(f) ? code(readFileSync(f, 'utf8')) : '';
    const block = src.match(/TRANSMISSION_KEYFRAMES\s*=\s*\[([\s\S]*?)\]\s*as\s+const/);
    const looks = block ? (block[1].match(/^\s{2}\{/gm) ?? []).length : 0;
    const random = /Math\.floor\(\s*Math\.random\(\)\s*\*\s*TRANSMISSION_KEYFRAMES\.length\s*\)/.test(src);
    expect({ looks, random }, measured(`${looks} glass looks in TRANSMISSION_KEYFRAMES; picked with Math.random: ${random}`, 'six looks, one picked at random per load')).toEqual({ looks: 6, random: true });
  });

  test('[VIS] colour literals live only in the token files', { tag: '@target', annotation: [...finding('VIS-02: 58 distinct hex colours, four reds near the brand red, no token source'), ...plan('VIS-02')] }, async () => {
    const isToken = (f) => /(^|\/)tokens?\.(css|ts|js|mjs)$|(^|\/)styles\/tokens/.test(f);
    const hits = grep(/#[0-9a-fA-F]{6}\b/, /\.(tsx?|jsx?|css|scss)$/).filter((h) => !isToken(h.file) && !/^\s*(\/\/|\*)/.test(h.text));
    const distinct = new Set(hits.flatMap((h) => (h.text.match(/#[0-9a-fA-F]{6}\b/g) ?? []).map((x) => x.toLowerCase())));
    expect(hits.length, measured(`${hits.length} lines, ${distinct.size} distinct hex colours outside the token files (${cite(hits, 4)})`, '0')).toBe(0);
  });

  test('[VIS] no Tailwind default-palette colour utility is used', { tag: '@target', annotation: [...finding('VIS-02: 352 red-600 utilities and non-default greys (gray-350, gray-750) instead of tokens'), ...plan('VIS-02')] }, async () => {
    const hits = grep(/\b(?:text|bg|border|fill|stroke|from|to|via|ring|outline|decoration|divide|placeholder|accent|caret|shadow)-(?:red|gray|grey|orange|yellow|green|cyan|blue|purple|slate|zinc|neutral|stone)-\d{2,3}\b/, /\.(tsx?|jsx?|css)$/);
    expect(hits.length, measured(`${hits.length} lines use default-palette utilities (${cite(hits, 4)})`, '0')).toBe(0);
  });

  // Retired 2026-11-16 (round i), overruled by the owner's rule on font sizes: the type roles stay as tokens only where
  // their size equals the original's, nothing is converted to a role for its own sake, and "at most six sizes" is overruled.
  // '[VIS] at most 5 arbitrary text sizes outside the type tokens' pushed every size into a role.

  test('[RWD] a written device support matrix names the tier-1 and tier-2 classes', { tag: '@target', annotation: [...finding('RWD-08: no written support matrix; iPad mini, landscape phones, 1366x641 laptops, 21:9 and 200% zoom are untested or shallow'), ...plan('RWD-08')] }, async () => {
    const p = ['docs/support-matrix.md'].find((x) => exists(x));
    const text = p ? read(p) : '';
    const r = { doc: Boolean(p), tier1: /tier[ -]?1/i.test(text), tier2: /tier[ -]?2/i.test(text), ipadMini: /744/.test(text), landscape: /844\s*[x×]\s*390|landscape/i.test(text) };
    expect(r, measured(JSON.stringify(r), 'docs/support-matrix.md with tier 1 (incl. iPad mini 744, landscape phones) and tier 2')).toEqual({ doc: true, tier1: true, tier2: true, ipadMini: true, landscape: true });
  });

  // ---------------- SEO ----------------
  // Not counted for SEO-06 since 2026-11-20: overruled by the lead's reading, 2026-11-20, of the owner, 2026-11-16: "do not add new text that I never present before and do not move text across pages": editing his own strings, the possessive "Immortal Dragon's" included, is editing his text. The lead tells him the three places (src/content/pages.ts, src/app/spectrum/_components/spectrumData.tsx, src/content/profile.ts); on his word "fix" they are fixed and this entry is removed.. Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[SEO] no brand typos in the source ("Immortal Dragon\'s", "--bridging")', { tag: '@target', annotation: [...finding("SEO-06: the /spectrum description misspells the brand, /presence has '--bridging'")] }, async () => {
    const hits = grep(/Immortal Dragon's|--bridging/);
    expect(hits.length, measured(`${hits.length} (${cite(hits, 4)})`, '0')).toBe(0);
  });

  test('[SEO] the sitemap regenerates without a deploy', { tag: '@target', annotation: [...finding('SEO-09: src/app/sitemap.ts exports no revalidate, so it is built once per deploy'), ...plan('SEO-09')] }, async () => {
    const files = ['src/app/sitemap.ts', 'src/app/sitemap.tsx', 'src/app/sitemap.js'].filter((p) => exists(p));
    const src = files.map((f) => read(f)).join('\n');
    const ok = /export\s+const\s+revalidate\s*=\s*\d+/.test(src) || /export\s+const\s+dynamic\s*=\s*['"]force-dynamic['"]/.test(src);
    expect(ok, measured(files.length ? (ok ? 'revalidates' : `${files.join(', ')} exports no revalidate`) : 'no sitemap source', 'export const revalidate = <seconds>')).toBe(true);
  });

  // ---------------- CON ----------------
  test('[CON] fund facts live only in the content layer', { tag: '@target', annotation: [...finding('CON-16: facts are hard-coded and copied by hand across ten files ("keep in sync" comments)'), ...plan('CON-16')] }, async () => {
    const hits = grep(/15\+|15余|US\$40|4000万|3 Biopolis|contact@id\.life/i, /\.(tsx?|jsx?|mjs|md|json)$/).filter((h) => !h.file.startsWith('src/content/') && !/^(\/\/|\/\*|\*|\{\/\*)/.test(h.text)); // comment lines that name an old literal do not count
    const files = [...new Set(hits.map((h) => h.file))];
    expect(files, measured(`${hits.length} lines in ${files.length} files outside src/content (${files.slice(0, 5).join(', ')})`, 'only src/content')).toEqual([]);
  });

  // Not counted for CON-20 since 2026-11-20: overruled by the owner, 2026-11-16: "do not add new text that I never present before and do not move text across pages"; the owner, 2026-11-18 (waves/owner-qa.md, his full answers): "1A" (his Chinese and English alternation and his twelve slogans, restored). Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[CON] the shipped copy errors are gone', { tag: '@target', annotation: [...finding('CON-20: figure CON-copy-strings lists fifteen shipped strings (slogans, snippets, taglines, UI states)')] }, async () => {
    const OLD = ['Setting forth unlimited human healthy lifespan', 'Harnessing collective recognition of the significance', 'Igniting longevity revolution', 'Catalysing longevity revolution', 'Our dedication is a world where', 'endeavoring all our might', 'connect and commitment to global longevity', "Explore Immortal Dragon's variety", 'Allogenic Cell Therapies', 'Small molecules atherosclerosis', 'AI powered concierge doctor', 'startups Special economic zone', 'Unhealthy habits me', 'Fitness Fitness Fitness', 'Peer Reviews', 'CONTACT@ID.LIFE', 'Sorry no WebGL supported'];
    const files = srcFiles(/\.(tsx?|jsx?|md|json)$/);
    const left = OLD.filter((s) => files.some((f) => readFileSync(f, 'utf8').includes(s)));
    expect(left, measured(`${left.length}/${OLD.length} old strings still in src (${left.slice(0, 4).join(' | ')})`, 'none')).toEqual([]);
  });

  // Not counted for CON-20 since 2026-11-20: overruled by the owner, 2026-11-16: "do not add new text that I never present before and do not move text across pages"; the possessive: the lead's reading, 2026-11-20, of the owner, 2026-11-16: "do not add new text that I never present before and do not move text across pages": editing his own strings, the possessive "Immortal Dragon's" included, is editing his text. The lead tells him the three places (src/content/pages.ts, src/app/spectrum/_components/spectrumData.tsx, src/content/profile.ts); on his word "fix" they are fixed and this entry is removed.. Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[CON] banned name variants do not appear (Health Longevity and Medicine, LongBio, Immortal Dragon\'s)', { tag: '@target', annotation: [...finding('CON-20: names drift between variants; a banned-variants check belongs in CI')] }, async () => {
    const hits = grep(/Health Longevity and Medicine|\bLongBio\b|Immortal Dragon's/, /\.(tsx?|jsx?|md|json)$/);
    expect(hits.length, measured(`${hits.length} (${cite(hits, 4)})`, '0')).toBe(0);
  });

  // Not counted for CON-20 since 2026-11-20: overruled by the owner, 2026-11-16: "do not add new text that I never present before and do not move text across pages". Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[CON] one subscribe promise per locale', { tag: '@target', annotation: [...finding('CON-20: two subscribe promises (latest insights & research vs priority access to pioneer research)')] }, async () => {
    const PROMISES = [/receive the latest insights/i, /priority access to pioneer research/i];
    const files = srcFiles(/\.(tsx?|jsx?|json)$/);
    const used = PROMISES.filter((re) => files.some((f) => re.test(readFileSync(f, 'utf8')))).length;
    expect(used, measured(`${used} distinct English subscribe promises in src`, 'at most 1')).toBeLessThanOrEqual(1);
  });

  // Rewritten 2026-11-20 (the content lane, through the lead): the records are read as the site enumerates them
  // (src/content/validate.ts CONTENT_ENTRIES, walked with src/content/origin.ts eachRecord; lib/content-records.mjs),
  // not by grepping files for approvedBy (that counted files, five of which hold no record). Approval is by origin (the
  // lead's ruling, 2026-11-20: his own unchanged words are approved by origin): a record is approved only while its
  // fingerprint matches src/content/origin-proof.json (his site word for word, or exactly what a named, dated ruling of
  // his set). A record awaiting one of his rulings is named, not a failure.
  test('[CON] every content record is approved by proof: none approved by hand, each approved fingerprint matches the origin proof; a record awaiting his ruling is named', { tag: '@target', annotation: [...finding('CON-10: no drafting or approval mechanism; unapproved copy could ship'), ...plan('CON-10')] }, async () => {
    const r = await contentRecords(repoPath('.'));
    if (r.missing) { expect(false, measured(`no origin proof in the source (${r.missing.join(', ')} missing)`, 'every record approved by proof, or named as awaiting his ruling')).toBe(true); return; }
    const byHand = r.records.filter((x) => x.status === 'approved' && x.fingerprint !== x.proof).map((x) => `${x.key} (${x.proof ? 'fingerprint differs from the proof' : 'no proof'})`);
    const waiting = r.records.filter((x) => x.status !== 'approved' && x.pendingRuling).map((x) => `${x.key}: ${x.pendingRuling}`);
    const unproven = r.records.filter((x) => x.status !== 'approved' && !x.pendingRuling).map((x) => x.key);
    const proved = r.records.filter((x) => x.status === 'approved' && x.fingerprint === x.proof);
    expect({ byHand, unproven }, measured(`${r.records.length} records: ${proved.length} approved by proof (${proved.filter((x) => x.ruling).length} of them by a dated ruling of his), ${byHand.length} approved without a matching proof${byHand.length ? ` (${byHand.slice(0, 3).join('; ')})` : ''}, ${unproven.length} neither approved nor awaiting a ruling${unproven.length ? ` (${unproven.slice(0, 3).join(', ')})` : ''}; awaiting his ruling: ${waiting.join('; ') || 'none'} (proof of ${r.provedAt})`, 'no record approved by hand; every approved record\'s fingerprint matches the proof; only records awaiting his ruling are not approved')).toEqual({ byHand: [], unproven: [] });
  });

  test('[CON] a content inventory lists every copy deliverable with its item key', { tag: '@target', annotation: [...finding('CON-10: copy deliverables of the plan are untracked; owner approval is the bottleneck'), ...plan('CON-10')] }, async () => {
    const p = ['docs/content-inventory.md'].find((x) => exists(x));
    const keys = p ? new Set(read(p).match(/\b(CON|SEO|ENG)-\d{2}\b/g) ?? []) : new Set();
    expect(keys.size, measured(p ? `${keys.size} item keys in ${p}` : 'no docs/content-inventory.md', '>= 10 item keys (CON, SEO, ENG) with source and status')).toBeGreaterThanOrEqual(10);
  });

  test('[CON] only the review page and src/content/drafts import drafts', { tag: '@target', annotation: [...finding('CON-10: drafts must never reach a page a visitor can open; only the preview-only review page may show them'), ...plan('CON-10')] }, async () => {
    const draftsDir = repoPath('src/content/drafts');
    if (!existsSync(draftsDir)) { expect(false, measured('no src/content/drafts (no drafting mechanism)', 'drafts under src/content/drafts, imported only by the review page')).toBe(true); return; }
    // Real import specifiers only (comments that name the folder do not count), resolved against the file.
    const intoDrafts = (from, spec) => {
      if (spec.startsWith('@/')) return /^@\/content\/drafts(\/|$)/.test(spec);
      if (!spec.startsWith('.')) return false;
      return relative(SITE_REPO, join(dirname(from), spec)).startsWith('src/content/drafts');
    };
    const isReview = (f) => /^src\/app\/[^/]*review[^/]*\//.test(f);
    const bad = [];
    for (const f of srcFiles(/\.(tsx?|jsx?|mjs)$/)) {
      const r = rel(f);
      if (r.startsWith('src/content/drafts/') || isReview(r)) continue;
      const src = code(readFileSync(f, 'utf8'));
      for (const m of src.matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
        if (intoDrafts(f, m[1] ?? m[2] ?? m[3])) bad.push(r);
      }
    }
    expect([...new Set(bad)], measured(`${new Set(bad).size} files outside src/content/drafts and the review page import drafts (${[...new Set(bad)].slice(0, 4).join(', ')})`, 'none')).toEqual([]);
  });

  // Not counted for CON-20 since 2026-11-20: overruled by the owner, 2026-11-16: "do not add new text that I never present before and do not move text across pages"; the possessive: the lead's reading, 2026-11-20, of the owner, 2026-11-16: "do not add new text that I never present before and do not move text across pages": editing his own strings, the possessive "Immortal Dragon's" included, is editing his text. The lead tells him the three places (src/content/pages.ts, src/app/spectrum/_components/spectrumData.tsx, src/content/profile.ts); on his word "fix" they are fixed and this entry is removed.. Recorded in doc/plan/master-plan.json (scripts/plan-overruled-2026-11-20d.mjs).
  test('[CON] no banned copy variant from the site style guide appears in shipped source', { tag: '@target', annotation: [...finding('CON-20: docs/content-style.md bans variants; its check (test/copy-style.test.mjs BANNED) is the machine-readable list')] }, async () => {
    // The list is the site's own (docs/content-style.md points to test/copy-style.test.mjs); nothing is invented here.
    // Drafts may quote the strings they replace, so src/content/drafts is not scanned, as in the site's own check.
    const guide = exists('docs/content-style.md');
    const listFile = ['test/copy-style.test.mjs', 'test/copy-style.test.ts'].find((p) => exists(p));
    const block = listFile ? (read(listFile).match(/const BANNED\s*=\s*\{([\s\S]*?)\n\};/)?.[1] ?? '') : '';
    const banned = [...block.matchAll(/^\s*(['"])(.+?)\1\s*:\s*\/(.+)\/([a-z]*),?\s*$/gm)].map((m) => ({ name: m[2], re: new RegExp(m[3], m[4]) }));
    const files = srcFiles(/\.(tsx?|mjs|md|json)$/).filter((f) => !rel(f).startsWith('src/content/drafts/'));
    const hits = banned.flatMap((b) => files.filter((f) => b.re.test(readFileSync(f, 'utf8'))).map((f) => `${b.name}: ${rel(f)}`));
    expect({ guide, list: banned.length > 0, hits }, measured(banned.length ? `${banned.length} banned variants, ${hits.length} hits (${hits.slice(0, 3).join('; ')})` : `style guide ${guide ? 'present' : 'absent'}, no machine-readable banned list`, 'docs/content-style.md with a banned list, and no hit')).toEqual({ guide: true, list: true, hits: [] });
  });
});
