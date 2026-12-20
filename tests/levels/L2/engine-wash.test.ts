import { expect, test, vi } from 'vitest';
import { MeshBasicNodeMaterial, Sprite } from 'three/webgpu';
import { EngineWash, washPose } from '../../../src/levels/L2/views/EngineWash';
import { l2Anchors, l2Truck } from '../../../src/levels/L2/data';
import type { Materials } from '../../../src/render/Materials';
import { WaterFlow } from '../../../src/render/npc/WaterFlow';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

vi.mock('../../../src/render/district/signCanvas', () => ({ paint: () => null }));

test('the nozzle sweeps along the engine with two grips behind its tip', () => {
  const hits: number[] = [];
  for (let tick = 0; tick < 420; tick += 7) {
    const { pose, coupling, tip, direction, impact } = washPose(tick / 60, 0);
    expect(tip.distanceTo(coupling)).toBeCloseTo(0.79);
    expect(pose.bracedWrists).toBeDefined();
    expect(direction.x).toBeLessThan(0);
    expect(impact.x - l2Truck.x).toBeCloseTo(1.06);
    expect(impact.y).toBeGreaterThan(1.25);
    hits.push(impact.z);
  }
  expect(Math.max(...hits) - Math.min(...hits)).toBeGreaterThan(2);
});

test('the alarm releases both hands and cuts the jet before the nozzle falls, including a direct seek into the ride', () => {
  const material = new MeshBasicNodeMaterial();
  const wash = new EngineWash({ fromVertexColors: () => material } as unknown as Materials);
  const state = { phase: 'calm', crewIds: [1, 2, 3, 4, 5, 6], benchIds: [], alarmAt: 0 };
  const world = {
    entities: { get: () => ({ civilian: { state: 'calm' } }) },
    systems: { missions: { state: { l2: state } } },
    tick: 840,
  } as unknown as SimWorld;
  const water = wash.children.find(child => child instanceof WaterFlow)!;
  const mist = wash.children.find(child => child instanceof Sprite)!;
  try {
    wash.update(world);
    expect(wash.poses.has(5)).toBe(true);
    expect(water.visible && mist.visible).toBe(true);
    expect(water.count).toBeGreaterThan(18);
    state.phase = 'alarm';
    state.alarmAt = world.tick;
    wash.update(world);
    expect(wash.poses.size).toBe(0);
    expect(wash.props.size).toBe(0);
    expect(water.visible || mist.visible).toBe(false);
    const dropped = washPose(world.tick / 60, 0.5);
    expect(dropped.tip.y).toBeCloseTo(0.114);
    expect(dropped.coupling.y).toBeCloseTo(dropped.tip.y);
    expect(dropped.tip.z).toBeGreaterThan(l2Anchors['l2-crew-5'][1] + 0.35);
    state.phase = 'ride';
    world.tick += 900;
    wash.update(world);
    expect(water.visible || mist.visible).toBe(false);
  } finally {
    wash.dispose();
    material.dispose();
  }
});
