import { expect, it } from 'vitest';
import { combatPolicy } from '../../tools/qa/acceptance/levels/L8/combatPolicy';
import { arenaDodgeGoals } from '../../tools/qa/acceptance/levels/L8/playtest';

const player = { x: 4, z: 0 };
const boss = { x: 0, z: 0 };

it('backs clear of a five metre pound and offers escape paths to either side of a fence', () => {
  const [back, left, right] = arenaDodgeGoals(player, boss, 'gorilla.pound');
  expect(back.x).toBeGreaterThan(5);
  expect(back.z).toBeCloseTo(0);
  expect(left.z * right.z).toBeLessThan(0);
  expect(Math.min(left.x, right.x)).toBeGreaterThan(5);
  expect(arenaDodgeGoals(player, boss)[0]).toEqual(back);
});

it.each(['gorilla.grab-throw', 'elephant.charge', 'zebra.stampede'])('moves across the path of %s', move => {
  const [left, right] = arenaDodgeGoals(player, boss, move);
  expect(left.x).toBeCloseTo(player.x);
  expect(right.x).toBeCloseTo(player.x);
  expect(left.z * right.z).toBeLessThan(0);
});

it('uses the carried shotgun up close, respecting weapon requests and falling back at range', () => {
  const close = {
    weapons: ['weapon.army-mg', 'weapon.shotgun'],
    emptyWeapons: [],
    nearestEnemy: 6,
    requested: undefined,
    crowd: undefined,
    closeThreat: true,
  };
  expect(combatPolicy.equipment(close)).toBe('weapon.shotgun');
  expect(combatPolicy.equipment({ ...close, nearestEnemy: 10 })).toBe('weapon.army-mg');
  expect(combatPolicy.equipment({ ...close, requested: 'weapon.army-mg' })).toBe('weapon.army-mg');
  expect(combatPolicy.equipment({ ...close, emptyWeapons: ['weapon.shotgun'] })).toBe('weapon.army-mg');
});
