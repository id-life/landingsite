import * as THREE from 'three';
import { entranceLeft } from '@/motion/entranceHold';

/**
 * What the jellyfish would otherwise do in the first frames of Connect's entrance on a phone, done before it: while the
 * visitor is on the section before (its model mounts there), in idle moments, one piece at a time.
 *
 * - three works out the sphere around each skinned mesh the first time it might be in view, moving every vertex by its
 *   bones on the processor: about a quarter of the first frame of the entrance.
 * - its textures are uploaded and its programs linked in the first frame it swims into, 0.8 s later: a stop of about
 *   0.1 s in the middle of its rise (iPhone 13 Pro Max, 2026-12-25).
 *
 * A visitor who moves on sooner finds what is not done yet done as before. Returns a cancel function.
 */
export function warmJellyfish(
  model: THREE.Object3D,
  {
    gl,
    scene,
    camera,
    standIn,
  }: {
    gl: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.Camera;
    /** What a mesh is drawn with in the pass behind the glass, in its own material's place. */
    standIn?: { mesh: THREE.Mesh; material: THREE.Material };
  },
) {
  const meshes: THREE.SkinnedMesh[] = [];
  const textures = new Set<THREE.Texture>();
  model.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh;
    if (!mesh.isMesh) return;
    if (mesh.isSkinnedMesh) meshes.push(mesh);
    for (const material of [mesh.material].flat())
      for (const value of Object.values(material))
        if (value instanceof THREE.Texture && !value.isRenderTargetTexture) textures.add(value);
  });
  const jobs: (() => void)[] = [
    ...meshes.map((mesh) => () => void (mesh.boundingSphere ?? mesh.computeBoundingSphere())),
    ...[...textures].map((texture) => () => gl.initTexture(texture)),
    () => {
      // Into a target, as the composer draws the scene: a program for the screen would be another one.
      const target = new THREE.WebGLRenderTarget(1, 1);
      const before = gl.getRenderTarget();
      gl.setRenderTarget(target);
      // Where the browser can, the programs are compiled off this thread and only looked up when first drawn.
      const compiled = [gl.compileAsync(model, camera, scene)];
      if (standIn) {
        const own = standIn.mesh.material;
        standIn.mesh.material = standIn.material;
        compiled.push(gl.compileAsync(standIn.mesh, camera, scene));
        standIn.mesh.material = own;
      }
      void Promise.allSettled(compiled).then(() => target.dispose());
      gl.setRenderTarget(before);
    },
  ];
  return inIdleMoments(jobs);
}

/** Runs each job in an idle moment of its own, none while a section's entrance plays. Returns a cancel function. */
export function inIdleMoments(jobs: (() => void)[]) {
  let cancel: () => void = () => undefined;
  const after = (ms: number, run: () => void) => {
    const timer = setTimeout(run, ms);
    cancel = () => clearTimeout(timer);
  };
  const next = () => {
    if (!jobs.length) return;
    const wait = entranceLeft();
    if (wait > 0) return after(wait, next);
    if (typeof requestIdleCallback !== 'function') return after(100, run);
    const handle = requestIdleCallback(run, { timeout: 1000 });
    cancel = () => cancelIdleCallback(handle);
  };
  const run = () => {
    // The moment has come: the visitor may have moved since it was asked for.
    if (entranceLeft() <= 0) jobs.shift()?.();
    next();
  };
  next();
  return () => cancel();
}
