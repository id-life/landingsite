import VisionDecorationBottomScrollSVG from '@/../public/svgs/vision/vision-decoration-2.svg?component';
import { navigateToAtom } from '@/atoms';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useMobileNavigation } from '@/hooks/useMobileNavigation';
import { cn } from '@/utils';
import gsap from 'gsap';
import { useSetAtom } from 'jotai';
import { useCallback, useEffect, useRef } from 'react';
import { NAV_LIST } from '../nav/nav';
import { EASE, LOOP } from '@/motion/tokens';
import { useReducedMotionPref } from '@/motion/preference';
import { playAtCalmPace } from '@/motion/calmPace';

interface StartButtonProps {
  className?: string;
}

/**
 * START on the first screen of the paged deck (phones): it enters the deck at its next section. The desktop deck's
 * first screen has SCROLL (ScrollButton) instead, with its own label and drawing, so they stay two parts (RWD-02).
 */
export default function StartButton({ className }: StartButtonProps) {
  const setNavigateTo = useSetAtom(navigateToAtom);
  const reduced = useReducedMotionPref();
  const rippleRef1 = useRef<HTMLDivElement>(null);
  const rippleRef2 = useRef<HTMLDivElement>(null);
  const rippleRef3 = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const { mobileNavChange } = useMobileNavigation();

  const onClick = useCallback(() => {
    if (isMobile) {
      mobileNavChange(NAV_LIST[1]);
    } else {
      setNavigateTo(NAV_LIST[1]);
    }
  }, [isMobile, mobileNavChange, setNavigateTo]);

  useEffect(() => {
    const ripple1 = rippleRef1.current;
    const ripple2 = rippleRef2.current;
    const ripple3 = rippleRef3.current;

    // Reduced motion (MOT-02): the button without its ripple loop.
    if (!ripple1 || !ripple2 || !ripple3 || reduced) return;

    const ripples = gsap.timeline({ paused: true });
    // 创建循环动画
    const createRippleAnim = (el: HTMLElement, delay: number) => {
      ripples.to(
        el,
        {
          width: '9.875rem',
          height: '4.75rem',
          opacity: 0,
          duration: LOOP.ripple,
          repeat: -1,
          ease: EASE.linear,
          onStart: () => {
            gsap.set(el, { width: 0, height: 0, opacity: 1 });
          },
        },
        delay,
      );
    };

    // 为每个波纹设置不同的延迟
    createRippleAnim(ripple1, 0);
    createRippleAnim(ripple2, 0.6);
    createRippleAnim(ripple3, 1.2);
    const stop = playAtCalmPace(ripples);

    return () => {
      stop();
      ripples.kill();
      // (Not on ripples that have left the page with the button: clearing reads each one's computed style.)
      const left = [ripple1, ripple2, ripple3].filter((ripple) => ripple.isConnected);
      if (left.length) gsap.set(left, { clearProps: 'all' });
    };
  }, [reduced]);

  return (
    // A named control (RWD-06; it was a clickable div): role button, keyboard Enter and Space, a 44 px box on touch
    // screens. Kept a div so the START label can stay a paragraph.
    <div
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onClick();
      }}
      className={cn('pointer-events-auto z-10 flex cursor-pointer items-center tap', className)}
      onClick={onClick}
    >
      <div className="relative h-10 w-[7.625rem]">
        <div ref={rippleRef1} className="scroll-button-ripple-init" />
        <div ref={rippleRef2} className="scroll-button-ripple-init" />
        <div ref={rippleRef3} className="scroll-button-ripple-init" />
        <div className="flex-center absolute inset-0 gap-1.5 rounded-full bg-tone-750">
          <VisionDecorationBottomScrollSVG className="h-7.5 w-6 fill-white" />
          <p className="font-button text-body font-bold uppercase leading-none text-white">START</p>
        </div>
      </div>
    </div>
  );
}
