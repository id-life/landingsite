import * as THREE from 'three';

/**
 * The glass dragon's ripple, computed at the vertices instead of at every pixel (the phone deck).
 *
 * MeshTransmissionMaterial bends the light through the glass by a slowly moving noise: three values, four octaves
 * each, twelve evaluations of 3D simplex noise for every pixel the dragon covers. Measured on an iPhone 13 Pro Max
 * (2026-12-25), that was 6 of the 17 ms the GPU took for a frame of the first screen, more than the ten refraction
 * samples (2 ms), and 17 ms is the whole of a frame at 60 Hz: the hero fell to 30-45 fps as the phone warmed, and to
 * 17-23 fps while it flew out over Portfolio.
 *
 * The noise is smooth: its finest octave turns over some 0.1 to 1.2 units of a dragon 3.2 units wide. So it is
 * computed at the vertices and interpolated, on a mesh whose long edges are cut first (the flat faces of the mark are
 * made of triangles up to half its width). Cutting an edge at its middle moves no surface and turns no normal, so the
 * dragon is the same shape, lit the same. What the interpolation misses is given with maxRippleEdge.
 */

type Glass = { distortion: number; distortionScale: number };

/**
 * The longest edge (world units) on which this look's ripple is interpolated, or null for the look without one. With
 * these the interpolated noise is off by 1 to 4 % of its size on average (test/glass-ripple.test.mjs), the most for
 * the finest ripple.
 */
export function maxRippleEdge({ distortion, distortionScale }: Glass): number | null {
  if (distortion <= 0) return null;
  if (distortionScale <= 0.3) return 0.12;
  return distortionScale <= 0.5 ? 0.08 : 0.05;
}

/**
 * The geometry with every edge longer than `maxEdge` (its own units) cut in the middle, until none is left. An edge
 * shared by two triangles is cut at the same point on both sides, so no crack opens. Positions and normals only, which
 * is all the glass reads.
 */
export function cutLongEdges(source: THREE.BufferGeometry, maxEdge: number): THREE.BufferGeometry {
  const from = source.getAttribute('position');
  const fromNormal = source.getAttribute('normal');
  const position: number[] = [];
  const normal: number[] = [];
  for (let i = 0; i < from.count; i++) {
    position.push(from.getX(i), from.getY(i), from.getZ(i));
    normal.push(fromNormal.getX(i), fromNormal.getY(i), fromNormal.getZ(i));
  }
  let index: ArrayLike<number> = source.index ? source.index.array : Array.from({ length: from.count }, (_, i) => i);
  const limit = maxEdge * maxEdge;
  for (;;) {
    const middles = new Map<number, number>();
    // The vertex in the middle of the edge a-b, or -1 when the edge is short enough.
    const middle = (a: number, b: number) => {
      const dx = position[a * 3] - position[b * 3];
      const dy = position[a * 3 + 1] - position[b * 3 + 1];
      const dz = position[a * 3 + 2] - position[b * 3 + 2];
      if (dx * dx + dy * dy + dz * dz <= limit) return -1;
      const key = Math.min(a, b) * 0x4000000 + Math.max(a, b);
      let at = middles.get(key);
      if (at === undefined) {
        at = position.length / 3;
        for (let k = 0; k < 3; k++) {
          position.push((position[a * 3 + k] + position[b * 3 + k]) / 2);
          normal.push((normal[a * 3 + k] + normal[b * 3 + k]) / 2);
        }
        middles.set(key, at);
      }
      return at;
    };
    const next: number[] = [];
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t];
      const b = index[t + 1];
      const c = index[t + 2];
      const ab = middle(a, b);
      const bc = middle(b, c);
      const ca = middle(c, a);
      if (ab < 0 && bc < 0 && ca < 0) next.push(a, b, c);
      else if (ab >= 0 && bc >= 0 && ca >= 0) next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      else if (ab >= 0 && bc >= 0) next.push(ab, b, bc, a, ab, bc, a, bc, c);
      else if (bc >= 0 && ca >= 0) next.push(ca, bc, c, a, b, bc, a, bc, ca);
      else if (ab >= 0 && ca >= 0) next.push(a, ab, ca, ab, b, c, ab, c, ca);
      else if (ab >= 0) next.push(a, ab, c, ab, b, c);
      else if (bc >= 0) next.push(a, b, bc, a, bc, c);
      else next.push(a, b, ca, ca, b, c);
    }
    index = next;
    if (!middles.size) break;
  }
  const cut = new THREE.BufferGeometry();
  cut.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  cut.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  cut.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
  cut.boundingSphere = source.boundingSphere?.clone() ?? null;
  return cut;
}

type Shader = { vertexShader: string; fragmentShader: string };

const NOISE = /vec3 random3\(vec3 c\) \{[\s\S]*?return r-0\.5;\s*\}/;
const SIMPLEX = /const float F3 =[\s\S]*?float snoiseFractal\(vec3 m\) \{[\s\S]*?\n\s*\}/;
const RIPPLE = /distortionNormal = distortion \* (vec3\(snoiseFractal\([\s\S]*?\)\));/;
const WORLD_POSITION = 'vWorldPosition = worldPosition.xyz;';

/**
 * Moves the ripple of a compiled-for MeshTransmissionMaterial shader (drei's) from its fragment to its vertex shader:
 * the same functions on the same inputs, read back through a varying. Throws when drei's source is no longer the one
 * this was written for (the unit test runs it on the installed version).
 */
export function rippleAtVertices(shader: Shader) {
  const noise = NOISE.exec(shader.fragmentShader)?.[0];
  const simplex = SIMPLEX.exec(shader.fragmentShader)?.[0];
  const ripple = RIPPLE.exec(shader.fragmentShader);
  if (!noise || !simplex || !ripple || !shader.vertexShader.includes(WORLD_POSITION))
    throw new Error('glassRipple: MeshTransmissionMaterial is not the source this was written for');
  shader.vertexShader = `
    uniform float time;
    uniform float distortion;
    uniform float distortionScale;
    uniform float temporalDistortion;
    varying vec3 vRipple;
    ${noise}
    ${simplex}
    ${shader.vertexShader.replace(
      WORLD_POSITION,
      `${WORLD_POSITION}
      {
        vec3 pos = vWorldPosition;
        vec3 temporalOffset = vec3(time, -time, -time) * temporalDistortion;
        vRipple = distortion * ${ripple[1]};
      }`,
    )}`;
  shader.fragmentShader = `varying vec3 vRipple;\n${shader.fragmentShader.replace(RIPPLE, 'distortionNormal = vRipple;')}`;
}

/** Has the material compile with its ripple at the vertices (before it is first drawn). */
export function computeRippleAtVertices(material: THREE.Material) {
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    rippleAtVertices(shader);
  };
  material.customProgramCacheKey = () => 'glass-ripple-at-vertices';
  material.needsUpdate = true;
}
