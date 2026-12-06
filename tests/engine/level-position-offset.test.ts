import { createHash } from 'node:crypto';
import { canonicalJson } from '../../src/sim/world/stateHash';
import { levelNumber, writeLevelNumber } from '../../src/sim/level/level';
import { test, expect } from 'vitest';

test.skipIf(process.env.LEVEL_POSITION_OFFSET !== '1')('an in-memory absolute-position branch changes the fingerprint under the offset', () => {
  const fingerprint = (position: unknown) => createHash('sha256')
    .update(canonicalJson({ tick: 120, mission: { absoluteBranch: position === 5 } }))
    .digest('hex');
  const canonicalPosition = writeLevelNumber(levelNumber('L5'));
  const shiftedPosition = levelNumber('L5');
  expect(shiftedPosition).toBe(canonicalPosition + 1);
  expect(fingerprint(canonicalPosition)).not.toBe(fingerprint(shiftedPosition));
});
