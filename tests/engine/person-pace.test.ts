import { expect, test } from 'vitest';
import { FIXED_DT } from '../../src/core/Clock';
import { emptyInput } from '../../src/core/InputFrame';
import { maxPersonMs } from '../../src/sim/body/motion';
import { missionControls } from '../../src/sim/missions/controls';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { loadMission } from '../../tools/sim-runner/load';

/** The longest step of one tick, with a hair for rounding. */
const longest = maxPersonMs * FIXED_DT + 1e-6;

/** Plays on and gives the longest step anybody of `ids` made in one tick. */
function longestStep(world: SimWorld, ids: readonly number[], ticks: number, input?: () => void): number {
  let most = 0;
  for (let t = 0; t < ticks; t++) {
    const was = ids.map(id => ({ ...world.entities.get(id)!.transform }));
    input?.();
    world.update();
    ids.forEach((id, i) => {
      const now = world.entities.get(id)!.transform;
      most = Math.max(most, Math.hypot(now.x - was[i].x, now.z - was[i].z));
    });
  }
  return most;
}

test('in the tunnel nobody is thrown out of the way of the courier, and she still gets through', async () => {
  const { world, mission } = await loadMission('L6', 1);
  mission.loadCheckpoint('mid-tunnel');
  const p = world.entities.get(1)!.transform,
    ids = mission.state.l6!.survivors.filter(r => r.status === 'following').map(r => r.id);
  // Two stand right against her, as when a running column stops behind her.
  missionControls(world).teleport(ids[0], { x: p.x + 0.5, z: p.z + 0.1 });
  missionControls(world).teleport(ids[1], { x: p.x + 0.8, z: p.z - 0.2 });
  const from = p.x;
  const most = longestStep(world, ids, 180, () => world.applyInput({ ...emptyInput(), move: { x: 1, z: 0 } } as never, 'keyboard'));
  expect(most).toBeLessThanOrEqual(longest);
  expect(world.entities.get(1)!.transform.x - from).toBeGreaterThan(8);
  world.dispose();
}, 120_000);
