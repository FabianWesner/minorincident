import { Vector3 } from 'three';
import { expect, test, vi } from 'vitest';
import { RayCursor } from '../../../src/input/devices/RayCursor';
import { RoadLens } from '../../../src/levels/L9/views/driver';
import type { LevelViewHost } from '../../../src/render/levelView';
import { View } from '../../../src/render/View';

function setup(bumps: object | null = null) {
  const view = new View(),
    lens = new RoadLens();
  const transform = { x: 22, z: 5, y: 0.93, yaw: 0 };
  const level = { state: { phase: 'driving', carId: 17 }, driving: { holding: () => false } };
  const vehicles = { active: 17 as number | null, cars: new Map([[17, { entity: { transform } }]]) };
  const world = { scenario: 'L9', systems: { missions: { controller: { id: 'L9', level } }, vehicles } };
  const host = { world, view, camera: view.camera, vehicles: () => (bumps ? { bumps } : null) } as unknown as LevelViewHost;
  view.camera.far = 1600;
  view.reset(transform);
  const frame = () => {
    lens.update(host);
    view.update(transform, 1 / 60);
  };
  return { view, lens, host, frame, level, vehicles, transform };
}
test('The cab leaves the director frustum untouched through zoom, turns and portrait resize', () => {
  const { view, lens, frame, transform } = setup();
  const reference = new View();
  reference.reset(transform);
  for (const v of [view, reference]) {
    v.driving = v.driverWide = true;
    v.framing = () => ({ scale: 1.04, fovDeg: 29 });
  }
  {
    for (let i = 0; i < 36; i++) {
      transform.x += 0.125;
      transform.yaw += 0.019;
      frame();
      reference.update(transform, 1 / 60);
      if (i === 12 || i === 30) for (const v of [view, reference]) v.resize(i === 12 ? 412 : 1440, 900);
      if (i === 20) for (const v of [view, reference]) v.zoom(0.12, true);
      expect(view.simCamera.projectionMatrix.elements).toEqual(reference.simCamera.projectionMatrix.elements);
      expect(view.simCamera.matrixWorld.elements).toEqual(reference.simCamera.matrixWorld.elements);
      expect(view.camera.far).toBe(100);
      expect(view.camera.fov > 45).toBe(true);
    }
  }
  // PO 12-16: "No option to go out and have a look from above." Nothing offers another driving camera.
  expect(lens).not.toHaveProperty('mode');
  expect(view.cycleCamera).toBeUndefined();
  expect(view.simPointer).toBe(true);
});
test('Stop, dismount, crash and inspection all give the lens back', () => {
  const { frame, level, view, vehicles } = setup();
  frame();
  const restore = () => {
    frame();
    expect(view.playLens).toBeUndefined();
    expect(view.camera.far).toBe(1600);
    expect(view.simPointer).toBe(false);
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
test('the cab projects a visible road target to the same steering command input', () => {
  const { view, frame, transform } = setup();
  view.driving = view.driverWide = true;
  const width = 1440,
    height = 900;
  view.resize(width, height);
  const el = { getBoundingClientRect: () => ({ width, height, left: 0, top: 0 }) } as HTMLElement;
  const cursor = new RayCursor(view.camera, el);
  cursor.setHeightField(() => 0.05);
  for (const mode of ['cab']) {
    frame();
    expect(cursor.project(width / 2, 0)).toBeNull();
    for (const offset of [-0.8, 0, 0.8]) {
      const road = new Vector3(transform.x + 6, 0.05, transform.z + offset);
      const screen = road.clone().project(view.camera);
      expect(Math.max(Math.abs(screen.x), Math.abs(screen.y)), mode).toBeLessThan(1);
      const point = cursor.project(((screen.x + 1) * width) / 2, ((1 - screen.y) * height) / 2)!;
      expect(point.x).toBeCloseTo(road.x, 6);
      expect(point.z).toBeCloseTo(road.z, 6);
    }
  }
});

test('a held cursor above the cab horizon still steers on the follow rig plane', () => {
  const { view, frame, transform } = setup();
  view.driving = view.driverWide = true;
  view.resize(1440, 900);
  const el = { getBoundingClientRect: () => ({ width: 1440, height: 900, left: 0, top: 0 }) } as HTMLElement;
  const cursor = new RayCursor(() => view.pointerCamera, el);
  for (let i = 0; i < 180; i++) frame();
  const commands = [];
  const reference = cursor.project(990, 12)!;
  const { x, z } = reference;
  for (const mode of ['cab', 'cab']) {
    frame();
    const point = cursor.project(990, 12);
    expect(point, mode).not.toBeNull();
    expect(point!.x).toBeCloseTo(x, 4);
    expect(point!.z).toBeCloseTo(z, 4);
    const delta = Math.atan2(transform.z - point!.z, point!.x - transform.x) - transform.yaw;
    commands.push(Math.max(-1, Math.min(1, 2 * Math.atan2(Math.sin(delta), Math.cos(delta)))));
  }
  expect(commands[1]).toBeCloseTo(commands[0]);
});

test('run-over jolt: the cab eye lifts, nods and rolls; camera shake off holds it still', () => {
  const pose = { lift: 0.1, pitch: 0.04 };
  let seq = 1;
  const bumps = { pose: () => pose, kick: () => ({ seq, at: 0, strength: 1 }) };
  const run = (_mode: 'cab', shake: boolean, withBumps: boolean) => {
    const { view, lens, frame } = setup(withBumps ? bumps : null);
    view.cameraShake = shake;
    const roll = vi.spyOn(view, 'roll');
    frame();
    const { position, target } = lens;
    return { position: position.clone(), target: target.clone(), rolls: roll.mock.calls.length, roll, frame };
  };
  for (const mode of ['cab'] as const) {
    const still = run(mode, true, false),
      jolted = run(mode, true, true),
      off = run(mode, false, true);
    const lift = pose.lift,
      ahead = jolted.target.y - still.target.y - lift;
    expect(jolted.position.y - still.position.y, `${mode}: eye lift`).toBeCloseTo(lift, 6);
    expect(ahead, 'cab: the aim nods with the hull pitch').toBeGreaterThan(0);
    expect(jolted.rolls, `${mode}: roll kick`).toBe(1);
    expect(off.position.y - still.position.y, `${mode}: camera shake off keeps the eye still`).toBeCloseTo(0, 6);
    expect(off.target.y - still.target.y).toBeCloseTo(0, 6);
    expect(off.rolls, `${mode}: camera shake off: no roll`).toBe(0);
    // The same hit never kicks twice; the car's next hit does.
    jolted.frame();
    expect(jolted.roll).toHaveBeenCalledTimes(jolted.rolls);
    seq++;
    jolted.frame();
    expect(jolted.roll).toHaveBeenCalledTimes(2);
    seq = 1;
  }
});
