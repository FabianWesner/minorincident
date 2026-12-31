import { expect, test } from 'vitest';
import { repeatsObjective } from '../../../src/ui/objectiveToast';

test('only an objective repeated by the tracker is redundant', () => {
  const toast = 'New objective: Hold the gate';
  expect(repeatsObjective(toast, 'Hold the gate')).toBe(true);
  expect(repeatsObjective(toast, 'Hold the gate · 12 m · Optional: Rescue the guard')).toBe(true);
  expect(repeatsObjective(toast, 'Hold the gate until dawn')).toBe(false);
  expect(repeatsObjective(toast, 'Hold still or press E · 34%')).toBe(false);
  expect(repeatsObjective(toast, '')).toBe(false);
  expect(repeatsObjective('MILITARY ZONE · Stay inside the perimeter', 'Stay inside the perimeter')).toBe(false);
  expect(repeatsObjective('Hold the gate', 'Hold the gate')).toBe(false);
});
