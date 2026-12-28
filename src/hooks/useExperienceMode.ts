'use client';

import { atom, useAtomValue } from 'jotai';
import { probeWebGL } from '@/lib/analytics/experience';
import { jotaiStore } from '@/atoms/store';
import { heroTimedOutAtom } from '@/atoms/loading';

/**
 * How the 3D experience renders (ENG-02), one value the whole experience reads:
 * - 'full': WebGL works; the canvases render as they always did;
 * - 'static': this browser cannot create the WebGL 2 context the experience draws with (probed once, before any
 *   canvas mounts), or the experience's canvas itself could not be created or threw (markCanvasFailed). No canvas,
 *   loader or model is mounted or downloaded; the hero poster (HeroPoster), the stand-ins of the 3D models and the
 *   navigation are the page;
 * - 'poster': WebGL works but the hero cannot show right now: its context is lost (until restored) or its scene
 *   failed, or the loader gave up before its first frame. The canvas stays mounted and the poster covers it.
 *
 * Reduced motion and software rendering do not select 'static': that would remove the 3D from devices that run it
 * today (plan ruling: the static tier is for no WebGL, Save-Data and slow connections; reduced motion gets a still
 * scene, MOT-02). failIfMajorPerformanceCaveat is recorded as a tag only (see gpuTier.ts).
 */
export type ExperienceMode = 'full' | 'static' | 'poster';

/** Canvases whose WebGL context is lost right now (by canvas name). */
const lostContextsAtom = atom<readonly string[]>([]);
/** The hero scene failed for good (its boundary caught an error, or a hero asset failed to load). */
export const heroSceneFailedAtom = atom<boolean>(false);
/** Whether this browser can create a WebGL 2 context: probed once on first read (client only). */
const webglAvailableAtom = atom(() => (typeof document === 'undefined' ? true : probeWebGL()));
/** The experience's own canvas could not be created, or threw past its models' boundaries: there is no 3D to show. */
const canvasFailedAtom = atom<boolean>(false);

export const experienceModeAtom = atom<ExperienceMode>((get) => {
  if (!get(webglAvailableAtom) || get(canvasFailedAtom)) return 'static';
  // Only the hero canvas decides the poster: the Digital Twin canvas sits behind its own section UI.
  if (get(heroTimedOutAtom) || get(heroSceneFailedAtom) || get(lostContextsAtom).includes('vision')) return 'poster';
  return 'full';
});

export function useExperienceMode() {
  return useAtomValue(experienceModeAtom);
}

/** Context loss and restore of one canvas, from its webglcontextlost / webglcontextrestored listeners. */
export function setContextLost(canvas: string, lost: boolean) {
  jotaiStore.set(lostContextsAtom, (list) => {
    const without = list.filter((name) => name !== canvas);
    return lost ? [...without, canvas] : without;
  });
}

export function markHeroSceneFailed() {
  jotaiStore.set(heroSceneFailedAtom, true);
  jotaiStore.set(heroTimedOutAtom, false);
}

/**
 * The experience's canvas is gone for good (its boundary caught an error: the renderer could not be created though the
 * probe passed, or the scene threw outside every model's boundary). Without it nothing 3D can be shown on any section,
 * so the page becomes the one made for no WebGL, here and in the stylesheet's rules for it (<html data-webgl="0">).
 * 'poster' would leave Connect, which lives in that canvas, empty.
 */
export function markCanvasFailed() {
  jotaiStore.set(canvasFailedAtom, true);
  if (typeof document !== 'undefined') document.documentElement.setAttribute('data-webgl', '0');
}
