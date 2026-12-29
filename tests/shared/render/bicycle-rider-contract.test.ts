// The ridden courier bike must carry the rider contract BicycleView samples every frame: without seat, grips and
// pedals it falls back to the box placeholder and the courier rides unseated (PO 12-16: "Bike riding is broken").
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import manifest from '../../../src/assets/manifest.json' with { type: 'json' };
import { bicycleGeometry } from '../../../src/data/bicycleGeometry';

const contract = ['wheel_front', 'wheel_rear', 'handlebar', 'crank', 'seat', 'grip_l', 'grip_r', 'pedal_l', 'pedal_r'];
const def = (manifest as { id: string; glb: string; lods?: Record<string, string>; requiredNodes: string[] }[]).find(
  a => a.id === 'veh.courier-bike',
)!;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

test('veh.courier-bike declares the rider contract nodes', () => {
  for (const node of contract) expect(def.requiredNodes, node).toContain(node);
});

test.each(['lod0', 'lod1', 'lod2'])('veh.courier-bike %s places saddle, grips and pedals where the rider fits', async lod => {
  const path = lod === 'lod0' ? def.glb : def.lods![lod];
  const scene = (await loader.parseAsync(new Uint8Array(readFileSync(path)).buffer, '')).scene;
  scene.updateMatrixWorld(true);
  const at = (name: string) => {
    const node: Object3D | undefined = scene.getObjectByName(name);
    expect(node, `${lod} ${name}`).toBeDefined();
    return node!.getWorldPosition(new Vector3());
  };
  const seat = at('seat'),
    grips = [at('grip_l'), at('grip_r')],
    pedals = [at('pedal_l'), at('pedal_r')];
  // The sim centres the player capsule on the saddle (mountOffset) and rolls the wheels at their measured hubs.
  expect(seat.x).toBeCloseTo(-bicycleGeometry.mountOffset / bicycleGeometry.scale, 1);
  expect(at('wheel_rear').x).toBeCloseTo(bicycleGeometry.rearWheel / bicycleGeometry.scale, 1);
  expect(at('wheel_front').x).toBeCloseTo(bicycleGeometry.frontWheel / bicycleGeometry.scale, 1);
  for (const grip of grips) {
    expect(grip.x - seat.x, 'grips ahead of the saddle').toBeGreaterThan(0.3);
    expect(Math.abs(grip.y - seat.y), 'grips near saddle height').toBeLessThan(0.3);
  }
  expect(grips[0].z * grips[1].z, 'grips on either side').toBeLessThan(0);
  for (const pedal of pedals) {
    // Courier leg reach at the toy scale: the pedals sit 0.6-1.0 model units under the saddle, never at hip height.
    expect(seat.y - pedal.y).toBeGreaterThan(0.6);
    expect(seat.y - pedal.y).toBeLessThan(1.0);
    expect(Math.abs(pedal.x - seat.x)).toBeLessThan(0.6);
  }
});
