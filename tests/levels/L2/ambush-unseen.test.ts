import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l2Of } from '../../../src/levels/L2/access';
import { l2 } from '../../../src/levels/L2/data';

test('nobody of the market ambush comes into being where the picture or her eyes reach, wherever she waits', async () => {
  for (const [x, z] of [[-46.5, -39], [-47.4, -30]]) {
    const { world, mission } = await loadMission('L2', 1);
    try {
      if (!world.tick) world.update();
      l2Of(mission)!.completed('doors');
      const s = mission.state.l2!,
        { director } = world.systems.infected!,
        come = new Set<number>(),
        seen: string[] = [],
        her = world.entities.get(1)!;
      for (let i = 0; i < 60 * 20; i++) {
        her.health.current = her.health.max;
        Object.assign(her.transform, { x, z });
        world.spatial.set(1, x, z);
        world.update();
        for (const { id } of s.ambush) {
          if (!id || come.has(id)) continue;
          come.add(id);
          const p = world.entities.get(id)!.transform;
          if (!director.unwatched(p)) seen.push(`${id} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
        }
      }

      expect(seen).toEqual([]);
      expect(come.size).toBe(s.ambush.length);
      expect(come.size).toBe(l2.rescue.ambushDoors.reduce((n, [, count]) => n + count, 0));
    } finally {
      world.dispose();
    }
  }
}, 240_000);
