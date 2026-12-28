'use client';

import { useEffect, useRef } from 'react';
import { useAtomValue } from 'jotai';
import { globalLoadedAtom, jotaiStore, mobileCurrentPageAtom, mobileNavOpenAtom } from '@/atoms';
import { useSectionStep } from '@/components/common/SectionPager';
import { NAV_LIST } from '@/components/nav/nav';
import { goToSection } from '@/motion/sectionController';
import { EDITABLE, GESTURE_GAP_MS, MODAL, WHEEL_TOLERANCE, modalOpen, scrollsInside, sectionKey } from '@/motion/sectionInput';
import { wheelPixels } from '@/motion/wheelDrag';

const IGNORE = '[data-no-swipe], input, textarea, select, [role="dialog"], [aria-modal="true"]';
// Horizontal carousels (Swiper) and the Presence map (touch-none, scrolls sideways) keep horizontal
// drags; a swipe that starts on them changes section only when it is clearly vertical.
const HORIZONTAL_ZONE = '.swiper, .touch-none';

/** The nearest ancestor of the target that scrolls vertically on its own, if any. */
function verticalScroller(target: Element | null): Element | null {
  let el: Element | null = target;
  while (el && el !== document.body && el !== document.documentElement) {
    const style = getComputedStyle(el);
    if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1) return el;
    el = el.parentElement;
  }
  return null;
}

/**
 * Where a scroller is, between its two ends. iOS reports positions past an end while the content bounces there (a
 * negative scrollTop at the top, more than the range at the bottom), and a swipe against an end always bounces: read
 * raw, every such swipe "scrolled", and a section whose content scrolls could not be left by a swipe at all (Insights
 * on a short phone, Connect; owner, 2026-12-24).
 */
const within = (position: number, range: number) => Math.min(Math.max(0, range), Math.max(0, position));
const elementTop = (el: Element) => within(el.scrollTop, el.scrollHeight - el.clientHeight);
const pageTop = () => within(window.scrollY, document.documentElement.scrollHeight - window.innerHeight);
/** Content this close to its end (px) is at it: a swipe towards that end changes section. */
const AT_END_PX = 8;

/**
 * Vertical swipes move through the phone experience like the arrow buttons. (Before, only the two
 * 40 px arrows, the START pill and the menu could change sections.) Content that scrolls on its
 * own (the Connect section) scrolls first; a swipe past its edge changes section.
 *
 * "Did this swipe scroll something?" is measured, not predicted. Predicting from scrollHeight broke
 * on a page a couple of pixels taller than the viewport (iOS Safari's toolbars do this routinely):
 * the body cannot scroll (overflow hidden) but the check said it could, and every swipe up was
 * swallowed.
 *
 * `enabled` is false on the other deck's mount of Home (one Home for both decks): the hook then does nothing.
 */
export function useMobileSwipe(enabled = true) {
  const step = useSectionStep();
  const stepRef = useRef(step);
  stepRef.current = step;
  const menuOpen = useAtomValue(mobileNavOpenAtom);
  const menuOpenRef = useRef(menuOpen);
  menuOpenRef.current = menuOpen;
  const currentPage = useAtomValue(mobileCurrentPageAtom);
  const pageRef = useRef(currentPage);
  pageRef.current = currentPage;

  useEffect(() => {
    if (!enabled) return;
    // MenuToggle sets this flag immediately, before its lazy sheet mounts.
    const menuOpen = () => menuOpenRef.current || document.documentElement.dataset?.menuOpen === 'true';
    const stepPage = (up: boolean, source: 'wheel' | 'key') => {
      if (pageRef.current.id === (up ? 'vision_page' : 'connect_page')) return;
      stepRef.current(up, source);
    };

    // A narrow window has the phone's fixed panels but can still receive a mouse wheel or a trackpad.
    // Keep one owner for the whole gesture, including momentum after a column reaches its edge.
    let lastWheel = -Infinity;
    let direction = 0;
    let travel = 0;
    let owner: 'native' | 'deck' | null = null;
    let reverse = 0;
    const onWheel = (event: WheelEvent) => {
      const { deltaX, deltaY, timeStamp } = event;
      if (!deltaY || Math.abs(deltaX) >= Math.abs(deltaY)) return;
      const sign = Math.sign(deltaY);
      const fresh = timeStamp - lastWheel >= GESTURE_GAP_MS;
      lastWheel = timeStamp;
      const pixels = Math.abs(wheelPixels(deltaY, event.deltaMode, window.innerHeight));
      // A small opposite tick at the end of a trackpad flick must not rearm the stream.
      reverse = direction !== sign ? reverse + pixels : 0;
      if (!fresh && direction !== sign && reverse < WHEEL_TOLERANCE) return;
      if (fresh || direction !== sign) {
        direction = sign;
        travel = fresh ? pixels : reverse;
        reverse = 0;
        owner = null;
      } else travel += pixels;
      const target = event.target instanceof Element ? event.target : null;
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        !jotaiStore.get(globalLoadedAtom) ||
        menuOpen() ||
        modalOpen() ||
        target?.closest(`${MODAL}, ${EDITABLE}, [data-no-swipe]`)
      ) {
        owner = 'native';
        return;
      }
      if (owner === 'native') return;
      if (owner === null && scrollsInside(target, deltaY)) {
        owner = 'native';
        return;
      }
      event.preventDefault();
      if (owner === 'deck') return;
      if (travel < WHEEL_TOLERANCE) return;
      owner = 'deck';
      stepPage(sign < 0, 'wheel');
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!jotaiStore.get(globalLoadedAtom) || menuOpen()) return;
      const action = sectionKey(event);
      if (!action) return;
      const dir = typeof action === 'number' ? action : action === 'Home' ? -1 : 1;
      if (scrollsInside(event.target, dir)) return;
      event.preventDefault();
      if (event.repeat) return;
      if (typeof action === 'number') stepPage(action < 0, 'key');
      else goToSection(action === 'Home' ? 0 : NAV_LIST.length - 1, 'key');
    };
    let startX = 0;
    let startY = 0;
    let scroller: Element | null = null;
    let scrollerTop = 0;
    let pageY = 0;
    let tracking = false;
    let horizontalZone = false;

    const onStart = (event: TouchEvent) => {
      tracking = false;
      if (event.touches.length !== 1 || menuOpen() || modalOpen()) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(IGNORE)) return;
      const touch = event.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      horizontalZone = Boolean(target?.closest(HORIZONTAL_ZONE));
      scroller = verticalScroller(target);
      scrollerTop = scroller ? elementTop(scroller) : 0;
      pageY = pageTop();
      tracking = true;
    };
    const onEnd = (event: TouchEvent) => {
      if (!tracking) return;
      tracking = false;
      if (menuOpen() || modalOpen()) return;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (Math.abs(dy) < 50 || Math.abs(dy) < Math.abs(dx) * (horizontalZone ? 2 : 1.3)) return;
      const dir = dy < 0 ? 'down' : 'up';
      // The swipe scrolled content (or the page): it was a scroll, not a section change. A swipe
      // against content already at its end moves nothing (but its bounce), so it changes section; so does one that
      // began within AT_END_PX of that end (the few pixels left are no scroll to the visitor).
      const moved = (from: number, to: number, range: number) => {
        if (Math.abs(to - from) <= 2) return false;
        const left = dir === 'down' ? range - from : from;
        return left > AT_END_PX;
      };
      const scrolled =
        moved(pageY, pageTop(), document.documentElement.scrollHeight - window.innerHeight) ||
        (scroller !== null && moved(scrollerTop, elementTop(scroller), scroller.scrollHeight - scroller.clientHeight));
      if (scrolled) return;
      if (pageRef.current.id === 'connect_page' && dir === 'down') return; // last section
      stepRef.current(dir === 'up', 'swipe');
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
    };
  }, [enabled]);
}
