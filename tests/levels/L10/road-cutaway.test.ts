import { expect, test } from 'vitest';
import { storyHidesHud } from '../../../src/presentation/objectiveView';
import { loadLevel } from '../../../tools/sim-runner/load';
import { levelTenPresentation } from '../../../src/levels/L10/presentation';
import { preset } from '../../../src/sim/progression/Campaign';

test('open checkpoints and the dispersal deck retain their surroundings when a foreground wall clears', async () => {
  const world = await loadLevel('L10', 1, preset('L10-default'), 0, { quality: 'high' });
  try {
    const cut = levelTenPresentation.camera!.occlusion!;
    const console = world.systems.missions!.def.anchors['cure-console'];
    expect(cut(world, { x: 2070, z: -110 })?.wholeBuildings).toBe(false);
    expect(cut(world, console)?.wholeBuildings).toBe(false);
    expect(cut(world, { x: 2800, z: 45 })?.wholeBuildings).toBe(true);
  } finally {
    world.dispose();
  }
});

test('ending shots hide navigation even while the mission is playing', async () => {
  const world = await loadLevel('L10', 1, preset('L10-default'), 0, { quality: 'high' });
  try {
    const mission = world.systems.missions!;
    expect(storyHidesHud(world)).toBe(false);
    mission.state.epilogue = { phase: 'credits', phaseTicks: 10, survivors: [], approaching: [], groupsAuthored: false };
    expect(storyHidesHud(world)).toBe(true);
    mission.state.epilogue = undefined;
    expect(storyHidesHud(world)).toBe(false);
  } finally {
    world.dispose();
  }
});
