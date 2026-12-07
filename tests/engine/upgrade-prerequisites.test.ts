import { expect, test } from 'vitest';
import { upgrades } from '../../src/data/upgrades';
import { levelNumber } from '../../src/sim/level/level';
import { eligible, meetsPrerequisite, newCampaign } from '../../src/sim/progression/Campaign';

test('vehicle tier one unlocks only after the declaring campaign package completes', () => {
  const save = newCampaign();
  expect(eligible(save, upgrades['upgrade.vehicle.1'])).toBe(false);
  save.completedLevels = levelNumber('L3');
  expect(eligible(save, upgrades['upgrade.vehicle.1'])).toBe(true);
});

test('level prerequisites reject malformed ids and handle the finale without last-character decoding', () => {
  const save = newCampaign();
  expect(meetsPrerequisite(save, 'level.not-a-level')).toBe(false);
  expect(meetsPrerequisite(save, 'level.L10')).toBe(false);
  save.completedLevels = levelNumber('L10');
  expect(meetsPrerequisite(save, 'level.L10')).toBe(true);
});
