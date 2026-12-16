import { expect, test } from 'vitest';
import { bossDetails, carrierTarget, clearCarrierTarget, editBossDetails, l8ActorTicks, prepareActorRestore, setCarrierTarget } from '../../src/levels/L8/actorState';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { rebaseEntity } from '../../src/sim/world/rebase';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { levelEightPresentation } from '../../src/levels/L8/presentation';
import { barEligible } from '../../src/render/HealthBars';
import { level8Hooks } from '../../src/levels/L8/hooks';
import type { DamageEvent } from '../../src/sim/combat/Damage';

test('carrier orders migrate from old actor records and clear after the encounter', () => {
  const entity = { infected: { arenaCarrier: 12 } } as unknown as EntitySnapshot;
  expect(carrierTarget(entity)).toBe(12);
  expect(entity.infected).toEqual({});
  expect(entity.levelActor?.l8Arena?.carrierTarget).toBe(12);
  setCarrierTarget(entity, 14);
  expect(carrierTarget(structuredClone(entity))).toBe(14);
  clearCarrierTarget(entity);
  expect(carrierTarget(entity)).toBeUndefined();
  expect(entity.levelActor).toBeUndefined();
});

test('encounter damage scaling preserves exposure, scenery and source distinctions', () => {
  const boss = { arena: 'gorilla', exposedUntil: 100 };
  const entity = { infected: { arenaBoss: boss } } as unknown as EntitySnapshot;
  // Source 3 is an armed ally (PO 2026-12-16: soldiers' rounds count like hers); source 2 (any other) keeps the 20 % cut.
  const soldier = { civilian: { ally: { role: 'soldier', gun: { damage: 18 } } } };
  const world = { tick: 99, entities: { get: (id: number) => (id === 3 ? soldier : undefined) } } as unknown as SimWorld;
  const hit = { sourceId: 1 } as DamageEvent;
  expect(level8Hooks.damageScale!(world, entity, hit)).toBe(0.28);
  expect(level8Hooks.damageScale!(world, entity, { ...hit, sourceId: 2 })).toBeCloseTo(0.056);
  expect(level8Hooks.damageScale!(world, entity, { ...hit, sourceId: 3 })).toBe(0.28);
  world.tick = 100;
  expect(level8Hooks.damageScale!(world, entity, hit)).toBe(0.08);
  expect(level8Hooks.damageScale!(world, entity, { ...hit, arenaScenery: true })).toBeUndefined();
  boss.arena = 'lion';
  expect(level8Hooks.damageScale!(world, entity, hit)).toBe(0.6);
});

test('arena presentation supplies the same waiting and engaged bar and leader scale', () => {
  const boss = { arena: 'elephant', slot: 0, engaged: false, exposedUntil: 5, readyAt: 0 };
  const entity = { id: 2, faction: 'infected', archetype: 'fixture', transform: { x: 0, z: 0 }, health: { current: 10 }, infected: { arenaBoss: boss, hitByPlayer: true } } as unknown as EntitySnapshot;
  const traits = () => levelEightPresentation.actor!.traits!(entity)!;
  expect(barEligible(entity, { x: 0, z: 0 }, true, undefined, traits().healthBarHidden, traits().healthBarMandatory)).toBe(false);
  boss.engaged = true;
  expect(barEligible(entity, { x: 0, z: 0 }, true, undefined, traits().healthBarHidden, traits().healthBarMandatory)).toBe(true);
  boss.arena = 'monkey'; boss.slot = 6;
  expect(traits().scale).toBe(1.4);
  boss.slot = 5;
  expect(traits().scale).toBe(1);
});

test('upgrades and rebases legacy boss timers on entity restore', () => {
  const entity = { infected: { arenaBoss: { motionProgress: { x: 1, z: 2, at: 20 }, retaliateAt: 100 } } } as unknown as EntitySnapshot;
  const world = { level: { prepareActorRestore, actorTicks: l8ActorTicks }, systems: { infected: null } } as unknown as SimWorld;
  rebaseEntity(world, entity, 30);
  expect(bossDetails(entity).motionProgress?.at).toBe(50);
  expect(bossDetails(entity).retaliateAt).toBe(130);
  expect(entity.infected).toEqual({});
});

test('upgrades boss details before writing new state', () => {
  const entity = { infected: { arenaBoss: { scattered: true, enraged: true, displayHp: 120, scavengeId: 7, leaderEntered: true } } } as unknown as EntitySnapshot;
  editBossDetails(entity).enraged = false;
  expect(bossDetails(entity)).toEqual({ scattered: true, enraged: false, displayHp: 120, scavengeId: 7, leaderEntered: true });
  expect((entity.infected as unknown as { arenaBoss: object }).arenaBoss).toEqual({});
  expect(bossDetails(structuredClone(entity))).toEqual({ scattered: true, enraged: false, displayHp: 120, scavengeId: 7, leaderEntered: true });
});
