import { mobileCurrentThemeAtom, mobileThemeTransitioningAtom } from '@/atoms';
import { PHONE } from '@/motion/original';
import { BACKGROUND_COLORS, BackgroundTheme } from '@/constants/config';
import { themeSource } from '@/motion/theme';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { useAtom } from 'jotai';
import { useRef } from 'react';

export function useMobileThemeTransition() {
  const [currentTheme, setCurrentTheme] = useAtom(mobileCurrentThemeAtom);
  const [isTransitioning, setIsTransitioning] = useAtom(mobileThemeTransitioningAtom);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const { contextSafe } = useGSAP();

  // instant: apply the theme without a transition (and without isTransitioning, which makes
  // mobileNavChange ignore requests), e.g. on mount, while the loader still covers the page.
  const transitionToTheme = contextSafe((theme: BackgroundTheme, { instant = false }: { instant?: boolean } = {}) => {
    // On the background layer, mirrored onto the elements that read the theme (src/motion/theme.ts), not on <html>,
    // where every frame of a turn restyled the whole document.
    const source = themeSource();

    if (instant) {
      timelineRef.current?.kill();
      timelineRef.current = null;
      gsap.set('.base-background2', { opacity: 0 });
      gsap.set(source, BACKGROUND_COLORS[theme]);
      setCurrentTheme(theme);
      return;
    }

    // 如果有正在进行的动画，先清除它
    if (timelineRef.current) {
      timelineRef.current.kill();
    }

    // 创建新的timeline
    const tl = gsap.timeline({
      onStart: () => {
        setIsTransitioning(true);
      },
      onComplete: () => {
        setIsTransitioning(false);
        timelineRef.current = null;
        setCurrentTheme(theme);
      },
    });

    timelineRef.current = tl;

    // 执行主题切换动画
    tl.set('.base-background2', { opacity: 0 }).to(source, {
      ...BACKGROUND_COLORS[theme],
      duration: PHONE.themeTurn.duration,
    });
  });

  return {
    currentTheme,
    isTransitioning,
    transitionToTheme,
  };
}
