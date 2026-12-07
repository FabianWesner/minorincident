import { expect, test, vi } from 'vitest';
import { missionSandbox } from '../../src/debug/scenarios/mission-sandbox';
import { buildScene } from '../../src/debug/scenelab/spec';
import { sceneLayoutRules } from '../../src/sim/level/labFixture';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { assembleLevel } from '../../src/sim/root/assembleLevel';
import { newCampaign } from '../../src/sim/progression/Campaign';
import { sandboxMissionId } from '../../src/core/ids';
import { levelPackage } from '../../src/sim/level/levelRegistry';

test('Scene Lab assembly and sandbox scenarios have no campaign binding or effects', async () => {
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
    const invalid = sandboxMissionId('L1');
    const overlap = 'overlaps registered level: L1';
    expect(() => world.setSandboxScenario(invalid)).toThrow(overlap);
    expect(() => world.loadMission({ ...missionSandbox(), id: invalid })).toThrow(overlap);
    expect(() => { world.scenario = invalid; }).toThrow(overlap);
    expect(() => world.loadComposition({ ...built.composition, id: invalid }, [built.layout])).toThrow(overlap);
    expect(() => assembleLevel(world, { composition: { ...built.composition, id: invalid }, layouts: [built.layout], seed: 1 })).toThrow(overlap);
  } finally { world.dispose(); }
});

test('sandbox compositions never carry a campaign level id (sandbox ids are constructed at the sim boundary)', async () => {
  const { compositions } = await import('../../src/content/compositions');
  const { isLevelId } = await import('../../src/sim/level/levelRegistry');
  const leaked = Object.entries(compositions).filter(([key, composition]) => !isLevelId(key) && isLevelId(composition.id));
  expect(leaked.map(([key]) => key)).toEqual([]);
});
