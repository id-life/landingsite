import VisionDecorationBottomScrollSVG from '@/../public/svgs/vision/vision-decoration-2.svg?component';
import { navigateToAtom } from '@/atoms';
import { cn } from '@/utils';
import { useSetAtom } from 'jotai';
import { NAV_LIST } from '../nav/nav';
import { useRef, useEffect } from 'react';
import gsap from 'gsap';
import { EASE, LOOP } from '@/motion/tokens';
import { useReducedMotionPref } from '@/motion/preference';

interface ScrollButtonProps {
  className?: string;
}

export default function ScrollButton({ className }: ScrollButtonProps) {
  const setNavigateTo = useSetAtom(navigateToAtom);
  const reduced = useReducedMotionPref();
  const rippleRef1 = useRef<HTMLSpanElement>(null);
  const rippleRef2 = useRef<HTMLSpanElement>(null);
  const rippleRef3 = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const ripple1 = rippleRef1.current;
    const ripple2 = rippleRef2.current;
    const ripple3 = rippleRef3.current;

    // Reduced motion (MOT-02): the button without its ripple loop.
    if (!ripple1 || !ripple2 || !ripple3 || reduced) return;

    // 创建循环动画
    const createRippleAnim = (el: HTMLElement, delay: number) => {
      gsap.to(el, {
        // 9.875 x 4.75 of the 7.625 x 2.5 box, as before, measured from the box (it has px floors on tablets).
        width: (el.parentElement?.offsetWidth ?? 0) * (9.875 / 7.625),
        height: (el.parentElement?.offsetHeight ?? 0) * (4.75 / 2.5),
        opacity: 0,
        duration: LOOP.ripple,
        delay,
        repeat: -1,
        ease: EASE.linear,
        onStart: () => {
          gsap.set(el, { width: 0, height: 0, opacity: 1 });
        },
      });
    };

    // 为每个波纹设置不同的延迟
    createRippleAnim(ripple1, 0);
    createRippleAnim(ripple2, 0.6);
    createRippleAnim(ripple3, 1.2);

    return () => {
      gsap.killTweensOf([ripple1, ripple2, ripple3]);
      // (Not on ripples that have left the page with the button: clearing reads each one's computed style.)
      const left = [ripple1, ripple2, ripple3].filter((ripple) => ripple.isConnected);
      if (left.length) gsap.set(left, { clearProps: 'all' });
    };
  }, [reduced]);

  return (
    // A real button (it was a clickable div), drawn at the original size on every pointer; on touch screens a 44 px hit
    // area around it (tap-area) instead of a bigger pill (RWD-06). The pill is sized in em of its label, so it keeps
    // the original proportions where the label's 12 px floor makes the text larger than the scaled original.
    <button
      type="button"
      className={cn('pointer-events-auto relative z-10 cursor-pointer tap-area', className)}
      onClick={() => setNavigateTo(NAV_LIST[1])}
    >
      <span className="relative block h-[2.5em] w-[7.625em] font-button text-base/4 font-bold">
        <span ref={rippleRef1} className="scroll-button-ripple-init block" />
        <span ref={rippleRef2} className="scroll-button-ripple-init block" />
        <span ref={rippleRef3} className="scroll-button-ripple-init block" />
        <span className="flex-center absolute inset-0 gap-[0.375em] rounded-full bg-tone-750">
          <VisionDecorationBottomScrollSVG className="h-[1.875em] w-[1.5em] fill-white" />
          <span className="uppercase text-white">SCROLL</span>
        </span>
      </span>
    </button>
  );
}
