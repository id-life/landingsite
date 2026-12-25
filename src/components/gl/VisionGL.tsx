'use client';

import { useThree, useLoader } from '@react-three/fiber';
import { PHONE } from '@/motion/original';
import { useMemo, useRef, useEffect } from 'react';
import CenterLogo from './model/vision/CenterLogo';
import DragonModel from './model/vision/DragonModel';
import gsap from 'gsap';
import { NAV_LIST } from '@/components/nav/nav';
import * as THREE from 'three';
import { Group } from 'three';
import { useGSAP } from '@gsap/react';
import { useLogoTextures } from '@/hooks/useLogoTextures';
import { fitHeroScale, LOGO_PLANE_HEIGHT, PHONE_LOGO, svgInkSize } from './model/vision/heroFit';
import { mobileCurrentPageAtom } from '@/atoms';
import { useAtomValue } from 'jotai';
import { SVGLoader } from 'three-stdlib';
import { setHeroExiting } from '@/motion/phoneHandover';
import { getSectionState } from '@/motion/sectionController';

function DesktopVisionGL() {
  const size = useThree((state) => state.size);
  const { logoEnAspectRatio } = useLogoTextures();
  const modelRef = useRef<THREE.Group>(null);

  // The wordmark (and the dragon with it) fits the frustum with a clear margin on every screen.
  const scale = useMemo(
    () => fitHeroScale(size.width / size.height, LOGO_PLANE_HEIGHT * logoEnAspectRatio, LOGO_PLANE_HEIGHT),
    [size.width, size.height, logoEnAspectRatio],
  );

  useGSAP(() => {
    // in connect page, hide dragon model
    gsap.timeline({
      scrollTrigger: {
        trigger: `#${NAV_LIST[6].id}`,
        scrub: true,
        onEnter: () => {
          if (!modelRef.current) return;
          gsap.set(modelRef.current, { visible: false });
        },
        onLeaveBack: () => {
          if (!modelRef.current) return;
          gsap.set(modelRef.current, { visible: true });
        },
      },
    });
  }, []);

  return (
    <group ref={modelRef} scale={scale}>
      <CenterLogo deck="desktop" />
      <DragonModel deck="desktop" />
    </group>
  );
}

function PhoneVisionGL() {
  const size = useThree((state) => state.size);
  const currentPage = useAtomValue(mobileCurrentPageAtom);
  const modelRef = useRef<Group>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);

  // Same frustum fit as the desktop tree, measured on the wordmark SVG MobileCenterLogo draws (the
  // loader cache returns the file it already loaded).
  const logoSvg = useLoader(SVGLoader, PHONE_LOGO.url);
  const logoInk = useMemo(() => svgInkSize(logoSvg), [logoSvg]);
  const scale = useMemo(
    () => fitHeroScale(size.width / size.height, logoInk.width * PHONE_LOGO.scale, logoInk.height * PHONE_LOGO.scale),
    [size.width, size.height, logoInk],
  );

  // The section shown before this one: the exit below plays only when leaving Mission (a load straight onto another
  // section never shows the hero).
  const previousRef = useRef(currentPage.id);
  const exitingRef = useRef(false);
  useEffect(() => {
    // A landing on another section (a deep link, or the return from /news or /podcast) is not leaving Mission: the deck
    // starts on Mission until the URL is applied after the hero loads, and the exit then flew the hero over the
    // section landed on (over Spectrum's first heading, Insights' VIEW ALL, Portfolio's header).
    const { source } = getSectionState();
    const landed = source === 'deeplink' || source === 'restore';
    const leavingMission = previousRef.current === NAV_LIST[0].id && !landed;
    previousRef.current = currentPage.id;
    exitingRef.current = false;
    setHeroExiting(false);
    if (currentPage.id === NAV_LIST[0].id) {
      // 如果存在正在执行的动画，先清除
      if (timelineRef.current) {
        timelineRef.current.kill();
      }

      // 创建新的动画时间线
      timelineRef.current = gsap.timeline();

      // 入场动画
      if (modelRef.current) {
        // 设置初始状态
        modelRef.current.position.set(0, 0, 8);
        modelRef.current.rotation.set(0, Math.PI / 2, 0);
        modelRef.current.scale.set(0.8, 0.8, 0.8);

        timelineRef.current
          .to(modelRef.current.position, {
            z: 0,
            duration: PHONE.heroIn.position,
            ease: PHONE.heroIn.positionEase,
          })
          .to(
            modelRef.current.rotation,
            {
              y: 0,
              duration: PHONE.heroIn.rotation,
              ease: PHONE.heroIn.rotationEase,
            },
            '<',
          )
          .to(
            modelRef.current.scale,
            {
              x: 1,
              y: 1,
              z: 1,
              duration: PHONE.heroIn.scale,
              ease: PHONE.heroIn.scaleEase,
            },
            '<0.1',
          );
      }
    } else {
      // 如果存在正在执行的动画，先清除
      if (timelineRef.current) {
        timelineRef.current.kill();
      }

      // 创建新的动画时间线
      timelineRef.current = gsap.timeline();

      // 出场动画
      if (modelRef.current && leavingMission) {
        timelineRef.current
          .to(modelRef.current.position, {
            y: 10,
            z: 10,
            duration: PHONE.heroOut.duration,
            ease: PHONE.heroOut.ease,
          })
          // (A Group has no opacity: the old opacity tween here only made GSAP warn, MOT-14.)
          .to(modelRef.current.rotation, { x: -Math.PI / 4, duration: PHONE.heroOut.duration, ease: PHONE.heroOut.ease }, '<');
        // The original's exit, played (MOT-05): it hid the hero in the same update that started this timeline, so the
        // wordmark and dragon never flew out and the next section's first frames were empty. They are hidden when it
        // ends instead.
        const model = modelRef.current;
        exitingRef.current = timelineRef.current.duration() > 0;
        if (exitingRef.current) setHeroExiting(true);
        timelineRef.current.eventCallback('onComplete', () => {
          exitingRef.current = false;
          model.visible = false;
          setHeroExiting(false);
        });
      }
    }

    // 清理函数
    return () => {
      if (timelineRef.current) {
        timelineRef.current.kill();
      }
      // An exit cut short has ended too: its onComplete never comes. (A tablet turned while the hero flew out swaps this
      // scene for the laptop deck's: the mark stayed set, and the canvas's ink was held back for the rest of the visit.)
      exitingRef.current = false;
      setHeroExiting(false);
    };
  }, [currentPage]);

  // Shown on Mission; elsewhere hidden, once the exit above has played (at once when there is none running).
  useEffect(() => {
    if (!modelRef.current) return;
    if (currentPage.id === NAV_LIST[0].id) {
      modelRef.current.visible = true;
    } else if (!exitingRef.current) {
      modelRef.current.visible = false;
    }
  }, [currentPage]);

  return (
    <group scale={scale}>
      <group ref={modelRef}>
        <CenterLogo deck="phone" />
        <DragonModel deck="phone" fit={scale} />
      </group>
    </group>
  );
}

/**
 * The hero scene (wordmark and dragon), one component for both decks (RWD-02; it was VisionGL and MobileVisionGL). By
 * deck: the desktop deck fits the wordmark from its texture aspect and hides the dragon on Connect through
 * ScrollTrigger; the phone deck fits from the SVG ink and runs an enter / exit timeline per section.
 */
export default function VisionGL({ deck }: { deck: 'desktop' | 'phone' }) {
  return deck === 'phone' ? <PhoneVisionGL /> : <DesktopVisionGL />;
}
