import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l5SearchRunner } from '../../../src/levels/L5/data';

test('the lawn runner starts behind cover even when she is beside the bench', async () => {
  const { world, mission } = await loadMission('L5', 1);
  try {
    mission.completeObjective('emerge');
    const ai = world.systems.infected!,
      player = world.entities.get(1)!;
    world.systems.combat!.damage.god = true;
    const due = mission.state.l5!.startAt + l5SearchRunner.delayS * 60;
    while (world.tick < due - 100) world.update();
    Object.assign(player.transform, { x: -37, z: 31 });
    world.physics.playerBody!.setTranslation(player.transform, true);
    world.spatial.set(1, -37, 31);
    while (world.tick < due - 1) world.update();
    expect(mission.state.l5!.searchRunnerId).toBeFalsy();
    world.update();
    const runner = world.entities.get(mission.state.l5!.searchRunnerId!)!;
    expect(runner.archetype).toBe('infected.runner');
    expect(ai.director.hiddenFromHer(runner.transform)).toBe(true);
  } finally {
    world.dispose();
  }
}, 180_000);
