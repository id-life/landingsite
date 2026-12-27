'use client';

import { useSyncExternalStore } from 'react';
import { onPhoneDeck } from './entranceHold';

/**
 * The experience's motion runtime (MOT-03): one switch that pauses every loop of the experience at once.
 *
 * - After IDLE_MS without pointer, key, wheel or touch input on a visible page, and while the tab is hidden, the
 *   experience is paused: the GSAP ticker sleeps (it also drives the WebGL canvases, see FrameDriver, and every
 *   tween, ScrollTrigger and ScrollSmoother), every particle sketch stops looping, and registered loops (the audio
 *   visualiser) stop. Nothing requests an animation frame while paused.
 * - The next input (or the tab becoming visible again) resumes everything where it was. So does anything else that
 *   asks the page to show something new (wakeMotion): every section change the controller is asked for, whatever
 *   its source (the browser's Back and Forward reach the page as none of the inputs above; after a minute of reading
 *   they arrived on a page that had stopped drawing), and the browser's own events that change what is shown
 *   without an input: popstate, pageshow (a page restored from the back/forward cache), resize and orientationchange
 *   (the layout changes under the ticker), focusin (focus moved by a script or an assistive technology, which can
 *   scroll the deck). A track of the player starting or stopping does not wake it: music playing is no exception to
 *   the minute, and what a track change shows in the player needs no animation frame. None of these is something the experience does
 *   by itself while nobody looks (the smoother's scroll events, the hero's swing, the Presence tour and its videos'
 *   own resize events are not counted), so the page still pauses a minute after the last of them.
 *
 * The browser already stops requestAnimationFrame in a background tab; the hidden-tab pause is for timers and audio
 * visualisers. Code that runs its own loop registers it with onMotionPause. This module imports nothing heavy (the
 * podcast player's visualiser uses it): the GSAP ticker is put to sleep by MotionRuntime, which only the experience
 * mounts.
 */
const IDLE_MS = 60_000;
const INPUT_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
/** The browser's own events that change what the page must show without one of the inputs above. */
const SHOW_EVENTS = ['popstate', 'pageshow', 'resize', 'orientationchange', 'focusin'] as const;

/**
 * Whether one of SHOW_EVENTS, seen by the window's capture listener, wakes the page. Only the window's own popstate,
 * pageshow, resize and orientationchange do: a <video> fires a 'resize' of its own whenever its picture size changes,
 * and the capture phase brings it to the window too (the phone's Presence tour plays one every few seconds, which
 * kept that section awake for good). focusin always targets an element.
 */
export function showEventWakes(event: Pick<Event, 'type' | 'target'>, win: unknown) {
  return event.type === 'focusin' || event.target === win;
}

function onShowEvent(event: Event) {
  if (showEventWakes(event, window)) onInput();
}

let paused = false;
const listeners = new Set<(paused: boolean) => void>();

export function isMotionPaused() {
  return paused;
}

/** Called with true when the experience pauses and false when it resumes; returns an unsubscribe function. */
export function onMotionPause(listener: (paused: boolean) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * While paused, animation frames are held the way a background tab holds them: a callback requested in that time
 * runs on the first frame after the resume. This stops the loops nobody can pause from outside, such as GSAP
 * ScrollTrigger's own keep-alive loop (_rafBugFix), which requests a frame every frame for as long as ScrollTrigger is
 * enabled. Every rAF user already tolerates this: browsers do the same whenever a tab is hidden.
 */
let nativeRaf: typeof window.requestAnimationFrame | null = null;
let nativeCancel: typeof window.cancelAnimationFrame | null = null;
const held = new Map<number, FrameRequestCallback>();
let heldId = -1;

function holdFrames() {
  if (nativeRaf) return;
  nativeRaf = window.requestAnimationFrame;
  nativeCancel = window.cancelAnimationFrame;
  window.requestAnimationFrame = (callback) => {
    heldId -= 1;
    held.set(heldId, callback);
    return heldId;
  };
  window.cancelAnimationFrame = (id) => {
    if (held.delete(id)) return;
    nativeCancel?.call(window, id);
  };
}

function releaseFrames() {
  if (!nativeRaf || !nativeCancel) return;
  window.requestAnimationFrame = nativeRaf;
  window.cancelAnimationFrame = nativeCancel;
  nativeRaf = nativeCancel = null;
  const callbacks = [...held.values()];
  held.clear();
  if (callbacks.length) window.requestAnimationFrame((time) => callbacks.forEach((callback) => callback(time)));
}

function setPaused(next: boolean) {
  if (paused === next) return;
  paused = next;
  if (next) holdFrames();
  else releaseFrames();
  listeners.forEach((listener) => listener(next));
}

/** React view of the pause state. */
export function useMotionPaused() {
  return useSyncExternalStore(onMotionPause, isMotionPaused, () => false);
}

let installs = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let lastInput = 0;

/**
 * Calm (the phone deck): nobody has touched the page for CALM_AFTER_MS, no section has been asked for in that time and
 * the intro has played. What still moves then moves by itself, slowly: the hero's swing, the jellyfish, the drift of
 * Portfolio's particles. Drawing those 60 times a second kept the phone's GPU busy for as long as the page lay open:
 * an iPhone 13 Pro Max grew hot, and then too slow for the page turns as well (owner, 2026-12-25). While calm they are
 * drawn 30 times a second, at the same speed: half the work. The first touch brings back every frame, before what it
 * starts is drawn.
 *
 * The wait is longer than any section's entrance on the phone (Connect's, the longest, is over in 3 s).
 */
export const CALM_AFTER_MS = 4000;
const CALM_FRAME_MS = 1000 / 30;
/** Screens' frames do not come at exact times: one this much early or late is on time. */
const CALM_SLACK_MS = 5;
let introPlayedAt = Number.POSITIVE_INFINITY;

/** The intro has played (or there was none): calm is counted from here at the earliest. */
export function noteIntroPlayed() {
  introPlayedAt = Math.min(introPlayedAt, performance.now());
}

export function isCalm() {
  return installs > 0 && performance.now() - Math.max(lastInput, introPlayedAt) >= CALM_AFTER_MS && onPhoneDeck();
}

let paceFrame = Number.NaN;
let paceDueAt = Number.NEGATIVE_INFINITY;
let paceRests = false;

/**
 * Whether the loops leave this frame out. Asked by each of them in every frame, and answered once a frame for all: two
 * loops resting in turns would still have the phone put the whole page together 60 times a second. Never on a screen
 * already slower than the calm pace; and one between the two paces is drawn 30 times a second as well: a frame that
 * comes late does not put off the next (counted from the last frame drawn, 40 frames a second became 20, and 36 became
 * 18, which also took the pixel ratio down; review of 2026-12-25).
 */
export function restsThisFrame() {
  // The frame's own time: the same for everything that runs in it.
  const frame = Number(document.timeline?.currentTime ?? performance.now());
  if (frame !== paceFrame) {
    paceFrame = frame;
    const late = frame - paceDueAt;
    paceRests = late < -CALM_SLACK_MS && isCalm();
    // On time, not calm, or behind by a whole frame: the next is due a frame from here. Else from when this one was due.
    if (!paceRests) paceDueAt = (late > CALM_SLACK_MS && late < CALM_FRAME_MS ? paceDueAt : frame) + CALM_FRAME_MS;
  }
  return paceRests;
}

function armIdleTimer() {
  clearTimeout(timer);
  timer = setTimeout(() => setPaused(true), IDLE_MS);
}

function onInput() {
  // Input arrives up to hundreds of times a second: re-arm the timer at most every 250 ms.
  const now = performance.now();
  if (paused) setPaused(false);
  if (now - lastInput < 250) return;
  lastInput = now;
  armIdleTimer();
}

/**
 * Something is about to change what the page shows: resume at once (so it is drawn) and count a minute from now,
 * exactly as an input does. A no-op until the experience has installed the runtime.
 */
export function wakeMotion() {
  if (installs === 0) return;
  onInput();
}

function onVisibility() {
  if (document.visibilityState === 'hidden') {
    clearTimeout(timer);
    setPaused(true);
  } else {
    lastInput = performance.now();
    setPaused(false);
    armIdleTimer();
  }
}

/** Starts the idle and visibility watch; returns its teardown. Mounted once by the experience (MotionRuntime). */
export function installMotionRuntime() {
  installs += 1;
  if (installs === 1) {
    // Capture phase: wake the ticker before the smoother or any handler reacts to the same input.
    for (const type of INPUT_EVENTS) window.addEventListener(type, onInput, { capture: true, passive: true });
    for (const type of SHOW_EVENTS) window.addEventListener(type, onShowEvent, { capture: true, passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    lastInput = performance.now();
    armIdleTimer();
  }
  return () => {
    installs -= 1;
    if (installs > 0) return;
    for (const type of INPUT_EVENTS) window.removeEventListener(type, onInput, { capture: true });
    for (const type of SHOW_EVENTS) window.removeEventListener(type, onShowEvent, { capture: true });
    document.removeEventListener('visibilitychange', onVisibility);
    clearTimeout(timer);
    setPaused(false);
  };
}
