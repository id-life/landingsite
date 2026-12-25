import dynamic from 'next/dynamic';
import { atom, useAtomValue } from 'jotai';
import { useSyncExternalStore } from 'react';
import { currentPageIndexAtom, mobileCurrentPageIndexAtom } from '@/atoms/nav';

/**
 * PERF-05: the particle sketches start on approach, not with the hero. The Portfolio and Spectrum logos sit one and
 * three sections below Mission, so they are wanted once the visitor is past the hero, lands deeper, or shows an intent
 * to move on (the first wheel, key, touch or pointer press): the Mission-to-Portfolio transition then covers the
 * sketches' download. A visitor who stays on the hero downloads no sketch code and no particle data.
 */
let intent = false;
const intentListeners = new Set<() => void>();
const INTENT_EVENTS = ['wheel', 'keydown', 'touchstart', 'pointerdown'] as const;
function onIntent() {
  intent = true;
  INTENT_EVENTS.forEach((type) => window.removeEventListener(type, onIntent, true));
  intentListeners.forEach((listener) => listener());
}
function subscribeIntent(listener: () => void) {
  if (!intent && intentListeners.size === 0) {
    INTENT_EVENTS.forEach((type) => window.addEventListener(type, onIntent, { capture: true, passive: true }));
  }
  intentListeners.add(listener);
  return () => void intentListeners.delete(listener);
}

const pastHeroAtom = atom((get) => get(currentPageIndexAtom) > 0 || get(mobileCurrentPageIndexAtom) > 0);

function useParticlesWanted() {
  const pastHero = useAtomValue(pastHeroAtom);
  const moved = useSyncExternalStore(
    subscribeIntent,
    () => intent,
    () => false,
  );
  return moved || pastHero || (typeof window !== 'undefined' && window.location.pathname !== '/');
}

// The sketches draw on a canvas in the browser only.
const DynamicParticles = dynamic(() => import('./DynamicParticleGL').then((mod) => mod.default), {
  ssr: false,
});
const StaticParticles = dynamic(() => import('./StaticParticleGL').then((mod) => mod.default), {
  ssr: false,
});

const ParticleGL = ({
  activeAnim,
  imageIdx,
  id,
  getSourceImgInfos,
  isStatic,
}: {
  activeAnim?: boolean;
  imageIdx: number;
  id?: string;
  isStatic?: boolean;
  getSourceImgInfos: (isMobile: boolean) => {
    scaleNum?: number;
    resize?: number[];
    url: string;
    loadPercentage?: number;
    resolution?: number;
    forceColor?: [number, number, number];
    instantColor?: boolean;
  }[];
}) => {
  const wanted = useParticlesWanted();
  if (!wanted) return null;
  return isStatic ? (
    <StaticParticles activeAnim={activeAnim} imageIdx={imageIdx} id={id} getSourceImgInfos={getSourceImgInfos} />
  ) : (
    <DynamicParticles activeAnim={activeAnim} imageIdx={imageIdx} id={id} getSourceImgInfos={getSourceImgInfos} />
  );
};

export default ParticleGL;
