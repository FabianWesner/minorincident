import { expect, test } from 'vitest';
import { creditsSurvivors, type CampaignSave } from '../../src/sim/progression/Campaign';

const save = (values: object): CampaignSave => values as CampaignSave;
const passenger = (key: string, health = 10, extra = {}) => ({
  health: { current: health }, civilian: { survivor: { key } }, ...extra,
});

test('credits use the ordinary result roster before an authored handover exists', () => {
  expect(creditsSurvivors(save({ results: { L8: { survivors: ['sam'] } } }))).toEqual(['sam']);
  expect(creditsSurvivors(save({ crossingHandover: { shelteredPassengers: [passenger('sam')] } }))).toBeUndefined();
});

test('crossing credits count living sheltered people and retain an empty roster', () => {
  const results = { L8: { survivors: ['old-result'] } };
  expect(creditsSurvivors(save({ results, crossingHandover: { shelteredPassengers: [
    passenger('sam'), passenger('lost', 0), passenger('turned', 10, { infected: {} }),
    passenger('infecting', 10, { infection: {} }), { health: { current: 10 } },
  ] } }))).toEqual(['sam']);
  expect(creditsSurvivors(save({ results, crossingHandover: { shelteredPassengers: [] } }))).toEqual([]);
});
