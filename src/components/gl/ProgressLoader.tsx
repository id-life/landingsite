import { fadeInAnimCompletedAtom, globalLoadedAtom, isLoadingUIAtom } from '@/atoms/geo';
import { heroReadyAtom, heroTimedOutAtom, serverLoaderHandedOverAtom } from '@/atoms/loading';
import { landingReadiness } from '@/motion/coverHold';
import { jotaiStore } from '@/atoms/store';
import { ensureDesktopUIVisible, ensureMobileUIVisible } from '@/utils/ui';
import Background from '@/components/common/Background';
import { LoaderMark } from '@/components/gl/LoaderMark';
import { heroLoadingManager } from '@/components/gl/heroAssets';
import { reportAssetFailed, reportExperienceError, reportExperienceReady, reportLoaderExit } from '@/lib/analytics/experience';
import { advanceStage, markExperiencePage } from '@/lib/analytics/stage';
import { useProgress } from '@react-three/drei';
import gsap from 'gsap';
import { ScrollSmoother } from 'gsap/ScrollSmoother';
import { useAtomValue, useSetAtom } from 'jotai';
import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { experienceModeAtom } from '@/hooks/useExperienceMode';
import { EASE } from '@/motion/tokens';
import { INTRO } from '@/components/gl/model/vision/intro';
import { PHONE_TREE_QUERY } from '@/styles/device-classes';
import { LOADER_CREEP, loaderStepSeconds } from '@/motion/original';
import { setVisibleTimeout } from '@/utils/visible-timeout';
import { playOnVisibleTime } from '@/motion/visibleClock';

const LOADER_TIMEOUT_MS = 15000;
// While the hero is still loading the bar stops short of full; it fills when the scene is ready.
const LOADING_MAX = 95;
// Exit, as on the original (owner's answer 7A): the bar fills to the end, the logo fades out over the loader's still
// opaque background, and only then is the experience marked loaded, which starts the intro
// (src/components/gl/model/vision/intro.ts) in the same update that removes the loader.

/**
 * Reveals the fixed UI (nav, arrows, player) at once, as the hero's intro would: used when the intro cannot run (no
 * WebGL, a failed or lost scene, a stalled load). A no-op once the UI is visible.
 */
export function useRevealExperienceUI() {
  const setFadeInAnimCompleted = useSetAtom(fadeInAnimCompletedAtom);
  const setGlobalLoaded = useSetAtom(globalLoadedAtom);
  return useCallback(() => {
    if (jotaiStore.get(fadeInAnimCompletedAtom)) return;
    setGlobalLoaded(true);
    if (window.matchMedia(PHONE_TREE_QUERY).matches) ensureMobileUIVisible();
    else ensureDesktopUIVisible();
    setFadeInAnimCompleted(true);
  }, [setFadeInAnimCompleted, setGlobalLoaded]);
}

/**
 * The first-visit loader. It follows the hero alone: its bar shows heroLoadingManager's progress
 * (the dragon model and the wordmark textures) and it leaves once the hero's Suspense boundary has
 * committed (heroReadyAtom). Later-section 3D assets load on approach and never hold it.
 */
// memo: the loader takes no props, so the experience's own re-renders (section and atom changes in
// Home) do not re-render it; it renders on mount, when the hero is ready and on exit.
export const OuterLoader = memo(function OuterLoader() {
  const heroReady = useAtomValue(heroReadyAtom);
  const mode = useAtomValue(experienceModeAtom);
  const setIsLoadingUI = useSetAtom(isLoadingUIAtom);
  const setGlobalLoaded = useSetAtom(globalLoadedAtom);
  const revealUI = useRevealExperienceUI();
  const [show, setShow] = useState(true);
  const showRef = useRef(show);
  useEffect(() => {
    showRef.current = show;
  }, [show]);
  const mountedAtRef = useRef(0);
  const exitingRef = useRef(false);
  const loaderRef = useRef<ProgressLoaderHandle>(null);
  // Why the loader failed open: its timeout (reported as loader_timeout), an asset error (asset_failed) or a scene
  // that cannot show (no WebGL, a lost hero context, a boundary error: reported where they happen).
  const failReasonRef = useRef<'timeout' | 'asset' | 'scene'>('timeout');

  // Fail open: an asset that errors, a scene that cannot show, or a load that takes longer than LOADER_TIMEOUT_MS no
  // longer leaves the visitor on an endless loader with no navigation. The UI is revealed from here, never from a
  // model, so one failed model cannot hide it (ENG-02); this also runs after the loader has left, when the hero's
  // intro (which normally reveals the UI) can no longer run. The scene fills in when (if) its assets arrive.
  const [failOpen, setFailOpen] = useState(0);
  const requestFailOpen = useCallback((reason: 'timeout' | 'asset' | 'scene') => {
    failReasonRef.current = reason;
    setFailOpen((n) => n + 1);
  }, []);
  // Counted in visible time only: in a tab opened in the background the hero cannot report itself ready (HeroReady
  // waits for a drawn frame), so a wall-clock deadline there failed open after 15 s and the visitor who came to the tab
  // later found the page without his loader and intro, while the load was reported as a 15 s timeout. Now the loader
  // waits, and a tab that is shown fills, fades and plays the intro as any other visit does.
  useEffect(() => {
    if (show) return setVisibleTimeout(() => requestFailOpen('timeout'), LOADER_TIMEOUT_MS);
  }, [show, requestFailOpen]);
  useEffect(() => () => jotaiStore.set(heroTimedOutAtom, false), []);
  const sceneDown = mode !== 'full';
  useEffect(() => {
    if (!failOpen && !sceneDown) return;
    if (sceneDown) failReasonRef.current = 'scene';
    if (showRef.current) {
      if (failReasonRef.current === 'timeout') {
        reportExperienceError('loader_timeout');
        // A direct landing can also time out waiting for another section after the hero has drawn.
        // Only cover an unfinished hero. Unlike a failed file, a late one can still reach HeroReady.
        if (!jotaiStore.get(heroReadyAtom)) jotaiStore.set(heroTimedOutAtom, true);
      }
      reportExperienceReady({ failOpen: true, mountedAt: mountedAtRef.current });
      reportLoaderExit({ failOpen: true });
      setIsLoadingUI(true);
      setGlobalLoaded(true);
      setShow(false);
    }
    revealUI();
  }, [failOpen, sceneDown, revealUI, setGlobalLoaded, setIsLoadingUI]);

  useEffect(() => {
    mountedAtRef.current = performance.now();
    markExperiencePage();
    advanceStage('assets');
  }, []);

  // Asset failures (hero and later sections), once per file, read from the loading managers without
  // re-rendering this component. Successful loads are not reported (DATA-06: noise).
  useEffect(() => {
    const unsubscribe = useProgress.subscribe((state, previous) => {
      const failed = state.errors.slice(previous.errors.length);
      failed.forEach((url) => reportAssetFailed(url));
      // A later-section asset that fails after the loader has left must not leave the UI hidden either.
      if (failed.length && !showRef.current) requestFailOpen('asset');
    });
    // Each step as long as his (loaderStepSeconds): quicker while the files arrive fast, slower when they trickle.
    let lastAt = performance.now();
    let lastPercent = 0;
    heroLoadingManager.onProgress = (url, loaded, total) => {
      if (total <= 0) return;
      const percent = (100 * loaded) / total;
      const now = performance.now();
      const seconds = loaderStepSeconds(percent - lastPercent, now - lastAt);
      lastAt = now;
      lastPercent = Math.max(lastPercent, percent);
      const shown = (LOADING_MAX * loaded) / total;
      // Then, as his bar does while it waits for the next report, it creeps on: up to 5 points over 5 s, never past
      // LOADING_MAX. A new report (or the fill) replaces the creep, as it replaces a step.
      const creep = () =>
        loaderRef.current?.animateTo(Math.min(shown + LOADER_CREEP.points, LOADING_MAX), LOADER_CREEP.seconds);
      loaderRef.current?.animateTo(shown, seconds, shown < LOADING_MAX ? creep : undefined);
    };
    return () => {
      unsubscribe();
      heroLoadingManager.onProgress = () => {};
    };
  }, [requestFailOpen]);

  // Exit once the hero is on screen: fill the bar, fade the logo, then remove the loader and start the intro together.
  // As on his site only the logo fades: the background stays opaque and leaves the screen in the frame the loader
  // leaves the DOM, the first frame of the intro. (Fading the whole overlay showed its last frames as nothing over an
  // empty scene, so the intro began about 70 ms after the loader had visibly gone.)
  useEffect(() => {
    if (!heroReady || !show || exitingRef.current) return;
    exitingRef.current = true;
    reportExperienceReady({ failOpen: false, mountedAt: mountedAtRef.current });
    // As on his site, the fill starts only once what the mounted scenes need is in: on a direct landing on a section
    // that has its own readiness (the Digital Twin: its avatar's first frames, drawn behind the loader), the hero's AND
    // that section's. Then his fill, fade and intro run exactly as on every other address. No limit here: the loader's
    // own fail-open (LOADER_TIMEOUT_MS) covers a load that never ends.
    // The fill and fade run on the visible-time clock (src/motion/visibleClock.ts), counted from here: once the landing
    // section is ready too, when the bar actually starts to fill.
    const landing = landingReadiness();
    const fill = () => loaderRef.current?.exit(finish);
    if (landing) void landing.then(fill);
    else fill();
    function finish() {
      // A fail-open while the loader was leaving has already taken it away (and reported it).
      if (!showRef.current) return;
      reportLoaderExit({ failOpen: false });
      setIsLoadingUI(true);
      setGlobalLoaded(true);
      setShow(false);
    }
  }, [heroReady, setGlobalLoaded, setIsLoadingUI, show]);

  // The deck does not scroll under the loader: while it is on screen and the hero is not ready, the smoother is
  // paused. Only then: models for later sections load after the reveal and must not freeze scrolling. The pause is
  // given back when the hero is ready and also when the loader goes any other way: a fail-open (the hero's model
  // failed, or the 15 s limit) takes the loader away without the hero ever being ready, and the pause used to stay,
  // so the wheel did nothing for the rest of the visit while keys and the navigation still moved the deck.
  const pausedScroll = useRef(false);
  useEffect(() => {
    const smoother = ScrollSmoother.get();
    if (!smoother) return;
    if (show && !heroReady) {
      smoother.paused(true);
      pausedScroll.current = true;
      setIsLoadingUI(true);
      return;
    }
    if (show) smoother.paused(false);
    else if (pausedScroll.current) smoother.paused(false);
    pausedScroll.current = false;
  }, [heroReady, setIsLoadingUI, show]);
  // And when the loader is unmounted with its deck (a canvas that could not be created turns the experience static).
  useEffect(
    () => () => {
      if (pausedScroll.current) ScrollSmoother.get()?.paused(false);
    },
    [],
  );

  if (!show) return null;

  return <ProgressLoader ref={loaderRef} />;
});

type ProgressLoaderHandle = {
  /** The dragon logo (fades out on exit, over the opaque background). */
  logo: SVGSVGElement | null;
  /** Move the bar to `value` percent; never backwards. */
  animateTo: (value: number, duration: number, onComplete?: () => void) => void;
  /**
   * The exit, as on the original: the bar fills to the end (INTRO.loaderFillSeconds, linear), then the logo fades out
   * (INTRO.loaderFadeSeconds) over the still opaque background; then `onDone`. Played on the visible-time clock, so a
   * device whose every frame is slow still leaves the loader in about 0.8 s of the time it is looked at.
   */
  exit: (onDone: () => void) => void;
};

/**
 * The dragon logo filling up in red. The fill is two gradient stops moved by GSAP directly, so a
 * load renders this component once instead of once per animation frame.
 */
const ProgressLoader = forwardRef<ProgressLoaderHandle>((_, ref) => {
  const logoRef = useRef<SVGSVGElement>(null);
  const redStopRef = useRef<SVGStopElement>(null);
  const greyStopRef = useRef<SVGStopElement>(null);
  const shown = useRef({ value: 0 });
  const tween = useRef<gsap.core.Tween | null>(null);
  const exitRef = useRef<{ timeline: gsap.core.Timeline; stop: () => void } | null>(null);

  useImperativeHandle(ref, () => ({
    get logo() {
      return logoRef.current;
    },
    animateTo(value, duration, onComplete) {
      tween.current?.kill();
      tween.current = gsap.to(shown.current, {
        value: Math.max(shown.current.value, value),
        duration,
        ease: EASE.linear,
        onUpdate: () => {
          const offset = `${shown.current.value.toFixed(2)}%`;
          redStopRef.current?.setAttribute('offset', offset);
          greyStopRef.current?.setAttribute('offset', offset);
        },
        onComplete,
      });
    },
    exit(onDone) {
      if (exitRef.current) return;
      tween.current?.kill();
      const paint = () => {
        const offset = `${shown.current.value.toFixed(2)}%`;
        redStopRef.current?.setAttribute('offset', offset);
        greyStopRef.current?.setAttribute('offset', offset);
      };
      const timeline = gsap.timeline({ paused: true, onComplete: onDone });
      timeline.to(shown.current, {
        value: Math.max(shown.current.value, 100),
        duration: INTRO.loaderFillSeconds,
        ease: EASE.linear,
        onUpdate: paint,
      });
      if (logoRef.current)
        timeline.to(logoRef.current, { opacity: 0, duration: INTRO.loaderFadeSeconds, ease: INTRO.defaultEase });
      exitRef.current = { timeline, stop: playOnVisibleTime(timeline) };
    },
  }));

  useEffect(
    () => () => {
      tween.current?.kill();
      // Unmounted while leaving (a fail-open took the loader away): nothing of the exit may run on.
      exitRef.current?.stop();
      exitRef.current?.timeline.kill();
    },
    [],
  );
  // The server's copy of this loader (ServerLoader) stands until this one is in the document; it leaves in the same
  // commit, before the browser paints, so the screen never shows neither and the two are the same picture.
  const handOver = useSetAtom(serverLoaderHandedOverAtom);
  useLayoutEffect(() => {
    handOver(true);
  }, [handOver]);

  // A full-screen overlay at the end of <body>, the overlay ServerLoader draws: React's own portal, not floating-ui's
  // (the loader is the first screen, and floating-ui was here only for the portal). The loader holds no control, so
  // floating-ui's portal added nothing to it: no focus guards (they need a focus manager) and no tab order to keep.
  return createPortal(
    <div
      className="z-[500] grid place-items-center"
      style={{ position: 'fixed', overflow: 'auto', top: 0, right: 0, bottom: 0, left: 0 }}
    >
      <Background />
      <LoaderMark ref={logoRef} gradientId="paint_linear" redStopRef={redStopRef} greyStopRef={greyStopRef} />
    </div>,
    document.body,
  );
});

ProgressLoader.displayName = 'ProgressLoader';

export default ProgressLoader;

/**
 * Stands in for the loader when the browser has no WebGL (ENG-02 'static' mode): nothing loads, so the UI is revealed
 * at once and the experience reports itself ready (fail_open 1; webgl_unavailable is reported by the probe).
 */
export function StaticReveal() {
  const revealUI = useRevealExperienceUI();
  const setIsLoadingUI = useSetAtom(isLoadingUIAtom);
  useEffect(() => {
    markExperiencePage();
    reportExperienceReady({ failOpen: true, mountedAt: performance.now() });
    // No loader is drawn without WebGL: the page is shown now.
    reportLoaderExit({ failOpen: true });
    setIsLoadingUI(true);
    revealUI();
  }, [revealUI, setIsLoadingUI]);
  return null;
}
