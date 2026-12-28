import { reportError } from '@/lib/report';
import { HERO_MODEL_URL, HERO_SVG_URLS } from '@/components/gl/heroAssetUrls';
import { type AssetFailureNote, classifyAssetFailure, errorClass } from './asset-failure';
import type { EventParams, EXPERIENCE_ERROR_KINDS } from './events';
import { advanceStage } from './stage';
import { track } from './track';
import { PHONE_TREE_QUERY } from '@/styles/device-classes';
import { detectGpuTier, gpuReportTags } from '@/motion/gpuTier';

/**
 * Health of the 3D experience (DATA-06): one experience_ready per document with numeric timings, and one
 * experience_error per kind (asset_failed once per file). WebGL failures also go to Sentry, tagged area=webgl.
 */
type Kind = (typeof EXPERIENCE_ERROR_KINDS)[number];

/**
 * Time the page has spent hidden since navigation. Chromium lists every visibility change since the start
 * ('visibility-state' entries); elsewhere the head script's count from the start of parsing (__idl.ht / hs, analytics
 * builds) or, without it, this module's own watch from when it loaded, which takes a page that is hidden then as
 * hidden from the start (a tab opened in the background).
 */
let hiddenSince: number | null = typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 0 : null;
let hiddenTotal = 0;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    const now = performance.now();
    if (document.visibilityState === 'hidden') hiddenSince ??= now;
    else if (hiddenSince !== null) {
      hiddenTotal += now - hiddenSince;
      hiddenSince = null;
    }
  });
}
export function hiddenMsSinceNavigation(now = performance.now()): number {
  try {
    const entries = performance.getEntriesByType('visibility-state');
    if (entries.length) {
      let total = 0;
      let since: number | null = null;
      for (const entry of entries) {
        if (entry.name === 'hidden') since ??= entry.startTime;
        else if (since !== null) {
          total += entry.startTime - since;
          since = null;
        }
      }
      return Math.round(total + (since !== null ? now - since : 0));
    }
  } catch {
    // No such entry type: use the watch below.
  }
  const head = typeof window !== 'undefined' ? window.__idl : undefined;
  if (typeof head?.ht === 'number') return Math.round(head.ht + (typeof head.hs === 'number' ? now - head.hs : 0));
  return Math.round(hiddenTotal + (hiddenSince !== null ? now - hiddenSince : 0));
}

/**
 * Whether the page was hidden from navigation start (a tab opened in the background), as against one hidden part way
 * through its load (the visitor switched away). Chromium's first 'visibility-state' entry is the state at time 0;
 * elsewhere the head script's note, or this module's own reading when it loaded.
 */
const startedHidden = hiddenSince === 0;
export function hiddenAtStart(): boolean {
  try {
    const first = performance.getEntriesByType('visibility-state')[0];
    if (first) return first.name === 'hidden' && first.startTime === 0;
  } catch {
    // No such entry type: use the notes below.
  }
  const head = typeof window !== 'undefined' ? window.__idl : undefined;
  if (typeof head?.h0 === 'boolean') return head.h0;
  return startedHidden;
}

/** warm: the hero model came from the HTTP cache (transferSize 0); cold: from the network. */
function heroCacheState(): 'warm' | 'cold' | 'unknown' {
  try {
    const entry = performance.getEntriesByType('resource').find((e) => e.name.includes(HERO_MODEL_URL)) as
      | PerformanceResourceTiming
      | undefined;
    if (!entry || !entry.decodedBodySize) return 'unknown';
    return entry.transferSize === 0 ? 'warm' : 'cold';
  } catch {
    return 'unknown';
  }
}

/**
 * Whether the page has its styles. A visit whose stylesheet failed draws an unstyled page whatever the 3D does, and a
 * client that asks for the page's scripts but none of its other files shows the same: this is recorded, never used to
 * drop a visit. css_applied reads the mark the main stylesheet sets on the root (globals.css: --idl-css); the counts
 * say how many of the site's linked stylesheets have ended their request and how many of those arrived with rules (a
 * failed or blocked request leaves no sheet or one that refuses its rules, an empty answer a sheet without rules; one
 * still on its way is not counted).
 */
function stylesheetState(): { css_applied?: number; css_sheets?: number; css_loaded?: number } {
  try {
    const applied = getComputedStyle(document.documentElement).getPropertyValue('--idl-css').trim() === '1';
    const ended = new Set(performance.getEntriesByType('resource').map((entry) => entry.name));
    let sheets = 0;
    let loaded = 0;
    for (const link of Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]'))) {
      // Only the site's own stylesheets (all of them are): another origin's rules cannot be read, so whether it
      // arrived whole cannot be said either way.
      if (new URL(link.href, location.href).origin !== location.origin) continue;
      let rules = 0;
      try {
        rules = link.sheet ? link.sheet.cssRules.length : 0;
      } catch {
        // A sheet that refuses its rules: Chrome answers so for one whose request was blocked or failed. Not loaded.
        // (Taken as "there, only unreadable", every blocked stylesheet counted as loaded.)
        rules = 0;
      }
      if (rules > 0) loaded += 1;
      if (rules > 0 || link.sheet || ended.has(link.href)) sheets += 1;
    }
    return { css_applied: applied ? 1 : 0, css_sheets: sheets, css_loaded: loaded };
  } catch {
    return {};
  }
}

/**
 * The document is marked as having no WebGL: by the head's probe, or later because the experience's canvas could not
 * be created (markCanvasFailed). The page then ran without any 3D, whatever the GPU, so its tier is 'none'.
 */
const markedWithoutWebGL = () =>
  typeof document !== 'undefined' && document.documentElement?.getAttribute?.('data-webgl') === '0';

let readyAt: number | null = null;

export function reportExperienceReady({ failOpen, mountedAt }: { failOpen: boolean; mountedAt: number }) {
  const loadMs = Math.round(performance.now());
  readyAt ??= loadMs;
  track(
    'experience_ready',
    {
      load_ms: loadMs,
      assets_ms: Math.max(0, Math.round(loadMs - mountedAt)),
      hidden_ms: hiddenMsSinceNavigation(loadMs),
      hidden_at_start: hiddenAtStart() ? 1 : 0,
      layout: window.matchMedia(PHONE_TREE_QUERY).matches ? 'mobile' : 'desktop',
      cache_state: heroCacheState(),
      fail_open: failOpen ? 1 : 0,
      gpu_tier: probeWebGL() && !markedWithoutWebGL() ? detectGpuTier() : 'none',
      ...stylesheetState(),
    },
    { once: 'experience_ready' },
  );
  try {
    if (!performance.getEntriesByName('experience_ready').length) performance.mark('experience_ready');
  } catch {
    // User Timing unavailable: the event above still carries the timing.
  }
  // Not ready yet: a visitor who leaves while the loader fills and fades is still one who left before the page showed.
  advanceStage('exit');
  window.dispatchEvent(new Event('idl:experience_ready'));
}

/**
 * The loader has left the screen (once per document). experience_ready is sent when the hero is ready, before the bar
 * fills (INTRO.loaderFillSeconds), the logo fades (INTRO.loaderFadeSeconds) and, on a landing that has its own
 * readiness (the Digital Twin), before that section is ready; wait_ms is that whole stretch. On a fail-open both are
 * sent in the same moment, or this one later if the loader failed open while it was already leaving.
 */
export function reportLoaderExit({ failOpen }: { failOpen: boolean }) {
  const loadMs = Math.round(performance.now());
  track(
    'loader_exit',
    {
      load_ms: loadMs,
      wait_ms: readyAt === null ? 0 : Math.max(0, loadMs - readyAt),
      hidden_ms: hiddenMsSinceNavigation(loadMs),
      hidden_at_start: hiddenAtStart() ? 1 : 0,
      layout: window.matchMedia(PHONE_TREE_QUERY).matches ? 'mobile' : 'desktop',
      fail_open: failOpen ? 1 : 0,
    },
    { once: 'loader_exit' },
  );
  advanceStage('ready');
}

const WEBGL_KINDS: Kind[] = ['webgl_unavailable', 'webgl_context_lost', 'webgl_render'];
const sentToSentry = new Set<string>();

export function reportExperienceError(kind: Kind, detail?: string, error?: unknown) {
  track('experience_error', detail ? { kind, detail } : { kind }, { once: `experience_error:${kind}` });
  if (WEBGL_KINDS.includes(kind) && !sentToSentry.has(kind)) {
    sentToSentry.add(kind);
    reportError(error ?? new Error(`WebGL: ${kind}`), { area: 'webgl', kind, canvas: detail, ...gpuReportTags() });
  }
}

const failedAssets = new Set<string>();

// An unknown cache state can mean no timing, an unreadable response or an empty file.
// Keep zeros distinct from missing data. Read only the hero's existing timings, never retry here.
function heroFailureTimings() {
  try {
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const models = entries.filter((e) => e.name.endsWith(HERO_MODEL_URL));
    const last = models.at(-1);
    const initiator = last?.initiatorType;
    return {
      model_timing_count: models.length,
      model_duration_ms: last?.duration,
      model_initiator: initiator === 'link' || initiator === 'fetch' ? initiator : undefined,
      model_http_status: last?.responseStatus,
      model_decoded_bytes: last?.decodedBodySize,
      model_transfer_bytes: last?.transferSize,
      hero_svg_loaded: HERO_SVG_URLS.filter((url) => entries.some((e) => e.name.endsWith(url) && e.decodedBodySize > 0)).length,
    } satisfies Partial<EventParams<'experience_error'>>;
  } catch {
    return {};
  }
}

// CSP violations are dispatched as tasks. In particular on a client navigation there may have been no preload
// to tell us about the block before fetch rejects. Only the diagnostic waits, never the loader or its fallback.
function sendHeroFailure(url: string, payload: EventParams<'experience_error'>) {
  const runtime = typeof window !== 'undefined' ? window.__idl : undefined;
  const ambiguous =
    payload.loader_stage === 'fetch' &&
    !payload.loader_http_status &&
    !payload.model_http_status &&
    (payload.failure_class === 'network_error' || payload.failure_class === 'unknown');
  const send = () => {
    if (ambiguous && runtime?.heroCsp) payload.failure_class = 'csp_blocked';
    track('experience_error', payload, { once: `asset_failed:${url}` });
  };
  if (!ambiguous || !runtime || runtime.heroCsp || document.visibilityState !== 'visible') return send();
  const flush = () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', flush);
    window.removeEventListener('pagehide', flush);
    send();
  };
  const timer = setTimeout(flush, 50);
  document.addEventListener('visibilitychange', flush);
  window.addEventListener('pagehide', flush);
}

/**
 * A file of the experience failed to load (once per file). For the hero model the report says why, as far as it can be
 * known: `note` is what the model's own loader saw (heroAssets.ts: the error, the status, the bytes it was handed), and
 * the browser's resource timing and the page's stylesheets are read beside it. No text of the error is sent.
 */
export function reportAssetFailed(url: string, note?: AssetFailureNote | null) {
  if (!url || failedAssets.has(url)) return;
  failedAssets.add(url);
  const file = url.split('?')[0].split('/').pop() || url;
  if (!url.split('?')[0].endsWith(HERO_MODEL_URL)) {
    track('experience_error', { kind: 'asset_failed', detail: file }, { once: `asset_failed:${url}` });
    return;
  }
  const timings = heroFailureTimings();
  const online = note?.stage === 'fetch' && typeof navigator !== 'undefined' ? navigator.onLine : undefined;
  sendHeroFailure(url, {
    kind: 'asset_failed',
    detail: file,
    ...timings,
    browser_online: typeof online === 'boolean' ? Number(online) : undefined,
    failure_class: classifyAssetFailure(note, timings.model_http_status),
    loader_stage: note?.stage,
    loader_http_status: note?.status,
    error_name: errorClass(note?.name),
    model_received_bytes: note?.received,
    model_declared_bytes: note?.declared,
    ...stylesheetState(),
  });
}

/** The detail of webgl_unavailable on a browser that has WebGL 1 but not the WebGL 2 the experience draws with. */
const WEBGL1_ONLY = 'webgl1_only';

let probed: boolean | null = null;
/**
 * Whether this browser can create the WebGL 2 context the experience draws with (three.js has no WebGL 1 renderer any
 * more); a failure is reported once (webgl_unavailable, with the detail webgl1_only where WebGL 1 alone is there).
 */
export function probeWebGL() {
  if (probed !== null || typeof document === 'undefined') return probed ?? true;
  // HeroPreloads probed while the HTML was parsed (a client-side navigation skips that script).
  const head = window as Window & { __idlWebGL?: boolean; __idlWebGL1?: boolean };
  if (typeof head.__idlWebGL === 'boolean') {
    probed = head.__idlWebGL;
    if (!probed) reportExperienceError('webgl_unavailable', head.__idlWebGL1 ? WEBGL1_ONLY : undefined);
    return probed;
  }
  let olderOnly = false;
  try {
    // Give each probe context back at once: browsers cap live WebGL contexts and the site needs its own.
    const gl = document.createElement('canvas').getContext('webgl2');
    probed = Boolean(gl);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    if (!probed) {
      const older = document.createElement('canvas').getContext('webgl');
      olderOnly = Boolean(older);
      older?.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    probed = false;
  }
  if (!probed) reportExperienceError('webgl_unavailable', olderOnly ? WEBGL1_ONLY : undefined);
  return probed;
}

/**
 * Listen for context loss on a canvas created by React Three Fiber (pass to <Canvas onCreated>). A lost context
 * throws nothing, so without these listeners it went unrecorded.
 */
export function watchWebGLContext(canvasName: string) {
  return ({ gl }: { gl: { domElement: HTMLCanvasElement } }) => {
    const el = gl.domElement;
    el.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      reportExperienceError('webgl_context_lost', canvasName);
    });
    el.addEventListener('webglcontextrestored', () => reportExperienceError('webgl_context_restored', canvasName));
  };
}
