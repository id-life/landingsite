import { RGBELoader } from 'three-stdlib';
import { createPortal, useLoader, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { memo, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import MODELS from '@/components/gl/models-manifest.json';

// PERF-14: the 1024x512 HDR from resources.id.life (772 kB), resampled to 256x128 and served with the models (131 kB);
// it is only seen as a blurred environment at 45 % opacity. scripts/optimize-models.mjs writes it.
const HDR_URL = MODELS.environment;

/** Fetch the HDR into the loader cache before EnvironmentGroup mounts (see useDeferredWarm). */
export const preloadEnvironmentGroup = () => useLoader.preload(RGBELoader, HDR_URL);

/** drei's defaults for a captured environment: a 256 px cube camera seeing from 0.1 to 1000. */
const CUBE_SIZE = 256;
const CUBE_NEAR = 0.1;
const CUBE_FAR = 1000;

/**
 * Draws `source` into the cube map once, with the renderer clearing first, and makes the map `scene`'s environment;
 * returns the undo (the environment the scene had before).
 */
function captureEnvironment(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.CubeCamera | null,
  source: THREE.Scene,
  map: THREE.Texture,
) {
  const autoClear = gl.autoClear;
  gl.autoClear = true;
  camera?.update(gl, source);
  gl.autoClear = autoClear;
  const previous = scene.environment;
  scene.environment = map;
  return () => {
    scene.environment = previous;
  };
}

/**
 * drei's <Environment> as this stage uses it (children only, so its EnvironmentPortal with the defaults): the children
 * are drawn once into a half-float cube map from the origin, which becomes the scene's environment while this is
 * mounted. drei's <Environment> module also brings the code for every other source it can read (EXR, gain-map JPEG,
 * presets, ground projection), about 14 kB compressed in the desktop deck's chunk that none of this stage uses; this
 * is the same capture without it. The capture is redone when the children change, as drei's is.
 */
function CapturedEnvironment({ children }: { children: ReactNode }) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useRef<THREE.CubeCamera>(null);
  const [virtualScene] = useState(() => new THREE.Scene());
  const target = useMemo(() => {
    const cube = new THREE.WebGLCubeRenderTarget(CUBE_SIZE);
    cube.texture.type = THREE.HalfFloatType;
    return cube;
  }, []);
  useEffect(() => () => target.dispose(), [target]);
  useLayoutEffect(
    () => captureEnvironment(gl, scene, camera.current, virtualScene, target.texture),
    [children, virtualScene, target, scene, gl],
  );
  return createPortal(
    <>
      {children}
      <cubeCamera ref={camera} args={[CUBE_NEAR, CUBE_FAR, target]} />
    </>,
    virtualScene,
  );
}

function EnvironmentGroup() {
  const texture = useLoader(RGBELoader, HDR_URL);
  // The environment is captured into the cube map again whenever the capture's `children` prop changes, and JSX
  // children are a new object on every render: each re-render of the Twin's stage recaptured the environment and
  // reprocessed it, and on a direct landing the reveal frame drew only that capture (6 cube faces, no avatar).
  // The children are kept for the life of the texture, and the component re-renders only on its own state.
  const sky = useMemo(
    () => (
      <mesh scale={100} rotation={[0, 1.56, 0]}>
        <sphereGeometry args={[1, 64, 64]} />
        <meshBasicMaterial transparent opacity={0.45} map={texture} side={THREE.BackSide} toneMapped={false} />
      </mesh>
    ),
    [texture],
  );
  return <CapturedEnvironment>{sky}</CapturedEnvironment>;
}

EnvironmentGroup.displayName = 'EnvironmentGroup';

export default memo(EnvironmentGroup);
