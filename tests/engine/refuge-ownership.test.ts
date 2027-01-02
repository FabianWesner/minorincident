/** Refuge outcomes come from the owner's actual exit roster and door approach data, including outdoor camp shelters. */
import { expect, test } from 'vitest';
import { loadLevel } from '../../tools/sim-runner/load';
import { testInternals } from '../../src/sim/outbreak/Outbreak';

for (const level of ['L1', 'L4'] as const)
  test(`${level}: authored exits escape while retained refuge points shelter with their entry timing`, async () => {
    const world = await loadLevel(level, 1);
    try {
      const outbreak = world.systems.npcs!.civilians.outbreak!,
        edge = outbreak.refuges.find(row => row.exit)!,
        camp = outbreak.refuges.find(row => row.id.startsWith('refuge-door-camp-'));
      expect(edge).toBeDefined();
      for (const refuge of camp ? [edge, camp] : [edge]) {
        const actor = world.entities.get(outbreak.spawnPedestrian(world.entities.get(1)!.transform))!,
          c = actor.civilian!;
        c.state = 'flee';
        Object.assign(c.threat, { x: actor.transform.x, z: actor.transform.z });
        Object.assign(c.panic!, { target: { x: actor.transform.x, z: actor.transform.z }, refuge: refuge.id, repickAt: world.tick + 1000 });
        testInternals(outbreak).flee(actor);
        if (level === 'L1') {
          // Beside her nobody vanishes (2027-01-02): he runs on, and is gone where she does not see him.
          expect(world.entities.get(actor.id)).toBe(actor);
          const her = world.entities.get(1)!.transform,
            x = her.x;
          her.x += 500;
          c.state = 'flee';
          Object.assign(c.panic!, { target: { x: actor.transform.x, z: actor.transform.z }, refuge: refuge.id, repickAt: world.tick + 1000 });
          testInternals(outbreak).flee(actor);
          her.x = x;
          expect(world.entities.get(actor.id)).toBeUndefined();
        } else {
          expect(world.entities.get(actor.id)).toBe(actor);
          expect(c.state).toBe('calm');
          expect(c.panic!.doorAt).toBe(world.tick + 120);
          if (refuge === camp) expect(outbreak.refugeApproaches.get(refuge.id)?.entryWaitTicks).toBeUndefined();
        }
      }
    } finally {
      world.dispose();
    }
  });
