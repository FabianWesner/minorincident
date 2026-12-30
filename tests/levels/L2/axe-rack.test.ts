import { expect, test } from 'vitest';
import { Box3, Vector3, type Mesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { readFileSync } from 'node:fs';
import { axeStandX } from '../../../src/levels/L2/data';
import { axeRackParts } from '../../../src/levels/L2/views/axeRack';

test('nothing of the station stands in front of the fire axe on its rack', async () => {
  const bytes = readFileSync('assets/bld.fire-station/model.glb'),
    station = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(bytes).buffer, '')).scene,
    p = new Vector3(),
    // The rack hangs at the anchor of the axe, station-local (axeStandX, 5).
    axe = new Box3();
  for (const { part, size, at } of axeRackParts)
    if (part === 'haft' || part === 'head')
      axe.union(new Box3().setFromCenterAndSize(p.set(axeStandX + at[0], at[1], 5 + at[2]), new Vector3(...size)));
  station.updateWorldMatrix(true, true);
  const before: string[] = [];
  station.traverse(node => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    const at = mesh.geometry.getAttribute('position'),
      index = mesh.geometry.getIndex(),
      triangle = new Box3();
    for (let i = 0; i < (index?.count ?? at.count); i += 3) {
      triangle.makeEmpty();
      for (let k = 0; k < 3; k++)
        triangle.expandByPoint(p.fromBufferAttribute(at, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld));
      // Seen from the street: over the haft or the head, and further out than their backs. Below 1.2 m only plants and the bollard's foot.
      if (triangle.max.x < axe.min.x || triangle.max.z < axe.min.z + 0.02 || triangle.min.z > axe.max.z - 0.02) continue;
      if (triangle.max.y < 1.2 || triangle.min.y > axe.max.y) continue;
      if (!before.includes(node.name)) before.push(node.name);
    }
  });
  expect(before).toEqual([]);
});
