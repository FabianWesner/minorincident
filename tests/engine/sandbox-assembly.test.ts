import { expect, test, vi } from 'vitest';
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
  } finally { world.dispose(); }
});

test('no sandbox id source names a campaign level (every sandboxMissionId caller)', async () => {
  // The SandboxMissionId brand is erased at runtime, so overlap with a level id is checked here over every source that
  // mints one: content compositions, the mission sandbox and the performance scenes. SimWorld.loadScenario classifies
  // its own name with isLevelId before branding it; Scene Lab's composition id is typed LevelId | SandboxMissionId.
  const { compositions } = await import('../../src/content/compositions');
  const { missionSandbox } = await import('../../src/debug/scenarios/mission-sandbox');
  const { performanceScenarios, performanceLevels } = await import('../../src/debug/scenarios/performance');
  const { isLevelId } = await import('../../src/sim/level/levelRegistry');
  const leaked = Object.entries(compositions).filter(([key, composition]) => !isLevelId(key) && isLevelId(composition.id)).map(([key]) => key);
  const sources = [missionSandbox().id, ...Object.keys(performanceScenarios), ...Object.keys(performanceLevels())];
  expect(sources.length).toBeGreaterThan(3);
  expect([...leaked, ...sources.filter(id => isLevelId(id))]).toEqual([]);
});
