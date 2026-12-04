import { expect, test } from 'vitest';
import { migrateFinaleActor } from '../../src/levels/L10/actorState';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { rebaseEntity } from '../../src/sim/world/rebase';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { curedPerson } from '../../src/levels/L10/CuredPeople';

test('upgrades legacy finale actor state without losing burn progress or a broken plate', () => {
  const entity = { infected: { megaBurnTicks: 120, megaArmourBroken: true } } as unknown as EntitySnapshot;
  migrateFinaleActor(entity);
  expect(entity.levelActor?.l10Finale).toEqual({ megaBurnTicks: 120, armourBroken: true });
  expect(entity.infected).toEqual({});
  migrateFinaleActor(entity);
  expect(entity.levelActor?.l10Finale).toEqual({ megaBurnTicks: 120, armourBroken: true });
});

test('curing an infected removes its finale component along with the infected brain', () => {
  const entity = {
    id: 2, archetype: 'infected.runner', transform: { x: 0, y: 0.7, z: 0, yaw: 0 },
    infected: {}, levelActor: { l10Finale: { megaBurnTicks: 120, armourBroken: true } },
  } as unknown as EntitySnapshot;
  const cured = curedPerson(entity, 10);
  expect(cured.infected).toBeUndefined();
  expect(cured.levelActor).toBeUndefined();
  expect(entity.levelActor?.l10Finale?.armourBroken).toBe(true);
});

test('upgrades a restored actor even without a pursuit checkpoint seam', () => {
  const entity = { infected: { megaBurnTicks: 77, megaArmourBroken: false } } as unknown as EntitySnapshot;
  const world = { level: { prepareActorRestore: migrateFinaleActor }, systems: { infected: null } } as unknown as SimWorld;
  rebaseEntity(world, entity, 30);
  expect(entity.infected).toEqual({});
  expect(entity.levelActor?.l10Finale).toEqual({ megaBurnTicks: 77, armourBroken: false });
});

test('L10 actor snapshot keeps pursuit fields and rebases only its absolute deadlines', () => {
  const saved = {
    infected: { pursuit: true, proximityNotice: { id: 1, until: 150 }, megaStaggerReady: 170,
      pipeBombReady: 190, megaRocketIds: [4, 9], megaPhase: 2, megaWeakTicks: 30 },
  } as unknown as EntitySnapshot;
  const resumed = JSON.parse(JSON.stringify(saved)) as EntitySnapshot;
  const world = { systems: { infected: null } } as unknown as SimWorld;
  rebaseEntity(world, resumed, 60);
  expect(resumed.infected).toEqual({ pursuit: true, proximityNotice: { id: 1, until: 210 },
    megaStaggerReady: 230, pipeBombReady: 250, megaRocketIds: [4, 9], megaPhase: 2, megaWeakTicks: 30 });
  expect(saved.infected?.pipeBombReady).toBe(190);
});
