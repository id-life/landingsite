'use client';

import gsap from 'gsap';
import { ScrollSmoother } from 'gsap/ScrollSmoother';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useEffect } from 'react';
import { currentPageAtom } from '@/atoms';
import { jotaiStore } from '@/atoms/store';
import { NAV_LIST, type SectionId } from '@/components/nav/nav';
import { isReducedMotion, onReducedMotionChange } from '@/motion/preference';
import {
  canStepSection,
  goToSection,
  isSectionMoving,
  registerSectionDriver,
  type SectionDriver,
  stepSection,
} from '@/motion/sectionController';
import { relayStepPath, type StepPath } from '@/motion/stepPath';
import { sweepStops } from '@/motion/sweepStops';
import { themeSource } from '@/motion/theme';
import { DURATION, EASE, GSAP_DEFAULT, REDUCED_FADE, SECTION_COVER } from '@/motion/tokens';
import { SECTIONS } from '@/motion/original';
import { arrowFeel } from '@/motion/arrowFeel';
import { coverHoldFor } from '@/motion/coverHold';
import { SMOOTHER_LAG, THEME_TRANSITIONS } from '@/utils/gsap-config';
import { getRestScroll } from '@/utils/section-step';

/**
 * The desktop deck's side of the section controller (MOT-01), mounted once in Home: the driver (rest poses,
 * transitions, the far-jump cover) and the inputs (wheel, keys, touch on tablets that get this tree).
 *
 * - One gesture is one step: a wheel gesture steps on its first 10 px and re-arms only after 200 ms without
 *   wheel events (GSAP Observer's onStop), or when it turns around, however long its momentum lasts and however
 *   long the transition takes. Input is never dropped: a gesture during a transition either continues it (same
 *   direction) or reverses it.
 * - The desktop wheel uses the original 2 s scroll (3 s around Digital Twin and Connect). Header links
 *   cut directly to the destination, with a cover only while waiting for that section's assets. Other
 *   neighbour moves use DURATION.section; other far jumps fade through a cover.
 * - The nav is never dimmed or disabled.
 */
const GESTURE_GAP_MS = 200;
const WHEEL_TOLERANCE = 10;
const AT_REST_PX = 8;

const MODAL = '[role="dialog"], [aria-modal="true"]';
const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="slider"], [role="textbox"]';
const ACTIVATABLE = 'button, a[href], [role="button"], summary';

const KEY_STEPS: Record<string, -1 | 1> = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 };

const restOf = (index: number) => getRestScroll(NAV_LIST[index].id as SectionId);

/** A modal dialog (the SUBSCRIBE popup) is open: the deck behind it takes no input. */
const modalOpen = () => document.querySelector('[aria-modal="true"]') !== null;

/** The section whose rest pose is nearest the current scroll position. */
function viewIndex() {
  const y = window.scrollY;
  let best = 0;
  let bestDistance = Infinity;
  NAV_LIST.forEach((_, i) => {
    const rest = restOf(i);
    if (rest === null) return;
    const distance = Math.abs(y - rest);
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
}

/** The nearest ancestor that scrolls vertically and can still move in the direction of deltaY. */
function scrollsInside(target: EventTarget | null, deltaY: number) {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    const style = getComputedStyle(el);
    if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1) {
      if (deltaY > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
    }
    el = el.parentElement;
  }
  return false;
}

/** True when the element (or an ancestor) scrolls vertically on its own. */
function inVerticalScroller(target: EventTarget | null) {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    const style = getComputedStyle(el);
    if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1) return true;
    el = el.parentElement;
  }
  return false;
}

let cover: HTMLDivElement | null = null;
function getCover() {
  if (cover?.isConnected) return cover;
  cover = document.createElement('div');
  cover.setAttribute('aria-hidden', 'true');
  cover.dataset.sectionCover = '';
  // Under the fixed nav (z-50), over the sections and canvases.
  Object.assign(cover.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '45',
    pointerEvents: 'none',
    opacity: '0',
    visibility: 'hidden',
  });
  document.body.appendChild(cover);
  return cover;
}

function themeColour(index: number) {
  const theme = THEME_TRANSITIONS[NAV_LIST[index].id as keyof typeof THEME_TRANSITIONS] as Record<string, string> | undefined;
  return theme?.['--background'] ?? getComputedStyle(themeSource()).getPropertyValue('--background').trim();
}

/**
 * Put the view at y at once: the smoother's own setter moves the content with the scroll, with no lag. Across
 * several sections it passes through each rest on the way (sweepStops), in one synchronous run, so the scrubbed
 * timelines that share the theme, the dotted background and the hero canvas are taken back in the order a scroll
 * takes them: the destination's look at rest is the same from every origin.
 */
function jumpTo(y: number) {
  const smoother = ScrollSmoother.get();
  if (!smoother) return;
  const rests = NAV_LIST.map((_, i) => restOf(i)).filter((rest): rest is number => rest !== null);
  for (const stop of sweepStops(smoother.scrollTop(), y, rests)) {
    // The native scroll first: scrollTop() updates the triggers before it moves the native scroll, which is where
    // ScrollTrigger reads the direction from and where the smoother's own trigger reads its position. Moved after,
    // the first update of a jump up was taken as going down, and the native scroll event that follows replayed the
    // last range (with reduced motion every jump of two sections up was wrong).
    window.scrollTo(0, stop);
    smoother.scrollTop(stop);
  }
}

/**
 * Put the view at y after a resize. ScrollTrigger's refresh has re-rendered every section timeline in its own order,
 * and the ones that share the theme can be left with another section's look (Digital Twin and Connect came out
 * black-red after 1440x900 became 1280x720). So the deck runs up to the top and down to y, stop by stop, as a deep
 * link does from the top: one synchronous run, before anything is drawn.
 */
function jumpAfterRefresh(y: number) {
  jumpTo(0);
  jumpTo(y);
}

const PRESENCE = NAV_LIST.findIndex((item) => item.id === 'engagement_page');
const TWIN = NAV_LIST.findIndex((item) => item.id === 'twin_page');
const CONNECT = NAV_LIST.findIndex((item) => item.id === 'connect_page');

/**
 * The ease of a step into Connect that ends in the camera's glide: the first DURATION.section of the tween brings the
 * view to the start of the camera path (`before()`, that point as a share of the whole path) with the step's own
 * ease-in-out, the rest (SECTIONS.connectGlide) moves along the camera path at an even speed.
 */
function glideEase(before: () => number) {
  const inOut = gsap.parseEase(EASE.inOut);
  const lead = DURATION.section / (DURATION.section + SECTIONS.connectGlide);
  return (t: number) => {
    const share = before();
    if (t < lead) return share * inOut(t / lead);
    return share + (1 - share) * ((t - lead) / (1 - lead));
  };
}

const desktopDriver: SectionDriver = {
  tree: 'desktop',
  current: viewIndex,
  stepTarget(dir) {
    const index = viewIndex();
    const rest = restOf(index);
    const y = window.scrollY;
    // Off the rest pose (the footer below Connect, a dragged scrollbar): first back to the section's own rest.
    if (rest !== null && Math.abs(y - rest) > AT_REST_PX && (dir > 0 ? y < rest : y > rest)) return index;
    const next = index + dir;
    return next >= 0 && next < NAV_LIST.length ? next : null;
  },
  move(to, { from, source }) {
    const y = restOf(to);
    const smoother = ScrollSmoother.get();
    if (y === null || !smoother) return null;
    gsap.killTweensOf([window, smoother]);
    if (source === 'deeplink' || source === 'layout') {
      if (source === 'layout') jumpAfterRefresh(y);
      else jumpTo(y);
      return null;
    }
    const reduced = isReducedMotion();
    if (source === 'nav' || source === 'menu') {
      jumpTo(y);
      const ready = coverHoldFor(to);
      if (!ready) return null;
      const el = getCover();
      gsap.killTweensOf(el);
      gsap.set(el, { backgroundColor: themeColour(to), opacity: 1, visibility: 'visible' });
      const reveal = gsap.timeline({ paused: true });
      reveal.call(() => {
        reveal.pause();
        void ready.then(() => {
          if (reveal.eventCallback('onComplete')) reveal.resume();
        });
      });
      reveal.to(el, { opacity: 0, duration: reduced ? REDUCED_FADE : SECTION_COVER.fade });
      reveal.set(el, { visibility: 'hidden' });
      // The view is already at the destination, under the cover: a resize puts it on the destination's new rest.
      return {
        transition: reveal,
        reversible: false,
        relayout: () => {
          const rest = restOf(to);
          if (rest !== null) jumpAfterRefresh(rest);
        },
      };
    }
    if (!reduced && Math.abs(to - from) <= 1) {
      // The wheel moves the page's own scroll position, as the original's step did (gsap.to(window, scrollTo)): the
      // smoother follows it with its 0.8 s lag, so the view and the scrubbed entrances trail the step and come to
      // rest in a glide about 0.4 s after it (0.3 s around Digital Twin and Connect). Other steps (arrows, keys,
      // touch) tween the smoother's scrollTop: its setter renders the content at once, so the section rests when the
      // tween ends. Either way the tween runs the step's eased progress and sets the position from it, so that a
      // resize can move both ends of the path (relayout below) and the step carries on, with its own timing, to the
      // destination's new rest. (A tween of scrollTop to y kept the old layout's y and ended there: at 125 % zoom
      // during a step from Spectrum, about 2,800 px below Presence's rest.) The start is read when the tween first
      // renders, as GSAP read scrollTop's own start: for the wheel the scroll position, not the view still gliding.
      // An arrow click (and SCROLL) moves by the owner's chosen feel (src/motion/arrowFeel.ts): 'damped' and 'wheel'
      // move the scroll position like the wheel, 'coast' the view itself.
      const feel = source === 'arrow' ? arrowFeel() : null;
      const wheelStep = source === 'wheel' || feel === 'wheel';
      const trails = wheelStep || feel === 'damped';
      const place = (at: number) => {
        if (trails) window.scrollTo(0, at);
        else smoother.scrollTop(at);
      };
      let path: StepPath = { start: null, end: y, leftRest: restOf(from) };
      const step = { progress: 0 };
      // Into Connect by a key or a swipe: on the original these scrolled the page natively, and Connect, entered
      // without a scripted move, glided its camera along the whole path itself: 3 s at an even speed (ConnectGL's
      // onEnter, gsap.to(smoother, { scrollTop: end, duration: 3, ease: 'none' })). The step reaches the start of the
      // camera path in its own time and ease, then glides the path in those 3 s. The wheel (its own 3 s step) and the
      // arrows never glided on the original.
      const glides = !trails && to === CONNECT && from === TWIN && (source === 'key' || source === 'touch');
      // 'coast': his arrows until 2025-04. His click set the scroll to the next section at once
      // (smoother.scrollTo(id, true)) and the smoother, then at smooth: 1, glided the view there. That glide is the
      // smoother's own scrub, 1 s on GSAP's expo.out, played here on the view. On today's deck (sections 2,300 to
      // 5,250 px apart) it reads as a cut: 90 % of the way in 0.34 s.
      const coasts = feel === 'coast';
      const tween = gsap.to(step, {
        progress: 1,
        duration: wheelStep
          ? Math.max(to, from) >= TWIN
            ? 3
            : 2
          : feel === 'damped'
            ? SECTIONS.arrowDamped.duration
            : glides
              ? DURATION.section + SECTIONS.connectGlide
              : coasts
                ? SECTIONS.arrowGlide.duration
                : DURATION.section,
        // Presence → Digital Twin by wheel plays the original's ease for that step (it named none: GSAP's own
        // power1.out, which starts moving at once). Ease-in-out over 3 s moved only ~3 % in the first 0.6 s, so the
        // wheel seemed to do nothing and the step felt 0.5–1 s slower than the others.
        ease: glides
          ? glideEase(() => {
              const camera = ScrollTrigger.getById('connect-page1-scroll-trigger');
              if (!camera || path.start === null || path.end === path.start) return 0;
              return Math.min(1, Math.max(0, (camera.start - path.start) / (path.end - path.start)));
            })
          : wheelStep && from === PRESENCE && to === TWIN
            ? GSAP_DEFAULT.ease
            : feel === 'damped'
              ? SECTIONS.arrowDamped.ease
              : coasts
                ? SECTIONS.arrowGlide.ease
                : EASE.inOut,
        paused: true,
        onStart: () => {
          path.start = trails ? window.scrollY : smoother.scrollTop();
        },
        onUpdate: () => {
          if (path.start !== null) place(path.start + (path.end - path.start) * step.progress);
        },
      });
      return {
        transition: tween,
        reversible: true,
        relayout: () => {
          const left = restOf(from);
          const end = restOf(to);
          if (left === null || end === null) return;
          const relaid = relayStepPath(path, { left, to: end }, step.progress, AT_REST_PX);
          path = relaid.path;
          jumpAfterRefresh(relaid.y);
        },
      };
    }
    const el = getCover();
    // A cover fade still running from an interrupted jump. (Not overwrite: true on the tween below: GSAP applies it
    // when the tween first renders and would kill this timeline's own fade-out of the same element.)
    gsap.killTweensOf(el);
    // Reduced motion (MOT-02): every change, neighbours included, is this crossfade at REDUCED_FADE: no movement,
    // no hold (the tokens read 0), done within about 0.2 s.
    const fade = reduced ? REDUCED_FADE : SECTION_COVER.fade;
    // Where the jump under the cover lands; a resize before it moves it to the section's new rest (relayout below).
    let landing = y;
    let jumped = false;
    const tl = gsap.timeline({ paused: true });
    tl.set(el, { backgroundColor: themeColour(to), visibility: 'visible' });
    tl.to(el, { opacity: 1, duration: fade, ease: EASE.out });
    tl.call(() => {
      jumped = true;
      jumpTo(landing);
    });
    // A section may keep the cover until it is ready (src/motion/coverHold.ts; the Digital Twin until its avatar is
    // drawn, within a limit). The jump resumes only if it is still the controller's move: a newer move clears its
    // callbacks and kills it.
    tl.call(() => {
      const hold = coverHoldFor(to);
      if (!hold) return;
      tl.pause();
      void hold.then(() => {
        if (tl.eventCallback('onComplete')) tl.resume();
      });
    });
    // A short hold so the sections and canvases under the cover render the new position before it lifts.
    tl.to(el, { opacity: 0, duration: fade, ease: EASE.inOut }, `+=${DURATION.micro}`);
    tl.set(el, { visibility: 'hidden' });
    return {
      transition: tl,
      reversible: false,
      relayout: () => {
        landing = restOf(to) ?? landing;
        // Before the jump the view is still on the section it leaves, under the cover as it fades in.
        const at = jumped ? landing : restOf(from);
        if (at !== null) jumpAfterRefresh(at);
      },
    };
  },
  settle(index) {
    jotaiStore.set(currentPageAtom, NAV_LIST[index]);
  },
  interrupt() {
    if (!cover || cover.style.visibility === 'hidden') return;
    const el = cover;
    gsap.killTweensOf(el);
    gsap.to(el, {
      opacity: 0,
      duration: SECTION_COVER.fade,
      ease: EASE.out,
      onComplete: () => gsap.set(el, { visibility: 'hidden' }),
    });
  },
};

/** The desktop deck's section driver and inputs. `enabled` is false on the other deck's mount of Home (one Home for both decks): the hook then does nothing. */
export function useDesktopSections(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const unregister = registerSectionDriver(desktopDriver);
    // A change of the system setting takes the smoother's glide away (and back) without a reload (MOT-02).
    const offPreference = onReducedMotionChange((reduced) =>
      ScrollSmoother.get()?.smooth(reduced ? SMOOTHER_LAG.reduced : SMOOTHER_LAG.full),
    );
    // A refresh re-measures the page and the smoother then glides its content from where its own position was
    // recorded to the scroll position. On a return with Back (or Forward) from a content page, the smoother's first
    // refresh runs a frame after the address was applied, and its content stood at 0.81 of the page as measured
    // before the pins were counted, the scroll at 0.30 of the page measured after: the content glided through
    // Portfolio and Mission and back, repainting their themes and, through the sections' callbacks, the address,
    // for up to a second. The deck at rest is already where it must be, so the glide is finished at once.
    const onRefresh = () => {
      if (isSectionMoving()) return;
      ScrollSmoother.get()?.scrollTrigger?.getTween()?.progress(1);
    };
    ScrollTrigger.addEventListener('refresh', onRefresh);

    // ---- wheel: one gesture, one step ----
    let lastWheelAt = -Infinity;
    let gestureSign = 0;
    let armed = true;
    let consumed = false;
    let travelled = 0;
    const onWheel = (event: WheelEvent) => {
      if (event.defaultPrevented || event.ctrlKey) return; // ctrl + wheel is a trackpad pinch (zoom)
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.deltaY === 0) return; // horizontal swipes
      const target = event.target instanceof Element ? event.target : null;
      if (modalOpen() || target?.closest(MODAL) || scrollsInside(target, event.deltaY)) return;
      const sign = Math.sign(event.deltaY);
      // The event's own timestamp, not the time the handler runs: on a busy main thread a continuous stream can
      // reach the handler in bursts with long gaps that are not in the gesture.
      const now = event.timeStamp;
      if (now - lastWheelAt >= GESTURE_GAP_MS || sign !== gestureSign) {
        armed = true;
        consumed = canStepSection(sign as -1 | 1);
        travelled = 0;
      }
      lastWheelAt = now;
      gestureSign = sign;
      if (!consumed) return; // nothing to step to (the footer below Connect): the browser scrolls
      event.preventDefault();
      if (!armed) return;
      travelled += event.deltaY;
      if (Math.abs(travelled) < WHEEL_TOLERANCE) return;
      armed = false;
      stepSection(sign as -1 | 1, 'wheel');
    };

    // ---- keys ----
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (modalOpen() || target?.closest(EDITABLE) || target?.closest(MODAL)) return;
      let handled = false;
      if (event.key === 'Home') handled = goToSection(0, 'key');
      else if (event.key === 'End') handled = goToSection(NAV_LIST.length - 1, 'key');
      else {
        let dir = KEY_STEPS[event.key];
        if (!dir && event.key === ' ') {
          // A key pressed on a focused control belongs to the control. Space activates a button; on a link it does
          // nothing, as on the original (its default, scrolling the page, would move the deck).
          if (target?.closest('a[href]')) {
            event.preventDefault();
            return;
          }
          if (target?.closest(ACTIVATABLE)) return;
          dir = event.shiftKey ? -1 : 1;
        }
        if (!dir) return;
        handled = stepSection(dir, 'key');
      }
      if (handled) event.preventDefault();
    };

    // ---- touch (tablets get this tree): a vertical swipe is one step ----
    const coarse = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    let nativeScroll = false;
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        tracking = false;
        return;
      }
      const touch = event.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      tracking = true;
      const target = event.target instanceof Element ? event.target : null;
      if (modalOpen() || target?.closest(MODAL)) {
        tracking = false;
        return;
      }
      nativeScroll = inVerticalScroller(target) || Boolean(target?.closest('[data-native-touch]'));
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!tracking || nativeScroll || event.touches.length !== 1) return;
      const touch = event.touches[0];
      // Vertical drags belong to section stepping; horizontal ones (carousels, the map) stay native.
      if (Math.abs(touch.clientY - startY) > Math.abs(touch.clientX - startX) && event.cancelable) event.preventDefault();
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (!tracking) return;
      tracking = false;
      if (nativeScroll || modalOpen()) return;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (Math.abs(dy) < 40 || Math.abs(dy) < Math.abs(dx) * 1.2) return;
      const dir = dy < 0 ? 1 : -1;
      if (stepSection(dir, 'touch')) return;
      // Nothing to step to (the footer): scroll it like a page.
      const smoother = ScrollSmoother.get();
      const distance = dir * window.innerHeight * 0.85;
      if (smoother) smoother.scrollTo(smoother.scrollTop() + distance, true);
      else window.scrollBy({ top: distance, behavior: 'smooth' });
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    if (coarse) {
      window.addEventListener('touchstart', onTouchStart, { passive: true });
      window.addEventListener('touchmove', onTouchMove, { passive: false });
      window.addEventListener('touchend', onTouchEnd, { passive: true });
    }
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      ScrollTrigger.removeEventListener('refresh', onRefresh);
      unregister();
      offPreference();
      cover?.remove();
      cover = null;
    };
  }, [enabled]);
}
