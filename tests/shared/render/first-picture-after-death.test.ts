import { BoxGeometry, Group, Mesh, MeshLambertNodeMaterial, Object3D, Scene, Vector3 } from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import { AssetRegistry } from '../../../src/render/assets/registry';
import { VehicleOccupant } from '../../../src/render/characters/VehicleOccupant';
import { EntityAssets } from '../../../src/render/EntityAssets';
import { EntityCache } from '../../../src/render/EntityCache';
import { Lighting } from '../../../src/render/Lighting';
import { Materials } from '../../../src/render/Materials';
import { VehicleView } from '../../../src/render/VehicleView';
import { loadMission } from '../../../tools/sim-runner/load';

// PO 2026-12-31: "There is a car in front of me but not shown. It was there and then disappeared." After every death the views built each
// car, bus and tank anew: read, compile, show, half a second in which there was only its shadow on the street.
const levels = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'] as const;

/** Every node of these views that is drawn, down to its meshes. */
function drawn(...roots: Group[]): Set<string> {
  const seen = new Set<string>();
  for (const root of roots) root.traverseVisible(node => void (node.userData.assetId && seen.add(`${node.userData.assetId} ${node.uuid}`)));
  return seen;
}

test.each(levels)(
  '%s: the vehicles and large objects of the level stand in the first picture after a death',
  async level => {
    vi.spyOn(AssetRegistry.prototype, 'loadAsset').mockImplementation(async () => {
      const body = new Mesh(new BoxGeometry(), new MeshLambertNodeMaterial());
      body.name = 'body';
      const seat = new Object3D();
      seat.name = 'driverSeat';
      return new Group().add(body, seat) as never;
    });
    vi.spyOn(VehicleOccupant, 'load').mockImplementation(
      async (_, actorId, asset) =>
        Object.assign(new Group(), { actorId, asset, pose() {}, express() {}, speak() {}, dispose() {} }) as unknown as VehicleOccupant,
    );
    const lighting = new Lighting(new Scene()),
      materials = new Materials(lighting),
      { world, mission } = await loadMission(level, 1);
    if (mission.state.phase === 'briefing') mission.begin();
    for (let i = 0; i < 30; i++) world.update();
    const view = { cameraTarget: new Vector3().copy(world.entities.get(1)!.transform as never) } as ConstructorParameters<typeof VehicleView>[2];
    const cars = world.systems.vehicles && new VehicleView(world, materials, view),
      actors = new EntityAssets(world, false, materials);
    await cars?.load();
    await actors.init(view);
    actors.update();
    const views = [actors, ...(cars ? [cars] : [])],
      before = drawn(...views);
    if (world.systems.vehicles?.cars.size) expect(before.size, 'the level shows its vehicles').toBeGreaterThan(0);
    for (let death = 0; death < 2; death++) {
      const epoch = world.entities.restoreEpoch;
      mission.restore();
      expect(world.entities.restoreEpoch).toBeGreaterThan(epoch);
      // One picture, with nothing awaited.
      cars?.update(1);
      actors.update();
      expect([...before].filter(one => !drawn(...views).has(one)), 'missing').toEqual([]);
    }
    cars?.dispose();
    actors.dispose();
    materials.dispose();
    lighting.dispose();
  },
  180_000,
);

test('what a restore gives another owner is let go, what fits stays', () => {
  let epoch = 0;
  const now = new Map([[1, 'bus'], [2, 'tank']]),
    dropped: number[] = [],
    cache = new EntityCache<string>(() => epoch, (_, id) => dropped.push(id), (_, id, owner) => now.get(id) === owner);
  cache.set(1, 'a', 'bus').set(2, 'b', 'tank').set(3, 'c', 'car');
  now.set(2, 'car');
  now.delete(3);
  epoch++;
  expect([...cache]).toEqual([[1, 'a']]);
  expect(dropped).toEqual([2, 3]);
});

