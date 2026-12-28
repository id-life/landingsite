'use client';

import { atom, useAtomValue } from 'jotai';
import { useEffect, useState } from 'react';
import { currentPageIndexAtom } from '@/atoms/nav';
import { globalLoadedAtom } from '@/atoms/geo';
import { jotaiStore } from '@/atoms/store';
import { setTwinAvatarFailed } from './twinReady';
import { NAV_LIST } from '@/components/nav/nav';
import { sectionStateAtom } from '@/motion/sectionController';

/**
 * MOT-09: the Digital Twin's canvas (#model-canvas, a second WebGL context) exists only while the visitor is at the
 * Twin, next to it, or on the way there, so the laptop version runs one live context everywhere else. The stage's DOM
 * (its wrapper, controls and reports, which the Twin section fades and stacks) stays mounted; only the canvas comes
 * and goes. Leaving the section already puts the demo back to the original avatar and camera, the state a fresh
 * canvas starts in, so a remount shows what the visitor would have seen.
 */
export const TWIN = NAV_LIST.findIndex((item) => item.id === 'twin_page');

/**
 * The Twin's renderer failed or the opening avatar failed to load. The stage then draws the avatar's picture in
 * place of the canvas, as it does without WebGL (TwinStage in DesktopParts.tsx): an empty stage with a picker of
 * avatars that cannot be shown read as a broken page. For the rest of the page load; a clone's model that fails
 * leaves only that clone out.
 */
export const twinAvatarFailedAtom = atom(false);
export function markTwinAvatarFailed() {
  setTwinAvatarFailed();
  jotaiStore.set(twinAvatarFailedAtom, true);
}

/** How long the canvas outlives the last reason to keep it, so a quick step back does not remount it. */
export const TWIN_STAGE_RELEASE_MS = 1000;

/** At the Twin or a neighbour, by the section reached or the one being moved to (a far jump counts from its start). */
export function twinStageNear(state: { index: number; target: number }, twin: number = TWIN): boolean {
  return Math.abs(state.index - twin) <= 1 || Math.abs(state.target - twin) <= 1;
}

/** Whether the Twin's canvas should exist now. */
export function useTwinStageWanted(): boolean {
  const { index, target } = useAtomValue(sectionStateAtom);
  // The section a scroll or a section's own trigger reports, which can run ahead of the controller's index.
  const current = useAtomValue(currentPageIndexAtom);
  // Before the loader leaves, the section state has not followed a direct landing yet (it still reads Mission): the
  // landed address counts, so the avatar loads behind the loader as before MOT-09, not after it.
  const revealed = useAtomValue(globalLoadedAtom);
  const landed = typeof window === 'undefined' ? -1 : NAV_LIST.findIndex((item) => item.href === window.location.pathname);
  const wanted =
    twinStageNear({ index, target }) ||
    twinStageNear({ index: current, target: current }) ||
    (!revealed && landed >= 0 && twinStageNear({ index: landed, target: landed }));
  // Kept for TWIN_STAGE_RELEASE_MS after the last reason ends; not mounted at all if there never was one.
  const [expired, setExpired] = useState(!wanted);
  if (wanted && expired) setExpired(false);
  useEffect(() => {
    if (wanted) return;
    const timer = setTimeout(() => setExpired(true), TWIN_STAGE_RELEASE_MS);
    return () => clearTimeout(timer);
  }, [wanted]);
  return wanted || !expired;
}
