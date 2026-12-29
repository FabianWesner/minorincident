import { expect, test } from 'vitest';
import { carries, weaponDue } from '../../src/sim/missions/guaranteedWeapons';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { runLevel } from '../../tools/sim-runner/levels';
import type { LevelId } from '../../src/sim/level/level';

/** Every due weapon she does not carry right now. */
function missing(world: SimWorld): string[] {
  const mission = world.systems.missions!,
    player = world.entities.get(1)!;
  if (player.survivor?.diedAt != null || mission.state.phase !== 'playing') return [];
  return (mission.def.guaranteedWeapons ?? [])
    .filter(g => weaponDue(g, mission.state, player) && !carries(player, g.action))
    .map(g => `${g.action} (by ${g.by}) at tick ${world.tick} x ${player.transform.x.toFixed(0)}`);
}

/** One complete bot run; with `dieAtCheckpoints` the courier is killed once right after every checkpoint she first reaches, and the
 *  rack is checked again once the retry restored her. */
async function audit(level: LevelId, dieAtCheckpoints: boolean) {
  const violations: string[] = [];
  const reached = new Set<string>(),
    retried: string[] = [];
  let pending: string | null = null,
    killed = false;
  const handed: string[] = [];
  const report = await runLevel(level, 'complete', 1, undefined, 'auto', undefined, undefined, 0, {
    beforeBegin: world => {
      world.events.on('dialogue.line', e => {
        if (e.type === 'dialogue.line' && e.id.includes('.found-')) handed.push(`${e.id} at tick ${world.tick}`);
      });
    },
    onTick: world => {
      violations.push(...missing(world).slice(0, Math.max(0, 5 - violations.length)));
      if (!dieAtCheckpoints) return;
      const mission = world.systems.missions!,
        player = world.entities.get(1)!,
        id = mission.state.checkpoint;
      if (killed && player.survivor?.diedAt == null && mission.state.phase === 'playing') {
        killed = false;
        retried.push(pending!);
        pending = null;
        const after = missing(world);
        if (after.length) violations.push(`after the retry at ${retried.at(-1)}: ${after.join(', ')}`);
      }
      if (id && !reached.has(id) && !killed && mission.state.phase === 'playing' && player.survivor?.diedAt == null) {
        reached.add(id);
        pending = id;
        killed = true;
        world.systems.player!.damage(1e6, world.tick, true);
      }
    },
  });
  return { report, violations, retried, handed };
}

// Each level gets its own Vitest file so the long bot runs can use separate workers.
export function auditWeapons(level: LevelId) {
  test(
    `${level}: her rack holds every due weapon at every step`,
    async () => {
      const { report, violations, handed } = await audit(level, false);
      console.log(`${level} complete bot: ${report.outcome}, hand-overs ${JSON.stringify(handed)}`);
      expect(violations).toEqual([]);
      expect(report.outcome, JSON.stringify(report.blocker)).toBe('complete');
    },
    1_800_000,
  );
  test(
    `${level}: a death at each checkpoint keeps every due weapon`,
    async () => {
      const { violations, retried, handed, report } = await audit(level, true);
      console.log(`${level} deaths at checkpoints: retried ${JSON.stringify(retried)}, ${report.outcome}, hand-overs ${JSON.stringify(handed)}`);
      expect(violations).toEqual([]);
      expect(retried.length, 'retried at least one checkpoint').toBeGreaterThan(0);
    },
    1_800_000,
  );
}
