/** P3-8 (pre-deploy QA 2026-12-15): "Result card says 'Survivors out 0' right after the HUD showed '4/4 survivors at the trucks'."
 * The L9 result counts the evacuees who reached the trucks alive; the bitten one and the corgi do not count. */
import { expect, test } from 'vitest';
import { L9Controller } from '../../../src/levels/L9/index';
import type { LevelNineCrash } from '../../../src/levels/L9/LevelNineCrash';
import type { Mission } from '../../../src/sim/missions/Mission';

test('L9 result: Survivors out = the living evacuees at the trucks', () => {
  const people = new Map([
    [11, { id: 11, health: { current: 80, max: 100 } }],
    [12, { id: 12, health: { current: 100, max: 100 } }],
    [13, { id: 13, health: { current: 0, max: 100 } }],
    [14, { id: 14, health: { current: 30, max: 100 } }],
    [15, { id: 15, health: { current: 50, max: 50 }, companion: {} }],
  ]);
  const level = { state: { driving: { evacuated: [11, 12, 13, 14, 15] } } } as unknown as LevelNineCrash;
  const mission = { world: { getEntity: (id: number) => people.get(id) } } as unknown as Mission;
  expect(new L9Controller(level, mission).result().rescued).toBe(3);
  const none = { state: {} } as unknown as LevelNineCrash;
  expect(new L9Controller(none, mission).result().rescued).toBe(0);
});
