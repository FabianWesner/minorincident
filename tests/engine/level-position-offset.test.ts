import { newCampaign, offer } from '../../src/sim/progression/Campaign';
import { firstLevel, levelNumber, levelIds } from '../../src/sim/level/level';
import { levelPackage, levelPackages } from '../../src/sim/level/levelRegistry';
import { test, expect } from 'vitest';

test.skipIf(process.env.LEVEL_POSITION_OFFSET !== '1' && process.env.LEVEL_ORDER_PAD !== '1')('campaign position perturbations preserve canonical level identity', () => {
  if (process.env.LEVEL_POSITION_OFFSET === '1') {
    expect(levelNumber(firstLevel())).toBe(2);
    expect(offer(newCampaign('female', 1))).toHaveLength(3);
  }
  if (process.env.LEVEL_ORDER_PAD === '1') {
    expect(levelPackages()).toEqual([
      expect.objectContaining({ id: 'LEVEL_ORDER_PAD', title: '', campaign: {} }),
      ...levelIds.map(id => levelPackage(id)),
    ]);
    expect(offer(newCampaign('female', 1))).toHaveLength(3);
  }
});
