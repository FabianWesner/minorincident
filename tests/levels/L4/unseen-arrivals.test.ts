import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l4Of } from '../../../src/levels/L4/access';

test('an exposed street mouth still supplies an unseen runner and Alpha', async () => {
  const { world, mission } = await loadMission('L4', 1);
  try {
    mission.loadCheckpoint('turn');
    const war = l4Of(mission)!,
      ai = world.systems.infected!,
      player = world.entities.get(1)!;
    for (const kind of ['infected.runner', 'infected.alpha']) {
      const at = war.arrival({ x: -39, z: 1 }, kind);
      expect(at).toBeDefined();
      expect(ai.director.unseen(kind, at!)).toBe(true);
      expect(Math.hypot(at!.x - player.transform.x, at!.z - player.transform.z)).toBeLessThan(80);
    }
  } finally {
    world.dispose();
  }
}, 180_000);
