import { newCampaign, offer } from '../../src/sim/progression/Campaign';
import { firstLevel, levelNumber } from '../../src/sim/level/level';
import { test, expect } from 'vitest';

test.skipIf(process.env.LEVEL_POSITION_OFFSET !== '1')('offset reaches campaign positions and an actual campaign offer call', () => {
  const offset = Number(process.env.LEVEL_POSITION_OFFSET);
  expect(levelNumber(firstLevel())).toBe(1 + offset);
  const cards = levelNumber(firstLevel()) === 1 + offset ? offer(newCampaign('female', 1)) : [];
  expect(cards).toHaveLength(3);
});
