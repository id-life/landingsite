import { reportError } from '@/lib/report';
import { HERO_MODEL_URL } from '@/components/gl/heroAssetUrls';
import type { EXPERIENCE_ERROR_KINDS } from './events';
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
      gpu_tier: probeWebGL() ? detectGpuTier() : 'none',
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
export function reportAssetFailed(url: string) {
  if (!url || failedAssets.has(url)) return;
  failedAssets.add(url);
  const file = url.split('?')[0].split('/').pop() || url;
  track('experience_error', { kind: 'asset_failed', detail: file }, { once: `asset_failed:${url}` });
}

let probed: boolean | null = null;
/** Whether this browser can create a WebGL context; a failure is reported once (webgl_unavailable). */
export function probeWebGL() {
  if (probed !== null || typeof document === 'undefined') return probed ?? true;
  // HeroPreloads probed while the HTML was parsed (a client-side navigation skips that script).
  const early = (window as Window & { __idlWebGL?: boolean }).__idlWebGL;
  if (typeof early === 'boolean') {
    probed = early;
    if (!probed) reportExperienceError('webgl_unavailable');
    return probed;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null;
    probed = Boolean(gl);
    // Give the probe context back at once: browsers cap live WebGL contexts and the site needs its own.
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    probed = false;
  }
  if (!probed) reportExperienceError('webgl_unavailable');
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
