// Playwright config for the id.life suite. See README.md for projects, tags and safety rules.
import { defineConfig, devices } from '@playwright/test';
import { CI_PROFILE, DEVICES, TIER1 } from './lib/site.mjs';
import { productionAllowed, RESOLVER_RULES, siteRefusal } from './lib/production.mjs';

// Fail closed on the address (lib/production.mjs): no AUDIT_SITE, or the owner's live site without his yes, and
// nothing starts, not even a listing. The listing-only scripts (lint, coverage) name an unreachable placeholder.
const refusal = siteRefusal();
if (refusal) throw new Error(`playwright.config.mjs: refusing to start. ${refusal}`);

// The audit Mac renders WebGL on its GPU through ANGLE's Metal backend, in branded Chrome. A CI runner has no GPU, and
// Chromium no longer falls back to software WebGL by itself: there the bundled Chromium is told to use SwiftShader
// (setup/gpu.setup.mjs then proves a context exists, so no experience test silently runs the no-WebGL path).
const GPU_ARGS = CI_PROFILE ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'];
const chrome = {
  browserName: 'chromium',
  ...(CI_PROFILE ? {} : { channel: 'chrome' }),
  // Autoplay as a first-time visitor gets it in desktop Chrome: sound needs user activation of the page.
  // Verified by scripts/probes/autoplay-policy.mjs: with this value a fresh AudioContext is 'suspended'
  // and play() is refused until a gesture ('user-gesture-required' would leave AudioContext running).
  // The production guard's resolver layer (lib/production.mjs): Chrome cannot resolve id.life or www.id.life at all, so
  // a redirect's follow-up request, which Playwright's routes never see (measured 2026-11-18: neither a fulfilled 302
  // nor a server's 308), cannot reach the live site either.
  launchOptions: { args: [...GPU_ARGS, '--autoplay-policy=document-user-activation-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', ...(productionAllowed() ? [] : [RESOLVER_RULES])] },
};
const device = (d) => ({
  viewport: { width: d.width, height: d.height },
  deviceScaleFactor: d.dpr,
  isMobile: d.mobile,
  hasTouch: d.touch,
  ...(d.ua ? { userAgent: d.ua } : {}),
});
const common = {
  serviceWorkers: 'block', // so the safety route sees every request
  locale: 'en-US',
  timezoneId: 'Asia/Singapore',
  actionTimeout: 15_000,
  navigationTimeout: 60_000,
  // On CI the targets are red by design (about 180 of them), and a trace of a WebGL page is megabytes: traces there
  // would fill a private repository's artifact storage on the first run. The failure screenshot and the measured
  // message stay; rerun a broken guard locally for its trace.
  trace: CI_PROFILE ? 'off' : 'retain-on-failure',
  screenshot: 'only-on-failure',
};

export default defineConfig({
  testDir: '.',
  outputDir: 'test-results',
  // Visual baselines (content pages only), one folder per device project. Regenerate with
  // npx playwright test -g "matches its snapshot" --update-snapshots after a reviewed design change.
  snapshotPathTemplate: '{testDir}/snapshots/{projectName}/{arg}{ext}',
  timeout: 150_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  // CI: one worker per runner, as Playwright recommends. SwiftShader draws every WebGL frame on the CPU (a private
  // repository's runner has two), and of the 9 guards that timed out in a 2-worker CI-profile run, 7 passed alone
  // (STATUS, round e). The site's workflow shards the device classes instead. On the audit Mac every browser shares one
  // GPU: eight at once made it drop the WebGL contexts of the original's phone deck, in several browsers together, and
  // four did not (STATUS, 2026-11-17). Two workers keep a run under that: do not raise it, and keep to two runs at once.
  workers: Math.min(2, Number(process.env.IDLIFE_WORKERS || (CI_PROFILE ? 1 : 2))),
  retries: 0,
  forbidOnly: true,
  globalSetup: './lib/global-setup.mjs',
  globalTeardown: './lib/global-teardown.mjs',
  reporter: [
    ['list'],
    ['json', { outputFile: 'reports/results.json' }],
    ['html', { outputFolder: 'reports/html', open: 'never' }],
    // Blob output lets several runs (a full run plus a targeted rerun) be merged into one HTML report:
    // npx playwright merge-reports --reporter html reports/blob-a reports/blob-b
    ['blob', { outputDir: 'reports/blob', fileName: `report-${process.env.IDLIFE_BLOB_NAME ?? 'run'}.zip` }],
  ],
  use: common,
  projects: [
    { name: 'gpu-setup', testMatch: /setup\/gpu\.setup\.mjs/, use: { ...chrome, ...device(DEVICES.laptop) } },
    { name: 'http', testMatch: /specs\/http\/.*\.spec\.mjs/ },
    { name: 'static', testMatch: /specs\/static\/.*\.spec\.mjs/ },
    // File suffix picks the device projects: .laptop .phone .tablet (both tablets), .all (all four), .desk (laptop and
    // the tablet on its side: the desktop deck), .touch (phone and both tablets), .lp (laptop+phone). The tablet is two
    // projects since the owner's rule of 2026-11-18: upright it gets the phone deck, on its side the laptop deck
    // (lib/site.mjs DECK_OF); a test picks its decks with deckOf(info), never by the project's width.
    { name: 'laptop', testMatch: /specs\/browser\/.*\.(laptop|all|desk|lp)\.spec\.mjs/, dependencies: ['gpu-setup'], use: { ...chrome, ...device(DEVICES.laptop) } },
    { name: 'phone', testMatch: /specs\/browser\/.*\.(phone|all|touch|lp)\.spec\.mjs/, dependencies: ['gpu-setup'], use: { ...chrome, ...device(DEVICES.phone) } },
    { name: 'tablet-upright', testMatch: /specs\/browser\/.*\.(tablet|all|touch)\.spec\.mjs/, dependencies: ['gpu-setup'], use: { ...chrome, ...device(DEVICES['tablet-upright']) } },
    { name: 'tablet-side', testMatch: /specs\/browser\/.*\.(tablet|all|desk|touch)\.spec\.mjs/, dependencies: ['gpu-setup'], use: { ...chrome, ...device(DEVICES['tablet-side']) } },
    // RWD-08 tier-1 classes (lib/site.mjs TIER1): the layout-assertion spec only.
    ...TIER1.map((d) => ({ name: d.name, testMatch: /specs\/browser\/.*\.tier1\.spec\.mjs/, dependencies: ['gpu-setup'], use: { ...chrome, ...device(d) } })),
    { name: 'webkit-iphone', testMatch: /specs\/browser\/.*\.webkit\.spec\.mjs/, grep: /@webkit/, use: { ...devices['iPhone 15'] } },
    { name: 'webkit-ipad', testMatch: /specs\/browser\/.*\.webkit\.spec\.mjs/, grep: /@webkit/, use: { ...devices['iPad Pro 11'] } },
    // Opt-in only (never in the default run): npx playwright test --project=lighthouse
    { name: 'lighthouse', testMatch: /specs\/opt-in\/.*\.spec\.mjs/, use: { ...chrome } },
    // Opt-in only: IDLIFE_DISCOVERY=1 npx playwright test --project='discovery-*'
    { name: 'discovery-laptop', testMatch: /scripts\/discovery\/.*\.spec\.mjs/, use: { ...chrome, ...device(DEVICES.laptop) } },
    { name: 'discovery-phone', testMatch: /scripts\/discovery\/.*\.spec\.mjs/, use: { ...chrome, ...device(DEVICES.phone) } },
  ].filter((p) => (p.name !== 'lighthouse' || process.env.IDLIFE_LIGHTHOUSE === '1') && (!p.name.startsWith('discovery') || process.env.IDLIFE_DISCOVERY === '1')),
});
