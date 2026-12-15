import * as THREE from 'three';

/** Longest wait for the GPU before the scene is shown anyway (its first frame then waits for what is left, as before). */
export const WARMUP_TIMEOUT_MS = 3000;
/** How often the programs' completion is polled (three.js's own compileAsync polls every 10 ms too). */
const POLL_MS = 10;

type Program = { isReady(): boolean };
/** What the warm-up needs of a WebGLRenderer (narrowed so the unit test can stand in for one). */
export type WarmupRenderer = Pick<THREE.WebGLRenderer, 'compile' | 'getRenderTarget' | 'setRenderTarget' | 'properties'> & {
  getContext(): { isContextLost(): boolean };
};

/** Every program three.js keeps for a material: one per variant (a transparent double-sided one has two). */
function programsOf(gl: WarmupRenderer, material: THREE.Material): Program[] {
  const properties = gl.properties.get(material) as { programs?: Map<string, Program>; currentProgram?: Program };
  if (properties.programs?.size) return [...properties.programs.values()];
  return properties.currentProgram ? [properties.currentProgram] : [];
}

/** The programs of every drawable object under `root`, shown or not. */
function programsUnder(gl: WarmupRenderer, root: THREE.Object3D): Program[] {
  const programs = new Set<Program>();
  root.traverse((object) => {
    const material = (object as Partial<THREE.Mesh>).material;
    if (!material) return;
    for (const one of Array.isArray(material) ? material : [material]) programsOf(gl, one).forEach((p) => programs.add(p));
  });
  return [...programs];
}

/**
 * Starts compiling the shader programs of every object in `scene` (shown or not, as drei's <Preload all> did) as the
 * frames will draw them, and calls `onReady` once the GPU has linked those of `waitFor` (a subtree of `scene`), without
 * blocking the main thread where the browser can tell (KHR_parallel_shader_compile; elsewhere `onReady` comes at once
 * and the first frame compiles, as before). The rest of the scene finishes in the background and holds nothing back.
 * Returns a cancel function; `onReady` is called at most once, and never after cancel.
 *
 * The programs are compiled with a render target bound, not the screen: three.js keys a program on the output colour
 * space and tone mapping, which differ between the screen (sRGB, the renderer's tone mapping) and any render target
 * (linear, none), and on this canvas every scene draw goes to a render target (the composer's input buffer, the glass
 * dragon's transmission buffer). Programs compiled for the screen are never used here; drei's <Preload> compiled those
 * first, synchronously, before its cube-camera render compiled the linear ones, also synchronously.
 */
export function warmUpPrograms(
  gl: WarmupRenderer,
  scene: THREE.Object3D,
  camera: THREE.Camera,
  waitFor: THREE.Object3D,
  onReady: () => void,
  timeoutMs = WARMUP_TIMEOUT_MS,
): () => void {
  let live = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const ready = () => {
    if (!live) return;
    live = false;
    clearTimeout(timer);
    onReady();
  };

  let pending: Program[] = [];
  const previous = gl.getRenderTarget();
  const target = new THREE.WebGLRenderTarget(1, 1);
  try {
    gl.setRenderTarget(target);
    gl.compile(scene, camera);
    pending = programsUnder(gl, waitFor);
  } catch {
    // A compile that throws is left to the first frame, as before.
  } finally {
    gl.setRenderTarget(previous);
    target.dispose();
  }

  const started = performance.now();
  const check = () => {
    if (!live) return;
    pending = pending.filter((program) => !program.isReady());
    // A lost context never reports completion: give up waiting (the hero's own context-loss handling takes over).
    if (!pending.length || gl.getContext().isContextLost() || performance.now() - started >= timeoutMs) ready();
    else timer = setTimeout(check, POLL_MS);
  };
  check();

  return () => {
    live = false;
    clearTimeout(timer);
  };
}
