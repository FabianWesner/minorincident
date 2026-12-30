/** Census 2026-12-30 (L4 seed 11): she died behind the cellar door and came back in there with "Run to Kessler's cellar" to do again, walled in for good. */
import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { groundBurn } from '../../../src/sim/status/Status';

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

test('the flames at the cellar door do not follow her down, nor a burn into a retry', async () => {
  const { world, mission } = await loadMission('L4', 1);
  try {
    mission.loadCheckpoint('line-break');
    mission.completeObjective('key');
    const run = (ticks: number) => {
        for (let i = 0; i < ticks; i++) world.update();
      },
      her = () => world.entities.get(1)!;
    run(20);
    world.systems.combat!.status.apply(her(), groundBurn, 1, 'hazard.fire');
    mission.completeObjective('hide');
    run(1);
    const whole = her().health.current;
    run(250);
    expect(her().health.current).toBeGreaterThanOrEqual(whole);
    // A checkpoint taken while she burns.
    world.systems.combat!.status.apply(her(), groundBurn, 1, 'hazard.fire');
    mission.checkpoint('cellar');
    mission.loadCheckpoint('cellar');
    run(120);
    expect(her().health.current).toBe(her().health.max);
  } finally {
    world.dispose();
  }
}, 120_000);
