'use client';

import { useFrame, type ThreeElements } from '@react-three/fiber';
import { usePhoneSvg } from '@/components/gl/heroAssets';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { SVGLoader } from 'three-stdlib';

/**
 * An SVG's filled shapes as one mesh per fill colour (MOT-06). drei's <Svg> draws one mesh, so one draw call, per
 * shape: the phone wordmark and tagline cost several hundred draw calls a frame (twice: the glass dragon's
 * transmission pass renders the scene again). Same output as <Svg> for fill-only artwork: flipped Y, MeshBasic
 * fill colour and opacity, transparent, double-sided, no depth write, in document order.
 */
export default function MergedSvg({
  src,
  opacity = 1,
  ...props
}: {
  src: string;
  /** Multiplies each fill's own opacity (0: drawn invisible, as the original's hidden lockups). */ opacity?: number;
} & ThreeElements['object3D']) {
  const svg = usePhoneSvg(src);
  const layers = useMemo(() => {
    const byFill = new Map<string, { color: string; opacity: number; shapes: THREE.Shape[] }>();
    for (const path of svg.paths) {
      const style = path.userData?.style;
      if (!style || style.fill === undefined || style.fill === 'none') continue;
      const key = `${style.fill}|${style.fillOpacity}`;
      const layer = byFill.get(key) ?? {
        color: String(style.fill),
        opacity: Number(style.fillOpacity ?? 1),
        shapes: [] as THREE.Shape[],
      };
      layer.shapes.push(...SVGLoader.createShapes(path));
      byFill.set(key, layer);
    }
    return [...byFill.values()].map(({ color, opacity, shapes }) => {
      // One geometry for all the shapes of a fill: ShapeGeometry given the list writes each shape's vertices, normals,
      // UVs and indices one after the other, the same arrays as one ShapeGeometry per shape merged in that order, so
      // three's merge utility (BufferGeometryUtils) stays out of the hero's chunk. It also marks each shape as a group
      // for multi-material meshes; a layer draws with one material, so the groups are cleared, as a merge has none.
      const geometry = new THREE.ShapeGeometry(shapes);
      geometry.clearGroups();
      return { color, opacity, geometry };
    });
  }, [svg]);
  useEffect(() => () => layers.forEach((layer) => layer.geometry.dispose()), [layers]);

  // A layer at opacity 0 is not drawn at all (PERF). The lockup not shown (the Chinese pair until a tap swaps to it,
  // then the English) sits in the scene at opacity 0, and three.js drew it anyway: twice per mesh (back faces, then
  // front), in the main pass and again in the glass's transmission pass, 26 draws and 37k triangles a frame on the
  // phone hero for nothing. Drawn at opacity 0 these meshes changed no pixel (no colour, and no depth write), so
  // skipping them changes nothing on screen; they stay in the scene, so taps and the focus ring still measure them
  // (three's raycaster and bounding boxes ignore visibility). GSAP tweens the opacity (CenterLogo's swap) before the
  // frame, so it is read in every frame ahead of all its draws (priority -1 runs before the glass's transmission pass,
  // which mounted first, and takes nothing over from the composer). Each layer is still drawn once, as before, in the
  // frame after it mounts (afterFirstDraw): that draw uploads its geometry, which the reduced-motion still frame
  // (FrameDriver) counts among the changes it settles after.
  const layersRef = useRef<THREE.Object3D>(null);
  useFrame(() => {
    for (const child of layersRef.current?.children ?? []) {
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      if (mesh.userData.drawn) mesh.visible = mesh.material.opacity > 0;
    }
  }, -1);

  return (
    <object3D {...props}>
      <object3D ref={layersRef} scale={[1, -1, 1]}>
        {layers.map((layer, i) => (
          <mesh key={i} geometry={layer.geometry} renderOrder={i} onAfterRender={afterFirstDraw}>
            <meshBasicMaterial
              color={layer.color}
              opacity={layer.opacity * opacity}
              userData={{ fillOpacity: layer.opacity }}
              transparent
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        ))}
      </object3D>
    </object3D>
  );
}

/** After a layer's first draw (the one that uploads its geometry): hidden from then on while it is at opacity 0. */
function afterFirstDraw(this: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>) {
  if (this.userData.drawn) return;
  this.userData.drawn = true;
  this.visible = this.material.opacity > 0;
}
