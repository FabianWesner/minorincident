import { expect, test } from 'vitest';
import { boundaryOf, completeThrough, enterLevel } from '../../src/sim/progression/campaignBoundary';
import { levelNumber } from '../../src/sim/level/level';
import type { CampaignSave } from '../../src/sim/progression/Campaign';

test('campaign boundary states cover entry, exact completion and a later position', () => {
  expect(boundaryOf({ completedLevels: levelNumber('L7'), unlockedLevel: levelNumber('L8') }, 'L9')).toBe('before');
  expect(boundaryOf({ completedLevels: levelNumber('L8'), unlockedLevel: levelNumber('L9') }, 'L9')).toBe('entering');
  expect(boundaryOf({ completedLevels: levelNumber('L9'), unlockedLevel: levelNumber('L10') }, 'L9')).toBe('completed');
  expect(boundaryOf({ completedLevels: levelNumber('L10'), unlockedLevel: levelNumber('L10') }, 'L9')).toBe('past');
  expect(boundaryOf({ completedLevels: levelNumber('L10'), unlockedLevel: levelNumber('L10') }, 'L10')).toBe('completed');
});

test('campaign boundary mutations accept saves and raw migration records', () => {
  const raw: Record<string, unknown> = { completedLevels: levelNumber('L8'), unlockedLevel: levelNumber('L8') };
  enterLevel(raw, 'L9');
  expect(raw).toMatchObject({ completedLevels: levelNumber('L8'), unlockedLevel: levelNumber('L9') });
  completeThrough(raw, 'L9');
  expect(raw).toMatchObject({ completedLevels: levelNumber('L9'), unlockedLevel: levelNumber('L10') });
});

test('runtime boundaries agree with stored records after entry and completion', async () => {
  const { newCampaign } = await import('../../src/sim/progression/Campaign');
  const { encodeSave, migrate } = await import('../../src/sim/progression/Save');
  const save = newCampaign();
  enterLevel(save, 'L9');
  expect(boundaryOf(save, 'L9')).toBe('entering');
  expect(boundaryOf(migrate(JSON.parse(encodeSave(save))) as CampaignSave, 'L9')).toBe('entering');
  completeThrough(save, 'L9');
  expect(boundaryOf(save, 'L9')).toBe('completed');
  expect(boundaryOf(migrate(JSON.parse(encodeSave(save))) as CampaignSave, 'L9')).toBe('completed');
});
