// The phone wordmark's layers (MergedSvg) build one ShapeGeometry from all the shapes of a fill instead of merging one
// ShapeGeometry per shape with three's BufferGeometryUtils, which kept that utility in the hero's chunk. The meshes
// must not change: the same vertices, normals, UVs and indices, in the same order, with no groups.
import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Shapes like an SVG font outline's: straight and curved edges, counter-clockwise and clockwise, holes. */
function outlines() {
  const letter = new THREE.ShapePath();
  letter.moveTo(0, 0);
  letter.lineTo(40, 0);
  letter.bezierCurveTo(55, 0, 60, 12, 60, 25);
  letter.quadraticCurveTo(60, 50, 35, 50);
  letter.lineTo(0, 50);
  letter.lineTo(0, 0);
  // The counter of the letter, drawn the other way round: toShapes makes it a hole.
  letter.moveTo(10, 10);
  letter.lineTo(10, 40);
  letter.lineTo(30, 40);
  letter.bezierCurveTo(45, 40, 48, 30, 48, 25);
  letter.lineTo(48, 18);
  letter.quadraticCurveTo(46, 10, 30, 10);
  letter.lineTo(10, 10);
  const dot = new THREE.Shape().absarc(80, 10, 6, 0, Math.PI * 2, false);
  const bar = new THREE.Shape([
    new THREE.Vector2(100, 0),
    new THREE.Vector2(100, 50),
    new THREE.Vector2(108, 50),
    new THREE.Vector2(108, 0),
  ]);
  return [...letter.toShapes(false), dot, bar];
}

const arrays = (geometry) => ({
  index: Array.from(geometry.index.array),
  indexType: geometry.index.array.constructor.name,
  position: Array.from(geometry.attributes.position.array),
  normal: Array.from(geometry.attributes.normal.array),
  uv: Array.from(geometry.attributes.uv.array),
  attributes: Object.keys(geometry.attributes),
  groups: geometry.groups,
});

describe('MergedSvg layer geometry', () => {
  test('one ShapeGeometry of every shape equals the merge of one per shape', () => {
    const shapes = outlines();
    expect(shapes.length).toBeGreaterThan(2);
    expect(shapes.some((shape) => shape.holes.length > 0)).toBe(true);
    const merged = mergeGeometries(shapes.map((shape) => new THREE.ShapeGeometry(shape)));
    const together = new THREE.ShapeGeometry(shapes);
    together.clearGroups();
    expect(arrays(together)).toEqual(arrays(merged));
  });

  test('a single shape gives the same geometry either way', () => {
    const [shape] = outlines();
    const merged = mergeGeometries([new THREE.ShapeGeometry(shape)]);
    const together = new THREE.ShapeGeometry([shape]);
    together.clearGroups();
    expect(arrays(together)).toEqual(arrays(merged));
  });
});
