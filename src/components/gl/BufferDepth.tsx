'use client';

import { useFrame, useThree } from '@react-three/fiber';
import type { EffectComposer } from 'postprocessing';
import { useEffect, type RefObject } from 'react';
import { HalfFloatType, NoColorSpace, SRGBColorSpace, UnsignedByteType, type WebGLRenderer } from 'three';
import { inIdleMoments } from './model/connect/warmJellyfish';
import { isCalm } from '@/motion/runtime';

const isNarrow = (composer: EffectComposer) => composer.inputBuffer.texture.type === UnsignedByteType;

/** Gives the composer's buffers 8 bits a channel (sRGB, as the screen has) or 16, and makes the new one at once. */
export function setBufferDepth(composer: EffectComposer, narrow: boolean, gl: WebGLRenderer) {
  if (isNarrow(composer) === narrow) return;
  for (const buffer of [composer.inputBuffer, composer.outputBuffer]) {
    buffer.texture.type = narrow ? UnsignedByteType : HalfFloatType;
    buffer.texture.colorSpace = narrow ? SRGBColorSpace : NoColorSpace;
    buffer.dispose();
  }
  gl.initRenderTarget(composer.inputBuffer);
}

/**
 * How much of the buffer the scene is drawn into the phone has to write and read back, four samples a pixel in every
 * frame. It is most of what the hero costs besides its glass (owner, 2026-12-25: the phone grows hot with the page open).
 *
 * - The depth of every sample: three also resolves it into a plain depth buffer after the scene is drawn. No pass here
 *   reads depth. Never done.
 * - Sixteen bits a channel. The phone's hero has nothing brighter than white: in eight it is the same picture (at most
 *   0.02 % of its pixels differ by more than 4 of 255, in any of the six looks). It gets eight once it lies untouched
 *   and sixteen again when it is out of sight. The jellyfish keeps the sixteen: its layers of glass add up to more than
 *   white before the next one covers them, and in eight 1.8 % of the picture differed by more than 4, all of it darker.
 */
export default function BufferDepth({
  composer: composerRef,
  phone,
  jellyfish,
  shown,
}: {
  composer: RefObject<EffectComposer | null>;
  phone: boolean;
  /** The jellyfish is, or is about to be, in the picture. */
  jellyfish: boolean;
  /** The canvas can be seen. */
  shown: boolean;
}) {
  const gl = useThree((state) => state.gl);
  useFrame(() => {
    const composer = composerRef.current;
    if (!composer) return;
    composer.inputBuffer.resolveDepthBuffer = false;
    composer.outputBuffer.resolveDepthBuffer = false;
    if (!phone || jellyfish) setBufferDepth(composer, false, gl);
    else if (isCalm()) setBufferDepth(composer, true, gl);
  });
  // Out of sight: ready for whatever is shown next, before the page turn that shows it.
  useEffect(() => {
    if (shown) return;
    return inIdleMoments([() => composerRef.current && setBufferDepth(composerRef.current, false, gl)]);
  }, [shown, composerRef, gl]);
  return null;
}
