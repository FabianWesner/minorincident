import { expect, test, vi } from 'vitest';
import { buildScene } from '../../src/debug/scenelab/spec';
import { sceneLayoutRules } from '../../src/sim/level/labFixture';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { assembleLevel } from '../../src/sim/root/assembleLevel';
import { newCampaign } from '../../src/sim/progression/Campaign';
import { sandboxMissionId } from '../../src/core/ids';
import { levelPackage } from '../../src/sim/level/levelRegistry';

test('Scene Lab assembly and sandbox scenarios have no campaign binding or effects', async () => {
  expect(() => sandboxMissionId('L3')).toThrow(/Campaign level/);
  const world = new SimWorld();
  await world.init();
  try {
    expect(sceneLayoutRules({}).compositionId).toBe('scene-lab');
    const built = buildScene({}, new Map());
    expect(built.composition.id).toBe('scene-lab');
    const applyCampaign = vi.fn();
    assembleLevel(world, {
      composition: built.composition, layouts: [built.layout], seed: 1,
      campaign: newCampaign('female', 1), applyCampaign,
    });
    expect(world.level).toBeNull();
    expect(world.systems.missions).toBeFalsy();
    expect(applyCampaign).not.toHaveBeenCalled();
    world.loadScenario('mission-sandbox');
    expect(world.scenario).toBe('mission-sandbox');
    expect(world.level).toBeNull();
    expect(world.systems.missions).toBeFalsy();
    expect(levelPackage(sandboxMissionId('scene-lab'))).toBeUndefined();
    expect(levelPackage('L1')?.id).toBe('L1');
  } finally { world.dispose(); }
});
