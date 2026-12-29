import { describe, expect, test } from 'vitest';
import { levelIds, type LevelId } from '../../src/sim/level/level';
import { validateMission } from '../../src/sim/missions/schema';
import { loadMission } from '../../tools/sim-runner/load';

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
    'weapon.machete by farmstead past 547',
    'weapon.hunting-rifle by farmstead past 695',
    'weapon.molotov by farmstead past 799',
    'weapon.nail-gun by farmstead past 855',
    'weapon.assault-rifle by restricted-zone past 947',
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
