'use client';

import { useLoader, type ThreeElements } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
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
  const svg = useLoader(SVGLoader, src);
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

  return (
    <object3D {...props}>
      <object3D scale={[1, -1, 1]}>
        {layers.map((layer, i) => (
          <mesh key={i} geometry={layer.geometry} renderOrder={i}>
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
