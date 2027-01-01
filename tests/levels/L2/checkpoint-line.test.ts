import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l2Of } from '../../../src/levels/L2/access';
import { l2 } from '../../../src/levels/L2/data';

test('those who wait behind the police line run further in when the horde comes, never out to meet it, and none is a child', async () => {
  for (const seed of [1, 2]) {
    const { world, mission } = await loadMission('L2', seed);
    try {
      if (!world.tick) world.update();
      l2Of(mission)!.completed('doors');
      const s = mission.state.l2!,
        her = world.entities.get(1)!,
        out = new Set<string>();
      let fled = 0;
      for (let i = 0; i < 60 * 25; i++) {
        her.health.current = her.health.max;
        Object.assign(her.transform, { x: 70, z: 30 });
        world.spatial.set(1, 70, 30);
        // The horde is at the cars: the fright reaches the whole line.
        if (i === 120) for (const id of s.lineIds) l2Of(mission)!.outbreak().panic(world.entities.get(id)!, { x: 70, z: 30 });
        world.update();
        const signalling = s.officerIds.filter(id => world.entities.get(id)?.civilian?.story?.clip === 'npc-wave-in');
        expect(signalling.length).toBeLessThanOrEqual(1);
        for (const id of s.lineIds) {
          const e = world.entities.get(id);
          if (!e?.civilian || e.infected || e.hidden || e.pendingAdmission) continue;
          expect(e.civilian.adult).toBe(true);
          if (e.civilian.state === 'flee' || e.civilian.state === 'alarmed') fled++;
          if (e.transform.x < l2.checkpoint.gateX) out.add(`${id} at ${e.transform.x.toFixed(1)},${e.transform.z.toFixed(1)} tick ${world.tick}`);
        }
      }
      expect(s.lineIds.length).toBe(l2.checkpoint.civilians);
      expect(fled).toBeGreaterThan(0);
      expect([...out].slice(0, 5)).toEqual([]);
    } finally {
      world.dispose();
    }
  }
}, 240_000);
