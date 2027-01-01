import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l3Of } from '../../../src/levels/L3/access';

test('the infected officers come on foot out of the door of the station, one behind the other', async () => {
  const { world, mission } = await loadMission('L3', 1);
  try {
    const l3 = l3Of(mission)!,
      { s } = l3;
    l3.completed('armory');
    const from = new Map<number, number>();
    for (let i = 0; i < 60 * 45 && s.phase !== 'fallback'; i++) {
      world.entities.get(1)!.health.current = 100;
      world.update();
      const way = s.stationDoor;
      if (!way) continue;
      for (const w of s.waves) {
        if (w.dir !== 'station' || !w.id || from.has(w.id)) continue;
        const p = world.entities.get(w.id)!.transform;
        from.set(w.id, (p.x - way.x) * way.nx + (p.z - way.z) * way.nz);
      }
    }
    expect(from.size).toBeGreaterThan(8);
    // Behind the sill, in the dark of the hall: never on the pavement in front of it.
    expect(Math.max(...from.values())).toBeLessThan(-1);
    // They all get through: nobody is left standing in the doorway.
    const { x, z } = s.stationDoor!;
    for (let i = 0; i < 60 * 6; i++) world.update();
    const stuck = [...from.keys()].filter(id => {
      const e = world.entities.get(id);
      return e && e.health.current > 0 && Math.hypot(e.transform.x - x, e.transform.z - z) < 0.6;
    });
    expect(stuck).toEqual([]);
  } finally {
    world.dispose();
  }
}, 240_000);
