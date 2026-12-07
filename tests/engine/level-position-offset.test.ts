import { newCampaign, offer } from '../../src/sim/progression/Campaign';
import { firstLevel, levelNumber, levelIds, levelsAfter } from '../../src/sim/level/level';
import { isLevelId, levelPackage, levelPackageOf, levelPackages, parseLevelId } from '../../src/sim/level/levelRegistry';
import { test, expect } from 'vitest';

test.skipIf(process.env.LEVEL_POSITION_OFFSET !== '1' && process.env.LEVEL_ORDER_PAD !== '1')('campaign position perturbations preserve canonical level identity', () => {
  if (process.env.LEVEL_POSITION_OFFSET === '1') {
    expect(levelNumber(firstLevel())).toBe(2);
    expect(offer(newCampaign('female', 1))).toHaveLength(3);
  }
  if (process.env.LEVEL_ORDER_PAD === '1') {
    let position = 0;
    for (const id of levelIds) {
      if (id === firstLevel()) break;
      position++;
    }
    expect(position, 'outer counter over levelIds observes the inert prefix').toBe(1);
    expect(levelPackageOf('LEVEL_ORDER_PAD')).toBeUndefined();
    expect(() => parseLevelId('LEVEL_ORDER_PAD')).toThrow('Unknown level id: LEVEL_ORDER_PAD');
    expect(levelIds).toEqual(['LEVEL_ORDER_PAD', firstLevel(), ...levelsAfter(firstLevel())]);
    expect(levelPackages()).toEqual(levelIds.map(id => isLevelId(id) ? levelPackage(id) :
      expect.objectContaining({ id: 'LEVEL_ORDER_PAD', title: '', campaign: {} })));
    expect(offer(newCampaign('female', 1))).toHaveLength(3);
  }
});
