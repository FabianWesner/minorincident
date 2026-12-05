import { expect, test } from 'vitest';
import { precedingCampaignEntry, startCampaign, handedOverFrom, preset } from '../../src/sim/progression/Campaign';

test('preceding entry resolves the same campaign payloads as explicit history selections', () => {
  expect(precedingCampaignEntry('L9')).toEqual(startCampaign('L8'));
  expect(precedingCampaignEntry('L9', 1, true)).toEqual(handedOverFrom('L8'));
  expect(precedingCampaignEntry('L10', 2)).toEqual(preset('L8-default'));
  expect(() => precedingCampaignEntry('L1')).toThrow('no preceding level');
});
