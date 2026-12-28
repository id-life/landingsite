'use client';

import { isNull } from 'lodash-es';
import ClientChunkBoundary from '@/components/common/ClientChunkBoundary';
import { ReactQueryProvider } from '@/providers/react-query-provider';
import { useIsMobile } from '@/hooks/useIsMobile';
import { retryImport } from '@/utils/retry-import';
import HeroPoster from '@/components/gl/HeroPoster';
import ServerLoader from '@/components/gl/ServerLoader';
import { useExperienceMode } from '@/hooks/useExperienceMode';
import { type ComponentType, createElement, lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { loadBrandFace } from '@/lib/brand-fonts';
import { jotaiStore } from '@/atoms/store';
import { heroReadyAtom } from '@/atoms/loading';
import { globalLoadedAtom } from '@/atoms/geo';
import '@/utils/gsap-plugins';
import type { Deck } from './Home';
import { DesktopPartsGate, desktopPartsLoaded, loadDesktopParts } from './desktop-parts';
import { DeckSectionsGate, firstCommitCode, keepsPhoneDeck, loadFirstCommitCode, subscribeDeckCode } from './lower-sections';
import { DESKTOP_TREE_QUERY, PHONE_TREE_QUERY } from '@/styles/device-classes';

import type ForcedErrorGate from '@/components/common/ForcedErrorGate';

// Non-production test hook: ?force-error=section (src/components/common/ForcedErrorGate.tsx). The compile-time
// constant drops the require from a production build.
const SectionErrorGate: typeof ForcedErrorGate | null =
  process.env.NEXT_PUBLIC_DEPLOY_ENV === 'production'
    ? null
    : // eslint-disable-next-line @typescript-eslint/no-require-imports -- a static import would survive into production
      require('@/components/common/ForcedErrorGate').default;

type Chunk = { default: ComponentType };
// One Home for both decks (RWD-02): a change of deck needs no other code.
const loaders = {
  // Named for HeroPreloads' list of the laptop deck's files (scripts/deck-chunks-plugin.mjs).
  home: () => import(/* webpackChunkName: "deck-home" */ './Home') as Promise<Chunk>,
  canvas: () => import(/* webpackChunkName: "deck-canvas" */ '@/components/gl/ExperienceCanvas') as Promise<Chunk>,
};
// Once a chunk has loaded it renders directly, so switching decks later never suspends (a suspension would show the
// fallback and unmount the canvas).
const loaded: Partial<Record<keyof typeof loaders, ComponentType>> = {};
// One request per chunk, shared by the early start below and the lazy wrapper. A failed load is forgotten, so the
// lazy wrapper's own call retries it exactly as before.
const pending: Partial<Record<keyof typeof loaders, Promise<Chunk>>> = {};
const load = (key: keyof typeof loaders) =>
  (pending[key] ??= retryImport(loaders[key]).then(
    (chunk) => {
      loaded[key] = chunk.default;
      return chunk;
    },
    (error: unknown) => {
      delete pending[key];
      throw error;
    },
  ));
const lazies = {
  home: lazy(() => load('home')),
  canvas: lazy(() => load('canvas')),
};
// The component used for a chunk is fixed at its first render (a changing type would remount it): the lazy wrapper if
// it was not loaded yet, the module itself if it was preloaded.
const chosen: Partial<Record<keyof typeof loaders, ComponentType>> = {};
const pick = (key: keyof typeof loaders) => (chosen[key] ??= loaded[key] ?? lazies[key]);

// On a screen that shows the laptop deck, its code is requested as soon as this module runs, while the page's scripts
// are still starting, instead of after hydration, the first moment useIsMobile knows the deck (the experience chunks
// were the largest wait on a typical link: about 0.55 s). The same promises are asked for again below, so nothing is
// requested twice. The phone requests nothing here; the canvas only where the head's probe found WebGL (HeroPreloads).
if (typeof window !== 'undefined' && !window.matchMedia(PHONE_TREE_QUERY).matches) {
  if ((window as Window & { __idlWebGL?: boolean }).__idlWebGL === true) void load('canvas').catch(() => {});
  void load('home').catch(() => {});
  void loadDesktopParts().catch(() => {});
  loadFirstCommitCode('desktop');
}

/**
 * What the boundary's first commit still waits for: the deck's chunks, the laptop deck's own parts and, when the
 * commit holds them, the lower sections. Empty once all of it has arrived.
 */
function missingFirstCommitCode(deck: Deck, webgl: boolean): Promise<unknown>[] {
  const missing: Promise<unknown>[] = [];
  if (webgl && !loaded.canvas) missing.push(load('canvas'));
  if (!loaded.home) missing.push(load('home'));
  if (deck === 'desktop' && !desktopPartsLoaded()) missing.push(loadDesktopParts());
  const lower = firstCommitCode(deck);
  if (lower) missing.push(lower);
  return missing;
}

// Shared entry of every route that renders the single-page 3D experience.
export default function HomeEntry() {
  const isMobile = useIsMobile();
  // ENG-02: without WebGL no canvas, loader or model mounts; the server-rendered poster is the hero.
  const webgl = useExperienceMode() !== 'static';
  const windowDeck: Deck = isMobile ? 'phone' : 'desktop';
  // The deck Home draws: the window's, except while a window that has crossed to the laptop deck waits for that deck's
  // lower sections (lower-sections.tsx, keepsPhoneDeck).
  const deck: Deck = useSyncExternalStore(
    subscribeDeckCode,
    () => (keepsPhoneDeck(windowDeck) ? 'phone' : windowDeck),
    () => windowDeck,
  );
  // 7A: request the deck's chunks together. Rendered as siblings in one Suspense boundary, React 19 suspends on the
  // canvas and calls Home's import only in a later pass, once the canvas chunks have arrived: on a slow phone link the
  // two downloads ran one after the other (2.4 s apart). Starting them here changes nothing that renders or its order.
  // The desktop deck's own parts are requested with them, not after Home has arrived and asked for them, and so are the
  // lower sections when the deck's first commit holds them (always on the laptop deck; on the phone deck when the
  // visit lands near one of them: lower-sections.tsx).
  if (!isNull(isMobile)) {
    if (webgl) void load('canvas').catch(() => {});
    void load('home').catch(() => {});
    if (!isMobile) void loadDesktopParts().catch(() => {});
    loadFirstCommitCode(windowDeck);
  }
  // The boundary below renders only once its first commit's code has all arrived, so it never suspends then and never
  // shows its fallback (null, as nothing is drawn here before). React 19 holds back the reveal of a boundary whose
  // content resolves soon after its fallback was shown (300 ms), which delayed the deck and the canvas by up to that much
  // after their code was in, as HeroAssetsGate found for the hero. A failed request lets it render too: the lazy
  // wrappers then retry, and the chunk boundary shows a failure that persists, as before.
  const [codeIn, setCodeIn] = useState(false);
  const firstCommitReady = codeIn || (!isNull(isMobile) && missingFirstCommitCode(deck, webgl).length === 0);
  useEffect(() => {
    if (isNull(isMobile) || codeIn) return;
    let live = true;
    void Promise.allSettled(missingFirstCommitCode(deck, webgl)).then(() => {
      if (live) setCodeIn(true);
    });
    return () => {
      live = false;
    };
  }, [isMobile, deck, webgl, codeIn]);
  // START (phone) and SCROLL / BACK (desktop) are set in Migrena and appear as the intro ends, about 2.8 s after the hero
  // is ready; the browser would request the face only once they are laid out, so they were drawn in the fallback
  // first. Requested once the hero is ready (or the experience shows without it: no WebGL, a failed load) rather than
  // with the experience, where its 37 kB shared a slow phone link with the code the hero waits for (about 0.2 s).
  useEffect(() => {
    const ready = () => jotaiStore.get(heroReadyAtom) || jotaiStore.get(globalLoadedAtom);
    const request = () => {
      if (ready()) loadBrandFace('--font-migrena');
    };
    request();
    const unsubscribe = [heroReadyAtom, globalLoadedAtom].map((atom) => jotaiStore.sub(atom, request));
    return () => unsubscribe.forEach((stop) => stop());
  }, []);
  // The Presence map cards' pictures are fetched ahead of the visitor (mapPrefetchStart.ts decides when): its code is
  // asked for once the hero is in, so neither the first screen nor the first scripts carry it.
  useEffect(() => {
    const start = () => {
      if (!jotaiStore.get(globalLoadedAtom)) return;
      stop();
      void import('@/hooks/engagement/mapPrefetchStart').then((m) => m.startMapPrefetch(windowDeck)).catch(() => {});
    };
    const stop = jotaiStore.sub(globalLoadedAtom, start);
    start();
    return stop;
  }, [windowDeck]);

  return (
    <>
      {/* Server-rendered: the page's h1, and the hero itself without WebGL (ENG-02, VIS-03). With WebGL it is not drawn:
          nothing of the first screen shows before the loader (owner's answer 7A). */}
      <HeroPoster phone={deck === 'phone'} />
      {/* His loader at first paint (PERF-03), until the client's loader takes over. */}
      <ServerLoader />
      {/* Without JavaScript nothing would ever reveal them: draw the bar, and on the home route the poster with its
          dragon (it is that route's hero; elsewhere it would sit over the route's own text, RouteNoScript), from the
          first paint. */}
      <noscript>
        <style>
          {`#hero-poster[data-hero-route]{visibility:visible;opacity:1}@media ${DESKTOP_TREE_QUERY}{#hero-poster[data-hero-route] .hero-art-desktop>span{background-image:var(--hero-art-src)}}@media ${PHONE_TREE_QUERY}{#hero-poster[data-hero-route] .hero-art-phone>span{background-image:var(--hero-art-src)}}header[data-experience-header]{opacity:1}#server-loader{display:none}`}
        </style>
      </noscript>
      {!isNull(isMobile) && (
        <ReactQueryProvider>
          <ClientChunkBoundary>
            {SectionErrorGate && <SectionErrorGate where="section" />}
            {/* One canvas above both decks (RWD-02): a deck change keeps the same <canvas> and WebGL context. The
                canvas and the deck commit together (one Suspense boundary), so the deck's timelines find the canvas
                (Portfolio fades #vision-canvas) and the canvas's intro finds the deck's fixed UI. */}
            {firstCommitReady && (
              <Suspense fallback={null}>
                {/* The desktop deck's own parts, which its first commit waits for (desktop-parts.tsx). */}
                <DesktopPartsGate deck={deck} />
                {/* The lower sections, when the deck's first commit holds them (lower-sections.tsx). */}
                <DeckSectionsGate deck={deck} />
                {/* Module-level components (pick() returns the same one for a chunk on every render). */}
                {webgl && createElement(pick('canvas'))}
                {/* Keyed by deck: a change of deck mounts Home afresh, so nothing of one deck survives into the other. */}
                {createElement(pick('home') as ComponentType<{ deck: Deck }>, { deck, key: deck })}
              </Suspense>
            )}
          </ClientChunkBoundary>
        </ReactQueryProvider>
      )}
    </>
  );
}
