// Targets, device profiles and routes. Copied (not imported) from ../lib/devices.mjs so the suite
// stays self-contained when it is moved or run against a preview; keep the two in step by hand.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// No default address (lib/production.mjs): playwright.config.mjs and every script that starts the suite refuse to start
// without AUDIT_SITE, and refuse the owner's live site without his yes. Empty here only for the scripts that never
// start a browser (lint, export, plan bookkeeping).
export const SITE = (process.env.AUDIT_SITE ?? '').trim().replace(/\/$/, '');
export const SITE_HOST = (() => { try { return new URL(SITE).host; } catch { return ''; } })();
/** His site as a local build (the reference server), for rows that read it in the same run as the build so both share
 *  the machine's load and the day's content feed. Never the live site: a row refuses an address that is not loopback. */
export const ORIGINAL = (process.env.IDLIFE_ORIGINAL_SITE ?? 'http://127.0.0.1:4540').trim().replace(/\/$/, '');
export const ORIGINAL_IS_LOCAL = (() => { try { return ['127.0.0.1', 'localhost'].includes(new URL(ORIGINAL).hostname); } catch { return false; } })();
export const TESTS_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
// The site source the static checks read. Exported into the site repository as e2e/ (scripts/export-to-site.mjs),
// the suite reads the checkout it lives in. Otherwise the default is the `landingsite` checkout beside the repository
// that holds this suite (found through git, so a linked worktree resolves to its main checkout's neighbour); SITE_REPO
// overrides either. No machine path is written here: this file is exported.
const isSite = (dir) => { try { return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).name === 'id-landingsite'; } catch { return false; } };
const besideThisRepo = () => {
  try {
    const common = execFileSync('git', ['-C', TESTS_DIR, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return join(dirname(dirname(common)), 'landingsite');
  } catch { return join(TESTS_DIR, '..', '..', '..', 'landingsite'); }
};
export const SITE_REPO = process.env.SITE_REPO ?? (isSite(dirname(TESTS_DIR)) ? dirname(TESTS_DIR) : besideThisRepo());
// Profiles. Default: the audit Mac (branded Chrome, hardware WebGL on Metal, recorded pixel snapshots). CI
// (IDLIFE_PROFILE=ci): a GitHub-hosted Linux runner with no GPU. Chromium renders WebGL through SwiftShader, the
// setup project only proves a WebGL context exists, macOS pixel snapshots skip (Linux fonts and rasterising differ),
// and tests tagged @timing skip unless IDLIFE_TIMING=1 (the advisory job) until their flake rate there is known.
export const CI_PROFILE = process.env.IDLIFE_PROFILE === 'ci';
export const TIMING_ENABLED = process.env.IDLIFE_TIMING === '1';
export const TIMING_SKIP = 'CI profile: a timing bar on a runner without a GPU is advisory until its flake rate is known; the advisory job runs it with IDLIFE_TIMING=1';
// Tests tagged @gpu need hardware WebGL to be judged at all. On SwiftShader the experience draws at 0.5 to 4 frames
// per second (60 on the audit Mac), and a nav click from Presence on waited 74 to 119 s for a hittable target
// (STATUS, round e). Not a timing bar, so not @timing: the outcome itself cannot be reached on a runner without a GPU.
export const GPU_SKIP = 'CI profile: needs hardware WebGL; on SwiftShader the experience draws at 0.5 to 4 fps and a nav click from Presence on waits 74 to 119 s. Judged on the audit Mac';
export const SNAPSHOT_SKIP = 'CI profile: pixel snapshots are recorded on macOS Chrome and Linux renders fonts differently; they are judged on the audit Mac, never re-based or loosened here';
export const CACHE_DIR = join(TESTS_DIR, '.cache');
// True when the suite runs against production. Some checks (apex redirect, CDN hosts) only make sense there.
// Reachable only with AUDIT_ALLOW_PRODUCTION=owner-said-yes (lib/production.mjs).
export const IS_PROD = SITE === 'https://www.id.life';
// An "analytics build": GA4, Sentry and the consent layer compiled in. Production is one. A local or preview build
// is one only when built that way (scripts/analytics-build.sh: DEPLOY_ENV=preview NEXT_PUBLIC_ANALYTICS_ENABLED=1)
// AND the run says so with IDLIFE_ANALYTICS_BUILD=1 (plan item DATA-09). Analytics and error-reporting tests run
// only there; anywhere else they would pass or fail for no site reason, so they skip with ANALYTICS_SKIP.
export const ANALYTICS_BUILD = IS_PROD || process.env.IDLIFE_ANALYTICS_BUILD === '1';
export const ANALYTICS_SKIP = 'analytics and error reporting are compiled out of this build; run against an analytics build (scripts/analytics-build.sh) with IDLIFE_ANALYTICS_BUILD=1';
// Files only Vercel's edge serves (Web Analytics / Speed Insights scripts): a self-hosted `next start`
// build answers them 404, which is the environment, not the site. Ignored off production only.
export const envOnly = (url) => !IS_PROD && /\/_vercel\//.test(url);

export const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
// iPadOS Safari requests the desktop site by default: a Macintosh UA plus touch points.
export const IPAD_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
export const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';

// The owner's rule of 2026-11-18 (question 23, "NO MORE VERSIONS ... just mobile and desktop"): a tablet held upright
// gets the phone deck, a tablet on its side the laptop deck. So the tablet is two projects, one per orientation, each
// held to the expectations of the deck it gets (lib/site.mjs DECK_OF, REFERENCE_DEVICE).
export const DEVICES = {
  phone: { name: 'phone', width: 390, height: 844, dpr: 3, mobile: true, touch: true, ua: IPHONE_UA },
  'tablet-upright': { name: 'tablet-upright', width: 820, height: 1180, dpr: 2, mobile: true, touch: true, ua: IPAD_UA },
  'tablet-side': { name: 'tablet-side', width: 1180, height: 820, dpr: 2, mobile: true, touch: true, ua: IPAD_UA },
  laptop: { name: 'laptop', width: 1440, height: 900, dpr: 1, mobile: false, touch: false, ua: null },
};
/** The deck each device project is held to. */
export const DECK_OF = { phone: 'phone', 'tablet-upright': 'phone', laptop: 'desktop', 'tablet-side': 'desktop' };
/** The deck a test's project is held to ('phone' or 'desktop'; null for the projects that are not a device). */
export const deckOf = (info) => DECK_OF[info.project.name] ?? null;
/**
 * Whose references (the original's text, cuts, header) a project is read against: an upright tablet the phone's, a
 * tablet on its side the laptop's. The decks scale with the window, so what is shown and what is cut is the same; the
 * sizes are scaled, which the font guards handle (wave1-font.all).
 */
export const REFERENCE_DEVICE = { phone: 'phone', 'tablet-upright': 'phone', laptop: 'laptop', 'tablet-side': 'laptop' };
export const referenceDevice = (info) => REFERENCE_DEVICE[info.project.name] ?? info.project.name;
/**
 * The deck the owner's rule of 2026-11-18 gives a window of width w and height h, as the lead's brief "two versions
 * only" writes it: the phone deck when the window is at most 768 px wide, under 480 px tall, or taller than wide and at
 * most 1024 px wide; the desktop deck otherwise. The requirement, for the guards that hold a window to it; which deck
 * a page actually drew is read from the page (lib/experience.mjs tree()).
 */
export const ruleDeck = (w, h) => (w <= 768 || h < 480 || (h > w && w <= 1024) ? 'phone' : 'desktop');

// RWD-08: the tier-1 classes of the site's docs/support-matrix.md that the device projects above do not cover
// (those cover 390x844, 820x1180, 1180x820 and 1440x900). Each is a Playwright project that runs only the layout-assertion spec
// (specs/browser/*.tier1.spec.mjs), never the whole suite.
export const TIER1 = [
  { name: 'tier1-ipad-mini', width: 744, height: 1133, dpr: 2, mobile: true, touch: true, ua: IPAD_UA },
  { name: 'tier1-ipad-air-landscape', width: 1180, height: 820, dpr: 2, mobile: true, touch: true, ua: IPAD_UA },
  { name: 'tier1-ipad-pro', width: 1024, height: 1366, dpr: 2, mobile: true, touch: true, ua: IPAD_UA },
  { name: 'tier1-ipad-pro-landscape', width: 1366, height: 1024, dpr: 2, mobile: true, touch: true, ua: IPAD_UA },
  { name: 'tier1-phone-landscape', width: 844, height: 390, dpr: 3, mobile: true, touch: true, ua: IPHONE_UA },
  { name: 'tier1-laptop-1366x641', width: 1366, height: 641, dpr: 1, mobile: false, touch: false, ua: null },
  { name: 'tier1-laptop-1280x720', width: 1280, height: 720, dpr: 1, mobile: false, touch: false, ua: null },
  { name: 'tier1-desktop-1920', width: 1920, height: 1080, dpr: 1, mobile: false, touch: false, ua: null },
  { name: 'tier1-desktop-2560', width: 2560, height: 1440, dpr: 1, mobile: false, touch: false, ua: null },
];

export const SWEEP = [
  { name: 'w320', width: 320, height: 568, dpr: 2, mobile: true, touch: true, ua: IPHONE_UA },
  { name: 'w360', width: 360, height: 800, dpr: 3, mobile: true, touch: true, ua: ANDROID_UA },
  { name: 'w390', width: 390, height: 844, dpr: 3, mobile: true, touch: true, ua: IPHONE_UA },
  { name: 'w430', width: 430, height: 932, dpr: 3, mobile: true, touch: true, ua: IPHONE_UA },
  { name: 'w844l', width: 844, height: 390, dpr: 3, mobile: true, touch: true, ua: IPHONE_UA },
  { name: 'w600', width: 600, height: 960, dpr: 2, mobile: true, touch: true, ua: ANDROID_UA },
  { name: 'w768', width: 768, height: 1024, dpr: 2, mobile: true, touch: true, ua: IPAD_UA },
  { name: 'w769', width: 769, height: 1024, dpr: 2, mobile: true, touch: true, ua: IPAD_UA },
  { name: 'w820', width: 820, height: 1180, dpr: 2, mobile: true, touch: true, ua: IPAD_UA },
  { name: 'w1024', width: 1024, height: 1366, dpr: 2, mobile: true, touch: true, ua: IPAD_UA },
  { name: 'w1180l', width: 1180, height: 820, dpr: 2, mobile: true, touch: true, ua: IPAD_UA },
  { name: 'w1280', width: 1280, height: 720, dpr: 1, mobile: false, touch: false, ua: null },
  { name: 'w1366', width: 1366, height: 768, dpr: 1, mobile: false, touch: false, ua: null },
  { name: 'w1440', width: 1440, height: 900, dpr: 1, mobile: false, touch: false, ua: null },
  { name: 'w1540', width: 1540, height: 900, dpr: 1, mobile: false, touch: false, ua: null },
  { name: 'w1920', width: 1920, height: 1080, dpr: 1, mobile: false, touch: false, ua: null },
  { name: 'w2560', width: 2560, height: 1440, dpr: 1, mobile: false, touch: false, ua: null },
  { name: 'w3440', width: 3440, height: 1440, dpr: 1, mobile: false, touch: false, ua: null },
];

export const ROUTES = [
  { key: 'home', path: '/', kind: 'experience' },
  { key: 'portfolio', path: '/portfolio', kind: 'experience' },
  { key: 'spectrum', path: '/spectrum', kind: 'experience' },
  { key: 'digitaltwin', path: '/digitaltwin', kind: 'experience' },
  { key: 'presence', path: '/presence', kind: 'experience' },
  { key: 'insights', path: '/insights', kind: 'experience' },
  { key: 'connect', path: '/connect', kind: 'experience' },
  { key: 'spectrum-dm', path: '/spectrum/disease-management', kind: 'content' },
  { key: 'spectrum-in', path: '/spectrum/influence-network', kind: 'content' },
  { key: 'podcast', path: '/podcast', kind: 'content' },
  { key: 'podcast-lt', path: '/podcast?c=lt', kind: 'content' },
  { key: 'podcast-ep', path: '/podcast/56', kind: 'content' },
  { key: 'news', path: '/news', kind: 'content' },
  { key: 'news-updates', path: '/news/immortal-dragons-news-and-updates', kind: 'content' },
  { key: 'news-milestones', path: '/news/immortal-dragons-milestones-and-portfolio', kind: 'content' },
];
export const NOT_FOUND_PATH = '/this-page-does-not-exist';
export const EXPERIENCE = ROUTES.filter((r) => r.kind === 'experience');
export const CONTENT = ROUTES.filter((r) => r.kind === 'content');

// From src/components/nav/nav.ts at 6a90671: section element id, nav label, href.
export const SECTIONS = [
  { id: 'vision_page', label: /^mission/i, href: '/', name: 'Mission' },
  { id: 'portfolio_page', label: /^portfolio/i, href: '/portfolio', name: 'Portfolio' },
  { id: 'insights_page', label: /^insights/i, href: '/insights', name: 'Insights' },
  { id: 'spectrum_page', label: /^spectrum/i, href: '/spectrum', name: 'Spectrum' },
  { id: 'engagement_page', label: /^presence/i, href: '/presence', name: 'Presence' },
  { id: 'twin_page', label: /^digital twin/i, href: '/digitaltwin', name: 'Digital Twin' },
  { id: 'connect_page', label: /^connect/i, href: '/connect', name: 'Connect' },
];

export const POPUP_KEY = 'subscribe_popup_dismissed_v2';
