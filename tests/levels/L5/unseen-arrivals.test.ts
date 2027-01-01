import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l5Of } from '../../../src/levels/L5/access';

test('the lawn runner starts behind cover even when she is beside the bench', async () => {
  const { world, mission } = await loadMission('L5', 1);
  mission.completeObjective('emerge');
  const ai = world.systems.infected!,
    player = world.entities.get(1)!;
  Object.assign(player.transform, { x: -37, z: 31 });
  world.physics.playerBody!.setTranslation(player.transform, true);
  l5Of(mission)!['spawnSearchRunner']();
  const runner = world.entities.get(mission.state.l5!.searchRunnerId!)!;
  expect(runner.archetype).toBe('infected.runner');
  expect(ai.director.hiddenFromHer(runner.transform)).toBe(true);
}, 180_000);
