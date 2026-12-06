import { expect, test } from 'vitest';
import { boundaryOf, completeThrough, enterLevel } from '../../src/sim/progression/campaignBoundary';

test('campaign boundary states cover entry, exact completion and a later position', () => {
  expect(boundaryOf({ completedLevels: 7, unlockedLevel: 8 }, 'L9')).toBe('before');
  expect(boundaryOf({ completedLevels: 8, unlockedLevel: 9 }, 'L9')).toBe('entering');
  expect(boundaryOf({ completedLevels: 9, unlockedLevel: 10 }, 'L9')).toBe('completed');
  expect(boundaryOf({ completedLevels: 10, unlockedLevel: 10 }, 'L9')).toBe('past');
  expect(boundaryOf({ completedLevels: 10, unlockedLevel: 10 }, 'L10')).toBe('completed');
});

test('campaign boundary mutations accept saves and raw migration records', () => {
  const raw: Record<string, unknown> = { completedLevels: 8, unlockedLevel: 8 };
  enterLevel(raw, 'L9');
  expect(raw).toMatchObject({ completedLevels: 8, unlockedLevel: 9 });
  completeThrough(raw, 'L9');
  expect(raw).toMatchObject({ completedLevels: 9, unlockedLevel: 10 });
});
