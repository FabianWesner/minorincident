import { expect, test } from 'vitest';
import { emptyInput } from '../../../src/core/InputFrame';
import { objectiveView } from '../../../src/presentation/objectiveView';
import { loadMission } from '../../../tools/sim-runner/load';

test('collecting the optional axe replaces the pickup hint until the dispatch alarm', async () => {
  const { world, mission } = await loadMission('L2', 1);
  try {
    const player = world.entities.get(1)!;
    const text = () => objectiveView(mission, player.transform).text;
    const advance = (n: number) => {
      for (let i = 0; i < n; i++) {
        world.applyInput(emptyInput(), 'keyboard');
        world.update();
      }
    };
    expect(text()).toBe('Take the fire axe');
    const rack = mission.def.anchors['l2-axe-rack'];
    Object.assign(player.transform, { x: rack.x, z: rack.z });
    world.physics.playerBody!.setTranslation(player.transform, true);
    advance(60);
    expect(mission.state.steps.axe.status).toBe('completed');
    expect(text()).toMatch(/^Stand by for dispatch · 0:\d{2}$/);
    const seconds = Number(text().split(':')[1]);
    advance(60);
    expect(text()).toBe(`Stand by for dispatch · 0:${seconds - 1}`);
    advance((seconds - 1) * 60 + 1);
    expect(text()).toBe('Get on the fire truck');
  } finally {
    world.dispose();
  }
});
