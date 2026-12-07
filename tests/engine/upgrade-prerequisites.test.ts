import { expect, test } from 'vitest';
import { upgrades } from '../../src/data/upgrades';
import { levelNumber, previousLevel } from '../../src/sim/level/level';
import { levelPackages } from '../../src/sim/level/levelRegistry';
import { eligible, meetsPrerequisite, newCampaign } from '../../src/sim/progression/Campaign';

test('a family declared by a level unlocks only after that level completes', () => {
  const owner = levelPackages().find(pkg => pkg.campaign.unlocksUpgradeFamilies?.includes('vehicle'));
  expect(owner, 'one level declares the vehicle family').toBeDefined();
  const save = newCampaign();
  expect(eligible(save, upgrades['upgrade.vehicle.1'])).toBe(false);
  save.completedLevels = levelNumber(previousLevel(owner!.id)!);
  expect(eligible(save, upgrades['upgrade.vehicle.1'])).toBe(false);
  save.completedLevels = levelNumber(owner!.id);
  expect(eligible(save, upgrades['upgrade.vehicle.1'])).toBe(true);
});

test('undeclared families are available from the start; unknown prerequisites are not met', () => {
  const save = newCampaign();
  expect(meetsPrerequisite(save, { kind: 'family', family: 'health' })).toBe(true);
  expect(eligible(save, upgrades['upgrade.health.1'])).toBe(true);
  expect(meetsPrerequisite(save, { kind: 'family', family: 'vehicles' } as never)).toBe(false);
  expect(meetsPrerequisite(save, 'level.L10')).toBe(false);
  expect(meetsPrerequisite(save, 'not-a-prerequisite')).toBe(false);
});
