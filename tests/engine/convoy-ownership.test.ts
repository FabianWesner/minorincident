/** Convoy dimensions and occupants are republished by their owner after the solid registry resets for restore. */
import { expect, test } from 'vitest';
import { loadLevel } from '../../tools/sim-runner/load';
import { l4Of } from '../../src/levels/L4/access';

test('convoy restore republishes live hull dimensions and seated support, and disembarking releases support', async () => {
  const world = await loadLevel('L4', 1);
  try {
    const war = l4Of(world.systems.missions)!,
      data = world.solids.clearance,
      player = world.entities.get(1)!;
    expect(data.hulls.size).toBe(war.s.convoyIds.length);
    expect(data.support(player)).toBeDefined();
    expect(data.clear(player.transform, 0.4, player)).toBe(true);
    data.reset();
    expect(data.hulls.size).toBe(0);
    war.restore();
    expect(data.hulls.size).toBe(war.s.convoyIds.length);
    expect(data.support(player)).toBeDefined();
    war.s.seated = false;
    war.clearance.publish();
    expect(data.passengers.size).toBe(0);
    expect(data.clear(player.transform, 0.4, player)).toBe(false);
  } finally {
    world.dispose();
  }
});
