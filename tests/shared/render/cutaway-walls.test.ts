import { Box3, Object3D, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { expect, test } from 'vitest';
import { cutFootprint, placedWall, type Wall } from '../../../src/render/district/cutFootprint';
import { destructionParts } from '../../../src/content/assets/destructionModel';
import { RevealSubject } from '../../../src/render/game/RevealSubject';
import { DistrictOcclusion } from '../../../src/render/district/DistrictOcclusion';

function box(x: number, z: number, halfX: number, halfZ: number): Wall {
  return { x, z, halfX, halfZ, y: 1, halfY: 1, yaw: 0 };
}

test('wall union keeps the jambs clear of the lintel, the recess and the far side of the door', () => {
  const walls = [box(-2, 0, 1, 0.1), box(2, 0, 1, 0.1), { ...box(0, 0, 1, 0.1), y: 2.5, halfY: 0.5 }, box(-2.9, 1, 0.1, 1)];
  const strips = cutFootprint(walls, 0);
  const onCap = (x: number, z: number) => strips.some(b => Math.abs(x - b.x) <= b.halfX + 1e-6 && Math.abs(z - b.z) <= b.halfZ + 1e-6);
  expect(onCap(0, 0)).toBe(false);
  expect(onCap(1, 0)).toBe(true);
  expect(onCap(-1, 0)).toBe(true);
  expect(onCap(-2.9, 1)).toBe(true);
  expect(onCap(-2.7, 1)).toBe(false);
  expect(cutFootprint(walls, 3)).toEqual([]);
  const joined = cutFootprint([box(1, 0, 1, 1), box(-1, 0, 1, 1), box(0.2, 0, 1, 1)], 0);
  expect(joined).toHaveLength(4);
  expect(joined.every(b => Math.abs(b.x) > 1.7 || Math.abs(b.z) > 0.7)).toBe(true);
});

test('the actual oriented contact, district shift and corners survive rotated and repeated boxes', () => {
  const angle = 0.43;
  const wall = placedWall({ min: [-4, 0, -6], max: [6, 5, 4], navFootprint: { x: 1, z: -1, yaw: angle, halfX: 4, halfZ: 2 } }, [102, 35]);
  const strips = cutFootprint([wall, wall], 0);
  expect(strips).toHaveLength(4);
  for (const s of strips) {
    const dx = s.x - 103,
      dz = s.z - 34;
    expect(s.yaw).toBe(angle);
    expect(Math.abs(dx * Math.cos(angle) - dz * Math.sin(angle)) + s.halfX).toBeCloseTo(4, 5);
    expect(Math.abs(dx * Math.sin(angle) + dz * Math.cos(angle)) + s.halfZ).toBeCloseTo(2, 5);
  }
});

test('a corner restores the wall gradually and reversing resumes its fade without disturbing a sibling', () => {
  const camera = new PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, 3, 10);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  const wall = new Object3D(),
    sibling = new Object3D();
  wall.position.set(0, 0, 5);
  sibling.position.set(-20, 0, 5);
  const batch = {
    seeThrough(enabled: boolean, ref: Object3D, lens: boolean, whole: boolean) {
      Object.assign(ref.userData, { occluder: enabled, lensOccluder: lens && enabled, wholeOccluder: whole && enabled });
    },
  };
  const fragment = wall.clone();
  const parts = {
    lodBatches: [
      {
        id: 'bld.apartment-block-a',
        refs: [wall, sibling],
        origin: [0, 0],
        height: 5,
        foot: { cx: 0, cz: 0, hx: 1, hz: 1 },
        hero: batch,
        near: batch,
        far: batch,
      },
    ],
    dressingEntries: [
      { id: 'decay.collapsed-facade', refs: [fragment], origin: [0, 0], height: 5, foot: { cx: 0, cz: 0, hx: 1, hz: 1 }, batch },
    ],
  };
  type Args = ConstructorParameters<typeof DistrictOcclusion>;
  const policy = new DistrictOcclusion(
    parts as unknown as Args[0],
    {} as Args[1],
    () => {},
    () => {},
  );
  policy.wholeBuildings = true;
  const frame = (x: number, time: number) =>
    policy.update(
      { camera } as Parameters<DistrictOcclusion['update']>[0],
      true,
      { x, y: 0.7, z: 0 },
      new Box3(new Vector3(x - 0.3, 0, -0.3), new Vector3(x + 0.3, 1.8, 0.3)),
      false,
      undefined,
      time,
    );
  frame(0, 0);
  expect(wall.userData.wholeFade).toBe(1);
  expect(fragment.userData.occluder).toBe(true);
  frame(5, 0.09);
  expect(wall.userData.wholeFade).toBeCloseTo(0.5);
  expect(policy.cutPlacements.has(wall)).toBe(true);
  frame(5, 0.09);
  expect(wall.userData.wholeFade).toBeCloseTo(0.5);
  frame(0, 0.135);
  expect(wall.userData.wholeFade).toBeCloseTo(0.75);
  frame(5, 0.4);
  expect(policy.cutPlacements.size).toBe(0);
  expect(sibling.userData.occluder).toBe(false);
  expect(fragment.userData.occluder).toBe(false);
  policy.seeThroughOff = true;
  frame(0, 0.5);
  expect(policy.cutPlacements.size).toBe(0);
});

test('baked markers match the layout anchor, leave supports open and yield living silhouettes', async () => {
  const { CutawayWalls } = await import('../../../src/render/district/CutawayWalls');
  const { NotEqualStencilFunc, InstancedMesh } = await import('three/webgpu');
  const district = {
    composition: { timeOfDay: 'morning' },
    pavingHeight: () => 0,
    districts: [
      {
        id: 'sample',
        origin: [10, 5],
        decay: {
          placements: [{ assetId: 'bld.house-a', position: [1, 0, 3], id: 'block' }],
          colliders: [
            { id: 'block/geometry-0', aabb: { min: [0, 0, 2], max: [2, 2, 4] } },
            { id: 'block/geometry-1', walkable: true, aabb: { min: [-10, 0, -10], max: [10, 0.4, 10] } },
          ],
        },
      },
    ],
  };
  const wall = new CutawayWalls(district as unknown as ConstructorParameters<typeof CutawayWalls>[0]);
  const world = { entities: { get: () => ({ transform: { y: 0.7 } }) }, systems: {} } as unknown as Parameters<typeof wall.update>[0];
  const ref = new Object3D();
  ref.position.set(1, 0, 3);
  ref.userData = { placementId: 'sample/inst:bld.house-a:11', occluder: true };
  const cut = new Set([ref]);
  try {
    const mesh = wall.children[0];
    if (!(mesh instanceof InstancedMesh)) throw new Error('Missing cutaway during scene warm-up');
    expect(wall.visible).toBe(false);
    expect(mesh.count).toBe(0);
    wall.update(world, cut, new Set(), true);
    expect(wall.children[0]).toBe(mesh);
    expect(mesh.count).toBe(4);
    expect(mesh.instanceMatrix.getX(0)).toBeCloseTo(0.23);
    expect(mesh.instanceMatrix.array[12]).toBeCloseTo(10 + 0.115);
    expect(mesh.material.stencilFunc).toBe(NotEqualStencilFunc);
    expect(mesh.material.stencilWriteMask).toBe(0);
    expect(mesh.renderOrder).toBeGreaterThan(0);
    wall.update(world, cut, new Set(), false);
    expect(wall.visible).toBe(false);
    ref.userData.destructed = true;
    wall.update(world, cut, new Set(), true);
    expect(wall.visible).toBe(false);
  } finally {
    wall.dispose();
  }
});

test('the melee reveal clears prone runners and fallen followers without reaching hidden or distant bodies', () => {
  const subject = new RevealSubject();
  const current = { x: 0, y: 0.7, z: 0, yaw: 0 };
  const body = (x: number) => ({ transform: { ...current, x }, health: { current: 0 } });
  const entities = [
    { ...body(2.4), infected: {} },
    { ...body(-2), civilian: { survivor: {}, state: 'down' }, health: { current: 1 } },
    { ...body(3), escort: { state: 'downed' }, hidden: true },
    { ...body(-8), infected: {} },
  ];
  const world = {
    entities: { get: (id: number) => entities[id - 2], iterate: () => [] },
    spatial: { query: () => [2, 3, 4, 5] },
  };
  subject.update(world as unknown as Parameters<RevealSubject['update']>[0], {
    current, bicycle: null, vehicles: null, entityAssets: null, objective: undefined, seated: false, infectedRadius: 18,
  });
  expect(subject.subject.max.x).toBeCloseTo(3.65);
  expect(subject.subject.min.x).toBeCloseTo(-3.25);
  expect(subject.courier.max.x).toBeCloseTo(0.35);
});

test('vehicles, props and damaged vehicle shells fade without a foundation outline', async () => {
  const { CutawayWalls } = await import('../../../src/render/district/CutawayWalls');
  const district = {
    composition: { timeOfDay: 'morning' },
    pavingHeight: () => 0,
    districts: [
      {
        id: 'sample',
        origin: [0, 0],
        decay: {
          placements: [
            { assetId: 'veh.suv-dark', position: [1, 0, 3], id: 'car', scale: [1, 1, 1], yaw: 0 },
            { assetId: 'prop.bench', position: [4, 0, 3], id: 'bench', scale: [1, 1, 1], yaw: 0 },
          ],
          colliders: [
            { id: 'car/geometry-0', aabb: { min: [-1, 0, -2], max: [1, 1.6, 2] } },
            { id: 'bench/geometry-0', aabb: { min: [-0.8, 0, -0.3], max: [0.8, 0.9, 0.3] } },
          ],
        },
      },
    ],
  };
  const wall = new CutawayWalls(district as unknown as ConstructorParameters<typeof CutawayWalls>[0]);
  const parts = destructionParts({ assetId: 'veh.suv-dark', destruction: { class: 'vehicle' } });
  const wreck = {
    id: 'sample/car',
    placement: { assetId: 'veh.suv-dark', scale: [1, 1, 1], yaw: 0 },
    parts,
    home: { p: [1, 0, 3] },
    present: true,
    state: { revision: 1, hp: parts.map(part => part.hp), collapsed: false },
  };
  const navWall = {
    x: 4,
    y: 0.45,
    z: 3,
    halfX: 0.8,
    halfY: 0.45,
    halfZ: 0.3,
    navFootprint: { x: 4, z: 3, halfX: 0.8, halfZ: 0.3, yaw: 0 },
  };
  const world = {
    entities: { get: () => ({ transform: { y: 0.7 } }) },
    systems: {
      destruction: { objects: [wreck] },
      props: { items: [{ entityId: 9, assetId: 'prop.bench' }], navWalls: new Map([[9, navWall]]) },
    },
  } as unknown as Parameters<typeof wall.update>[0];
  const refs = [
    Object.assign(new Object3D(), { userData: { placementId: 'sample/car', occluder: true } }),
    Object.assign(new Object3D(), { userData: { placementId: 'sample/car', occluder: true, destructed: true } }),
    Object.assign(new Object3D(), {
      userData: { placementId: 'sample/bench', occluder: true, propEnabled: true, propEntityId: 9 },
    }),
  ];
  try {
    wall.update(world, new Set(refs), new Set(), true);
    expect(wall.visible).toBe(false);
  } finally {
    wall.dispose();
  }
});

test('a survivor stepping out across the pavement clears leaves without extending the melee reveal', () => {
  const subject = new RevealSubject();
  const current = { x: 0, y: 0.7, z: 0, yaw: 0 };
  const transform = { ...current, x: 4.5 };
  const person = { transform, civilian: { survivor: {}, walkOut: { steps: 1 } }, health: { current: 1 } };
  const world = {
    entities: { get: (id: number) => id === 2 ? person : undefined, iterate: () => [] },
    spatial: { query: ({ r }: { r: number }) => r >= transform.x ? [2] : [] },
  };
  const update = (fromBehind: boolean) => subject.update(world as unknown as Parameters<RevealSubject['update']>[0], {
    current, bicycle: null, vehicles: null, entityAssets: null, objective: undefined, seated: false, infectedRadius: 3.2, fromBehind,
  });
  update(false);
  expect(subject.emerging).toBe(transform);
  expect(subject.subject.max.x).toBeCloseTo(0.55);
  update(true);
  expect(subject.emerging).toBeUndefined();
});
