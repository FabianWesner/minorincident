import { expect, test } from 'vitest';
import { dropPath } from '../../src/core/dropPath';

test('path-only clearing preserves routing state; a full reset discards it', () => {
  const pending = { cursor: 3 };
  const direct = { visible: true };
  const route = { path: [2, 4], goal: 7, pathIndex: 1, pending, direct };

  dropPath(route, 'path');
  expect(route).toEqual({ path: [], goal: 7, pathIndex: 1, pending, direct });

  dropPath(route);
  expect(route).toEqual({ path: [], goal: -1, pathIndex: 0 });
});
