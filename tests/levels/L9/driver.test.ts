import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { RayCursor } from '../../../src/input/devices/RayCursor';
import { RoadLens } from '../../../src/levels/L9/views/driver';
import type { LevelViewHost } from '../../../src/render/levelView';
import { View } from '../../../src/render/View';

function setup() {
  const view = new View(),
    lens = new RoadLens();
  const transform = { x: 22, z: 5, y: 0.93, yaw: 0 };
  const level = { state: { phase: 'driving', carId: 17 }, driving: { holding: () => false } };
  const vehicles = { active: 17 as number | null, cars: new Map([[17, { entity: { transform } }]]) };
  const world = { scenario: 'L9', systems: { missions: { controller: { id: 'L9', level } }, vehicles } };
  const host = { world, view, camera: view.camera, vehicles: () => null } as unknown as LevelViewHost;
  view.camera.far = 1600;
  view.reset(transform);
  const frame = () => {
    lens.update(host, 1 / 60);
    view.update(transform, 1 / 60);
  };
  return { view, lens, host, frame, level, vehicles, transform };
}
test('Cab, map and chase share one untouched director frustum through zoom, turns and portrait resize', () => {
  const { view, lens, frame, transform } = setup();
  const reference = new View();
  reference.reset(transform);
  for (const v of [view, reference]) {
    v.driving = v.driverWide = true;
    v.framing = () => ({ scale: 1.04, fovDeg: 29 });
  }
  for (const mode of ['cab', 'map', 'chase']) {
    expect(lens.mode).toBe(mode);
    for (let i = 0; i < 36; i++) {
      transform.x += 0.125;
      transform.yaw += 0.019;
      frame();
      reference.update(transform, 1 / 60);
      if (i === 12 || i === 30) for (const v of [view, reference]) v.resize(i === 12 ? 412 : 1440, 900);
      if (i === 20) for (const v of [view, reference]) v.zoom(0.12, true);
      expect(view.simCamera.projectionMatrix.elements).toEqual(reference.simCamera.projectionMatrix.elements);
      expect(view.simCamera.matrixWorld.elements).toEqual(reference.simCamera.matrixWorld.elements);
      expect(view.camera.far).toBe(mode === 'map' ? 1600 : 100);
      expect(view.camera.fov > 45).toBe(mode !== 'map');
    }
    view.cycleCamera!();
  }
});
test('Stop, dismount, crash, map and inspection all give the lens back', () => {
  const { frame, level, view, vehicles } = setup();
  frame();
  const restore = () => {
    frame();
    expect(view.playLens).toBeUndefined();
    expect(view.camera.far).toBe(1600);
    expect(view.cycleCamera).toBeUndefined();
  };
  level.driving.holding = () => true;
  restore();
  level.driving.holding = () => false;
  frame();
  expect(view.playLens).toBeDefined();
  vehicles.active = null;
  restore();
  vehicles.active = 17;
  frame();
  view.inspectionPose = { position: [1, 3, 5], target: [0, 0, 0] };
  restore();
  view.inspectionPose = null;
  frame();
  level.state.phase = 'approach';
  restore();
});
test('each driving lens projects a visible road target to the same steering command input', () => {
  const { view, frame, transform } = setup();
  view.driving = view.driverWide = true;
  const width = 1440,
    height = 900;
  view.resize(width, height);
  const el = { getBoundingClientRect: () => ({ width, height, left: 0, top: 0 }) } as HTMLElement;
  const cursor = new RayCursor(view.camera, el);
  cursor.setHeightField(() => 0.05);
  for (const mode of ['cab', 'map', 'chase']) {
    frame();
    if (mode === 'cab') expect(cursor.project(width / 2, 0)).toBeNull();
    for (const offset of [-0.8, 0, 0.8]) {
      const road = new Vector3(transform.x + 6, 0.05, transform.z + offset);
      const screen = road.clone().project(view.camera);
      expect(Math.max(Math.abs(screen.x), Math.abs(screen.y)), mode).toBeLessThan(1);
      const point = cursor.project(((screen.x + 1) * width) / 2, ((1 - screen.y) * height) / 2)!;
      expect(point.x).toBeCloseTo(road.x, 6);
      expect(point.z).toBeCloseTo(road.z, 6);
    }
    view.cycleCamera!();
  }
});

test('a held cursor above the cab horizon keeps the same steering vector across lens changes', () => {
  const { view, frame, transform } = setup();
  view.driving = view.driverWide = true;
  view.resize(1440, 900);
  const el = { getBoundingClientRect: () => ({ width: 1440, height: 900, left: 0, top: 0 }) } as HTMLElement;
  const cursor = new RayCursor(() => view.pointerCamera, el);
  for (let i = 0; i < 180; i++) frame();
  const commands = [];
  const reference = cursor.project(990, 12)!;
  const { x, z } = reference;
  for (const mode of ['cab', 'map', 'chase']) {
    frame();
    const point = cursor.project(990, 12);
    expect(point, mode).not.toBeNull();
    expect(point!.x).toBeCloseTo(x, 4);
    expect(point!.z).toBeCloseTo(z, 4);
    const delta = Math.atan2(transform.z - point!.z, point!.x - transform.x) - transform.yaw;
    commands.push(Math.max(-1, Math.min(1, 2 * Math.atan2(Math.sin(delta), Math.cos(delta)))));
    view.cycleCamera!();
  }
  expect(commands[1]).toBeCloseTo(commands[0]);
  expect(commands[2]).toBeCloseTo(commands[0]);
});
