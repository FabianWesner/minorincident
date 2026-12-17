// PO 12-17 ("I should start the level with exactly the same weapon I used in the previous level. This should be true
// for all levels ... Do not switch the weapon from one level to another."): at every level start the selected weapon is
// the one held when the previous level ended, when the new racks hold it; else the same kind; else the level default.
import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { registerScenarios } from '../../src/sim/district/loader';
import { applyCampaign, campaignLoadout, carriedSelection } from '../../src/sim/progression/apply';
import { startCampaign } from '../../src/sim/progression/Campaign';
import { catalog } from '../../src/data/actions/catalog';
import { isLevelId, levelIds } from '../../src/sim/level/level';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});
registerScenarios({
  'start-weapon': {
    name: 'start-weapon',
    ground: { width: 20, depth: 20 },
    player: { x: 0, y: 0.705, z: 0 },
    survivor: true,
    combat: true,
  },
});
async function held(save: ReturnType<typeof startCampaign>): Promise<string> {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('start-weapon', 1);
  applyCampaign(w, save);
  const loadout = w.systems.combat!.runner.loadout;
  return loadout.current(loadout.state.selectedSide).id;
}

test('every level start keeps the weapon selected at the end of the previous level when its rack holds it', async () => {
  let checked = 0;
  for (const level of levelIds) {
    if (!isLevelId(level) || level === 'L1') continue;
    const base = startCampaign(level);
    const { LEFT, RIGHT } = campaignLoadout(base, level);
    for (const id of [...LEFT, ...RIGHT].filter(id => ['melee', 'ranged', 'throwable'].includes(catalog[id].category))) {
      const save = structuredClone(base);
      save.selectedAction = id;
      expect(await held(save), `${level} starts with ${id}`).toBe(id);
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(20);
});

test('a weapon the new rack lacks falls back to the same kind, then to the level default', () => {
  const rack = ['weapon.fists', 'weapon.bat', 'weapon.fire-axe', 'weapon.kick', 'weapon.handgun', 'weapon.shotgun'];
  expect(carriedSelection('weapon.bat', rack)).toBe('weapon.bat');
  expect(carriedSelection('weapon.machete', rack), 'strongest melee left').toBe(
    catalog['weapon.fire-axe'].tier >= catalog['weapon.bat'].tier ? 'weapon.fire-axe' : 'weapon.bat',
  );
  expect(carriedSelection('weapon.rocket-launcher', rack), "the rack's first gun").toBe('weapon.handgun');
  expect(carriedSelection(undefined, rack)).toBeUndefined();
  expect(carriedSelection('weapon.fists', rack)).toBe('weapon.fists');
});

test('story selections win: L10 restarts with fists, an L6 melee carry-over is not replaced by the handgun', async () => {
  const l10 = startCampaign('L10');
  expect(await held(l10)).toBe(l10.selectedAction ?? 'weapon.fists');
  const l6 = startCampaign('L6');
  const { LEFT } = campaignLoadout(l6, 'L6');
  const melee = LEFT.find(id => catalog[id].category === 'melee' && !catalog[id].bareHands);
  expect(melee, 'L6 opens with a melee weapon').toBeDefined();
  l6.selectedAction = melee;
  expect(await held(l6)).toBe(melee);
});
