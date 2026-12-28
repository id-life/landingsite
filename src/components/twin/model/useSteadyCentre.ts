import type { OnCenterCallbackProps } from '@react-three/drei';
import { useCallback } from 'react';
import * as THREE from 'three';

/** Where each avatar was first centred (the offset drei's <Center> gave its content), by the avatar's scene. */
const firstCentre = new WeakMap<THREE.Object3D, THREE.Vector3>();

/**
 * Keeps a skin avatar where its first centring put it. drei's <Center> measures its content in a layout effect, from
 * the pose the skeleton has at that moment, and React runs layout effects again whenever a Suspense boundary shows
 * its content again: all the twin's Views share one boundary, so the first load of another avatar (C01, C02, C03
 * pressed before their models are in) measured the original avatar a second time, now in the middle of its animation,
 * and it stood about 60 px lower than the clone beside it. The same happened to an avatar mounted again later, since
 * the loader hands every mount the same scene, in the pose it was left in. Pass the result to <Center onCentered>.
 */
export function useSteadyCentre(scene: THREE.Object3D) {
  return useCallback(
    ({ container }: OnCenterCallbackProps) => {
      // <Center>'s own group; the group inside it carries the offset.
      const placed = container.children[0];
      if (!placed) return;
      const first = firstCentre.get(scene);
      if (first) placed.position.copy(first);
      else firstCentre.set(scene, placed.position.clone());
    },
    [scene],
  );
}
