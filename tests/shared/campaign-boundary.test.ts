import { expect, test } from 'vitest';
import { boundaryOf, completeThrough, enterLevel } from '../../src/sim/progression/campaignBoundary';

test('campaign boundary states cover entry, exact completion and a later position', () => {
  expect(boundaryOf({ completedLevels: 7, unlockedLevel: 8 }, 'L9', 'stored')).toBe('before');
  expect(boundaryOf({ completedLevels: 8, unlockedLevel: 9 }, 'L9', 'stored')).toBe('entering');
  expect(boundaryOf({ completedLevels: 9, unlockedLevel: 10 }, 'L9', 'stored')).toBe('completed');
  expect(boundaryOf({ completedLevels: 10, unlockedLevel: 10 }, 'L9', 'stored')).toBe('past');
  expect(boundaryOf({ completedLevels: 10, unlockedLevel: 10 }, 'L10', 'stored')).toBe('completed');
});

test('campaign boundary mutations accept saves and raw migration records', () => {
  const raw: Record<string, unknown> = { completedLevels: 8, unlockedLevel: 8 };
  enterLevel(raw, 'L9', 'stored');
  expect(raw).toMatchObject({ completedLevels: 8, unlockedLevel: 9 });
  completeThrough(raw, 'L9', 'stored');
  expect(raw).toMatchObject({ completedLevels: 9, unlockedLevel: 10 });
});

test('runtime boundaries agree with stored records after entry and completion', async () => {
  const { newCampaign } = await import('../../src/sim/progression/Campaign');
  const { encodeSave } = await import('../../src/sim/progression/Save');
  const save = newCampaign();
  enterLevel(save, 'L9');
  expect(boundaryOf(save, 'L9')).toBe('entering');
  expect(boundaryOf(JSON.parse(encodeSave(save)), 'L9', 'stored')).toBe('entering');
  completeThrough(save, 'L9');
  expect(boundaryOf(save, 'L9')).toBe('completed');
  expect(boundaryOf(JSON.parse(encodeSave(save)), 'L9', 'stored')).toBe('completed');
});
