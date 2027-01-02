import { Lighting } from '../../../src/render/Lighting';
import { Materials } from '../../../src/render/Materials';
import { onFootCourierMaterial, useCourierDepth } from '../../../src/render/characters/courierDepth';
import { expect, test } from 'vitest';
import { Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, Scene, Texture } from 'three/webgpu';
import { EntityAssets } from '../../../src/render/EntityAssets';

test.each([
  ['veh.evac-bus', 1.25],
  ['veh.sedan', 0.25],
] as const)('camera clearance for %s follows the actual vehicle in world space', (id, floor) => {
  const model = new Group();
  model.userData.assetId = id;
  model.position.set(1, 1.25, 8);
  const body = new Mesh(new BoxGeometry(9, 4, 2), new MeshBasicMaterial());
  body.position.y = 1;
  model.add(body);
  const assets = Object.assign(Object.create(EntityAssets.prototype), {
    presentedCourierVehicle: 4,
    world: { entities: new Map() },
    records: new Map([[4, { model }]]),
  });
  const bounds = new Box3();
  expect(assets.playerBounds(bounds)).toBe(true);
  expect(bounds.min.y).toBeCloseTo(floor);
  expect(bounds.max.y).toBeCloseTo(4.25);
  expect(bounds.max.z).toBeCloseTo(9);
  body.geometry.dispose();
  body.material.dispose();
});

test('the same seat and passenger rejoin the new coach LOD after disembarking', () => {
  const passenger = { hidden: true, health: { current: 100 } };
  const seat = new Group();
  let poses = 0, expressions = 0;
  const copy = Object.assign(new Group(), {
    actorId: 7,
    express: () => expressions++,
    pose: (slot: Group) => {
      expect(copy.parent).toBe(slot.parent);
      copy.position.copy(slot.position);
      poses++;
    },
  });
  const coach = () => {
    const model = new Group();
    model.userData.assetId = 'veh.evac-bus';
    return model;
  };
  const record = { model: coach() };
  const assets: EntityAssets = Object.assign(Object.create(EntityAssets.prototype), {
    world: {
      tick: 60,
      systems: {},
      level: { presentation: { vehicle: { coachRoster: () => [7] } } },
      entities: new Map([[7, passenger]]),
    },
    records: new Map([[2, record]]),
    passengers: { get: () => copy, values: () => [copy], seat: () => seat },
  });
  const { updatePassengers } = assets.labControls();
  updatePassengers();
  updatePassengers();
  expect(poses).toBe(1);
  expect(expressions).toBe(2);
  const position = copy.position.clone();
  expect(copy.parent).toBe(record.model);
  passenger.hidden = false;
  updatePassengers();
  expect(copy.parent).toBeNull();
  expect(copy.visible).toBe(false);
  expect(assets.diagnostics().passengers.get(7)).toBe(copy);
  record.model = coach();
  passenger.hidden = true;
  updatePassengers();
  expect(copy.parent).toBe(record.model);
  expect(copy.position).toEqual(position);
  expect(poses).toBe(2);
  expect(copy.visible).toBe(true);
});

test('the loading warm-up seats passengers who board later, and the restore takes them off again', () => {
  const follower = { hidden: false, health: { current: 100 } };
  const seat = new Group();
  const copy = Object.assign(new Group(), {
    actorId: 9,
    pose: (slot: Group) => copy.position.copy(slot.position),
  });
  copy.visible = false;
  const model = new Group();
  model.userData.assetId = 'veh.evac-bus';
  const assets: EntityAssets = Object.assign(Object.create(EntityAssets.prototype), {
    world: {
      level: { presentation: { vehicle: { coachRoster: () => [9] } } },
      entities: new Map([[9, follower]]),
    },
    records: new Map([[2, { model }]]),
    passengers: { get: () => copy, values: () => [copy], seat: () => seat },
  });
  const restore = assets.prewarmPassengers();
  expect(restore).toBeDefined();
  expect(copy.parent).toBe(model);
  expect(copy.visible).toBe(true);
  // A frame during the warm-up must not take the copy off before the loading pass compiled it.
  assets.labControls().updatePassengers();
  expect(copy.parent).toBe(model);
  restore!();
  expect(copy.parent).toBeNull();
  expect(copy.visible).toBe(false);
  restore!();
  expect(assets.prewarmPassengers()).toBeDefined();
});

test('a passenger already aboard stays seated through the loading warm-up and its restore', () => {
  const boarded = { hidden: true, health: { current: 100 } },
    follower = { hidden: false, health: { current: 100 } };
  const seats = new Map([
    [3, new Group()],
    [4, new Group()],
  ]);
  const occupant = (actorId: number) => {
    const copy = Object.assign(new Group(), {
      actorId,
      express: () => {},
      pose: (slot: Group) => copy.position.copy(slot.position),
    });
    copy.visible = false;
    return copy;
  };
  const copies = new Map([
    [3, occupant(3)],
    [4, occupant(4)],
  ]);
  const model = new Group();
  model.userData.assetId = 'veh.evac-bus';
  const assets: EntityAssets = Object.assign(Object.create(EntityAssets.prototype), {
    world: {
      tick: 60,
      systems: {},
      level: { presentation: { vehicle: { coachRoster: (_w: unknown, _id: number, prewarm: boolean) => (prewarm ? [3, 4] : [3]) } } },
      entities: new Map([
        [3, boarded],
        [4, follower],
      ]),
    },
    records: new Map([[2, { model }]]),
    passengers: { get: (id: number) => copies.get(id), values: () => copies.values(), seat: (id: number) => seats.get(id) },
  });
  assets.labControls().updatePassengers();
  const aboard = copies.get(3)!,
    later = copies.get(4)!;
  const seated = aboard.position.clone();
  expect(aboard.parent).toBe(model);
  expect(later.parent).toBeNull();
  const restore = assets.prewarmPassengers()!;
  expect(later.parent).toBe(model);
  expect(later.visible).toBe(true);
  restore();
  expect(aboard.parent).toBe(model);
  expect(aboard.visible).toBe(true);
  expect(aboard.position).toEqual(seated);
  expect(later.parent).toBeNull();
  expect(later.visible).toBe(false);
});

test.each(['female', 'male'] as const)('the seated %s courier shares the map but keeps normal cab depth', variant => {
  const light = new Lighting(new Scene());
  const materials = new Materials(light);
  const map = new Texture();
  try {
    const driver = materials.fromTexture(`vehicle:char.courier-${variant}`, map);
    const depth = driver.depthNode;
    const walking = onFootCourierMaterial(materials, variant, map);
    useCourierDepth(walking);
    expect(walking.map).toBe(driver.map);
    expect(walking.depthNode).not.toBe(depth);
    expect(driver.depthNode).toBe(depth);
    expect(driver.heroFigure.value).toBe(0);
  } finally {
    map.dispose();
    materials.dispose();
    light.dispose();
  }
});

test('film passenger takes a free coach window without replacing any roster member', () => {
  const model = new Group(), seat = new Group();
  model.userData.assetId = 'veh.evac-bus';
  const roster = Array.from({ length: 12 }, (_, i) => i + 2);
  const assets: EntityAssets = Object.assign(Object.create(EntityAssets.prototype), {
    world: { level: { presentation: { vehicle: { coachRoster: () => roster } } } },
    records: new Map([[2, { model }]]),
    passengers: { seat: () => seat },
  });
  expect(assets.courierSeat()).toBeUndefined();
  assets.presentedCourierVehicle = 2;
  expect(assets.courierSeat()).toBe(seat);
  expect(seat.parent).toBe(model);
  expect(seat.position.x).toBeGreaterThan(1);
  expect(seat.position.z).toBeGreaterThan(0.8);
  roster.push(1);
  expect(assets.courierSeat()).toBeUndefined();
  roster.pop();
  roster.push(...roster);
  // A full coach too has the window behind the door for her since her departure is a film; the film would show an empty seat.
  expect(assets.courierSeat()).toBe(seat);
  expect(seat.position.x).toBeGreaterThan(1);
  expect(roster).toHaveLength(24);
  // A smaller group used to put her at the back while the camera stayed by the door.
  const window = seat.position.clone();
  for (const count of [20, 16, 12, 4, 0]) {
    roster.length = count;
    expect(assets.courierSeat()?.position).toEqual(window);
  }
});
