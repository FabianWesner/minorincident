/** The campaign weapon storyline and rack numbering contract (PO 2026-12-16: "Where did number three go?", "a second type of
 *  machine gun out of nowhere", "when I get rid of the rocket launcher, this must be happening right in the beginning"). */
import { expect, test } from 'vitest';
import { levelIds, type LevelId } from '../../src/sim/level/level';
import { levelPackage } from '../../src/sim/level/levelRegistry';
import { levelRackWeapons } from '../../src/sim/progression/arsenal';
import { campaignLoadout } from '../../src/sim/progression/apply';
import { newCampaign, preset } from '../../src/sim/progression/Campaign';
import { weaponForKey, weaponKeyFromV3, weaponKeyOrder, weaponRackSlots } from '../../src/data/weaponSlots';
import { weaponKey } from '../../src/data/weaponKeys';
import { catalog } from '../../src/data/actions/catalog';
import { cureHangarWeapons } from '../../src/levels/L10/mission';
import { sanctuaryHeavyWeapons } from '../../src/levels/L8/data/gate';
import { pickupHint } from '../../src/ui/hud/HudWeapons';

const innate = new Set(['weapon.fists', 'weapon.kick']);
const carried = (ids: readonly string[]) => ids.filter(id => id.startsWith('weapon.') && !innate.has(id));
const campaign = (level: LevelId) => levelPackage(level)!.campaign;

/** Where each authored weapon comes from (who/what hands it over); the test fails if a level grants one without a source here. */
const sources: Partial<Record<LevelId, Record<string, string>>> = {
  L1: { 'weapon.bat': 'pickup' },
  L2: { 'weapon.fire-axe': 'fire-station axe rack (replaces the bat)' },
  L3: { 'weapon.handgun': 'police armory pickup' },
  L4: { 'weapon.army-mg': 'army issue pickup' },
  L5: { 'weapon.shotgun': 'basement shelf pickup' },
  L7: { 'weapon.rocket-launcher': 'military truck wreck at the exit' },
  L10: Object.fromEntries(campaign('L10').rackPickups!.map(id => [id, 'L10 route finds / hangar armory'])),
};
/** Weapons a level takes away before play, with its reason. */
const removedAtStart: Partial<Record<LevelId, readonly string[]>> = { L8: sanctuaryHeavyWeapons, L10: ['*'] };

test('every start rack is the previous level plus its pickups: nothing arrives out of nowhere', () => {
  for (const [index, level] of levelIds.entries()) {
    const start = carried([...campaign(level).startRack.LEFT, ...campaign(level).startRack.RIGHT]);
    if (index === 0 || removedAtStart[level]?.includes('*')) continue;
    const previous = levelIds[index - 1];
    const available = new Set([
      ...campaign(previous).startRack.LEFT,
      ...campaign(previous).startRack.RIGHT,
      ...(campaign(previous).rackPickups ?? []),
    ]);
    for (const id of start) expect(available.has(id), `${level} starts with ${id}, which ${previous} never hands over`).toBe(true);
    for (const id of removedAtStart[level] ?? []) expect(start, `${level} takes ${id} before play`).not.toContain(id);
    for (const id of campaign(level).rackPickups ?? []) expect(sources[level]?.[id], `${level} pickup ${id} has a story source`).toBeDefined();
  }
  expect(cureHangarWeapons).toContain('weapon.rocket-launcher');
});

test('one weapon per type: no level start or rack set holds two weapons on one key (throwables excepted)', () => {
  for (const level of levelIds) {
    const save = campaign(level).preset ? preset(`${level}-default` as never) : newCampaign(),
      loadout = campaignLoadout(save, level),
      start = carried([...loadout.LEFT, ...loadout.RIGHT]);
    const keys = start.map(id => weaponKey(id));
    expect(new Set(keys).size, `${level} start ${start.join(',')}`).toBe(keys.length);
    // The rack set: start + pickups; a type may hold two ids only if the level never has both at once (L10: MG lost, AR found).
    for (const id of levelRackWeapons(level) ?? []) expect(weaponKey(id), `${level} ${id} has a key`).toBeDefined();
  }
  // No campaign level ever offers both automatic rifles.
  for (const level of levelIds) {
    const set = new Set(levelRackWeapons(level));
    expect(set.has('weapon.army-mg') && set.has('weapon.assault-rifle'), `${level} offers two machine guns`).toBe(false);
  }
});

test('rack numbering: fixed keys in story order, no gaps in L1-L9, same weapon same key everywhere', () => {
  const tiles = Object.fromEntries(
    levelIds.map(level => {
      const weapons = levelRackWeapons(level)!;
      return [level, weaponRackSlots(weapons, weapons).map(slot => slot.key)];
    }),
  );
  expect(tiles).toEqual({
    L1: [1],
    L2: [1],
    L3: [1, 2],
    L4: [1, 2, 3],
    L5: [1, 2, 3, 4],
    L6: [1, 2, 3, 4],
    L7: [1, 2, 3, 4, 5],
    L8: [1, 2, 3, 4],
    L9: [1, 2, 3, 4],
    L10: [1, 2, 3, 4, 5, 6, 7, 8, 9],
  });
  for (const level of levelIds.filter(level => level !== 'L10'))
    expect(tiles[level], `${level} keys are contiguous`).toEqual(tiles[level].map((_, i) => i + 1));
  expect([1, 2, 3, 4, 5].map(key => weaponForKey[key][0])).toEqual([
    'weapon.fists',
    'weapon.handgun',
    'weapon.army-mg',
    'weapon.shotgun',
    'weapon.rocket-launcher',
  ]);
  expect(weaponKey('weapon.assault-rifle')).toBe(weaponKey('weapon.army-mg'));
  expect([...weaponKeyOrder]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  // Every player weapon in the catalog has exactly one key.
  for (const id of Object.keys(catalog).filter(id => id.startsWith('weapon.') && id !== 'weapon.rotary-minigun' && id !== 'weapon.flashbang'))
    expect(weaponKey(id), id).toBeDefined();
});

test('recordings made with the old key table keep selecting the same weapon type', () => {
  const v3: Record<string, number> = {
    'weapon.fire-axe': 1,
    'weapon.handgun': 2,
    'weapon.shotgun': 3,
    'weapon.army-mg': 4,
    'weapon.assault-rifle': 5,
    'weapon.hunting-rifle': 6,
    'weapon.nail-gun': 7,
    'weapon.flamethrower': 8,
    'weapon.rocket-launcher': 9,
    'weapon.molotov': 10,
  };
  for (const [id, old] of Object.entries(v3)) expect(weaponKeyFromV3[old], id).toBe(weaponKey(id));
});

test('pickup feedback names the weapon, its job and its key', () => {
  expect(pickupHint('weapon.army-mg', null)).toBe('New weapon: Army MG · Hold a line; bullets pass through · press 3');
  expect(pickupHint('weapon.fire-axe', 'weapon.bat')).toBe('Fire Axe replaces Baseball Bat · press 1');
});
