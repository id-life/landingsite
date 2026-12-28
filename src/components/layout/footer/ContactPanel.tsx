'use client';

import { isMobileFooterContactShowAtom, isSubscribeShowAtom } from '@/atoms/footer';
import { FloatingPortal } from '@floating-ui/react';
import { useAtom, useAtomValue } from 'jotai';
import { AnimatePresence, motion } from 'motion/react';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';
import FooterContactContent from './FooterContactContent';
import { DURATION } from '@/motion/tokens';
import { CHROME } from '@/motion/original';

export default function ContactPanel() {
  const subscribeRef = useRef<HTMLDivElement | null>(null);
  const [isSubscribeShow, setIsSubscribeShow] = useAtom(isMobileFooterContactShowAtom);
  const pathname = usePathname();
  // The folded Connect button gives way to an open SUBSCRIBE sheet, which covers the bottom of the screen.
  const subscribeOpen = useAtomValue(isSubscribeShowAtom);
  const isConnectPage = pathname === '/connect';

  const handleClickOutside = useCallback(
    (event: MouseEvent) => {
      if (subscribeRef.current && !subscribeRef.current.contains(event.target as Node)) {
        setIsSubscribeShow(false);
      }
    },
    [setIsSubscribeShow],
  );

  // Publish the open panel's height so the Connect text box above it ends where the panel starts
  // (--connect-panel-h, read by MobileConnectSinglePage). A callback ref: AnimatePresence mounts the panel
  // after the previous child's exit, so it is not there yet when isSubscribeShow turns true.
  const panelObserverRef = useRef<ResizeObserver | null>(null);
  const panelRef = useCallback((el: HTMLDivElement | null) => {
    subscribeRef.current = el;
    panelObserverRef.current?.disconnect();
    panelObserverRef.current = null;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      // Its height plus its lift off the bottom (it floats above the section arrows and the player).
      const lift = parseFloat(getComputedStyle(el).bottom) || 0;
      document.documentElement.style.setProperty('--connect-panel-h', `${el.offsetHeight + lift}px`);
    });
    observer.observe(el);
    panelObserverRef.current = observer;
  }, []);

  useEffect(() => {
    if (isSubscribeShow) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [handleClickOutside, isSubscribeShow]);

  return (
    <FloatingPortal>
      <AnimatePresence mode="wait">
        {isSubscribeShow ? (
          <motion.div
            key="expanded"
            // It sits above the row of the section arrows and the player (they were under its last line, so the
            // Previous arrow could not be tapped). On a phone in landscape its content is in two columns
            // (landscapeColumns) so that it fits; should it still be taller than the room (a very low window), it
            // stops at the header (whose height the header publishes) and scrolls, instead of running under it.
            ref={panelRef}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={CHROME.contactPanel}
            className="page-footer fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[102] border-2 border-white bg-white/20 p-5 backdrop-blur-xl shortScreen:max-h-[calc(100svh_-_var(--site-header-h,4.5rem)_-_4.75rem_-_env(safe-area-inset-bottom))] shortScreen:overflow-y-auto"
          >
            <FooterContactContent landscapeColumns />
          </motion.div>
        ) : isConnectPage && !subscribeOpen ? (
          <motion.div
            key="collapsed"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: DURATION.fast, ease: CHROME.contactButtonEase }}
            onClick={() => setIsSubscribeShow(true)}
            className="group fixed bottom-6.5 left-5 z-[90] flex h-9 cursor-pointer items-center justify-center gap-1 py-0.5 pl-3 pr-1.5 font-text text-base/5 font-semibold tap-area hover:opacity-80"
          >
            {/* Border SVG with top-left cut corner */}
            <svg className="absolute inset-0" viewBox="0 0 100 36" fill="none" preserveAspectRatio="none">
              <path d="M10 1H99V35H1V10L10 1Z" stroke="var(--color-accent)" strokeWidth="2" />
            </svg>
            <span className="relative text-sm/5 text-accent">Connect</span>
            {/* Right chevron arrow */}
            <svg className="relative -mt-px size-4" viewBox="0 0 16 16" fill="none">
              <path
                d="M6 4L10 8L6 12"
                stroke="var(--color-accent)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </FloatingPortal>
  );
}
