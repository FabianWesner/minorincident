import { expect, test } from 'vitest';
import { BufferAttribute, BufferGeometry, TorusKnotGeometry } from 'three';
import { indexedNormals } from '../../../src/render/props/indexedNormals';

test.each([Uint16Array, Uint32Array])('street mesh normals match Three byte for byte with %s indices', Index => {
  const source = new TorusKnotGeometry(2, 0.3, 80, 14);
  const g = new BufferGeometry();
  g.setAttribute('position', source.attributes.position);
  // Include a degenerate triangle and leave the final ring unreferenced.
  const triangles = source.index!.array.slice(0, -180);
  g.setIndex(new BufferAttribute(new Index([1, 1, 2, ...triangles]), 1));
  g.computeVertexNormals();
  const expected = new Uint8Array(g.attributes.normal.array.buffer);
  g.deleteAttribute('normal');
  indexedNormals(g);
  expect(new Uint8Array(g.attributes.normal.array.buffer)).toEqual(expected);
});
