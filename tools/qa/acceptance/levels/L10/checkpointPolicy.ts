import { l10PursuitOf } from '../../../../../src/levels/L10/services';
/** Owns the level's checkpoint preservation, deliberate dirtiness and receipt checks. */
import { ordinaryCheckpoint, type CheckpointPolicy } from '../checkpointPolicy';
export const checkpointPolicy: CheckpointPolicy = {
  ...ordinaryCheckpoint,
  bossSnapshot(world) {
    const pursuit = l10PursuitOf(world);
    return pursuit ? { hp: pursuit.state.hp, mode: pursuit.state.mode } : null;
  },
  dirty(world, id, expected) {
    const mission = world.systems.missions!,
      player = world.entities.get(1)!;

    mission.state.states['cure-carried'] = !expected.state.states['cure-carried'];
    const boss = l10PursuitOf(world)?.entity();
    if (boss && id === 'cure-disperse-ready') {
      for (let hit = 0; hit < 10 && boss.health.current > 0; hit++)
        world.systems.combat!.damage.apply({
          attackId: 100000 + hit,
          actionId: 'weapon.rocket-launcher',
          sourceId: 1,
          targetId: boss.id,
          origin: player.transform,
          direction: { x: 1, z: 0 },
          base: 99999,
          multiplier: 1,
          type: 'explosive',
          direct: true,
          knockback: 0,
          stagger: 0,
        });
    } else if (boss) boss.health.current = Math.max(1, boss.health.current - 1);
  },
  extra({ result, id, tier, restored, expected, expectedBoss, value, path }) {
    result.checks.push({
      ...result.checks.at(-1)!,
      id: 'L10-15',
      clause: `mortal regional checkpoint ${id} (cure/boss comparison still partial)`,
    });
    result.checks.push({
      id: 'L10-15',
      clause: `cure and boss HP/death snapshot at ${id}`,
      tier,
      policy: 'checkpoint-death-fixture',
      status: restored
        ? restored.cure === !!expected.state.states['cure-carried'] &&
          (!expectedBoss || (restored.bossHp === expectedBoss.hp && (restored.bossMode === 'dead') === (expectedBoss.mode === 'dead')))
          ? 'PASS'
          : 'FAIL'
        : 'NOT CHECKED',
      value,
      target:
        'captured cure flag, boss HP and dead/alive status restored; ready fixture kills boss with10 direct rockets before courier death',
      receipt: path,
    });
  },
};
