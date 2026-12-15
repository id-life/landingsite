'use client';

import { useThree } from '@react-three/fiber';
import { type PropsWithChildren, useLayoutEffect, useRef, useState } from 'react';
import type * as THREE from 'three';
import { HeroReady } from '@/components/gl/heroAssets';
import { warmUpPrograms } from '@/components/gl/shaderWarmup';

/**
 * Holds the hero out of the frames until the GPU has its shader programs, then shows it and flags it ready
 * (HeroReady), on both decks. The first frame that drew the hero used to compile them on the main thread: the glass
 * dragon's physical material alone took 100-250 ms there, one long task while the loader was on screen (on the phone,
 * where nothing compiled ahead of it), or the same work earlier in drei's <Preload all> on the desktop deck, which also
 * compiled every program a second time for the screen, where nothing on this canvas draws (shaderWarmup.ts).
 *
 * The hero is hidden only while the loader still covers the screen (HeroReady starts the loader's exit), so nothing a
 * visitor sees changes: the loader leaves once the hero has been drawn, as before. The compile starts in a layout
 * effect, as <Preload>'s did, so it overlaps the frames instead of following them. A browser that cannot compile in the
 * background (no KHR_parallel_shader_compile) shows the hero in the same commit and compiles in its first frame, as
 * before. The wordmark textures are uploaded ahead of the first frame by useLogoTextures, as before.
 */
export default function HeroShaderWarmup({ children }: PropsWithChildren) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const heroRef = useRef<THREE.Group>(null);
  const [warm, setWarm] = useState(false);

  // Compiled once the hero's objects are in the scene (they are attached before layout effects run); a second run
  // (Strict Mode, a new camera) finds the programs already built and resolves at once.
  useLayoutEffect(() => {
    const hero = heroRef.current;
    if (hero) return warmUpPrograms(gl, scene, camera, hero, () => setWarm(true));
    setWarm(true);
  }, [gl, scene, camera]);

  return (
    <>
      <group ref={heroRef} visible={warm}>
        {children}
      </group>
      {warm && <HeroReady />}
    </>
  );
}
