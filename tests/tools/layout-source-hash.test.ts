import { expect, test } from 'vitest';
import { districts, layoutSourceHash } from '../../tools/layouts/build';

// The cache key must be computable for every district, dressing files included (D-CROSSING's dress.py holds the prefix
// string 'bld.house-', which is not an asset id). Whether a forced rebuild reproduces the committed outputs needs Blender:
// `npm run layouts:check [district]`.
test('every district has a layout source hash', () => {
  const hashes = districts.map(id => layoutSourceHash(id));
  expect(hashes.every(hash => /^[0-9a-f]{64}$/.test(hash))).toBe(true);
  expect(new Set(hashes).size).toBe(districts.length);
});
