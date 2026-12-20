import { expect, test } from 'vitest';
import { missionControls } from '../../src/sim/missions/controls';
import { loadMission } from '../../tools/sim-runner/load';

test.each([
  [-13.84, -16.14, -8.5, -14],
  [13.84, -16.14, 8.5, -14],
  [0, -15, 0, -15],
  [3, 0, 3, 0],
])('L6 retreat at (%s, %s) only moves a breach-side retry into the rear aisle', async (x, z, retryX, retryZ) => {
  const { world, mission } = await loadMission('L6', 1);
  try {
    mission.completeObjective('shelter');
    missionControls(world).teleport('player', { x, z });
    const player = world.entities.get(1)!;
    const before = { ...player.transform };
    mission.completeObjective('stop');
    expect(player.transform).toEqual(before);
    expect(mission.state.checkpoint).toBe('abandon');
    const saved = mission.checkpointPositions().find(row => row.id === 'abandon')!;
    expect(saved.position[0]).toBeCloseTo(retryX);
    expect(saved.position[2]).toBeCloseTo(retryZ);
    world.systems.player!.damage(1e6, world.tick, true);
    expect(player.health.current).toBe(0);
    for (let i = 0; i < 150 && world.entities.get(1)!.health.current === 0; i++) world.update();
    expect(world.entities.get(1)!.health.current).toBeGreaterThan(0);
    const at = world.entities.get(1)!.transform;
    expect(Math.hypot(at.x - retryX, at.z - retryZ)).toBeLessThanOrEqual(1.5);
    expect(mission.state.l6!.phase).toBe('retreat');
  } finally {
    world.dispose();
  }
});
