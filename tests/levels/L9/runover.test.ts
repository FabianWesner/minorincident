/** g-l9-runover (PO 2026-12-15: "L9, when driving over Zombie, I want sounds and the car should make a bump"): the L9 APC
 * reports every infected it drives over, the audio mapper plays the run-over cue for each body of a pack, and the drawn
 * body gets its bump from the same events. */
import { expect, test, vi } from 'vitest';
import { loadLevel } from '../../../tools/sim-runner/load';
import { preset } from '../../../src/sim/progression/Campaign';
import { l9Of } from '../../../src/levels/L9/access';
import { placeCar } from '../../../src/levels/L9/driving/course';
import { busRoadTarget } from '../../../src/levels/L9/driving/bus';
import { emptyInput } from '../../../src/core/InputFrame';
import { AudioEventMapper, type AudioEventHost } from '../../../src/audio/AudioEventMapper';
import { VehicleBumps } from '../../../src/render/vehicles/vehicleBumps';
import type { GameEvent } from '../../../src/sim/world/types';

test('L9: the APC driving through a pack emits a run-over per body, each heard and each bumping the hull', async () => {
  const world = await loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });
  try {
    const l9 = l9Of(world.systems.missions!)!;
    world.systems.missions!.begin();
    for (let i = 0; i < 5; i++) world.update();
    world.systems.combat!.damage.god = true;
    const car = world.systems.vehicles!.cars.get(l9.state.carId)!;
    expect(car.entity.archetype).toBe('vehicle.military-apc');
    const from = busRoadTarget(l9.driving, 60),
      ahead = busRoadTarget(l9.driving, 70);
    placeCar(l9.driving, car, from.x, from.z, -Math.atan2(ahead.z - from.z, ahead.x - from.x));
    world.update();
    for (let k = 0; k < 6; k++) {
      const p = busRoadTarget(l9.driving, 80 + k * 3);
      world.systems.infected!.spawn('infected.runner', { x: p.x + ((k % 3) - 1) * 0.6, z: p.z + ((k % 3) - 1) * 0.6 }, { state: 'chase' });
    }
    const hits: Extract<GameEvent, { type: 'vehicle.infected-hit' }>[] = [];
    const bumps = new VehicleBumps();
    let bumped = 0;
    world.events.on('vehicle.infected-hit', e => {
      if (e.type === 'vehicle.infected-hit') hits.push(e);
    });
    bumps.sync(world, world.tick);
    for (let t = 0; t < 300; t++) {
      world.applyInput({ ...emptyInput(), drive: { throttle: 1, steer: 0 } }, 'keyboard');
      world.update();
      bumps.sync(world, world.tick);
      if ((bumps.pose(car.entity.id)?.lift ?? 0) > 0) bumped++;
    }
    const runOvers = hits.filter(e => e.runOver && e.sourceId === car.entity.id);
    expect(runOvers.length, 'several bodies of the pack go under the APC').toBeGreaterThanOrEqual(3);
    expect(bumped, 'the hull bumps while it rolls over them').toBeGreaterThan(10);

    const play = vi.fn();
    const context = { currentTime: 0 };
    const mapper = new AudioEventMapper({ available: () => true, context, play, world } as unknown as AudioEventHost);
    for (const e of runOvers) {
      context.currentTime = e.tick / 60;
      mapper.event(e);
    }
    const heard = play.mock.calls.filter(c => c[0] === 'vehicle.zombie-runover');
    expect(heard.length, 'the pack is heard as several thumps').toBeGreaterThanOrEqual(3);
    expect(heard.length).toBeLessThanOrEqual(runOvers.length);
  } finally {
    world.dispose();
  }
}, 120_000);
