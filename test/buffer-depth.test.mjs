// The phone hero's buffer: 8 bits a channel at rest, 16 for anything else (src/components/gl/BufferDepth.tsx).
import { describe, expect, test, vi } from 'vitest';
import { HalfFloatType, NoColorSpace, SRGBColorSpace, UnsignedByteType, WebGLRenderTarget } from 'three';
import { setBufferDepth } from '@/components/gl/BufferDepth';

describe("the composer's buffers", () => {
  const make = () => {
    const inputBuffer = new WebGLRenderTarget(8, 8, { type: HalfFloatType, samples: 4 });
    return { inputBuffer, outputBuffer: inputBuffer.clone() };
  };

  test('change type and colour space together, and are made again once', () => {
    const composer = make();
    const gl = { initRenderTarget: vi.fn() };
    const dropped = vi.fn();
    composer.inputBuffer.addEventListener('dispose', dropped);
    setBufferDepth(composer, true, gl);
    setBufferDepth(composer, true, gl);
    // 8 bits hold a dark picture only in sRGB: linear, its shadows would show steps.
    for (const { texture } of [composer.inputBuffer, composer.outputBuffer])
      expect([texture.type, texture.colorSpace]).toEqual([UnsignedByteType, SRGBColorSpace]);
    expect(dropped).toHaveBeenCalledTimes(1);
    expect(gl.initRenderTarget).toHaveBeenCalledTimes(1);
    setBufferDepth(composer, false, gl);
    for (const { texture } of [composer.inputBuffer, composer.outputBuffer])
      expect([texture.type, texture.colorSpace]).toEqual([HalfFloatType, NoColorSpace]);
    expect(composer.inputBuffer.samples).toBe(4);
  });
});
