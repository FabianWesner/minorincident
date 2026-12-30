/** Census 2026-12-30 (L4 seed 11): she died behind the cellar door and came back in there with "Run to Kessler's cellar" to do again, walled in for good. */
import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';

test('a death in the cellar is retried in the cellar', async () => {
  const { world, mission } = await loadMission('L4', 1);
  try {
    mission.loadCheckpoint('line-break');
    mission.completeObjective('key');
    const inn = mission.def.anchors['l4-cellar-in'],
      her = world.entities.get(1)!,
      run = (ticks: number) => {
        for (let i = 0; i < ticks; i++) world.update();
      };
    // The siren arms itself soon after a fast-forward, with a checkpoint of its own.
    run(20);
    mission.completeObjective('hide');
    run(30);
    expect(Math.hypot(her.transform.x - inn.x, her.transform.z - inn.z)).toBeLessThan(2);
    world.systems.player!.damage(1e4, world.tick);
    run(2);
    expect(world.entities.get(1)!.health.current).toBe(0);
    run(600);
    const back = world.entities.get(1)!;
    expect(back.health.current).toBeGreaterThan(0);
    expect(Math.hypot(back.transform.x - inn.x, back.transform.z - inn.z)).toBeLessThan(3);
    expect(mission.state.steps.hide.status).toBe('completed');
    expect(mission.state.steps.bar.status).toBe('active');
  } finally {
    world.dispose();
  }
}, 120_000);
