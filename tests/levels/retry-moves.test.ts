import { expect, test } from 'vitest';
import { emptyInput } from '../../src/core/InputFrame';
import { loadMission } from '../../tools/sim-runner/load';
import type { SimWorld } from '../../src/sim/root/SimWorld';

function run(world: SimWorld, ticks: number, move = { x: 0, z: 0 }): void {
  for (let i = 0; i < ticks; i++) {
    world.applyInput({ ...emptyInput(), move }, 'keyboard');
    world.update();
  }
}

/** How far she (or what she drives, which gathers way slowly) comes with the keys, in any direction. */
function reach(world: SimWorld): number {
  const { transform } = world.entities.get(1)!,
    car = world.systems.vehicles?.active;
  let best = 0;
  for (let k = 0; k < 8 && best < 0.5; k++) {
    const from = { ...transform };
    run(world, car == null ? 30 : 120, { x: Math.cos((k * Math.PI) / 4), z: Math.sin((k * Math.PI) / 4) });
    best = Math.max(best, Math.hypot(transform.x - from.x, transform.z - from.z));
  }
  return best;
}

/** The longest beat a level may open with: the ride on the bus to the front. */
const longestBeat = 90 * 60;

// Review 2027-01-01: a checkpoint taken while a story beat holds her input restored the lock without an end.
// Those a level takes at a place, not for an objective, are taken where she stands.
test.each(['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'] as const)(
  '%s: after a retry at any checkpoint she can move, at the latest when the beat it stands in is over',
  async level => {
    const ids = ['start', ...(await loadMission(level, 1)).mission.def.checkpoints],
      failed: string[] = [];
    for (const id of ids) {
      let { world, mission } = await loadMission(level, 1);
      try {
        try {
          mission.loadCheckpoint(id);
        } catch {
          // The search has walked the mission to its end.
          world.dispose();
          ({ world, mission } = await loadMission(level, 1));
          run(world, 60);
          mission.checkpoint(id);
        }
        world.systems.player!.damage(1e6, world.tick, true);
        for (let i = 0; i < 1500 && world.entities.get(1)!.survivor!.diedAt !== null; i++) run(world, 1);
        world.debug.god = true;
        run(world, 120);
        const beat = world.storyLock && mission.controller?.story?.()?.id;
        if (world.storyLock && !beat) failed.push(`${id}: a lock without a beat`);
        for (let i = 0; i < longestBeat && world.storyLock; i++) run(world, 1);
        const far = reach(world);
        if (world.storyLock || far < 0.5) failed.push(`${id}: ${far.toFixed(2)} m, beat ${beat}, car ${world.systems.vehicles?.active}`);
      } finally {
        world.dispose();
      }
    }
    expect(failed).toEqual([]);
  },
  240_000,
);
