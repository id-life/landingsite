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
  type RunningMove,
  type SectionDriver,
  stepSection,
} from '@/motion/sectionController';
import { relayStepPath, type StepPath } from '@/motion/stepPath';
import { sweepStops } from '@/motion/sweepStops';
import { themeSource } from '@/motion/theme';
import { DURATION, EASE, REDUCED_FADE, SECTION_COVER } from '@/motion/tokens';
import { SECTIONS } from '@/motion/original';
import {
  commits,
  dragProgress,
  pathShare,
  releaseVelocity,
  settleSeconds,
  WHEEL_DRAG,
  wheelPixels,
  type BlankStretch,
  type DragSample,
} from '@/motion/wheelDrag';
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
 * - The wheel step follows the fingers: the travel of the gesture is the step's progress, put through the page's own
 *   scroll so the smoother trails it, and when the gesture ends it settles on the next section from the speed it had
 *   (src/motion/wheelDrag.ts). Header links cut directly to the destination, with a cover only while waiting for that
 *   section's assets. Other neighbour moves (arrows, keys, touch) use DURATION.section; other far jumps fade through
 *   a cover.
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

/**
 * The wheel step under way while it still follows the fingers (src/motion/wheelDrag.ts): the wheel handler feeds it
 * the travel of each event, towards the section it goes to.
 */
type WheelDrag = { direction: -1 | 1; feed: (delta: number, at: number) => void };
let followingDrag: WheelDrag | null = null;
/** The drag a step has just started (read through a call: the step sets it from inside the controller). */
const startedDrag = () => followingDrag;

/**
 * The scroll positions between which the screen shows nothing, on the way from a section to the one below it (the same
 * stretch on the way back). Only Spectrum has one: its page scrolls off after its pin, and the map below starts to
 * fade in only once its own page is pinned, so from the moment Spectrum's last band has left the top of the window to
 * the start of Presence's pin the screen is its background alone. Read from the layout, not as numbers: the band's
 * place and both pins move with the window.
 */
const BLANK_BELOW: Partial<Record<SectionId, () => [number, number] | null>> = {
  spectrum_page: () => {
    const leaving = ScrollTrigger.getById('spectrum-trigger');
    const entering = ScrollTrigger.getById('engagement-scroll-trigger');
    const page = document.getElementById('spectrum_page');
    const last = page?.querySelector('.spectrum-fund');
    if (!leaving || !entering || !page || !last) return null;
    const gone = leaving.end + (last.getBoundingClientRect().bottom - page.getBoundingClientRect().top);
    return entering.start > gone ? [gone, entering.start] : null;
  },
};

/** That stretch as shares of a step's path from `start` to `end` (wheelDrag's pathShare), or null when there is none. */
function blankOn(from: number, to: number, start: number, end: number): BlankStretch | null {
  const span = Math.abs(to - from) === 1 ? BLANK_BELOW[NAV_LIST[Math.min(from, to)].id as SectionId]?.() : null;
  if (!span || end === start) return null;
  return { from: (span[0] - start) / (end - start), to: (span[1] - start) / (end - start) };
}

/** A wheel step that follows the fingers, then settles (src/motion/wheelDrag.ts says why and how). */
function wheelDragMove(to: number, from: number, end: number): RunningMove {
  let path: StepPath = { start: null, end, leftRest: restOf(from) };
  let blank: BlankStretch | null = null;
  const step = { progress: 0 };
  const stepSeconds = Math.max(to, from) >= TWIN ? 3 : 2;
  const samples: DragSample[] = [];
  let travel = 0;
  let events = 0;
  let following = false;
  let tween: gsap.core.Tween | null = null;
  let releaseTimer: ReturnType<typeof setTimeout> | undefined;
  const callbacks: { onComplete: (() => void) | null; onReverseComplete: (() => void) | null } = {
    onComplete: null,
    onReverseComplete: null,
  };
  // The page's own scroll, so the smoother trails it with its lag: the damping.
  const placeOf = () => (path.start === null ? null : path.start + (path.end - path.start) * pathShare(step.progress, blank));
  const place = () => {
    const y = placeOf();
    if (y !== null) window.scrollTo(0, y);
  };
  const stopFollowing = () => {
    following = false;
    clearTimeout(releaseTimer);
    if (followingDrag === drag) followingDrag = null;
  };
  const settle = (target: 0 | 1, seconds: number) => {
    stopFollowing();
    tween?.kill();
    tween = gsap.to(step, {
      progress: target,
      duration: seconds,
      ease: WHEEL_DRAG.settleEase,
      onUpdate: place,
      onComplete: () => (target ? callbacks.onComplete : callbacks.onReverseComplete)?.(),
    });
  };
  const release = () => {
    if (!following) return;
    if (commits(travel)) settle(1, settleSeconds(step.progress, releaseVelocity(samples), stepSeconds, events));
    else settle(0, WHEEL_DRAG.returnSeconds);
  };
  const drag: WheelDrag = {
    direction: to >= from ? 1 : -1,
    feed(delta, at) {
      if (!following) return;
      travel = Math.min(WHEEL_DRAG.full, Math.max(0, travel + delta));
      events += 1;
      samples.push({ at, travel });
      if (samples.length > 60) samples.shift();
      step.progress = dragProgress(travel);
      place();
      if (step.progress >= 1) {
        // The fingers took it all the way: the section is reached (the smoother's glide follows).
        stopFollowing();
        callbacks.onComplete?.();
        return;
      }
      clearTimeout(releaseTimer);
      releaseTimer = setTimeout(release, WHEEL_DRAG.releaseMs);
    },
  };
  return {
    transition: {
      play: () => {
        path.start = window.scrollY;
        blank = blankOn(from, to, path.start, path.end);
        following = true;
        followingDrag = drag;
        releaseTimer = setTimeout(release, WHEEL_DRAG.releaseMs);
      },
      // An opposite gesture once the fingers have let go: back to the section it left.
      reverse: () => settle(0, Math.max(WHEEL_DRAG.returnSeconds, stepSeconds * WHEEL_DRAG.settleShare * step.progress)),
      kill: () => {
        stopFollowing();
        tween?.kill();
        tween = null;
      },
      eventCallback: (type, callback) => {
        callbacks[type] = callback;
      },
    },
    reversible: true,
    relayout: () => {
      const left = restOf(from);
      const landing = restOf(to);
      if (left === null || landing === null) return;
      path = relayStepPath(path, { left, to: landing }, step.progress, AT_REST_PX).path;
      blank = path.start === null ? null : blankOn(from, to, path.start, path.end);
      jumpAfterRefresh(placeOf() ?? left);
    },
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
    // The wheel (a trackpad's swipe, a mouse wheel's notch) follows the fingers, then settles.
    if (!reduced && Math.abs(to - from) <= 1 && source === 'wheel') return wheelDragMove(to, from, y);
    if (!reduced && Math.abs(to - from) <= 1) {
      // The other steps (arrows, keys, touch) tween the smoother's scrollTop (the arrows stay this quick 0.8 s scroll
      // by the owner's choice of 2026-12-22, after trying his original cut, the wheel's step and slower glides on the
      // test site): its setter renders the content at once, so the section rests when the tween ends. The tween runs
      // the step's eased progress and sets the position from it, so that a resize can move both ends of the path
      // (relayout below) and the step carries on, with its own timing, to the destination's new rest. (A tween of
      // scrollTop to y kept the old layout's y and ended there: at 125 % zoom during a step from Spectrum, about
      // 2,800 px below Presence's rest.) The start is read when the tween first renders, as GSAP read scrollTop's own.
      const place = (at: number) => smoother.scrollTop(at);
      let path: StepPath = { start: null, end: y, leftRest: restOf(from) };
      const step = { progress: 0 };
      // Into Connect by a key or a swipe: on the original these scrolled the page natively, and Connect, entered
      // without a scripted move, glided its camera along the whole path itself: 3 s at an even speed (ConnectGL's
      // onEnter, gsap.to(smoother, { scrollTop: end, duration: 3, ease: 'none' })). The step reaches the start of the
      // camera path in its own time and ease, then glides the path in those 3 s. The arrows never glided on the original.
      const glides = to === CONNECT && from === TWIN && (source === 'key' || source === 'touch');
      const tween = gsap.to(step, {
        progress: 1,
        duration: glides ? DURATION.section + SECTIONS.connectGlide : DURATION.section,
        ease: glides
          ? glideEase(() => {
              const camera = ScrollTrigger.getById('connect-page1-scroll-trigger');
              if (!camera || path.start === null || path.end === path.start) return 0;
              return Math.min(1, Math.max(0, (camera.start - path.start) / (path.end - path.start)));
            })
          : EASE.inOut,
        paused: true,
        onStart: () => {
          path.start = smoother.scrollTop();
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
      const pixels = wheelPixels(event.deltaY, event.deltaMode, window.innerHeight);
      // A step that still follows the fingers takes every event, back and forth (wheelDragMove).
      if (followingDrag) {
        event.preventDefault();
        lastWheelAt = now;
        followingDrag.feed(pixels * followingDrag.direction, now);
        return;
      }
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
      travelled += pixels;
      if (Math.abs(travelled) < WHEEL_TOLERANCE) return;
      armed = false;
      stepSection(sign as -1 | 1, 'wheel');
      // The step has begun: it starts from the travel that began it.
      startedDrag()?.feed(Math.abs(travelled), now);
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
