// Every drivable vehicle must carry one pivot per wheel that VehicleChassis spins and steers, on every LOD: the 12-14
// rebuild merged the tyres into the body, so the APC (L8 escape, L9 drive) and every car rolled on painted wheels
// (PO 12-16: "Wheels are not spinning.").
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Box3, Mesh, MeshBasicMaterial, Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import manifest from '../../../src/assets/manifest.json' with { type: 'json' };
import { vehicles } from '../../../src/data/vehicles';
import { chassisWheels, VehicleChassis } from '../../../src/render/vehicles/VehicleChassis';

type Def = { id: string; glb: string; lods?: Record<string, string>; animatedNodes: string[] };
const defs = new Map((manifest as Def[]).map(a => [a.id, a]));
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const drivable = [...new Map(vehicles.map(v => [v.asset, v])).values()];
const base = ['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR'];

test.each(drivable.map(v => [v.asset, v] as const))('%s declares its wheel pivots as animated nodes', (asset, vehicle) => {
  const def = defs.get(asset)!;
  for (const name of base) expect(def.animatedNodes, name).toContain(name);
  // Every declared pivot is one the chassis drives (a transport may add the F2/M axles).
  const known = chassisWheels.filter(([, , transport]) => !transport || vehicle.transport).map(([name]) => name);
  for (const name of def.animatedNodes.filter(n => n.startsWith('wheel'))) expect(known, name).toContain(name);
});

const cases = drivable.flatMap(v => (['lod0', 'lod1', 'lod2'] as const).map(lod => [v.asset, lod] as const));
test.each(cases)('%s %s: each wheel pivot sits on its own axle corner and carries visible geometry', async (asset, lod) => {
  const def = defs.get(asset)!;
  const path = lod === 'lod0' ? def.glb : def.lods![lod];
  const scene = (await loader.parseAsync(new Uint8Array(readFileSync(path)).buffer, '')).scene;
  scene.updateMatrixWorld(true);
  for (const name of def.animatedNodes.filter(n => n.startsWith('wheel'))) {
    const node: Object3D | undefined = scene.getObjectByName(name);
    expect(node, `${lod} ${name}`).toBeDefined();
    let meshes = 0;
    node!.traverse(n => (meshes += n instanceof Mesh ? 1 : 0));
    expect(meshes, `${lod} ${name} geometry`).toBeGreaterThan(0);
    const at = node!.getWorldPosition(new Vector3());
    // Front pivots ahead of the rear ones, left (L) on +Z, all at hub height above the ground.
    expect(Math.sign(at.z), `${name} side`).toBe(name.endsWith('L') ? 1 : -1);
    expect(at.y, `${name} hub height`).toBeGreaterThan(0.2);
    if (name.startsWith('wheelF')) expect(at.x, `${name} ahead`).toBeGreaterThan(0);
    if (name.startsWith('wheelR')) expect(at.x, `${name} behind`).toBeLessThan(0);
  }
});

test('the carrier relief stays on the outside of all eight rolling wheels and disappears in Game', async () => {
  const def = vehicles.find(v => v.armoured)!;
  const bytes = readFileSync(defs.get(def.asset)!.glb);
  const model = (await loader.parseAsync(new Uint8Array(bytes).buffer, '')).scene;
  const material = new MeshBasicMaterial();
  type Inputs = ConstructorParameters<typeof VehicleChassis>;
  const chassis = new VehicleChassis({} as Inputs[0], { fromVertexColors: () => material } as unknown as Inputs[1]);
  const wheels = chassis.carWheels(model, def, def.asset);
  expect(wheels).toHaveLength(8);
  const samples = Array.from({ length: 4 }, () => ({ rotation: 1.2, steer: 0, suspension: def.suspension }));
  type Pose = Parameters<VehicleChassis['poseWheels']>;
  const record = { wheels, lod: 'lod0' } as Pose[0];
  const body = { def, wheels: samples, previousWheels: samples } as unknown as Pose[1];
  chassis.poseWheels(record, body, 1, true);
  model.updateMatrixWorld(true);
  for (const wheel of wheels) {
    expect(wheel.rim?.parent).toBe(wheel.node);
    expect(wheel.rim?.visible).toBe(true);
    const centre = new Box3().setFromObject(wheel.rim!).getCenter(new Vector3());
    expect(Math.abs(centre.z)).toBeGreaterThan(Math.abs(wheel.node.position.z) + 0.15);
    expect(centre.x).toBeCloseTo(wheel.node.position.x);
  }
  chassis.poseWheels(record, body, 1, false);
  for (const wheel of wheels) expect(wheel.rim?.visible).toBe(false);
  chassis.clear();
  chassis.wreck.dispose();
  material.dispose();
});
