// Static checks against the site source (SITE_REPO, read-only). No network.
import { test, expect } from '@playwright/test';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { cite, exists, gitFiles, grep, RATCHETS, read, repoPath, srcFiles } from '../../lib/source.mjs';
import { SITE_REPO, TESTS_DIR } from '../../lib/site.mjs';

test.beforeAll(() => {
  if (!existsSync(join(SITE_REPO, 'package.json'))) throw new Error(`SITE_REPO=${SITE_REPO} has no package.json: point SITE_REPO at a checkout of id-life/landingsite`);
});

const pkg = () => JSON.parse(read('package.json'));

test.describe('source hygiene', () => {
  test('[ENG] no file: tarball dependencies in package.json', { tag: '@target', annotation: finding('analysis quality-hygiene-a11y#9', 'landingsite/package.json: gsap, @gsap/react = file:./packages/*.tgz') }, async () => {
    const p = pkg();
    const bad = Object.entries({ ...p.dependencies, ...p.devDependencies }).filter(([, v]) => String(v).startsWith('file:')).map(([k, v]) => `${k}=${v}`);
    expect(bad, measured(`${bad.length} file: deps (${bad.join(', ')})`, '0')).toEqual([]);
  });

  test('[ENG] next is version 15 or newer', { tag: '@target', annotation: finding('analysis quality-hygiene-a11y#7: Next 14.2.35 past security support') }, async () => {
    const v = pkg().dependencies.next;
    const major = Number(String(v).replace(/^[^\d]*/, '').split('.')[0]);
    expect(major, measured(`next ${v}`, '>= 15')).toBeGreaterThanOrEqual(15);
  });

  test('[ENG] no .env file is committed', { tag: '@target', annotation: finding('landingsite git ls-files: .env is tracked') }, async () => {
    const envs = gitFiles().filter((f) => /(^|\/)\.env(\.|$)/.test(f) && !/\.example$|\.sample$/.test(f));
    expect(envs, measured(`${envs.length} tracked (${envs.join(', ')})`, '0')).toEqual([]);
  });

  test('[RWD] layout.tsx does not disable zoom (userScalable / maximumScale)', { tag: '@target', annotation: finding('landingsite/src/app/layout.tsx viewport: maximumScale 1, userScalable false', 'analysis routing-nav-state#7') }, async () => {
    const src = read('src/app/layout.tsx');
    const hits = src.split('\n').map((t, i) => ({ t, i: i + 1 })).filter(({ t }) => /userScalable:\s*false|maximumScale:\s*1\b/.test(t));
    expect(hits.length, measured(`${hits.length} lines (src/app/layout.tsx:${hits.map((h) => h.i).join(',')})`, '0')).toBe(0);
  });

  test('[PERF] the home experience is not gated behind ssr:false', { tag: '@target', annotation: finding('analysis perf-bundle#1', 'landingsite/src/app/(home)/_components/HomeEntry.tsx:9-10') }, async () => {
    const file = 'src/app/(home)/_components/HomeEntry.tsx';
    const hits = exists(file) ? read(file).split('\n').filter((t) => /ssr:\s*false/.test(t)) : [];
    expect(hits.length, measured(`${hits.length} ssr:false in ${file}`, '0')).toBe(0);
  });

  test('[MOT] prefers-reduced-motion is handled in the animation layer', { tag: '@target', annotation: finding('analysis gsap-scroll#6: reduced motion honoured in exactly one component') }, async () => {
    const hits = grep(/prefers-reduced-motion|useReducedMotion|reducedMotion|matchMedia\([^)]*reduce/);
    const files = [...new Set(hits.map((h) => h.file))];
    const inAnimLayer = files.filter((f) => /hooks\/anim|components\/gl|ScrollSmoother|scroll/i.test(f));
    expect(inAnimLayer.length, measured(`${files.length} file(s) mention reduced motion (${files.join(', ') || 'none'}); ${inAnimLayer.length} in the scroll/GL layer`, '>= 1 in src/hooks/anim or src/components/gl')).toBeGreaterThanOrEqual(1);
  });

  test('[ENG] no console.log in src', { tag: '@target', annotation: finding('analysis gsap-scroll#4: console.log per wheel event') }, async () => {
    const hits = RATCHETS.consoleLog();
    expect(hits.length, measured(`${hits.length} (${cite(hits)})`, '0')).toBe(0);
  });

  test('[PERF] no font files other than WOFF2 are committed', { tag: '@target', annotation: finding('analysis assets-images-fonts#6: five faces ship as TTF/OTF') }, async () => {
    const fonts = gitFiles().filter((f) => /\.(ttf|otf|woff|eot)$/i.test(f));
    expect(fonts.length, measured(`${fonts.length} non-WOFF2 font files (${fonts.slice(0, 3).join(', ')})`, '0')).toBe(0);
  });

  // Retired 2026-11-18 (round q), overruled by the owner, answer 5d: "5d open new tab". Held by specs/browser/owner-5d-new-tab.lp.spec.mjs.

  test('[NAV] no window.open to an internal URL', { tag: '@target', annotation: finding('content-ia#5, quality-hygiene-a11y#5, routing-nav-state#6: internal pages open in new tabs through window.open') }, async () => {
    // A literal internal path ('/...' or a template starting with /) or an absolute id.life URL.
    const hits = grep(/window\.open\(\s*(['"`]\/|`\$\{[^}]*\}\/|['"`]https?:\/\/(www\.)?id\.life)/).filter((h) => !h.file.includes('/_about/'));
    expect(hits.length, measured(`${hits.length} (${cite(hits, 4)})`, '0')).toBe(0);
  });

  test('[ENG] a test script and a CI workflow exist', { tag: '@target', annotation: finding('analysis quality-hygiene-a11y#8: zero tests, no CI') }, async () => {
    const hasTest = Boolean(pkg().scripts?.test);
    const hasCi = exists('.github/workflows') && gitFiles().some((f) => f.startsWith('.github/workflows/'));
    expect({ hasTest, hasCi }, measured(`test script: ${hasTest}, CI workflow: ${hasCi}`, 'both true')).toEqual({ hasTest: true, hasCi: true });
  });

  test('[DATA] Sentry session replay is not initialised eagerly for every visitor', { tag: '@target', annotation: finding('analysis analytics-code#2, perf-bundle#7', 'landingsite/src/instrumentation-client.ts:6 integrations: [Sentry.replayIntegration(), ...]') }, async () => {
    const file = 'src/instrumentation-client.ts';
    const lines = exists(file) ? read(file).split('\n').map((t, i) => ({ t, i: i + 1 })).filter(({ t }) => /integrations:.*replayIntegration\(/.test(t)) : [];
    expect(lines.length, measured(`${lines.length} eager replayIntegration() (${lines.map((l) => `${file}:${l.i}`).join(', ')})`, '0 (lazy-load after consent)')).toBe(0);
  });

  test('[VIS] the Chinese typeface declares a system CJK fallback stack', { tag: '@target', annotation: finding('analysis assets-images-fonts#4: Source Han subsets hold 54 and 112 characters and there is no CJK fallback stack', 'landingsite/src/styles/fonts.ts:35-47') }, async () => {
    const src = read('src/styles/fonts.ts');
    const block = src.slice(src.indexOf('const sourceHanSansCN'), src.indexOf('});', src.indexOf('const sourceHanSansCN')) + 3);
    const hasFallback = /fallback:\s*\[[^\]]*(PingFang|Hiragino|Noto Sans (SC|CJK)|Microsoft YaHei|Source Han Sans SC)/i.test(block);
    expect(hasFallback, measured(hasFallback ? 'fallback declared' : 'localFont without a CJK fallback list', 'fallback: [PingFang SC, Noto Sans SC, Microsoft YaHei, ...]')).toBe(true);
  });

  test('[ENG] no commercial font or members-only GSAP tarball committed', { tag: '@target', annotation: finding('analysis quality-hygiene-a11y#9') }, async () => {
    const bad = gitFiles().filter((f) => /packages\/.*gsap.*\.tgz$/i.test(f) || /TTLakes|Migrena|Xirod/i.test(f));
    expect(bad.length, measured(`${bad.length} files (${bad.slice(0, 4).join(', ')})`, '0')).toBe(0);
  });

  // Ported from static-assets-lens/unused-public.mjs. Conservative: a file counts as referenced when its
  // exact /public path, its basename OR its stem appears anywhere in src/ or the root config (paths
  // built at runtime from a stem are therefore not flagged).
  test('[ENG] every public/ file is referenced, and none is zero bytes', { tag: '@target', annotation: finding('assets-images-fonts#21: 64 unreferenced public files', 'perf-bundle#24, quality-hygiene-a11y#14') }, async () => {
    const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
    const pub = walk(repoPath('public'));
    const corpus = [...srcFiles(/\.(tsx?|jsx?|mjs|css|md|mdx|json|glsl|vert|frag|txt)$/), ...['next.config.mjs', 'vercel.json', 'tailwind.config.ts'].map((f) => repoPath(f)).filter((f) => existsSync(f))].map((f) => readFileSync(f, 'utf8')).join('\n');
    const unref = []; const empty = [];
    for (const f of pub) {
      const rel = `/${relative(repoPath('public'), f)}`;
      const base = rel.split('/').pop(); const stem = base.replace(/\.[^.]+$/, '');
      if (statSync(f).size === 0) empty.push(rel);
      if (!corpus.includes(rel) && !corpus.includes(base) && !(stem.length > 3 && corpus.includes(stem))) unref.push(rel);
    }
    expect({ unref: unref.length, empty: empty.length }, measured(`${unref.length}/${pub.length} public files referenced nowhere (${unref.slice(0, 3).join(', ')}); ${empty.length} zero-byte (${empty.slice(0, 3).join(', ')})`, '0 and 0')).toEqual({ unref: 0, empty: 0 });
  });

  // rehype-raw and JSON-LD escaping: specs/static/wave0.spec.mjs (ENG-06).

  // Split in two on 2026-11-15 (ENG-16): the cache handler can go now; strict mode waits for the section controller
  // (it double-mounts the pinned sections until then).
  test('[ENG] next.config has no custom cacheHandler', { tag: '@target', annotation: [...finding('perf-bundle#21: custom cacheHandler re-exports a private Next import'), ...plan('ENG-16')] }, async () => {
    const cfg = read('next.config.mjs');
    const set = /cacheHandler\s*:/.test(cfg);
    expect(set, measured(set ? 'cacheHandler set in next.config.mjs' : 'no cacheHandler', 'no cacheHandler')).toBe(false);
  });

  test('[ENG] reactStrictMode is on', { tag: '@target', annotation: [...finding('perf-bundle#25: strict mode off'), ...plan('ENG-16')] }, async () => {
    const cfg = read('next.config.mjs');
    const strict = /reactStrictMode:\s*true/.test(cfg);
    expect(strict, measured(`reactStrictMode true: ${strict}`, 'reactStrictMode: true')).toBe(true);
  });

  test('[VIS] single-weight display faces do not declare a weight range', { tag: '@target', annotation: finding('assets-images-fonts#20: three static single-weight fonts declared 100-900') }, async () => {
    const src = read('src/styles/fonts.ts');
    const blocks = [...src.matchAll(/const (\w+) = localFont\(\{([\s\S]*?)\n\}\);/g)].map((m) => ({ name: m[1], body: m[2] }));
    // A variable font's file names usually say so; a single file with a range is a static face mislabelled.
    const bad = blocks.filter((b) => /weight:\s*['"]\d+ \d+['"]/.test(b.body) && !/variable|VF|\[wght\]/i.test(b.body.replace(/variable:\s*'[^']*'/, '')) && (b.body.match(/path:/g) ?? []).length <= 1);
    expect(blocks.length, 'localFont declarations found').toBeGreaterThan(0);
    expect(bad.length, measured(`${bad.length} static faces with a weight range (${bad.map((b) => b.name).join(', ')})`, '0')).toBe(0);
  });

  test('[PERF] no SVG wraps a base64 raster image', { tag: '@target', annotation: finding('assets-images-fonts#22: country flags are SVG wrappers around base64 PNGs') }, async () => {
    const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(join(d, e.name))) : [join(d, e.name)]));
    const svgs = [...walk(repoPath('public')), ...walk(repoPath('src'))].filter((f) => f.endsWith('.svg'));
    const bad = svgs.filter((f) => /data:image\/(png|jpe?g|webp)/.test(readFileSync(f, 'utf8'))).map((f) => relative(SITE_REPO, f));
    expect(bad.length, measured(`${bad.length}/${svgs.length} SVGs embed a base64 raster (${bad.slice(0, 3).join(', ')})`, '0')).toBe(0);
  });
});

// Ratchets: guards that fail if a count grows beyond the value recorded at baseline.
const ratchetFile = join(TESTS_DIR, 'baseline', 'ratchets.json');
const ratchets = existsSync(ratchetFile) ? JSON.parse(readFileSync(ratchetFile, 'utf8')) : {};
test.describe('source ratchets', () => {
  for (const [key, label, ref] of [
    ['rawImg', 'raw <img> tags', 'analysis perf-bundle#4: raw img tags site-wide'],
    ['clickOnNonInteractive', 'onClick on non-interactive elements', 'analysis quality-hygiene-a11y#4: 108 click handlers on non-interactive elements'],
    ['eslintDisable', 'eslint-disable comments', 'audit brief: eslint-disable ratchet'],
  ]) {
    test(`[ENG] ${label} do not grow beyond baseline`, { tag: '@guard', annotation: finding(ref, 'baseline/ratchets.json') }, async () => {
      expect(ratchets[key], `baseline/ratchets.json has no "${key}": run npm run baseline:ratchets`).toBeDefined();
      const n = RATCHETS[key]().length;
      test.info().annotations.push({ type: 'measured', description: `measured: ${n}, bar: <= ${ratchets[key].count}` });
      expect(n).toBeLessThanOrEqual(ratchets[key].count);
    });
  }
});
