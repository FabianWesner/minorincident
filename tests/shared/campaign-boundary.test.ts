import { expect, test } from 'vitest';
import { boundaryOf, completeThrough, enterLevel } from '../../src/sim/progression/campaignBoundary';
import type { CampaignSave } from '../../src/sim/progression/Campaign';

test('campaign boundary states cover entry, exact completion and a later position', () => {
  expect(boundaryOf({}, 'L1')).toBe('before');
  expect(boundaryOf({}, 'L5')).toBe('before');
  expect(boundaryOf({}, 'L10')).toBe('before');
  expect(boundaryOf({ completedThrough: null, unlockedLevel: 'L1' }, 'L1')).toBe('entering');
  expect(boundaryOf({ completedThrough: 'L4', unlockedLevel: 'L5' }, 'L5')).toBe('entering');
  expect(boundaryOf({ completedThrough: 'L9', unlockedLevel: 'L10' }, 'L10')).toBe('entering');
  expect(boundaryOf({ completedThrough: 'L7', unlockedLevel: 'L8' }, 'L9')).toBe('before');
  expect(boundaryOf({ completedThrough: 'L8', unlockedLevel: 'L9' }, 'L9')).toBe('entering');
  expect(boundaryOf({ completedThrough: 'L9', unlockedLevel: 'L10' }, 'L9')).toBe('completed');
  expect(boundaryOf({ completedThrough: 'L10', unlockedLevel: 'L10' }, 'L9')).toBe('past');
  expect(boundaryOf({ completedThrough: 'L10', unlockedLevel: 'L10' }, 'L10')).toBe('completed');
});

test('campaign boundary mutations accept saves and raw migration records', () => {
  const raw: Record<string, unknown> = { completedThrough: 'L8', unlockedLevel: 'L8' };
  enterLevel(raw, 'L9');
  expect(raw).toMatchObject({ completedThrough: 'L8', unlockedLevel: 'L9' });
  completeThrough(raw, 'L9');
  expect(raw).toMatchObject({ completedThrough: 'L9', unlockedLevel: 'L10' });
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
