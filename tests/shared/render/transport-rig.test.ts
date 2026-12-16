import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import manifest from '../../../src/assets/manifest.json' with { type: 'json' };

test('the rideable carrier retains each wheel, brake lights and boarding markers at every tier', async () => {
  const carrier = manifest.find(a => a.id === 'veh.military-apc')!;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  for (const path of [carrier.glb, carrier.lods!.lod1, carrier.lods!.lod2]) {
    if (!path) throw new Error('Missing carrier LOD');
    const { scene } = await loader.parseAsync(new Uint8Array(readFileSync(path)).buffer, '');
    for (const name of [
      'wheelFL',
      'wheelFR',
      'wheelML',
      'wheelMR',
      'wheelRL',
      'wheelRR',
      'lightsBrake',
      'driverSeat',
      'exitL',
      'exitR',
      'front',
    ]) {
      expect(scene.getObjectByName(name), path + ' ' + name).toBeDefined();
    }
  }
});
