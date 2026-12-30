import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { embedTrack } from '../../../src/render/assets/embeddedTrack';

const tiers = ['model.glb', 'model.lod1.glb', 'model.lod2.glb'];
// The tunnel, and the same track laid open along the platform of the station.
test.each(['kit.metro-tunnel', 'kit.metro-track'].flatMap(id => tiers.map(file => [id, file])))('whoever walks along the metro track wades through no rail or sleeper: %s %s', async (id, file) => {
  const bytes = readFileSync(`assets/${id}/${file}`);
  const root = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(bytes).buffer, '')).scene;
  const p = new Vector3();
  /** Drawn heights between the bed and the knee, over the bed. */
  const standing = () => {
    let high = 0;
    root.updateWorldMatrix(true, true);
    root.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const at = node.geometry.getAttribute('position');
      for (let i = 0; i < at.count; i++) {
        p.fromBufferAttribute(at, i).applyMatrix4(node.matrixWorld);
        if (Math.abs(p.z) < 1.3 && p.y > 0.27 && p.y < 0.75) high = Math.max(high, p.y - 0.27);
      }
    });
    return high;
  };
  expect(standing(), 'as the model was built').toBeGreaterThan(0.3);
  embedTrack(id, root);
  expect(standing()).toBeLessThan(0.06);
  // The same geometry for the next placement is not pressed down again.
  embedTrack(id, root);
  expect(standing()).toBeGreaterThan(0.04);
});
