// The jellyfish's glass with its samples' shared arithmetic done once (src/components/gl/model/connect/
// jellyfishGlass.ts): the rewrite fits the installed MeshTransmissionMaterial, keeps its number of samples, and is used
// only for the glass it is right for (smooth, no ripple, no tint with depth).
import { MeshTransmissionMaterial } from '@pmndrs/vanilla';
import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { computeSamplesOnce, shareSampleMaths } from '@/components/gl/model/connect/jellyfishGlass';

const compiled = (material) => {
  const { vertexShader, fragmentShader, uniforms } = THREE.ShaderLib.physical;
  const shader = { vertexShader, fragmentShader, uniforms: THREE.UniformsUtils.clone(uniforms), defines: {} };
  material.onBeforeCompile(shader, {});
  return shader;
};

describe('the jellyfish glass', () => {
  test('the installed MeshTransmissionMaterial is the one the rewrite was written for', () => {
    const material = new MeshTransmissionMaterial({ samples: 4 });
    const before = compiled(material).fragmentShader;
    expect(before.match(/= getIBLVolumeRefraction\(/g)).toHaveLength(3);
    computeSamplesOnce(material);
    const shader = compiled(material);
    expect(shader.fragmentShader).not.toMatch(/= getIBLVolumeRefraction\(/);
    expect(shader.fragmentShader).not.toMatch(/distortionNormal = distortion/);
    expect(shader.fragmentShader.match(/for \(float i = 0\.0; i < 4\.0; i \+\+\)/g)).toHaveLength(1);
    expect(shader.fragmentShader).toContain('transmission /= 4.0;');
    // What follows the loop is the library's own, and so are its uniforms.
    expect(shader.fragmentShader).toContain('totalDiffuse = mix( totalDiffuse, transmission.rgb, material.transmission );');
    expect(shader.uniforms.chromaticAberration).toBe(material.uniforms.chromaticAberration);
    const braces = (source) => source.split('{').length - source.split('}').length;
    expect(braces(shader.fragmentShader)).toBe(braces(before));
  });

  test('the glass as the model makes it is smooth, without a ripple, and does not tint with depth', () => {
    const material = new MeshTransmissionMaterial({ samples: 4 });
    expect([material.roughness, material.distortion, material.attenuationDistance]).toEqual([0, 0, Infinity]);
  });

  test('another source is refused, not half rewritten', () => {
    expect(() => shareSampleMaths({ fragmentShader: '' })).toThrow(/jellyfishGlass/);
  });
});
