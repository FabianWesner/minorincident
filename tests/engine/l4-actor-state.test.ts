import { expect, test } from 'vitest';
import { armyApproach, breachLeg, clearingStreet, setArmyApproach, setBreachLeg, setClearingStreet } from '../../src/levels/L4/actorState';
import { pooledInfected, resetInfectedState } from '../../src/sim/ai/infected/pool';

test('L4 retreat state migrates old actors, survives cloning and resets with the pool', () => {
  const actor = pooledInfected();
  const legacy = actor.infected as typeof actor.infected & { armyApproach?: boolean; clearingStreet?: true; breachApproach?: string };
  legacy!.armyApproach = true;
  legacy!.clearingStreet = true;
  legacy!.breachApproach = 'outside';
  expect(armyApproach(actor)).toBe(true);
  expect(clearingStreet(actor)).toBe(true);
  expect(breachLeg(actor)).toBe('outside');
  expect(legacy).not.toHaveProperty('armyApproach');
  expect(legacy).not.toHaveProperty('clearingStreet');
  expect(legacy).not.toHaveProperty('breachApproach');

  const restored = structuredClone(actor);
  expect(armyApproach(restored)).toBe(true);
  expect(clearingStreet(restored)).toBe(true);
  expect(breachLeg(restored)).toBe('outside');
  setClearingStreet(restored, false);
  expect(armyApproach(restored)).toBe(true);
  setArmyApproach(restored, false);
  setBreachLeg(restored, undefined);
  expect(restored.levelActor).toBeUndefined();

  resetInfectedState(actor);
  expect(actor.levelActor).toBeUndefined();
});

test('legacy false assignment does not create level state', () => {
  const actor = pooledInfected();
  const legacy = actor.infected as typeof actor.infected & { armyApproach?: boolean };
  legacy!.armyApproach = false;
  expect(armyApproach(actor)).toBe(false);
  expect(legacy).not.toHaveProperty('armyApproach');
  expect(actor.levelActor).toBeUndefined();
});
