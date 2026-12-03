import { publishSeparation } from '../../src/levels/L9/driving/evacuation';
/** Evacuation solver budgets are owned commands and are rebuilt from checkpointed boarding state. */
import { expect, test } from 'vitest';
import { loadLevel } from '../../tools/sim-runner/load';
import { l9Of } from '../../src/levels/L9/access';
import { emptyBoarding } from '../../src/sim/vehicles/Boarding';

test('evacuation publishes crowded pass limits and restores fallback walkers with zero passes', async () => {
  const world = await loadLevel('L9', 1);
  try {
    const driving = l9Of(world.systems.missions)!.driving,
      state = driving.state,
      ids = state.roster.filter(id => world.entities.get(id)?.civilian?.survivor);
    expect(ids.length).toBeGreaterThan(1);
    state.evacuationAt = world.tick;
    state.walk = emptyBoarding();
    state.walk.fallback = { [ids[0]]: { x: 450, z: 0, vehicleId: state.trucks[0] } };
    publishSeparation(driving);
    expect(world.solids.separationPasses.get(ids[0])).toEqual({ ordinary: 0, crowded: 0 });
    expect(world.solids.separationPasses.get(ids[1])).toEqual({ ordinary: 3, crowded: 1 });
    world.solids.reset();
    driving.restore();
    expect(world.solids.separationPasses.get(ids[0])).toEqual({ ordinary: 0, crowded: 0 });
    state.evacuationAt = null;
    state.walk = emptyBoarding();
    publishSeparation(driving);
    expect(world.solids.separationPasses.size).toBe(0);
  } finally {
    world.dispose();
  }
});
