import { expect, test } from 'vitest';
import { creditsSurvivors, finaleRoster, type CampaignSave } from '../../src/sim/progression/Campaign';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { declaredSupplier } from '../../src/sim/level/levelRegistry';

const save = (values: object): CampaignSave => values as CampaignSave;
const actor = (key: string | undefined, health = 10, extra: Partial<EntitySnapshot> = {}, id = 1): EntitySnapshot =>
  ({
    id,
    kind: 'civilian',
    archetype: 'npc.survivor',
    transform: { x: 0, y: 0, z: 0, yaw: 0 },
    health: { current: health, max: 10 },
    ...(key ? { civilian: { survivor: { key } } } : {}),
    ...extra,
  }) as EntitySnapshot;

test('L8 ending: credits use the zoo escape roster and drop unknown names', () => {
  const escaped = [actor('sam', 10, {}, 7), actor(undefined, 10, {}, 8)];
  expect(creditsSurvivors(save({ arrivingGroup: { from: 'L8', survivors: escaped } }))).toEqual(['sam']);
  expect(finaleRoster(save({ arrivingGroup: { from: 'L8', survivors: escaped } }), 'L10')).toEqual(escaped);
});

test('L9 ending: the committed crossing roster overrides L8 and retains an empty roster', () => {
  const results = { L8: { time: 1, kills: 0, knockdowns: 0, damage: 0, deaths: 0, rescued: 1, optionalObjectives: [] } };
  const sheltered = [
    actor('sam'),
    actor('lost', 0),
    actor('turned', 10, { infected: {} as EntitySnapshot['infected'] }, 3),
    actor('infecting', 10, { infection: {} as EntitySnapshot['infection'] }, 4),
    actor(undefined, 10, {}, 5),
  ];
  expect(creditsSurvivors(save({ results, crossingHandover: { shelteredPassengers: sheltered } }))).toEqual(['sam']);
  expect(creditsSurvivors(save({ results, crossingHandover: { shelteredPassengers: [] } }))).toEqual([]);
});

test('L9 handover alone supplies the finale roster without an L8 result', () => {
  const sheltered = [actor('rosa')];
  expect(creditsSurvivors(save({ crossingHandover: { shelteredPassengers: sheltered } }))).toEqual(['rosa']);
  expect(finaleRoster(save({ crossingHandover: { shelteredPassengers: sheltered } }), 'L10')).toEqual(sheltered);
});

test('finale contribution is resolved only for its declared reader', () => {
  expect(declaredSupplier('finaleContribution', 'L9')).toBeUndefined();
  expect(declaredSupplier('finaleContribution', 'L10')).toEqual(expect.any(Function));
});

test('L10 credits and endings read the same highest-level roster', () => {
  const sheltered = [actor('mia')];
  const l10 = save({
    arrivingGroup: { from: 'L8', survivors: [actor('dale')] },
    crossingHandover: { shelteredPassengers: sheltered },
  });
  expect(creditsSurvivors(l10)).toEqual(['mia']);
  expect(finaleRoster(l10, 'L10')).toEqual(sheltered);
  expect(creditsSurvivors(save({ arrivingGroup: { from: 'L8', survivors: [actor('dale')] } }))).toEqual(['dale']);
  expect(creditsSurvivors(save({}))).toBeUndefined();
});

test('delivery confirmation is shared by the opening and finale with a neutral line ID', async () => {
  const { dialogue, deliveryConfirmationId } = await import('../../src/data/dialogue');
  expect(deliveryConfirmationId).toBe('delivery.confirmed');
  expect(dialogue[deliveryConfirmationId]).toBe('Delivered ✓');
});
