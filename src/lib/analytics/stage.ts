/**
 * Load stage of the page, shared with the inline head script (window.__idl, see ./head-script.ts), which sends
 * one cookieless load_abandon beacon if the visitor leaves before the experience is shown.
 * Stages only move forward: html -> hydrated -> assets -> exit -> ready. On a 3D page, exit is the stretch from the
 * hero's resources being ready (experience_ready) to the loader having left the screen (loader_exit), and only then is
 * the page ready; a content page is ready at its load event.
 */
export type LoadStage = 'html' | 'hydrated' | 'assets' | 'exit' | 'ready';
const ORDER: LoadStage[] = ['html', 'hydrated', 'assets', 'exit', 'ready'];

export type IdlRuntime = {
  stage: LoadStage;
  /** The page hosts the 3D experience (its loader mounted). */
  experience?: boolean;
  /** An enforced connect-src policy blocked the same-origin hero model in this document. */
  heroCsp?: boolean;
  /** navigator.webdriver or a headless user agent: no third-party analytics at all. */
  bot?: boolean;
  /** navigator.globalPrivacyControl: treated as a refusal everywhere. */
  gpc?: boolean;
  /** Stored consent answer read by the head script. */
  choice?: 'granted' | 'denied' | null;
  /** Visitor country from /api/geo ('' = unknown), once known. */
  region?: string;
  /** The /api/geo request started by the head script. */
  geo?: Promise<string>;
  /** Milliseconds the page was hidden in stretches that have ended, counted by the head script. */
  ht?: number;
  /** performance.now() when the current hidden stretch began (0: hidden from the start), or null while visible. */
  hs?: number | null;
  /** The page was hidden when the head script ran: a tab opened in the background. */
  h0?: boolean;
  /** Anonymous id of this page load, made by the head script: load_abandon and every tracked event carry it. */
  lid?: string;
};

declare global {
  interface Window {
    __idl?: IdlRuntime;
    __landing?: { href: string; referrer: string; title: string; t0: number };
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function advanceStage(stage: LoadStage) {
  if (typeof window === 'undefined') return;
  const idl = (window.__idl ??= { stage: 'html' });
  if (ORDER.indexOf(stage) > ORDER.indexOf(idl.stage)) idl.stage = stage;
}

/** The hero's resources are ready (experience_ready) or the page is past it. */
export function resourcesReady() {
  if (typeof window === 'undefined') return false;
  return ORDER.indexOf(window.__idl?.stage ?? 'html') >= ORDER.indexOf('exit');
}

export function markExperiencePage() {
  if (typeof window === 'undefined') return;
  (window.__idl ??= { stage: 'html' }).experience = true;
}
