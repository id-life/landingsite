'use client';

import { currentPageAtom, phoneSectionShownAtom } from '@/atoms/nav';
import { isMobileFooterContactShowAtom } from '@/atoms/footer';
import { jotaiStore } from '@/atoms/store';
import SectionImage from '@/components/common/SectionImage';
import FramePlayer, { type FrameSet } from '@/components/gl/FramePlayer';
import FRAMES from '@/components/gl/static-art-frames.json';
import ART from '@/components/gl/static-art.json';
import { NAV, NAV_LIST } from '@/components/nav/nav';
import {
  addCopyEntrance,
  addCopyFade,
  CONNECT_FLIGHT,
  CONNECT_LEAD,
  playEnToCnAnim,
  playFooterEnterAnim,
  playFooterLeaveAnim,
  restAndHold,
} from '@/hooks/connectGL/connectDom';
import { createPhoneConnectTurn } from '@/hooks/connectGL/phoneConnectTurn';
import { useSectionNear } from '@/hooks/useDeferredAssets';
import { useIsMounted } from '@/hooks/useIsMounted';
import { captureException } from '@/lib/sentry-client';
import { PHONE } from '@/motion/original';
import { isReducedMotion, useReducedMotionPref } from '@/motion/preference';
import { isLayoutRefreshing } from '@/motion/sectionController';
import { EASE } from '@/motion/tokens';
import { cn } from '@/utils';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { useAtomValue, useSetAtom } from 'jotai';
import { type CSSProperties, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ErrorBoundary } from 'react-error-boundary';

/**
 * Connect without WebGL (ENG-02): everything ConnectGL does to the page, without its scene. The section's motion is
 * the same code at the same places in the same timeline (connectDom.ts, phoneConnectTurn.ts): the copy tilts in on the
 * scroll, the contact band rises, the red words turn into Chinese a second after the arrival, and the section rests
 * where it rests with the jellyfish (the timeline keeps its id and its 'rest' label, which the section controller
 * reads). In the jellyfish's place stands its photograph (scripts/build-static-art.mjs), arriving where and when the
 * jellyfish does.
 *
 * Loaded only by a browser without WebGL (Connect.tsx): no other visitor downloads this module or its pictures.
 */

type Still = { src: string; width: number; height: number; box: { left: number; top: number; width: number; height: number } };

const CONNECT_INDEX = NAV_LIST.findIndex((item) => item.id === NAV.connect_page.id);

/**
 * The jellyfish, in a layer over the whole window like the canvas it stands for (fixed, so outside the scrolled
 * content: a portal). The camera's field of view is vertical, so the jellyfish's place is counted from the window's
 * centre in units of the window's height, on every window, and the picture is laid there (the layer's own height:
 * container units). The motion's variables move it from that place: --jx and --jy in the same unit, --js its scale
 * about the bell.
 *
 * First its photograph at rest; then it swims: the frames of one round of its real swim, played in the same box
 * (FramePlayer), while Connect is on screen (`swimming`). The photograph is asked for like the section's other
 * pictures; the frames once the visitor is on Connect or the section before it, and never with the reduced-motion
 * preference or with Save-Data.
 */
function Jellyfish({
  still,
  frames,
  swimming,
  layerRef,
}: {
  still: Still;
  frames: FrameSet;
  swimming: boolean;
  layerRef: (layer: HTMLDivElement | null) => void;
}) {
  const mounted = useIsMounted();
  // The frames (the larger download) only from the section before Connect on, as the jellyfish's own model is.
  const near = useSectionNear(CONNECT_INDEX);
  const reduced = useReducedMotionPref();
  const [playing, setPlaying] = useState(false);
  if (!mounted) return null;
  const motion = near && !reduced && !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  return createPortal(
    <div
      ref={layerRef}
      aria-hidden
      data-connect-still
      className="pointer-events-none invisible fixed inset-0 z-[1] overflow-hidden opacity-0 [container-type:size]"
    >
      <div
        className="absolute origin-[50%_30%]"
        style={
          {
            left: `calc(50cqw + ${still.box.left}cqh)`,
            top: `calc(50cqh + ${still.box.top}cqh)`,
            width: `${still.box.width}cqh`,
            height: `${still.box.height}cqh`,
            transform: 'translate(calc(var(--jx, 0) * 1cqh), calc(var(--jy, 0) * 1cqh)) scale(var(--js, 1))',
          } as CSSProperties
        }
      >
        <SectionImage
          section="connect_page"
          src={still.src}
          alt=""
          width={still.width}
          height={still.height}
          decoding="async"
          // Under the frames once they play: the still and a frame of the swim would show beside each other.
          className={cn('block size-full max-w-none', playing && 'opacity-0')}
        />
        {motion && (
          <ErrorBoundary fallback={null} onError={captureException}>
            <FramePlayer
              frames={frames}
              playing={swimming}
              onReadyChange={setPlaying}
              className="absolute inset-0 block size-full"
            />
          </ErrorBoundary>
        )}
      </div>
    </div>,
    document.body,
  );
}

/**
 * The jellyfish's way across the laptop window during the camera's flight, read from the 3D scene by frames at
 * 1440 x 900: where its bell stood and how large it was drawn at eight points of the flight, as the offset from its
 * resting place in units of the window's height (x, y) and its scale. It comes in from the right edge, large, sweeps
 * under the copy to the lower left and rises to its place. A photograph cannot turn as the camera circles, but it
 * keeps the path and the pace. The positions already hold the camera's ease (they were read on the scroll), so the
 * tween between them is even.
 */
const FLIGHT = {
  '0%': { '--jx': 121, '--jy': 4, '--js': 1.3 },
  '7%': { '--jx': 98, '--jy': 2.6, '--js': 1.35 },
  '23%': { '--jx': 42, '--jy': 24.7, '--js': 1.5 },
  '38%': { '--jx': -14, '--jy': 34.6, '--js': 1.2 },
  '54%': { '--jx': -32.2, '--jy': 19.6, '--js': 0.94 },
  '70%': { '--jx': -17, '--jy': 4, '--js': 0.92 },
  '85%': { '--jx': -3.4, '--jy': 1.6, '--js': 1.01 },
  '100%': { '--jx': 0, '--jy': 0, '--js': 1 },
  easeEach: 'none',
} as const;

/** Laptop deck: ConnectGL's scrubbed timeline and its callbacks, with the photograph in the canvas's part. */
export function StaticDesktopConnect() {
  const setCurrentPage = useSetAtom(currentPageAtom);
  const onConnect = useAtomValue(currentPageAtom).id === NAV.connect_page.id;
  // The photograph's layer is a portal, mounted a render later than this component: the timeline is built once it
  // is there.
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);

  useGSAP(
    () => {
      if (!layer) return;
      // 1 s after Connect appears its red English words turn into Chinese, as on the original (the owner's answer 1A,
      // reversing CON-12); not with the reduced-motion preference. Leaving Connect cancels a pending turn.
      let turn: gsap.core.Tween | null = null;
      const cancelTurn = () => {
        turn?.kill();
        turn = null;
      };
      const scheduleTurn = () => {
        cancelTurn();
        if (isReducedMotion()) return;
        turn = gsap.delayedCall(1, () => {
          turn = null;
          if (jotaiStore.get(currentPageAtom).id === NAV.connect_page.id) playEnToCnAnim();
        });
      };
      const tl = gsap.timeline({
        scrollTrigger: {
          id: 'connect-page1-scroll-trigger',
          trigger: '#connect-page1',
          start: 'top bottom',
          end: 'bottom bottom',
          scrub: true,
          onEnter: () => {
            if (isLayoutRefreshing()) return;
            setCurrentPage(NAV.connect_page);
            playFooterEnterAnim();
            scheduleTurn();
          },
          onEnterBack: () => {
            if (isLayoutRefreshing()) return;
            cancelTurn();
            playFooterLeaveAnim();
          },
          onLeave: () => {
            if (isLayoutRefreshing()) return;
            playFooterEnterAnim();
            scheduleTurn();
          },
          onLeaveBack: () => {
            if (isLayoutRefreshing()) return;
            cancelTurn();
            playFooterLeaveAnim();
          },
        },
      });
      // The opening: the copy's layer fades in; then, where the canvas comes back over the page with WebGL, the
      // photograph's layer does.
      addCopyFade(tl, 0);
      tl.set(layer, FLIGHT['0%'], 0);
      tl.fromTo(layer, { autoAlpha: 0 }, { autoAlpha: 1, duration: CONNECT_LEAD }, CONNECT_LEAD);
      // The camera's flight: the photograph takes the jellyfish's way across the window, and the copy enters with it.
      tl.to(layer, { keyframes: FLIGHT, duration: CONNECT_FLIGHT, ease: EASE.linear });
      addCopyEntrance(tl);
      restAndHold(tl);
      return cancelTurn;
    },
    { dependencies: [layer] },
  );

  return (
    <Jellyfish
      still={ART.jellyfishDesktop}
      frames={FRAMES.jellyfishDesktop as FrameSet}
      swimming={onConnect}
      layerRef={setLayer}
    />
  );
}

/**
 * Phone deck: what ConnectGL does as the panel is shown and left. The contact panel opens at once, the copy fades in
 * from 0.2 s, the photograph arrives from 0.5 s in the time and with the ease of the jellyfish, and the red words turn
 * into Chinese 1 s after that entrance has played. Leaving hides all of it at once, as with the scene.
 */
export function StaticPhoneConnect() {
  const setContactOpen = useSetAtom(isMobileFooterContactShowAtom);
  const shown = useAtomValue(phoneSectionShownAtom('connect_page'));
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const [turn] = useState(createPhoneConnectTurn);

  useEffect(() => {
    if (!shown || !layer) return;
    setContactOpen(true);
    gsap.set('#mobile-connect-content', { visibility: 'visible' });
    // English visible, Chinese hidden.
    turn.reset();
    gsap.set('#mobile-connect-content .connect-text-en.text-accent', { opacity: 1 });
    gsap.set('#mobile-connect-content .connect-text-cn', { opacity: 0 });
    const tl = gsap.timeline({
      onComplete: () => {
        if (!isReducedMotion()) turn.playAfter(1, () => jotaiStore.get(phoneSectionShownAtom('connect_page')));
      },
    });
    tl.to('#mobile-connect-content', { opacity: 1, duration: PHONE.connectContent.duration }, 0.2);
    tl.fromTo(
      layer,
      { autoAlpha: 0, '--jy': 30, '--js': 1.15 },
      { autoAlpha: 1, '--jy': 0, '--js': 1, duration: PHONE.connectModel.duration, ease: PHONE.connectModel.ease },
      0.5,
    );
    return () => {
      tl.kill();
      turn.reset();
      // Hidden at once as the panel is left, as with the scene.
      gsap.set('#mobile-connect-content', { visibility: 'hidden', opacity: 0 });
      gsap.set(layer, { autoAlpha: 0 });
      setContactOpen(false);
    };
  }, [shown, layer, setContactOpen, turn]);

  return (
    <Jellyfish still={ART.jellyfishPhone} frames={FRAMES.jellyfishPhone as FrameSet} swimming={shown} layerRef={setLayer} />
  );
}
