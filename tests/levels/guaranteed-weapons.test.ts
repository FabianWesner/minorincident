import { describe, expect, test } from 'vitest';
import { levelIds, type LevelId } from '../../src/sim/level/level';
import { carries, weaponDue } from '../../src/sim/missions/guaranteedWeapons';
import { validateMission } from '../../src/sim/missions/schema';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { loadMission } from '../../tools/sim-runner/load';
import { runLevel } from '../../tools/sim-runner/levels';

// PO 2026-12-17 (P1, L10 build 0dacdd823): "I'm at level 10 and I got the Molotov cocktail, but I did not get the gun, something
// went wrong. This should never happen. There must be a guarantee that I get everything and even keep it after I died, but I did
// not even get it." Every level's data-driven list (MissionDef.guaranteedWeapons): at each objective step her rack holds every
// weapon listed for the steps she has completed (or the finds she has walked past), through a complete bot run, and after a
// death at every checkpoint the run reaches.

/** The per-level design table (the report's table): action by step, `past x` for route finds. */
const expected: Partial<Record<LevelId, string[]>> = {
  L1: ['weapon.bat by weapon'],
  L2: ['weapon.fire-axe by board'],
  L3: ['weapon.handgun by armory'],
  L4: ['weapon.army-mg by quartermaster'],
  L5: ['weapon.shotgun by look at start'],
  L7: ['weapon.rocket-launcher by rocket'],
  L10: [
    'weapon.machete by farmstead past 567',
    'weapon.hunting-rifle by farmstead past 713',
    'weapon.molotov by farmstead past 1180',
    'weapon.nail-gun by farmstead past 1412',
    'weapon.assault-rifle by restricted-zone past 1975',
    ...[
      'machete',
      'handgun',
      'shotgun',
      'assault-rifle',
      'hunting-rifle',
      'nail-gun',
      'flamethrower',
      'rocket-launcher',
      'molotov',
      'pipe-bomb',
    ].map(w => `weapon.${w} by cure`),
  ],
};

/** Every due weapon she does not carry right now. */
function missing(world: SimWorld): string[] {
  const mission = world.systems.missions!,
    player = world.entities.get(1)!;
  if (player.survivor?.diedAt != null || mission.state.phase !== 'playing') return [];
  return (mission.def.guaranteedWeapons ?? [])
    .filter(g => weaponDue(g, mission.state, player) && !carries(player, g.action))
    .map(g => `${g.action} (by ${g.by}) at tick ${world.tick} x ${player.transform.x.toFixed(0)}`);
}

describe('guaranteed weapons: data', () => {
  test.each([...levelIds])('%s: the list matches the design table and validates', async level => {
    const { world, mission } = await loadMission(level, 1);
    try {
      const list = (mission.def.guaranteedWeapons ?? []).map(
        g => `${g.action} by ${g.by}${g.at ? ` at ${g.at}` : ''}${g.pastX === undefined ? '' : ` past ${g.pastX}`}`,
      );
      expect(list).toEqual(expected[level] ?? []);
      expect(validateMission(mission.def)).toEqual([]);
    } finally {
      world.dispose();
    }
  }, 120_000);
});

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

const botLevels = (Object.keys(expected) as LevelId[]).filter(l => (expected[l]?.length ?? 0) > 0);

describe('guaranteed weapons: complete bot run', () => {
  test.each(botLevels)(
    '%s: her rack holds every due weapon at every step',
    async level => {
      const { report, violations, handed } = await audit(level, false);
      console.log(`${level} complete bot: ${report.outcome}, hand-overs ${JSON.stringify(handed)}`);
      expect(violations).toEqual([]);
      expect(report.outcome, JSON.stringify(report.blocker)).toBe('complete');
    },
    1_800_000,
  );
  test.each(botLevels)(
    '%s: a death at each checkpoint keeps every due weapon',
    async level => {
      const { violations, retried, handed, report } = await audit(level, true);
      console.log(`${level} deaths at checkpoints: retried ${JSON.stringify(retried)}, ${report.outcome}, hand-overs ${JSON.stringify(handed)}`);
      expect(violations).toEqual([]);
      expect(retried.length, 'retried at least one checkpoint').toBeGreaterThan(0);
    },
    1_800_000,
  );
});
