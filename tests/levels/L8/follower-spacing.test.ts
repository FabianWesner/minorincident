import { NavGrid } from '../../../src/sim/nav/NavGrid';
import { expect, test, vi } from 'vitest';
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


test('a blocked zoo trail side slot keeps its place along the walked centre line', async () => {
  const world = await loadLevel('L8', 1);
  try {
    const zoo = l8Of(world.systems.missions!)!;
    zoo.advance();
    const follower = world.entities.get(zoo.roster()[0])!;
    follower.civilian!.survivor!.slot = 2;
    const player = world.entities.get(1)!;
    Object.assign(player.transform, { x: 0, z: 70 });
    Object.assign(player.survivor!.velocity, { x: 0, z: 4.5 });
    Object.assign(follower.transform, { x: 0, z: 64 });
    world.followers.trail.clear();
    for (let z = 40; z <= 70; z++) world.followers.trail.record({ x: 0, z }, { stepM: 0.5, resetM: 4, cap: 800 });
    const plan = zoo.plan(follower);
    const nav = new NavGrid({ width: 40, depth: 40 }, [
      { x: -1.2, y: 1, z: 68.1, halfX: 0.2, halfY: 1, halfZ: 1 },
    ], 0.35, { x: 0, z: 70 });
    const move = vi.spyOn(world.followers, 'move').mockReturnValue(true);
    world.followers.run(follower, { ...plan, nav });
    expect(move).toHaveBeenCalled();
    const goal = move.mock.calls[0][1];
    expect(goal.x).toBeCloseTo(0);
    expect(goal.z).toBeLessThan(69);
    // Without the datum, the same obstruction discards the trail rank and targets the courier.
    move.mockClear();
    world.followers.run(follower, {
      ...plan,
      nav,
      formation: { ...plan.formation!, trail: { ...plan.formation!.trail!, centreFallback: false } },
    });
    expect(move.mock.calls[0][1].z).toBeCloseTo(player.transform.z);
  } finally { world.dispose(); }
});
