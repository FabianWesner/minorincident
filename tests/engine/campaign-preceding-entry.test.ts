import { expect, test } from 'vitest';
import { armedRunBefore, declaredCampaignEntry, precedingCampaignEntry, startCampaign, handedOverFrom, preset } from '../../src/sim/progression/Campaign';

test('preceding entry resolves the same campaign payloads as explicit history selections', () => {
  expect(precedingCampaignEntry('L9')).toEqual(startCampaign('L8'));
  expect(precedingCampaignEntry('L9', true)).toEqual(handedOverFrom('L8'));
  expect(precedingCampaignEntry('L10')).toEqual(preset('L9-default'));
  expect(() => precedingCampaignEntry('L1')).toThrow('no preceding level');
});

test('declared finale hand-over preserves the zoo arsenal in the crash history', () => {
  expect(declaredCampaignEntry('finaleStart')).toEqual(preset('L8-default'));
  expect(preset('L10-default').crossingHandover?.lostWeapons).toContain('weapon.rocket-launcher');
});

test('armed campaign entry keeps the preceding pickup and authored mid-campaign racks', () => {
  expect(armedRunBefore('L6').racks).toEqual({
    LEFT: ['weapon.fire-axe', 'weapon.bat'],
    RIGHT: ['weapon.army-mg', 'weapon.handgun', 'weapon.kick'],
  });
});
