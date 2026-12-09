import { expect, test } from 'vitest';
import { loadLevel } from '../../../tools/sim-runner/load';
import { l8Of } from '../../../src/levels/L8/access';
import { CourierTrail, rowsSlot, trailSlot } from '../../../src/sim/followers/formations';

test('L8 escape slots leave body clearance throughout the full follower line', async () => {
  const world = await loadLevel('L8', 1);
  try {
    const zoo = l8Of(world.systems.missions!)!;
    zoo.advance();
    const follower = world.entities.get(zoo.roster()[0])!;
    const formation = zoo.plan(follower).formation!;
    expect(formation).toBeDefined();
    const trail = new CourierTrail();
    for (let z = -40; z <= 0; z++) trail.record({ x: 0, z }, { stepM: 0.5, resetM: 4, cap: 800 });
    const from = { x: 0, z: 0 };
    const rows = Array.from({ length: 28 }, (_, slot) => rowsSlot(from, { x: 0, z: 1 }, slot, formation));
    const moving = Array.from({ length: 28 }, (_, slot) => trailSlot(trail, from, formation.trail!, slot)!);
    for (const slots of [rows, moving])
      for (let i = 0; i < slots.length; i++)
        for (let j = i + 1; j < slots.length; j++)
          expect(Math.hypot(slots[i].x - slots[j].x, slots[i].z - slots[j].z)).toBeGreaterThan(0.715);
  } finally {
    world.dispose();
  }
});
