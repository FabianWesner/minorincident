/** PO 12-17 (L7 end): "Somehow, the last checkpoint in front of the bus is not a yellow circle anymore. ... Actually the
 * yellow circle appeared after some moment. It was me standing around. I was thinking I couldn't end the level."
 * The courier reaches the bus ahead of her group: the objective ring must be at the bus from the first frame and the
 * objective line must say what she is waiting for. */
import { afterAll, expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { emptyInput } from '../../../src/core/InputFrame';
import { missionControls } from '../../../src/sim/missions/controls';
import { objectiveView } from '../../../src/presentation/objectiveView';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

let world: SimWorld | undefined;
afterAll(() => world?.dispose());

test('L7: arriving at the bus ahead of the group shows the ring at the bus and a waiting reason', async () => {
  const loaded = await loadMission('L7', 1);
  world = loaded.world;
  const mission = loaded.mission;
  mission.loadCheckpoint('rocket');
  for (let i = 0; i < 5; i++) {
    world.applyInput(emptyInput(), 'keyboard');
    world.update();
  }
  expect(mission.state.steps.corridor.status).toBe('active');
  const bus = mission.anchor('l7-bus-boarding');
  missionControls(world).teleport('player', { x: bus.x - 1, z: bus.z });
  const samples: { t: number; step: string; ring: number; text: string }[] = [];
  let firstAtBus = -1;
  for (let i = 0; i < 90 * 60; i++) {
    world.applyInput(emptyInput(), 'keyboard');
    world.update();
    const p = world.entities.get(1)!.transform,
      view = objectiveView(mission, p);
    const ring = view.ring.anchor ? Math.hypot(view.ring.anchor.x - p.x, view.ring.anchor.z - p.z) : Infinity;
    if (firstAtBus < 0 && ring < 8) firstAtBus = i;
    if (i % 60 === 0 || i < 3) samples.push({ t: i / 60, step: view.active?.id ?? '-', ring: Math.round(ring), text: view.text });
    if (view.active?.id === 'departure' || mission.state.phase !== 'playing') break;
  }
  console.log(`[l7-bus-ring] ring at the bus after ${(firstAtBus / 60).toFixed(2)} s`, JSON.stringify(samples.slice(0, 6)), samples.at(-1));
  expect(samples[0].step).toBe('corridor');
  expect(firstAtBus, 'ticks until the objective ring is at the bus').toBeLessThanOrEqual(1);
  expect(samples[0].text).toMatch(/Wait for the group/);
}, 300_000);
