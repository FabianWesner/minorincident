import { expect, test } from 'vitest';
import { levelConfig } from '../../src/presentation/levelPresentation';
import { isLevelId, levelPackage } from '../../src/sim/level/levelRegistry';
import { startCampaign } from '../../src/sim/progression/Campaign';
import { loadLevel } from '../../tools/sim-runner/load';

/** R5-4: CivilianRoutine resolves crowd waiting idles through `levelConfig(world.level ?? levelPackage(isLevelId(world.scenario) ? world.scenario : undefined))`. */
test('crowd waiting idles resolve for an L4 world', async () => {
  const world = await loadLevel('L4', 1, startCampaign('L4', 1), 0, { quality: 'low' });
  try {
    expect(levelConfig(world.level ?? levelPackage(isLevelId(world.scenario) ? world.scenario : undefined)).crowd.waitingIdles).toBe(true);
  } finally {
    world.dispose();
  }
  // The neutral default keeps waiting idles off for worlds without a level.
  expect(levelConfig(null).crowd.waitingIdles).toBe(false);
});
