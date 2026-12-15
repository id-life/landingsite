// The hero's shader warm-up (src/components/gl/shaderWarmup.ts): programs compiled for a render target, not the screen
// (every scene draw of the experience canvas goes to one), the hero shown only once the GPU has linked every variant of
// its own programs (the rest of the scene holds nothing back), and never a callback after cancel.
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { warmUpPrograms, WARMUP_TIMEOUT_MS } from '@/components/gl/shaderWarmup';

// performance too: the timeout is measured with performance.now().
beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] }));
afterEach(() => vi.useRealTimers());

/** A stand-in renderer: compile() records the bound target and gives each material the programs `variants` names. */
function fakeRenderer({ variants = 1, contextLost = false } = {}) {
  const props = new Map();
  const programs = [];
  let target = null;
  const gl = {
    boundAtCompile: undefined,
    getRenderTarget: () => target,
    setRenderTarget: (next) => {
      target = next;
    },
    getContext: () => ({ isContextLost: () => contextLost }),
    properties: { get: (material) => props.get(material) ?? props.set(material, {}).get(material) },
    compile(scene) {
      gl.boundAtCompile = target;
      const materials = new Set();
      scene.traverse((object) => {
        if (!object.isMesh) return;
        const map = new Map();
        for (let i = 0; i < variants; i++) {
          const program = { done: false, isReady: () => program.done };
          programs.push(program);
          map.set(`v${i}`, program);
        }
        gl.properties.get(object.material).programs = map;
        materials.add(object.material);
      });
      return materials;
    },
  };
  return { gl, programs };
}

/** A scene with a hidden hero group of `meshes` meshes and `others` meshes outside it; returns both. */
function scene(meshes = 2, others = 0) {
  const root = new THREE.Scene();
  const hero = new THREE.Group();
  hero.visible = false;
  root.add(hero);
  for (let i = 0; i < meshes; i++) hero.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()));
  for (let i = 0; i < others; i++) root.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()));
  return { root, hero };
}
const camera = new THREE.PerspectiveCamera();

describe('warmUpPrograms', () => {
  test('compiles with a render target bound and restores the screen afterwards', () => {
    const { gl } = fakeRenderer();
    const { root, hero } = scene();
    warmUpPrograms(gl, root, camera, hero, () => {});
    expect(gl.boundAtCompile).toBeInstanceOf(THREE.WebGLRenderTarget);
    expect(gl.getRenderTarget()).toBeNull();
  });

  test('waits for every program of every material, hidden ones included', () => {
    const { gl, programs } = fakeRenderer({ variants: 2 });
    const onReady = vi.fn();
    const { root, hero } = scene(2);
    warmUpPrograms(gl, root, camera, hero, onReady);
    expect(programs).toHaveLength(4);
    programs.slice(0, 3).forEach((program) => (program.done = true));
    vi.advanceTimersByTime(100);
    expect(onReady).not.toHaveBeenCalled();
    programs[3].done = true;
    vi.advanceTimersByTime(10);
    expect(onReady).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  test('compiles the whole scene but waits only for the hero: the rest never holds it back', () => {
    const { gl, programs } = fakeRenderer();
    const onReady = vi.fn();
    const { root, hero } = scene(1, 2);
    warmUpPrograms(gl, root, camera, hero, onReady);
    // Three programs compiled (the hero's and the two outside it), the first one the hero's.
    expect(programs).toHaveLength(3);
    programs[0].done = true;
    vi.advanceTimersByTime(10);
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(programs[1].done || programs[2].done).toBe(false);
  });

  test('programs already built (a second mount) resolve at once, in the same call', () => {
    const { gl, programs } = fakeRenderer();
    const onReady = vi.fn();
    const compile = gl.compile;
    gl.compile = (...args) => {
      const materials = compile(...args);
      programs.forEach((program) => (program.done = true));
      return materials;
    };
    const { root, hero } = scene();
    warmUpPrograms(gl, root, camera, hero, onReady);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  test('cancel stops the wait: no callback afterwards', () => {
    const { gl, programs } = fakeRenderer();
    const onReady = vi.fn();
    const { root, hero } = scene();
    const cancel = warmUpPrograms(gl, root, camera, hero, onReady);
    cancel();
    programs.forEach((program) => (program.done = true));
    vi.advanceTimersByTime(WARMUP_TIMEOUT_MS * 2);
    expect(onReady).not.toHaveBeenCalled();
  });

  test('fails open: a lost context or a GPU that never finishes shows the scene anyway', () => {
    const lost = fakeRenderer({ contextLost: true });
    const onLost = vi.fn();
    const lostScene = scene();
    warmUpPrograms(lost.gl, lostScene.root, camera, lostScene.hero, onLost);
    expect(onLost).toHaveBeenCalledTimes(1);

    const slow = fakeRenderer();
    const onSlow = vi.fn();
    const slowScene = scene();
    warmUpPrograms(slow.gl, slowScene.root, camera, slowScene.hero, onSlow);
    vi.advanceTimersByTime(WARMUP_TIMEOUT_MS - 20);
    expect(onSlow).not.toHaveBeenCalled();
    vi.advanceTimersByTime(40);
    expect(onSlow).toHaveBeenCalledTimes(1);
  });

  test('a compile that throws shows the scene at once (its first frame compiles, as before)', () => {
    const { gl } = fakeRenderer();
    gl.compile = () => {
      throw new Error('boom');
    };
    const onReady = vi.fn();
    const { root, hero } = scene();
    warmUpPrograms(gl, root, camera, hero, onReady);
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(gl.getRenderTarget()).toBeNull();
  });
});
