import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Box3, Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { staticBatch } from '../../../src/render/assets/staticBatch';
import { vehicleDoors, vehicleLeaves } from '../../../src/data/vehicleDoors';
import { VehicleLeaves } from '../../../src/render/vehicleLeaf';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

const id = 'veh.evac-bus';
test.each(['model.glb', 'model.lod1.glb', 'model.lod2.glb'])('the folding door of the coach hangs together, open and shut: %s', async file => {
  const bytes = readFileSync(`assets/veh.relief-coach/${file}`);
  const source = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(bytes).buffer, '')).scene as Object3D;
  const names = vehicleDoors[id].leaves!.map(l => l.node);
  // As the model itself folds: the second leaf hangs on the first.
  const [first, second] = names.map(n => source.getObjectByName(n)!);
  expect(second.parent).toBe(first);
  source.userData.assetId = id;
  source.userData.splitDoors = names;
  const batch = staticBatch(source, true);
  vehicleDoors[id].leaves!.forEach(({ open }, i) => void ([first, second][i].rotation.y = open));
  source.updateMatrixWorld(true);
  const leaf = (n: string) => batch.children.find(c => c.userData.door === n)!;
  const wide = (o: Object3D) => new Box3().setFromObject(o);
  const world = { tick: 0, doors: { opened: new Map([[`vehicle-7`, {}]]) }, entities: { iterate: () => [], get: () => undefined } } as unknown as SimWorld,
    leaves = new VehicleLeaves(batch, id);
  leaves.pose(world, 7, 0, new Map());
  batch.updateMatrixWorld(true);
  for (const [i, n] of names.entries())
    expect(leaf(n).getWorldPosition(new Vector3()).distanceTo([first, second][i].getWorldPosition(new Vector3()))).toBeLessThan(0.01);
  const open = names.map(n => wide(leaf(n)));
  // The opening is free from the steps' lower edge on, and nothing reaches those who wait.
  for (const b of open) {
    expect(b.min.x).toBeGreaterThan(3.9);
    expect(b.min.z).toBeGreaterThan(-2.1);
  }
  world.doors.opened.clear();
  const states = new Map([[7, { at: 0, k: 1, used: 0 }]]);
  for (const tick of [60, 100, 130, 160]) leaves.pose(Object.assign(world, { tick }), 7, 0, states);
  batch.updateMatrixWorld(true);
  const shut = names.map(n => wide(leaf(n)));
  for (const b of shut) expect(b.min.z).toBeGreaterThan(-1.55);
  expect(Math.min(...shut.map(b => b.min.x))).toBeLessThan(3.15);
  expect(vehicleLeaves(id, 0).every(l => !l.yaw && Math.abs(l.x) + Math.abs(l.z) < 1e-9)).toBe(true);
});
