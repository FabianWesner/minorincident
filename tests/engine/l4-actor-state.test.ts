import { expect, test } from 'vitest';
import { armyApproach, breachLeg, clearingStreet, prepareActorRestore, setArmyApproach, setBreachLeg, setClearingStreet } from '../../src/levels/L4/actorState';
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

  // Old wall saves used the ordinary barricade archetype. Only that group is upgraded.
  const wall = pooledInfected();
  wall.archetype = 'device.barricade';
  wall.barricade = { slot: { id: 'wall', groupId: 'l4-wall', a: { x: 0, z: 0 }, b: { x: 1, z: 0 }, height: 1 }, coverage: 1, props: [], intact: true, hitTick: 0, breaks: 0 };
  prepareActorRestore(wall);
  expect(wall.archetype).toBe('l4.wire-wall');
  prepareActorRestore(wall);
  expect(wall.archetype).toBe('l4.wire-wall');
  wall.archetype = 'device.barricade';
  wall.barricade.slot.groupId = 'l4-line';
  prepareActorRestore(wall);
  expect(wall.archetype).toBe('device.barricade');
});
